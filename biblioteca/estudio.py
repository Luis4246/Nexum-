"""Herramientas de estudio del estudiante (marcadores, resaltados, repaso y racha) y del autor (avisos y mapa)."""
import re
from collections import Counter, defaultdict
from datetime import timedelta

from django.db import transaction
from django.db.models import Count
from django.db.models.functions import Length
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .contenido import asignados, version_pedida
from .models import AsignacionDocumento, Aviso, DiaEstudio, Destacado, Documento, Marcador, Repaso
from .preferencias import nuevas_por_dia
from .serializers import AvisoSerializer, Calificacion, CarpetaBreve, Marca, MarcadorEntrada, validar
from .services import registrar, registrar_dia, vigentes

# Repaso espaciado (SM-2 simplificado). Solo son tarjetas los resaltados y subrayados con texto suficiente.
MIN_TEXTO_TARJETA, MAX_VENCIDAS, MAX_NUEVAS, MAX_INTERVALO = 15, 30, 15, 365
AVISOS_VISIBLES, DIAS_RACHA = 3, 400


def marcador_salida(m):
    return {"pagina": m.pagina, "tipo": m.tipo, "version_documento": m.version_documento}


# ---------- Marcadores de página (por versión del documento) ----------

@transaction.atomic
def marcadores(request, pk, pagina=None):
    cuenta, docs = asignados(request)
    doc = get_object_or_404(docs, pk=pk)
    if request.method == "GET":
        qs = Marcador.objects.filter(cuenta=cuenta, documento=doc, version_documento=version_pedida(request, doc))
        return Response([marcador_salida(m) for m in qs.order_by("pagina")])
    # Como las anotaciones, los marcadores de versiones anteriores solo se consultan.
    if request.data.get("version_documento", doc.version) != doc.version:
        raise ValidationError("Las versiones anteriores solo se pueden consultar.")
    if pagina is None or not 1 <= pagina <= doc.paginas:
        raise ValidationError("Página fuera del documento.")
    filtro = {"cuenta": cuenta, "documento": doc, "version_documento": doc.version, "pagina": pagina}
    if request.method == "DELETE":
        Marcador.objects.filter(**filtro).delete()
        registrar(request.user, "marcador.quitar", documento=pk, pagina=pagina)
        return Response(status=204)
    tipo = validar(MarcadorEntrada, request.data)["tipo"]
    marca, _ = Marcador.objects.update_or_create(**filtro, defaults={"tipo": tipo})
    registrar_dia(cuenta)
    registrar(request.user, "marcador.poner", documento=pk, pagina=pagina, tipo=tipo)
    return Response(marcador_salida(marca))


# ---------- Mis resaltados ----------

def resaltados(request):
    """Anotaciones y marcadores de la versión vigente de cada documento asignado, agrupados por documento."""
    cuenta, docs = asignados(request)
    docs = list(docs.order_by("titulo"))
    marcas, paginas = defaultdict(list), defaultdict(list)
    for m in vigentes(Destacado.objects.filter(cuenta=cuenta, documento__in=docs)).order_by("pagina", "pk"):
        marcas[m.documento_id].append(m)
    for m in vigentes(Marcador.objects.filter(cuenta=cuenta, documento__in=docs)).order_by("pagina"):
        paginas[m.documento_id].append(marcador_salida(m))
    return Response([{
        "documento": {"id": d.pk, "titulo": d.titulo, "version": d.version, "paginas": d.paginas,
                      "miniatura": d.miniatura, "carpeta": CarpetaBreve(d.carpeta).data if d.carpeta else None},
        "anotaciones": Marca(marcas[d.pk], many=True).data,
        "marcadores": paginas[d.pk],
    } for d in docs if marcas[d.pk] or paginas[d.pk]])


# ---------- Repaso espaciado ----------

def tarjetas_de(cuenta, docs):
    qs = vigentes(Destacado.objects.filter(cuenta=cuenta, documento__in=docs,
                                           tipo__in=[Destacado.RESALTADO, Destacado.SUBRAYADO]))
    return qs.annotate(largo=Length("texto")).filter(largo__gte=MIN_TEXTO_TARJETA)


def tarjeta_salida(d, nueva):
    return {"id": d.pk, "documento": {"id": d.documento_id, "titulo": d.documento.titulo}, "pagina": d.pagina,
            "texto": d.texto, "tipo": d.tipo, "color": d.color, "nueva": nueva,
            "intervalo": 0 if nueva else d.repaso.intervalo}


def repaso(request):
    cuenta, docs = asignados(request)
    hoy = timezone.localdate()
    todas = tarjetas_de(cuenta, docs).select_related("documento", "repaso")
    vencidas = todas.filter(repaso__vence__lte=hoy).order_by("repaso__vence", "pk")
    nuevas = todas.filter(repaso__isnull=True).order_by("pk")
    proxima = todas.filter(repaso__vence__gt=hoy).order_by("repaso__vence").values_list("repaso__vence", flat=True).first()
    lista = [tarjeta_salida(d, False) for d in vencidas[:MAX_VENCIDAS]] + [tarjeta_salida(d, True) for d in nuevas[:nuevas_por_dia(request.user, MAX_NUEVAS)]]
    return Response({"tarjetas": lista, "total": todas.count(), "pendientes": vencidas.count() + nuevas.count(),
                     "proxima": proxima})


def siguiente_estado(estado, calificacion):
    """Calificación: 0 «Otra vez», 1 «Difícil», 2 «Bien», 3 «Fácil». Devuelve el intervalo en días."""
    if calificacion == 0:
        estado.repeticiones, estado.intervalo = 0, 0
        estado.facilidad = max(1.3, estado.facilidad - 0.2)
    elif calificacion == 1:
        estado.intervalo = max(1, round(estado.intervalo * 1.2))
        estado.repeticiones += 1
    elif calificacion == 2:
        estado.intervalo = 1 if estado.repeticiones == 0 else 3 if estado.repeticiones == 1 else round(estado.intervalo * estado.facilidad)
        estado.repeticiones += 1
    else:
        estado.intervalo = 3 if estado.repeticiones == 0 else round(estado.intervalo * estado.facilidad * 1.3)
        estado.facilidad = min(3.2, estado.facilidad + 0.15)
        estado.repeticiones += 1
    estado.intervalo = min(MAX_INTERVALO, estado.intervalo)
    return estado


@transaction.atomic
def calificar(request, destacado):
    cuenta, docs = asignados(request)
    marca = get_object_or_404(tarjetas_de(cuenta, docs), pk=destacado)
    calificacion = validar(Calificacion, request.data)["calificacion"]
    hoy = timezone.localdate()
    estado = Repaso.objects.select_for_update().filter(destacado=marca).first() or Repaso(destacado=marca, vence=hoy)
    estado = siguiente_estado(estado, calificacion)
    estado.vence = hoy + timedelta(days=estado.intervalo)
    estado.save()
    registrar_dia(cuenta)
    return Response({"id": marca.pk, "intervalo": estado.intervalo, "vence": estado.vence})


# ---------- Progreso y racha ----------

def progreso(request):
    cuenta, docs = asignados(request)
    hoy = timezone.localdate()
    dias = set(DiaEstudio.objects.filter(cuenta=cuenta, fecha__gt=hoy - timedelta(days=DIAS_RACHA))
               .values_list("fecha", flat=True))
    # Si hoy aún no estudió, la racha se cuenta desde ayer: no se corta hasta que termine el día.
    dia, racha = (hoy if hoy in dias else hoy - timedelta(days=1)), 0
    while dia in dias:
        racha, dia = racha + 1, dia - timedelta(days=1)
    semana = [{"fecha": hoy - timedelta(days=i), "estudio": (hoy - timedelta(days=i)) in dias} for i in range(6, -1, -1)]
    terminados = AsignacionDocumento.objects.filter(cuenta=cuenta, documento__in=docs, terminado_en__isnull=False).count()
    return Response({"racha": racha, "hoy": hoy in dias, "semana": semana,
                     "dias_total": DiaEstudio.objects.filter(cuenta=cuenta).count(), "terminados": terminados,
                     "icono": cuenta.icono})


# Ícono del perfil del estudiante: un pelaje y un accesorio del gato, o vacío para volver a las iniciales.
PELAJES = {"naranja", "gris", "negro", "crema", "cafe", "atigrado", "blanco"}
ACCESORIOS = {"lentes", "birrete", "lapiz", "audifonos", "dormilon", "brillante", "mono"}


def icono(request):
    valor = str(request.data.get("icono", "")).strip()
    if valor:
        pelaje, _, accesorio = valor.partition(":")
        if pelaje not in PELAJES or accesorio not in ACCESORIOS:
            raise ValidationError("Ícono no válido.")
    cuenta, _ = asignados(request)
    cuenta.icono = valor
    cuenta.save(update_fields=["icono"])
    return Response({"icono": valor})


# ---------- Avisos ----------

def avisos_estudiante(request):
    asignados(request)
    qs = Aviso.objects.filter(activo=True).order_by("-pk")[:AVISOS_VISIBLES]
    return Response(AvisoSerializer(qs, many=True).data)


@transaction.atomic
def avisos(request):
    if request.method == "GET":
        return Response(AvisoSerializer(Aviso.objects.order_by("-pk")[:50], many=True).data)
    serie = AvisoSerializer(data=request.data)
    serie.is_valid(raise_exception=True)
    objeto = serie.save()
    registrar(request.user, "aviso.crear", aviso=objeto.pk)
    return Response(AvisoSerializer(objeto).data, status=201)


@transaction.atomic
def aviso(request, pk):
    objeto = get_object_or_404(Aviso, pk=pk)
    if request.method == "DELETE":
        objeto.delete()
        registrar(request.user, "aviso.eliminar", aviso=pk)
        return Response(status=204)
    serie = AvisoSerializer(objeto, data=request.data, partial=True)
    serie.is_valid(raise_exception=True)
    serie.save()
    registrar(request.user, "aviso.editar", aviso=pk, campos=sorted(serie.validated_data))
    return Response(serie.data)


# ---------- Mapa «Qué resaltan» (autor) ----------

def normalizar(texto):
    return re.sub(r"\s+", " ", texto).strip().lower()


def mapa(request, pk):
    doc = get_object_or_404(Documento, pk=pk)
    marcas = Destacado.objects.filter(documento=doc, version_documento=doc.version)
    marcadores_qs = Marcador.objects.filter(documento=doc, version_documento=doc.version)
    por_pagina = {p: {"pagina": p, "anotaciones": 0, "estudiantes": 0, "marcadores": 0} for p in range(1, doc.paginas + 1)}
    for fila in marcas.values("pagina").annotate(n=Count("pk"), e=Count("cuenta", distinct=True)):
        if fila["pagina"] in por_pagina:
            por_pagina[fila["pagina"]].update(anotaciones=fila["n"], estudiantes=fila["e"])
    for fila in marcadores_qs.values("pagina").annotate(n=Count("pk")):
        if fila["pagina"] in por_pagina:
            por_pagina[fila["pagina"]]["marcadores"] = fila["n"]
    frases = defaultdict(set)
    for texto, cuenta in marcas.filter(tipo__in=[Destacado.RESALTADO, Destacado.SUBRAYADO]).values_list("texto", "cuenta"):
        if normalizar(texto):
            frases[normalizar(texto)].add(cuenta)
    top = Counter({f: len(c) for f, c in frases.items()}).most_common(8)
    asignaciones = list(AsignacionDocumento.objects.filter(documento=doc))
    avance = [min(a.ultima_pagina, doc.paginas) / doc.paginas for a in asignaciones] if doc.paginas else []
    return Response({
        "documento": {"id": doc.pk, "titulo": doc.titulo, "version": doc.version, "paginas": doc.paginas},
        "paginas": list(por_pagina.values()),
        "frases": [{"texto": f, "estudiantes": n} for f, n in top],
        "lectura": {"asignados": len(asignaciones), "abrieron": sum(1 for a in asignaciones if a.abierto_en),
                    "terminaron": sum(1 for a in asignaciones if a.terminado_en),
                    "avance_promedio": round(sum(avance) / len(avance), 3) if avance else 0},
        "total_anotaciones": marcas.count(),
    })

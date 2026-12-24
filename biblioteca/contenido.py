import re
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import Count
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from pypdf import PdfReader
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .archivos import reordenar
from .models import AsignacionDocumento, Carpeta, Cuenta, Destacado, Documento, DocumentoVersion, Parametros, Repaso
from .serializers import (Asignaciones, CarpetaSerializer, DocumentoEdicion, DocumentoSalida, Lectura, Lote, Marca,
                          VersionSalida, validar, validar_miniatura)
from .services import cuenta_habilitada, registrar, registrar_dia, vigentes


def paginas_pdf(archivo, max_mb):
    if archivo.size > max_mb * 1024 * 1024:
        raise ValidationError(f"El máximo permitido es {max_mb} MB por archivo.")
    try:
        if archivo.read(5) != b"%PDF-":
            raise ValueError
        archivo.seek(0)
        pdf = PdfReader(archivo, strict=True)
        if pdf.is_encrypted or not len(pdf.pages):
            raise ValueError
        return len(pdf.pages)
    except Exception:
        raise ValidationError("Selecciona un PDF válido, con páginas y sin contraseña.")
    finally:
        archivo.seek(0)


def carpeta_de(valor):
    if valor in (None, "", "null"):
        return None
    if not str(valor).isdecimal():
        raise ValidationError("Carpeta inválida.")
    return get_object_or_404(Carpeta, pk=valor)


def documentos_qs():
    return Documento.objects.select_related("carpeta").prefetch_related("versiones")


def guardar(request, reemplazo=None):
    """Sube documentos nuevos o una versión nueva de uno existente.

    Al reemplazar, la versión anterior se conserva con su archivo y sus anotaciones.
    """
    archivos = request.FILES.getlist("archivos")
    if not archivos or (reemplazo and len(archivos) != 1):
        raise ValidationError("Selecciona los archivos PDF.")
    titulo = request.data.get("titulo", "").strip()
    descripcion = request.data.get("descripcion", "")
    carpeta = None if reemplazo else carpeta_de(request.data.get("carpeta"))
    # La miniatura se genera en el navegador; solo se acepta cuando se sube un único archivo.
    miniatura = validar_miniatura(request.data.get("miniatura")) if len(archivos) == 1 else ""
    limite = Parametros.objects.get_or_create(pk=1)[0].max_mb
    paginas = [paginas_pdf(f, limite) for f in archivos]
    # Se guarda la versión reordenada, que el visor puede abrir por partes; si un PDF no se deja, queda como llegó.
    listos = [reordenar(f) or f for f in archivos]
    escritos, resultados = [], []
    try:
        with transaction.atomic():
            for archivo, cantidad, listo in zip(archivos, paginas, listos):
                doc = get_object_or_404(Documento.objects.select_for_update(), pk=reemplazo) if reemplazo else Documento()
                if reemplazo:
                    doc.version += 1
                else:
                    doc.titulo = titulo or Path(archivo.name).stem
                    doc.descripcion = descripcion
                    doc.carpeta = carpeta
                if len(doc.titulo) > 200:
                    raise ValidationError("El título supera los 200 caracteres.")
                doc.original, doc.paginas = archivo.name, cantidad
                doc.miniatura = miniatura  # una versión nueva reemplaza la portada (o la deja vacía)
                doc.archivo.save(archivo.name, listo, save=False)
                escritos.append((doc.archivo.storage, doc.archivo.name))
                doc.save()
                DocumentoVersion.objects.create(documento=doc, numero=doc.version, archivo=doc.archivo.name,
                                                original=archivo.name, paginas=cantidad, tamano=listo.size)
                registrar(request.user, "documento.reemplazar" if reemplazo else "documento.subir",
                          documento=doc.pk, version=doc.version)
                resultados.append(DocumentoSalida(documentos_qs().get(pk=doc.pk)).data)
    except Exception:
        for almacen, nombre in escritos:
            if not Documento.objects.filter(archivo=nombre).exists():
                almacen.delete(nombre)
        raise
    return Response(resultados, status=200 if reemplazo else 201)


def documentos(request):
    if request.method == "POST":
        return guardar(request)
    docs = documentos_qs().prefetch_related("asignaciondocumento_set").order_by("titulo")
    conteo = contar_anotaciones(Destacado.objects.all())
    return Response([{**DocumentoSalida(d).data, "cuentas": [a.cuenta_id for a in d.asignaciondocumento_set.all()],
                      "anotaciones": conteo.get(d.pk, 0)} for d in docs])


def contar_anotaciones(qs):
    """Anotaciones de la versión vigente, agrupadas por documento."""
    return dict(vigentes(qs).values_list("documento").annotate(n=Count("pk")))


RANGO = re.compile(r"^bytes=(\d{1,12})-(\d{0,12})$")
MAX_PARTE = 4 * 1024 * 1024


def rango_pedido(request):
    """Primer y último byte pedidos con Range, o None si se pide el archivo completo."""
    pedido = RANGO.match(request.headers.get("Range", ""))
    if not pedido:
        return None
    inicio, fin = int(pedido[1]), int(pedido[2]) if pedido[2] else None
    return None if fin is not None and fin < inicio else (inicio, fin)


def servir_pdf(request, version):
    """Entrega el PDF completo o, si la petición trae Range, solo esa parte (206)."""
    rango = rango_pedido(request)
    if rango is None:
        response = FileResponse(version.archivo.open("rb"), content_type="application/pdf")
    else:
        inicio, fin = rango
        total = version.archivo.size
        if inicio >= total:
            response = HttpResponse(status=416, headers={"Content-Range": f"bytes */{total}"})
        else:
            fin = min(total - 1 if fin is None else fin, total - 1, inicio + MAX_PARTE - 1)
            with version.archivo.open("rb") as archivo:
                archivo.seek(inicio)
                parte = archivo.read(fin - inicio + 1)
            response = HttpResponse(parte, status=206, content_type="application/pdf",
                                    headers={"Content-Range": f"bytes {inicio}-{fin}/{total}"})
    response["Accept-Ranges"] = "bytes"
    response["Cache-Control"] = "private, no-store"
    return response


def enlace_firmado(version):
    """Dirección temporal del PDF en Cloudflare R2, o vacía si los PDF están en el disco del servidor."""
    if not settings.R2_BUCKET:
        return {"url": None, "segundos": 0}
    segundos = settings.R2_ENLACE_SEGUNDOS
    url = version.archivo.storage.url(version.archivo.name, expire=segundos, parameters={
        "ResponseContentType": "application/pdf", "ResponseCacheControl": "private, no-store"})
    return {"url": url, "segundos": segundos}


def proporciones(version):
    """Alto dividido por ancho de cada página, tal como la muestra el visor.

    Con esto el visor reserva el espacio de todas las hojas sin recorrer el PDF, que obligaría a descargarlo casi entero.
    El archivo de una versión nunca cambia, así que el resultado se guarda en memoria."""
    clave = "proporciones:" + version.archivo.name
    medidas = cache.get(clave)
    if medidas is None:
        medidas = []
        try:
            with version.archivo.open("rb") as archivo:
                for pagina in PdfReader(archivo).pages:
                    caja = pagina.cropbox
                    ancho, alto = abs(float(caja.width)), abs(float(caja.height))
                    if pagina.rotation % 180:
                        ancho, alto = alto, ancho
                    medidas.append(round(alto / ancho, 5) if ancho and alto else None)
        except Exception:   # el visor funciona igual sin las medidas: ajusta cada hoja al dibujarla
            medidas = []
        cache.set(clave, medidas, 7 * 24 * 3600)
    return medidas


def sin_portada(doc):
    """Datos de un documento para el visor. La portada no se usa ahí y es lo que más pesa."""
    datos = dict(DocumentoSalida(doc).data)
    datos.pop("miniatura")
    return {**datos, "directo": bool(settings.R2_BUCKET)}


def version_admin(request, pk):
    doc = get_object_or_404(Documento, pk=pk)
    return get_object_or_404(DocumentoVersion, documento=doc, numero=version_pedida(request, doc))


def vista_previa(request, pk):
    """El administrador abre cualquier versión de un documento (sin anotaciones de estudiantes)."""
    return servir_pdf(request, version_admin(request, pk))


def vista_previa_medidas(request, pk):
    return Response({"proporciones": proporciones(version_admin(request, pk))})


def vista_previa_enlace(request, pk):
    return Response(enlace_firmado(version_admin(request, pk)))


@transaction.atomic
def miniatura(request, pk):
    doc = get_object_or_404(Documento, pk=pk)
    doc.miniatura = validar_miniatura(request.data.get("imagen"))
    doc.save(update_fields=["miniatura", "actualizado_en"])
    return Response(status=204)


def documento(request, pk):
    if request.method == "GET":
        return Response(sin_portada(get_object_or_404(documentos_qs(), pk=pk)))
    if request.method == "PUT":
        return guardar(request, pk)
    if request.method == "PATCH":
        with transaction.atomic():
            doc = get_object_or_404(Documento, pk=pk)
            datos = validar(DocumentoEdicion, request.data)
            if "titulo" in datos:
                if not datos["titulo"].strip():
                    raise ValidationError("El título no puede quedar vacío.")
                doc.titulo = datos["titulo"].strip()
            if "descripcion" in datos:
                doc.descripcion = datos["descripcion"]
            if "carpeta" in datos:
                doc.carpeta = carpeta_de(datos["carpeta"])
            doc.save()
            registrar(request.user, "documento.editar", documento=pk, campos=sorted(datos))
        return Response(DocumentoSalida(documentos_qs().get(pk=pk)).data)
    with transaction.atomic():
        doc = get_object_or_404(Documento, pk=pk)
        archivos = {(doc.archivo.storage, doc.archivo.name)}
        archivos |= {(v.archivo.storage, v.archivo.name) for v in doc.versiones.all()}
        doc.delete()
        transaction.on_commit(lambda: [almacen.delete(nombre) for almacen, nombre in archivos])
        registrar(request.user, "documento.eliminar", documento=pk)
    return Response(status=204)


def versiones(request, pk):
    doc = get_object_or_404(Documento, pk=pk)
    return Response(VersionSalida(doc.versiones.all(), many=True).data)


@transaction.atomic
def carpetas(request):
    if request.method == "GET":
        return Response(CarpetaSerializer(Carpeta.objects.order_by("orden", "pk"), many=True).data)
    serie = CarpetaSerializer(data=request.data)
    serie.is_valid(raise_exception=True)
    if Carpeta.objects.filter(nombre__iexact=serie.validated_data["nombre"]).exists():
        raise ValidationError("Ya existe una carpeta con ese nombre.")
    carpeta = serie.save()
    registrar(request.user, "carpeta.crear", carpeta=carpeta.pk)
    return Response(CarpetaSerializer(carpeta).data, status=201)


@transaction.atomic
def carpeta(request, pk):
    objeto = get_object_or_404(Carpeta, pk=pk)
    if request.method == "DELETE":
        # Los documentos no se borran: quedan sin carpeta.
        cantidad = Documento.objects.filter(carpeta=objeto).update(carpeta=None)
        objeto.delete()
        registrar(request.user, "carpeta.eliminar", carpeta=pk, documentos=cantidad)
        return Response(status=204)
    serie = CarpetaSerializer(objeto, data=request.data, partial=True)
    serie.is_valid(raise_exception=True)
    nombre = serie.validated_data.get("nombre")
    if nombre and Carpeta.objects.filter(nombre__iexact=nombre).exclude(pk=pk).exists():
        raise ValidationError("Ya existe una carpeta con ese nombre.")
    try:
        serie.save()
    except IntegrityError:
        raise ValidationError("Ya existe una carpeta con ese nombre.")
    registrar(request.user, "carpeta.editar", carpeta=pk)
    return Response(serie.data)


@transaction.atomic
def asignaciones(request):
    datos = validar(Asignaciones, request.data)
    cuentas, docs = set(datos["cuentas"]), set(datos["documentos"])
    if Cuenta.objects.filter(pk__in=cuentas).count() != len(cuentas) or Documento.objects.filter(pk__in=docs).count() != len(docs):
        raise ValidationError("Una cuenta o documento ya no existe.")
    if request.method == "POST":
        for cuenta in cuentas:
            for doc in docs:
                AsignacionDocumento.objects.get_or_create(cuenta_id=cuenta, documento_id=doc)
    else:
        AsignacionDocumento.objects.filter(cuenta_id__in=cuentas, documento_id__in=docs).delete()
    registrar(request.user, "documentos.asignar" if request.method == "POST" else "documentos.quitar", **datos)
    return Response(status=204)


def asignados(request):
    """Cuenta habilitada del cliente y los documentos asignados a ella. Se valida en cada petición."""
    usuario = request.user
    usuario.refresh_from_db()
    if usuario.version != request.auth.get("version"):
        raise NotFound()
    cuenta = cuenta_habilitada(usuario)
    if not cuenta:
        raise NotFound()
    return cuenta, documentos_qs().filter(asignaciondocumento__cuenta=cuenta)


def biblioteca(request):
    cuenta, docs = asignados(request)
    avance = {a.documento_id: a for a in AsignacionDocumento.objects.filter(cuenta=cuenta)}
    conteo = contar_anotaciones(Destacado.objects.filter(cuenta=cuenta))
    salida = []
    for d in docs.order_by("titulo"):
        a = avance[d.pk]
        salida.append({**DocumentoSalida(d).data, "asignado_en": a.creado_en, "abierto_en": a.abierto_en,
                       "ultima_pagina": min(a.ultima_pagina, d.paginas), "terminado_en": a.terminado_en,
                       "anotaciones": conteo.get(d.pk, 0)})
    return Response(salida)


def version_pedida(request, doc):
    valor = request.query_params.get("version")
    if valor in (None, ""):
        return doc.version
    if not valor.isdecimal():
        raise ValidationError("Versión inválida.")
    return int(valor)


def ficha(request, pk):
    """Un documento asignado, para abrirlo en el visor sin pedir la biblioteca completa."""
    cuenta, docs = asignados(request)
    doc = get_object_or_404(docs, pk=pk)
    return Response({**sin_portada(doc), "asignado_en": AsignacionDocumento.objects.get(cuenta=cuenta, documento=doc).creado_en})


def estado(request, pk):
    """Lo mínimo para que un visor abierto compruebe que el documento sigue asignado y en qué versión está."""
    _, docs = asignados(request)
    return Response({"version": get_object_or_404(docs.prefetch_related(None).values_list("version", flat=True), pk=pk)})


def version_asignada(request, pk):
    cuenta, docs = asignados(request)
    doc = get_object_or_404(docs, pk=pk)
    return cuenta, doc, get_object_or_404(DocumentoVersion, documento=doc, numero=version_pedida(request, doc))


@transaction.atomic
def registrar_apertura(request, cuenta, doc, numero):
    AsignacionDocumento.objects.filter(cuenta=cuenta, documento=doc).update(abierto_en=timezone.now())
    registrar_dia(cuenta)
    registrar(request.user, "documento.abrir", documento=doc.pk, version=numero)


def contenido(request, pk):
    cuenta, doc, version = version_asignada(request, pk)
    # El visor pide el PDF por partes: la apertura se anota una vez, con la primera.
    rango = rango_pedido(request)
    if rango is None or rango[0] == 0:
        registrar_apertura(request, cuenta, doc, version.numero)
    return servir_pdf(request, version)


def medidas(request, pk):
    return Response({"proporciones": proporciones(version_asignada(request, pk)[2])})


# Al renovar el enlace durante una lectura no se anota otra apertura, salvo que la última sea antigua.
LECTURA_LARGA = timedelta(hours=12)


def enlace(request, pk):
    """Enlace temporal del PDF en R2. El permiso se comprueba aquí cada vez que se entrega uno."""
    cuenta, doc, version = version_asignada(request, pk)
    reciente = AsignacionDocumento.objects.filter(cuenta=cuenta, documento=doc,
                                                  abierto_en__gte=timezone.now() - LECTURA_LARGA).exists()
    if request.query_params.get("renovar") != "1" or not reciente:
        registrar_apertura(request, cuenta, doc, version.numero)
    return Response(enlace_firmado(version))


def crear_marca(cuenta, doc, datos):
    if datos["pagina"] > doc.paginas:
        raise ValidationError("Página fuera del documento.")
    return Destacado.objects.create(cuenta=cuenta, documento=doc, version_documento=doc.version, **datos)


def editable(marca, doc):
    if marca.version_documento != doc.version:
        raise ValidationError("Las anotaciones de versiones anteriores solo se pueden consultar.")


@transaction.atomic
def destacados(request, pk, marca=None):
    cuenta, docs = asignados(request)
    doc = get_object_or_404(docs, pk=pk)
    qs = Destacado.objects.filter(cuenta=cuenta, documento=doc)
    if request.method == "GET":
        if request.query_params.get("version"):
            qs = qs.filter(version_documento=version_pedida(request, doc))
        return Response(Marca(qs.order_by("pagina", "pk"), many=True).data)
    if request.method == "POST":
        if request.data.get("version_documento", doc.version) != doc.version:
            raise ValidationError("El documento cambió. Abre la nueva versión.")
        objeto = crear_marca(cuenta, doc, validar(Marca, request.data))
    else:
        objeto = get_object_or_404(qs, pk=marca)
        editable(objeto, doc)
        if request.method == "PATCH":
            if set(request.data) - {"color", "nota"}:
                raise ValidationError("Solo puedes editar el color.")
            for campo, valor in validar(Marca, request.data, partial=True).items():
                setattr(objeto, campo, valor)
            objeto.save()
    registrar(request.user, f"destacado.{request.method.lower()}", destacado=objeto.pk, documento=pk,
              tipo=objeto.tipo)
    if request.method == "DELETE":
        objeto.delete()
        return Response(status=204)
    return Response(Marca(objeto).data, status=201 if request.method == "POST" else 200)


@transaction.atomic
def lote(request, pk):
    """Guardado del editor: crea y elimina anotaciones de la versión vigente en una sola operación."""
    cuenta, docs = asignados(request)
    doc = get_object_or_404(docs, pk=pk)
    datos = validar(Lote, request.data)
    if datos["version_documento"] != doc.version:
        raise ValidationError("El documento cambió. Abre la nueva versión.")
    qs = Destacado.objects.filter(cuenta=cuenta, documento=doc)
    borrar = qs.filter(pk__in=datos["eliminar"])
    if borrar.count() != len(set(datos["eliminar"])):
        raise ValidationError("Una de las anotaciones a eliminar ya no existe.")
    if borrar.exclude(version_documento=doc.version).exists():
        raise ValidationError("Las anotaciones de versiones anteriores solo se pueden consultar.")
    # Borrador por partes: cuando la goma corta un resaltado, sus pedazos llegan en este mismo lote con
    # «hereda» = id del resaltado eliminado, y cada pedazo conserva el avance que la frase tenía en el Repaso.
    marcables = [Destacado.RESALTADO, Destacado.SUBRAYADO]
    avance = {r.destacado_id: r for r in Repaso.objects.filter(destacado__in=borrar, destacado__tipo__in=marcables)}
    borrar.delete()
    creadas = []
    for item in datos["crear"]:
        marca = crear_marca(cuenta, doc, validar(Marca, item))
        origen = avance.get(item.get("hereda")) if type(item.get("hereda")) is int else None
        if origen and marca.tipo in marcables:
            Repaso.objects.create(destacado=marca, intervalo=origen.intervalo, facilidad=origen.facilidad,
                                  repeticiones=origen.repeticiones, vence=origen.vence)
        creadas.append(marca)
    registrar_dia(cuenta)
    registrar(request.user, "anotaciones.guardar", documento=pk, version=doc.version,
              creadas=len(creadas), eliminadas=len(datos["eliminar"]))
    vigentes = qs.filter(version_documento=doc.version).order_by("pagina", "pk")
    return Response({"creadas": [m.pk for m in creadas], "anotaciones": Marca(vigentes, many=True).data})


@transaction.atomic
def lectura(request, pk):
    """El visor informa la página que el estudiante está leyendo. Al llegar a la última se marca terminado."""
    cuenta, docs = asignados(request)
    doc = get_object_or_404(docs, pk=pk)
    pagina = validar(Lectura, request.data)["pagina"]
    if pagina > doc.paginas:
        raise ValidationError("Página fuera del documento.")
    asignacion = AsignacionDocumento.objects.select_for_update().get(cuenta=cuenta, documento=doc)
    asignacion.ultima_pagina = pagina
    primera_vez = pagina == doc.paginas and asignacion.terminado_en is None
    if primera_vez:
        asignacion.terminado_en = timezone.now()
        registrar(request.user, "documento.terminar", documento=pk)
    asignacion.save(update_fields=["ultima_pagina", "terminado_en", "actualizado_en"])
    registrar_dia(cuenta)
    return Response({"terminado": asignacion.terminado_en is not None, "primera_vez": primera_vez})

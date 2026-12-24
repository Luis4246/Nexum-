from django.db import transaction
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

# Preferencias de cada usuario, guardadas en su cuenta para que lo acompañen en cualquier dispositivo.
# El administrador solo tiene el tema; el estudiante además las de su biblioteca.
TEMAS = {"hora", "claro", "oscuro", "sistema"}
NUEVAS_POR_DIA = {5, 10, 15}
MAX_AVISOS_OCULTOS = 50


def _lista_de_ids(valor):
    return isinstance(valor, list) and len(valor) <= MAX_AVISOS_OCULTOS and all(type(x) is int and x > 0 for x in valor)


VALIDAS = {
    "tema": (False, lambda v: v in TEMAS),
    "animaciones": (True, lambda v: type(v) is bool),
    "bienvenida": (True, lambda v: type(v) is bool),
    "repaso_nuevas": (True, lambda v: type(v) is int and v in NUEVAS_POR_DIA),
    "avisos_ocultos": (True, _lista_de_ids),
}


def nuevas_por_dia(usuario, maximo):
    """Tarjetas nuevas por día que eligió el estudiante, sin pasar nunca del máximo del servidor."""
    valor = (usuario.preferencias or {}).get("repaso_nuevas")
    return min(valor, maximo) if type(valor) is int and valor in NUEVAS_POR_DIA else maximo


def preferencias(request):
    usuario = request.user
    if request.method == "GET":
        return Response(usuario.preferencias or {})
    cambios = request.data
    if not isinstance(cambios, dict) or not cambios:
        raise ValidationError("Envía las preferencias que quieres cambiar.")
    errores = {}
    for clave, valor in cambios.items():
        solo_estudiante, valida = VALIDAS.get(clave, (None, None))
        if valida is None or (solo_estudiante and usuario.es_admin):
            errores[clave] = "Preferencia desconocida."
        elif not valida(valor):
            errores[clave] = "Valor no válido."
    if errores:
        raise ValidationError(errores)
    with transaction.atomic():   # dos cambios simultáneos no se pisan
        usuario = type(usuario).objects.select_for_update().get(pk=usuario.pk)
        usuario.preferencias = {**(usuario.preferencias or {}), **cambios}
        usuario.save(update_fields=["preferencias"])
    return Response(usuario.preferencias)

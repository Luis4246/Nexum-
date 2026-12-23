from django.urls import path
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated

from . import auth, contenido, cuentas, estudio, preferencias
from .permissions import Administrador, Cliente


def ruta(url, methods, permiso, funcion):
    if permiso is AllowAny:
        funcion = authentication_classes([])(funcion)
    return path(url, api_view(methods)(permission_classes([permiso])(funcion)))


urlpatterns = [
    ruta("auth/login/", ["POST"], AllowAny, auth.login),
    ruta("auth/refrescar/", ["POST"], AllowAny, auth.refrescar),
    ruta("auth/salir/", ["POST"], IsAuthenticated, auth.salir),
    ruta("preferencias/", ["GET", "PATCH"], IsAuthenticated, preferencias.preferencias),
    ruta("cuentas/", ["GET", "POST"], Administrador, cuentas.cuentas),
    ruta("cuentas/<int:pk>/", ["PATCH"], Administrador, cuentas.cuenta),
    ruta("cuentas/<int:pk>/actividad/", ["GET"], Administrador, cuentas.actividad),
    ruta("cuentas/<int:pk>/<str:accion>/", ["POST"], Administrador, cuentas.operar_cuenta),
    ruta("rentas/", ["GET", "POST"], Administrador, cuentas.rentas),
    ruta("rentas/<int:pk>/<str:accion>/", ["POST"], Administrador, cuentas.operar_renta),
    ruta("parametros/", ["GET", "PUT"], Administrador, cuentas.parametros),
    ruta("auditoria/", ["GET"], Administrador, cuentas.auditoria),
    ruta("resumen/", ["GET"], Administrador, cuentas.resumen),
    ruta("avisos/", ["GET", "POST"], Administrador, estudio.avisos),
    ruta("avisos/<int:pk>/", ["PATCH", "DELETE"], Administrador, estudio.aviso),
    ruta("documentos/", ["GET", "POST"], Administrador, contenido.documentos),
    ruta("documentos/<int:pk>/", ["GET", "DELETE", "PUT", "PATCH"], Administrador, contenido.documento),
    ruta("documentos/<int:pk>/versiones/", ["GET"], Administrador, contenido.versiones),
    ruta("documentos/<int:pk>/contenido/", ["GET"], Administrador, contenido.vista_previa),
    ruta("documentos/<int:pk>/medidas/", ["GET"], Administrador, contenido.vista_previa_medidas),
    ruta("documentos/<int:pk>/enlace/", ["GET"], Administrador, contenido.vista_previa_enlace),
    ruta("documentos/<int:pk>/miniatura/", ["PUT"], Administrador, contenido.miniatura),
    ruta("documentos/<int:pk>/mapa/", ["GET"], Administrador, estudio.mapa),
    ruta("carpetas/", ["GET", "POST"], Administrador, contenido.carpetas),
    ruta("carpetas/<int:pk>/", ["PATCH", "DELETE"], Administrador, contenido.carpeta),
    ruta("asignaciones/", ["POST", "DELETE"], Administrador, contenido.asignaciones),
    ruta("biblioteca/", ["GET"], Cliente, contenido.biblioteca),
    ruta("biblioteca/resaltados/", ["GET"], Cliente, estudio.resaltados),
    ruta("biblioteca/repaso/", ["GET"], Cliente, estudio.repaso),
    ruta("biblioteca/repaso/<int:destacado>/", ["POST"], Cliente, estudio.calificar),
    ruta("biblioteca/progreso/", ["GET"], Cliente, estudio.progreso),
    ruta("biblioteca/icono/", ["PUT"], Cliente, estudio.icono),
    ruta("biblioteca/avisos/", ["GET"], Cliente, estudio.avisos_estudiante),
    ruta("biblioteca/<int:pk>/", ["GET"], Cliente, contenido.ficha),
    ruta("biblioteca/<int:pk>/estado/", ["GET"], Cliente, contenido.estado),
    ruta("biblioteca/<int:pk>/medidas/", ["GET"], Cliente, contenido.medidas),
    ruta("biblioteca/<int:pk>/enlace/", ["GET"], Cliente, contenido.enlace),
    ruta("biblioteca/<int:pk>/lectura/", ["PUT"], Cliente, contenido.lectura),
    ruta("biblioteca/<int:pk>/marcadores/", ["GET"], Cliente, estudio.marcadores),
    ruta("biblioteca/<int:pk>/marcadores/<int:pagina>/", ["PUT", "DELETE"], Cliente, estudio.marcadores),
    ruta("biblioteca/<int:pk>/contenido/", ["GET"], Cliente, contenido.contenido),
    ruta("biblioteca/<int:pk>/destacados/", ["GET", "POST"], Cliente, contenido.destacados),
    ruta("biblioteca/<int:pk>/destacados/lote/", ["POST"], Cliente, contenido.lote),
    ruta("biblioteca/<int:pk>/destacados/<int:marca>/", ["PATCH", "DELETE"], Cliente, contenido.destacados),
]


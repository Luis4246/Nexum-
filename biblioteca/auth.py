from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.response import Response
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .models import AccesoDispositivo, Parametros, Usuario
from .services import cuenta_de, cuenta_habilitada, huella, invalidar, mantenimiento, modo_de, registrar


class MantenimientoMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith("/api/"):
            if settings.MODO_MANTENIMIENTO:
                return JsonResponse({"detail": "Estamos haciendo una mejora en la plataforma. Vuelve a intentarlo en "
                                               "unos minutos."}, status=503, headers={"Retry-After": "300"})
            mantenimiento()
        return self.get_response(request)


def habilitado(usuario):
    return usuario.is_active and (usuario.es_admin or cuenta_habilitada(usuario) is not None)


MOTIVOS = {
    "pendiente": "Tu cuenta está pendiente de autorización.",
    "suspendida": "Tu cuenta está suspendida. Contacta a tu administrador.",
    "deshabilitada": "Tu cuenta está deshabilitada. Contacta a tu administrador.",
    "otro_dispositivo": "Esta cuenta está vinculada a otro dispositivo. Pide a tu administrador que la libere "
                        "para entrar desde aquí.",
}


def motivo(usuario):
    cuenta = None if usuario.es_admin else cuenta_de(usuario)
    estado = cuenta.estado if cuenta and usuario.is_active else "deshabilitada"
    return estado if estado in MOTIVOS else "deshabilitada"


class AutenticacionJWT(JWTAuthentication):
    def get_user(self, validated_token):
        usuario = super().get_user(validated_token)
        if validated_token.get("version") != usuario.version or not habilitado(usuario):
            raise AuthenticationFailed("La sesión ya no está vigente.")
        return usuario


def login(request):
    nombre, clave = request.data.get("username"), request.data.get("password")
    if not isinstance(nombre, str) or not isinstance(clave, str):
        raise ValidationError("Ingresa el usuario y la contraseña.")
    leido = Usuario.objects.filter(username=nombre).first() if "\x00" not in nombre else None
    if leido is None:
        return Response({"detail": "Credenciales incorrectas."}, status=401)
    if leido.bloqueo and leido.bloqueo > timezone.now():
        return Response({"detail": "Cuenta bloqueada temporalmente."}, status=429)
    # Revisar una contraseña es lento a propósito. Se hace antes de reservar nada en la base, para que el ingreso
    # de un estudiante no deje esperando a los demás.
    correcta = leido.check_password(clave)
    return ingresar(request, leido, clave, correcta)


@transaction.atomic
def ingresar(request, leido, clave, correcta):
    """Decide el ingreso con la fila del usuario reservada: dos ingresos simultáneos a la misma cuenta pasan de a uno.
    Sin la reserva, en PostgreSQL ambos leerían los mismos datos y fallarían el límite de intentos y «una sesión a la vez»."""
    usuario = Usuario.objects.select_for_update().filter(pk=leido.pk).first()
    ahora = timezone.now()
    if usuario is None:
        return Response({"detail": "Credenciales incorrectas."}, status=401)
    # Otro intento pudo bloquear la cuenta mientras se revisaba la contraseña.
    if usuario.bloqueo and usuario.bloqueo > ahora:
        return Response({"detail": "Cuenta bloqueada temporalmente."}, status=429)
    if usuario.password != leido.password:   # la contraseña cambió mientras se revisaba
        correcta = usuario.check_password(clave)
    if not correcta:
        usuario.fallos = 1 if usuario.bloqueo else usuario.fallos + 1
        usuario.bloqueo = ahora + timedelta(minutes=15) if usuario.fallos >= 5 else None
        usuario.save(update_fields=["fallos", "bloqueo"])
        registrar(usuario, "login.fallido")
        return Response({"detail": "Credenciales incorrectas."}, status=401)
    usuario.fallos = 0
    usuario.bloqueo = None
    usuario.save(update_fields=["fallos", "bloqueo"])
    if not habilitado(usuario):
        causa = motivo(usuario)
        registrar(usuario, "login.denegado", motivo=causa)
        return Response({"detail": MOTIVOS[causa], "motivo": causa}, status=403)
    if not usuario.es_admin:
        rechazo = controlar_dispositivo(usuario, request.data, ahora)
        if rechazo:
            return rechazo
    # El último acceso se anota solo cuando el ingreso ya fue aprobado.
    usuario.last_login = ahora
    usuario.save(update_fields=["last_login"])
    refresh = RefreshToken.for_user(usuario)
    refresh["version"] = usuario.version
    registrar(usuario, "login")
    cuenta = getattr(usuario, "cuenta", None)
    return Response({"access": str(refresh.access_token), "refresh": str(refresh),
                     "usuario": usuario.username, "admin": usuario.es_admin, "icono": cuenta.icono if cuenta else "",
                     "preferencias": usuario.preferencias or {}})


def controlar_dispositivo(usuario, datos, ahora):
    """Aplica el modo de acceso de la cuenta. Devuelve una respuesta de rechazo o None si puede entrar.

    - dispositivo: la cuenta queda vinculada al primer navegador; otro navegador es rechazado.
    - sesion: se puede entrar desde cualquier lado, pero se cierran las sesiones anteriores.
    - libre: sin restricción; solo se anota el navegador.
    """
    cuenta = cuenta_de(usuario)
    marca = huella(datos.get("dispositivo"))
    nombre = str(datos.get("dispositivo_nombre") or "")[:120]
    modo = modo_de(cuenta)
    if modo == Parametros.DISPOSITIVO:
        if not marca:
            return Response({"detail": "No se pudo identificar este navegador. Recarga la página e inténtalo de nuevo."},
                            status=400)
        if cuenta.dispositivo and cuenta.dispositivo != marca:
            registrar(usuario, "login.rechazado", motivo="otro_dispositivo", dispositivo=nombre)
            return Response({"detail": MOTIVOS["otro_dispositivo"], "motivo": "otro_dispositivo"}, status=403)
        if not cuenta.dispositivo:
            cuenta.dispositivo, cuenta.dispositivo_nombre, cuenta.dispositivo_en = marca, nombre, ahora
            cuenta.save(update_fields=["dispositivo", "dispositivo_nombre", "dispositivo_en"])
            registrar(usuario, "cuenta.vincular", cuenta=cuenta.pk, dispositivo=nombre)
    elif modo == Parametros.SESION:
        invalidar(usuario)
    if marca:
        acceso, creado = AccesoDispositivo.objects.get_or_create(
            cuenta=cuenta, huella=marca, defaults={"nombre": nombre, "ultimo_acceso": ahora})
        if not creado:
            acceso.ultimo_acceso, acceso.nombre = ahora, nombre or acceso.nombre
            acceso.save(update_fields=["ultimo_acceso", "nombre"])
    return None


def token_refresco(request):
    try:
        return RefreshToken(request.data.get("refresh") or "inválido")
    except (TokenError, TypeError):
        raise AuthenticationFailed("Token de refresco inválido.")


@transaction.atomic
def refrescar(request):
    token = token_refresco(request)
    usuario = Usuario.objects.filter(pk=token["user_id"]).first()
    if not usuario or token.get("version") != usuario.version or not habilitado(usuario):
        raise AuthenticationFailed("Sesión vencida.")
    return Response({"access": str(token.access_token)})


@transaction.atomic
def salir(request):
    token = token_refresco(request)
    if str(token["user_id"]) != str(request.user.pk):
        raise AuthenticationFailed("Token de otra cuenta.")
    token.blacklist()
    registrar(request.user, "logout")
    return Response(status=204)


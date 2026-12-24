import contextlib
import io
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
from uuid import uuid4
from datetime import timedelta
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import CommandError, call_command
from django.core.signals import request_finished
from django.db import close_old_connections, connection, connections
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from pypdf import PdfWriter
from rest_framework.test import APIClient, APITestCase

from biblioteca.archivos import ya_ordenado
from biblioteca.models import (Repaso, AccesoDispositivo, Arrendatario, Cuenta, Destacado, DiaEstudio, Documento,
                               DocumentoVersion, EventoAuditoria, Parametros, Renta, Usuario)


def pdf_bytes(paginas=1):
    pdf = PdfWriter()
    for _ in range(paginas):
        pdf.add_blank_page(200, 300)
    stream = io.BytesIO()
    pdf.write(stream)
    return stream.getvalue()


def cerrar(respuesta):
    """Cierra un PDF entregado por la API sin cerrar la conexión de la prueba.

    Al cerrar una respuesta, Django también cierra las conexiones a la base que ya no sirven. Dentro de una prueba eso
    corta la conexión compartida: en SQLite en memoria no se nota, en PostgreSQL falla todo lo que sigue."""
    request_finished.disconnect(close_old_connections)
    try:
        respuesta.close()
    finally:
        request_finished.connect(close_old_connections)


class FlujoLocal(APITestCase):
    def setUp(self):
        carpeta = Path(__file__).resolve().parent / ("prueba-" + uuid4().hex)
        carpeta.mkdir()
        self.addCleanup(shutil.rmtree, carpeta)
        config = override_settings(MEDIA_ROOT=carpeta, PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
        config.enable()
        self.addCleanup(config.disable)
        self.root = carpeta
        self.hoy = timezone.localdate()
        self.admin = Usuario.objects.create_user("admin", password="Admin-8-muestra", es_admin=True)
        self.login(self.client, self.admin.username, "Admin-8-muestra")
        self.cuenta = self.post(self.client, "cuentas/", {"codigo":"lector"})[0]
        self.lector = APIClient()

    def post(self, client, ruta, datos, status=201):
        respuesta = client.post("/api/" + ruta, datos, format="json")
        self.assertEqual(respuesta.status_code, status, getattr(respuesta, "data", respuesta))
        return respuesta.data

    def login(self, client, codigo, clave, **extra):
        tokens = self.post(client, "auth/login/", {"username":codigo,"password":clave, **extra}, 200)
        client.credentials(HTTP_AUTHORIZATION="Bearer " + tokens["access"])
        return tokens

    def habilitar(self):
        """Reemplaza al antiguo «rentar»: el administrador autoriza la cuenta y el cliente inicia sesión."""
        self.post(self.client, f"cuentas/{self.cuenta['id']}/autorizar/", {}, 200)
        return self.login(self.lector, self.cuenta["codigo"], self.cuenta["clave"])

    def subir(self, carpeta=None, asignar=True):
        datos = {"archivos":SimpleUploadedFile("guia.pdf", pdf_bytes(2)), "titulo":"Guía"}
        if carpeta:
            datos["carpeta"] = carpeta
        respuesta = self.client.post("/api/documentos/", datos, format="multipart")
        self.assertEqual(respuesta.status_code, 201, respuesta.data)
        doc = respuesta.data[0]
        if asignar:
            self.post(self.client, "asignaciones/", {"cuentas":[self.cuenta["id"]],"documentos":[doc["id"]]}, 204)
        return doc

    def marcar(self, doc, **extra):
        self.url = f"biblioteca/{doc['id']}/destacados/"
        datos = {"pagina":1,"texto":"selección","color":"#ffd666","rectangulos":[[0.1,0.1,0.3,0.1]], **extra}
        return self.post(self.lector, self.url, datos)

    def test_ciclo_completo_de_acceso(self):
        tokens = self.habilitar()
        doc = self.subir()
        self.assertEqual(self.lector.get("/api/cuentas/").status_code, 403)
        respuesta = self.lector.get(f"/api/biblioteca/{doc['id']}/contenido/")
        self.assertEqual(respuesta.status_code, 200)
        self.assertTrue(b"".join(respuesta.streaming_content).startswith(b"%PDF"))
        self.assertTrue(EventoAuditoria.objects.filter(accion="documento.abrir").exists())
        self.assertNotIn("archivo", doc)
        marca = self.marcar(doc)
        pk = self.cuenta["id"]
        # Suspender corta el acceso y las sesiones, pero no borra nada.
        self.post(self.client, f"cuentas/{pk}/suspender/", {}, 200)
        self.assertEqual(self.lector.get("/api/"+self.url).status_code, 401)
        self.post(APIClient(), "auth/refrescar/", {"refresh":tokens["refresh"]}, 403)
        self.assertTrue(Destacado.objects.filter(pk=marca["id"]).exists())
        self.post(self.client, f"cuentas/{pk}/reactivar/", {}, 200)
        self.login(self.lector, self.cuenta["codigo"], self.cuenta["clave"])
        self.assertEqual(self.lector.get("/api/"+self.url).data[0]["id"], marca["id"])
        # Deshabilitar también conserva todo, y se puede volver a habilitar.
        self.post(self.client, f"cuentas/{pk}/deshabilitar/", {}, 200)
        self.assertEqual(self.lector.get("/api/"+self.url).status_code, 401)
        self.post(self.client, f"cuentas/{pk}/habilitar/", {}, 200)
        self.login(self.lector, self.cuenta["codigo"], self.cuenta["clave"])
        self.assertEqual(len(self.lector.get("/api/"+self.url).data), 1)
        # El mantenimiento ya no borra anotaciones aunque la retención sea cero.
        Parametros.objects.update(retencion=0)
        self.client.get("/api/auditoria/")
        self.assertTrue(Destacado.objects.filter(pk=marca["id"]).exists())

    def test_estados_motivos_y_sin_vencimiento(self):
        pk = self.cuenta["id"]
        credenciales = {"username":self.cuenta["codigo"], "password":self.cuenta["clave"]}
        self.assertEqual(self.cuenta["estado"], "pendiente")
        denegado = self.post(self.lector, "auth/login/", credenciales, 403)
        self.assertEqual(denegado["motivo"], "pendiente")
        self.assertEqual(denegado["detail"], "Tu cuenta está pendiente de autorización.")
        self.post(self.client, f"cuentas/{pk}/autorizar/", {}, 200)
        self.post(self.client, f"cuentas/{pk}/autorizar/", {}, 400)
        self.assertIsNotNone(Cuenta.objects.get(pk=pk).autorizada_en)
        self.login(self.lector, **{"codigo":credenciales["username"], "clave":credenciales["password"]})
        # Una renta antigua y vencida ya no afecta el acceso.
        persona = Arrendatario.objects.create(nombre="Ana", contacto="ana@correo.cl")
        Renta.objects.create(cuenta_id=pk, codigo="lector", arrendatario=persona,
                             inicio=self.hoy-timedelta(days=10), fin=self.hoy-timedelta(days=1))
        self.assertEqual(self.lector.get("/api/biblioteca/").status_code, 200)
        self.post(self.client, f"cuentas/{pk}/suspender/", {}, 200)
        self.assertEqual(self.post(APIClient(), "auth/login/", credenciales, 403)["motivo"], "suspendida")
        self.post(self.client, f"cuentas/{pk}/deshabilitar/", {}, 200)
        self.assertEqual(self.post(APIClient(), "auth/login/", credenciales, 403)["motivo"], "deshabilitada")
        self.assertTrue(Cuenta.objects.get(pk=pk).suspendida)
        self.assertEqual(self.client.get("/api/cuentas/?estado=deshabilitada").data[0]["id"], pk)
        self.post(self.client, f"cuentas/{pk}/eliminar/", {}, 200)
        self.assertFalse(Cuenta.objects.exists())
        self.assertEqual(Renta.objects.get().codigo, "lector")

    def test_validacion_asignacion_y_borrado(self):
        self.habilitar()
        doc = self.subir()
        self.marcar(doc)
        archivo = Documento.objects.get().archivo.path
        self.assertNotIn("guia", archivo)
        res = self.client.post("/api/documentos/",{"archivos":SimpleUploadedFile("falso.pdf",b"%PDF-falso")},format="multipart")
        self.assertEqual(res.status_code, 400)
        data = {"cuentas":[self.cuenta["id"]], "documentos":[doc["id"]]}
        self.assertEqual(self.client.delete("/api/asignaciones/",data,format="json").status_code,204)
        self.assertEqual(self.lector.get("/api/"+self.url).status_code,404)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.delete(f"/api/documentos/{doc['id']}/").status_code,204)
        self.assertFalse(Path(archivo).exists())
        self.assertFalse(Destacado.objects.exists())
        self.assertFalse(DocumentoVersion.objects.exists())

    def test_bloqueo_logout_y_lote_atomico(self):
        lector = APIClient()
        for _ in range(5):
            self.post(lector,"auth/login/",{"username":"lector","password":"incorrecta"},401)
        self.post(lector,"auth/login/",{"username":"lector","password":"incorrecta"},429)
        tokens = self.login(self.client, "admin", "Admin-8-muestra")
        self.post(self.client,"auth/salir/",{"refresh":tokens["refresh"]},204)
        self.post(lector,"auth/refrescar/",{"refresh":tokens["refresh"]},403)
        self.post(self.client,"cuentas/",{"codigo":"serie002"})
        self.post(self.client,"cuentas/",{"codigo":"serie","cantidad":2},400)
        self.assertFalse(Usuario.objects.filter(username="serie001").exists())

    def test_reemplazo_conserva_version_anterior_y_sus_anotaciones(self):
        self.habilitar()
        doc = self.subir()
        marca = self.marcar(doc)
        anterior = Path(Documento.objects.get().archivo.path)
        archivo = SimpleUploadedFile("segunda.pdf", pdf_bytes(3))
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.put(f"/api/documentos/{doc['id']}/", {"archivos":archivo}, format="multipart")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data[0]["version"], 2)
        self.assertEqual([v["numero"] for v in res.data[0]["versiones"]], [2, 1])
        self.assertTrue(anterior.exists())
        self.assertEqual(len(self.client.get(f"/api/documentos/{doc['id']}/versiones/").data), 2)
        # La versión vigente empieza sin anotaciones; la anterior conserva las suyas.
        self.assertEqual(self.lector.get("/api/"+self.url+"?version=2").data, [])
        anteriores = self.lector.get("/api/"+self.url+"?version=1").data
        self.assertEqual([m["id"] for m in anteriores], [marca["id"]])
        # El cliente puede abrir la versión anterior, pero sus anotaciones son de solo consulta.
        contenido = self.lector.get(f"/api/biblioteca/{doc['id']}/contenido/?version=1")
        try:
            self.assertEqual(contenido.status_code, 200)
        finally:
            cerrar(contenido)
        self.assertEqual(self.lector.get(f"/api/biblioteca/{doc['id']}/contenido/?version=9").status_code, 404)
        url = "/api/" + self.url + str(marca["id"]) + "/"
        self.assertEqual(self.lector.patch(url, {"color":"#123456"}, format="json").status_code, 400)
        self.assertEqual(self.lector.delete(url).status_code, 400)
        self.post(self.lector, self.url, {"pagina":1,"texto":"x","color":"#ffd666","rectangulos":[[0.1,0.1,0.3,0.1]],
                                          "version_documento":1}, 400)
        nueva = self.marcar(doc, pagina=3)
        self.assertEqual(nueva["version_documento"], 2)
        self.assertEqual(self.lector.delete("/api/"+self.url+str(nueva["id"])+"/").status_code, 204)
        archivos = [Path(v.archivo.path) for v in DocumentoVersion.objects.all()]
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.delete(f"/api/documentos/{doc['id']}/").status_code, 204)
        self.assertFalse(any(a.exists() for a in archivos))

    def test_clave_cierra_sesiones_y_liberar_ya_no_aplica(self):
        tokens = self.habilitar()
        pk = self.cuenta["id"]
        clave = self.post(self.client, f"cuentas/{pk}/clave/", {}, 200)["clave"]
        self.assertEqual(self.lector.get("/api/biblioteca/").status_code, 401)
        self.post(APIClient(), "auth/refrescar/", {"refresh":tokens["refresh"]}, 403)
        self.login(self.lector, self.cuenta["codigo"], clave)
        self.post(self.client, f"cuentas/{pk}/clave/", {"clave":"Otra-clave-segura-9"}, 200)
        self.login(APIClient(), self.cuenta["codigo"], "Otra-clave-segura-9")
        self.post(self.client, f"cuentas/{pk}/liberar/", {}, 410)
        self.assertEqual(self.client.get("/api/cuentas/").data[0]["estado"], "habilitada")

    def test_rentas_solo_como_historial(self):
        datos = {"cuenta":self.cuenta["id"], "nombre":"Ana", "contacto":"correo",
                 "inicio":self.hoy+timedelta(days=1), "fin":self.hoy+timedelta(days=3)}
        self.post(self.client, "rentas/", datos, 410)
        persona = Arrendatario.objects.create(nombre="Ana", contacto="correo")
        renta = Renta.objects.create(cuenta_id=self.cuenta["id"], codigo="lector", arrendatario=persona,
                                     inicio=self.hoy, fin=self.hoy+timedelta(days=3))
        self.assertEqual(self.client.get("/api/rentas/").data[0]["id"], renta.pk)
        self.post(self.client, f"rentas/{renta.pk}/renovar/", {"fin":self.hoy+timedelta(days=9)}, 410)
        # Tener una renta ya no da acceso: la cuenta sigue pendiente.
        self.post(self.lector, "auth/login/", {"username":"lector", "password":self.cuenta["clave"]}, 403)

    def test_unico_administrador(self):
        from django.core.management import call_command, CommandError
        from django.db import IntegrityError, transaction

        with self.assertRaises(CommandError):
            call_command("crear_admin", "segundo")
        with self.assertRaises(IntegrityError), transaction.atomic():
            Usuario.objects.create_user(username="segundo", es_admin=True)

    def test_usuarios_automaticos_individuales_y_en_lote(self):
        # Las cuentas automáticas se llaman estudianteNNN y la serie se salta los códigos ya usados.
        self.post(self.client, "cuentas/", {"codigo":"estudiante001"})
        unica = self.post(self.client, "cuentas/", {})[0]
        self.assertEqual(unica["codigo"], "estudiante002")
        self.post(self.client, f"cuentas/{unica['id']}/eliminar/", {}, 200)
        lote = self.post(self.client, "cuentas/", {"cantidad":2})
        self.assertEqual([c["codigo"] for c in lote], ["estudiante003", "estudiante004"])

    # ---------- Funcionalidades nuevas ----------

    def test_crear_cuenta_con_datos_y_editarla(self):
        nueva = self.post(self.client, "cuentas/", {"codigo":"maria@empresa.cl", "clave":"Clave-de-Maria-7",
                                                   "nombre":"María González", "correo":"maria@empresa.cl",
                                                   "estado":"habilitada"})[0]
        self.assertEqual((nueva["estado"], nueva["nombre"]), ("habilitada", "María González"))
        self.login(APIClient(), "maria@empresa.cl", "Clave-de-Maria-7")
        self.post(self.client, "cuentas/", {"codigo":"maria@empresa.cl"}, 400)
        self.post(self.client, "cuentas/", {"codigo":"x@y.cl", "estado":"suspendida"}, 400)
        res = self.client.patch(f"/api/cuentas/{nueva['id']}/", {"nombre":"María G.", "codigo":"maria.g@empresa.cl"},
                                format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["codigo"], "maria.g@empresa.cl")
        self.login(APIClient(), "maria.g@empresa.cl", "Clave-de-Maria-7")
        res = self.client.patch(f"/api/cuentas/{nueva['id']}/", {"codigo":"lector"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.lector.patch(f"/api/cuentas/{nueva['id']}/", {"nombre":"x"}, format="json").status_code, 401)

    def test_carpetas_del_administrador_y_vista_del_cliente(self):
        self.habilitar()
        informes = self.post(self.client, "carpetas/", {"nombre":"Informes"})
        self.post(self.client, "carpetas/", {"nombre":"informes"}, 400)
        contratos = self.post(self.client, "carpetas/", {"nombre":"Contratos"})
        doc = self.subir(carpeta=informes["id"])
        self.assertEqual(doc["carpeta"]["nombre"], "Informes")
        res = self.client.patch(f"/api/documentos/{doc['id']}/", {"carpeta":contratos["id"], "titulo":"Contrato marco"},
                                format="json")
        self.assertEqual((res.data["carpeta"]["id"], res.data["titulo"]), (contratos["id"], "Contrato marco"))
        propia = self.lector.get("/api/biblioteca/").data[0]
        self.assertEqual(propia["carpeta"]["nombre"], "Contratos")
        self.assertIsNotNone(propia["asignado_en"])
        self.assertIsNotNone(propia["tamano"])
        self.assertEqual(self.client.patch(f"/api/carpetas/{contratos['id']}/", {"nombre":"Acuerdos"}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/carpetas/{contratos['id']}/").status_code, 204)
        self.assertIsNone(Documento.objects.get().carpeta)
        self.assertEqual(self.lector.get("/api/carpetas/").status_code, 403)

    def test_cinco_tipos_de_anotacion_y_guardado_en_lote(self):
        self.habilitar()
        doc = self.subir()
        self.marcar(doc)
        self.marcar(doc, tipo="subrayado")
        trazo = {"puntos":[[0.1,0.1],[0.2,0.25],[0.3,0.2]], "grosor":0.004}
        self.marcar(doc, tipo="dibujo", texto="", rectangulos=[], trazos=[trazo])
        self.marcar(doc, tipo="lapiz", texto="", rectangulos=[], trazos=[trazo], color="#111c30")
        texto = self.marcar(doc, tipo="texto", texto="", rectangulos=[[0.5,0.5,0.2,0.05]], contenido="Revisar")
        self.assertEqual(texto["contenido"], "Revisar")
        self.assertEqual(sorted(m["tipo"] for m in self.lector.get("/api/"+self.url).data),
                         ["dibujo", "lapiz", "resaltado", "subrayado", "texto"])
        self.post(self.lector, self.url, {"pagina":1,"tipo":"subrayado","color":"#ffd666","rectangulos":[]}, 400)
        self.post(self.lector, self.url, {"pagina":1,"tipo":"dibujo","color":"#ffd666","trazos":[]}, 400)
        self.post(self.lector, self.url, {"pagina":1,"tipo":"texto","color":"#ffd666","rectangulos":[[0.1,0.1,0.1,0.1]]}, 400)
        self.post(self.lector, self.url, {"pagina":1,"tipo":"dibujo","color":"#ffd666",
                                          "trazos":[{"puntos":[[1.5,0.1]],"grosor":0.004}]}, 400)
        self.post(self.lector, self.url, {"pagina":1,"tipo":"comentario","color":"#ffd666","texto":"x",
                                          "rectangulos":[[0.1,0.1,0.1,0.1]]}, 400)
        lote = self.url + "lote/"
        ids = [m["id"] for m in self.lector.get("/api/"+self.url).data]
        nuevo = {"pagina":2, "tipo":"lapiz", "color":"#4d8ff7", "trazos":[trazo]}
        res = self.post(self.lector, lote, {"version_documento":1, "crear":[nuevo], "eliminar":ids[:2]}, 200)
        self.assertEqual(len(res["creadas"]), 1)
        self.assertEqual(len(res["anotaciones"]), 4)
        # Si un elemento es inválido, no se aplica nada del lote.
        self.post(self.lector, lote, {"version_documento":1, "crear":[nuevo, {**nuevo, "pagina":99}],
                                      "eliminar":[ids[2]]}, 400)
        self.assertEqual(len(self.lector.get("/api/"+self.url).data), 4)
        self.post(self.lector, lote, {"version_documento":2, "crear":[nuevo]}, 400)

    def test_un_cliente_no_accede_a_lo_ajeno(self):
        self.habilitar()
        doc = self.subir()
        marca = self.marcar(doc)
        otra = self.post(self.client, "cuentas/", {"codigo":"otra", "estado":"habilitada"})[0]
        ajeno = APIClient()
        self.login(ajeno, "otra", otra["clave"])
        self.assertEqual(ajeno.get("/api/biblioteca/").data, [])
        self.assertEqual(ajeno.get(f"/api/biblioteca/{doc['id']}/contenido/").status_code, 404)
        self.assertEqual(ajeno.get(f"/api/biblioteca/{doc['id']}/destacados/").status_code, 404)
        self.post(self.client, "asignaciones/", {"cuentas":[otra["id"]], "documentos":[doc["id"]]}, 204)
        self.assertEqual(ajeno.get(f"/api/biblioteca/{doc['id']}/destacados/").data, [])
        self.assertEqual(ajeno.delete(f"/api/biblioteca/{doc['id']}/destacados/{marca['id']}/").status_code, 404)
        for ruta in ("cuentas/", "documentos/", "carpetas/", "rentas/", "auditoria/"):
            self.assertEqual(ajeno.get("/api/" + ruta).status_code, 403, ruta)


    # ---------- Etapa 3: acceso por dispositivo, estudio y herramientas del autor ----------

    def pedir(self, client, metodo, ruta, datos=None, status=200):
        respuesta = getattr(client, metodo)("/api/" + ruta, datos, format="json")
        try:
            self.assertEqual(respuesta.status_code, status, getattr(respuesta, "data", respuesta))
            return getattr(respuesta, "data", None)
        finally:
            cerrar(respuesta)  # en Windows un PDF abierto no se puede borrar al terminar la prueba

    def entrar(self, client, dispositivo, status=200):
        datos = {"username":self.cuenta["codigo"], "password":self.cuenta["clave"], "dispositivo_nombre":"Prueba"}
        if dispositivo:
            datos["dispositivo"] = dispositivo
        respuesta = client.post("/api/auth/login/", datos, format="json")
        self.assertEqual(respuesta.status_code, status, respuesta.data)
        if status == 200:
            client.credentials(HTTP_AUTHORIZATION="Bearer " + respuesta.data["access"])
        return respuesta.data

    def ficha(self):
        return next(c for c in self.pedir(self.client, "get", "cuentas/") if c["id"] == self.cuenta["id"])

    def test_modos_de_acceso_y_ultimo_acceso(self):
        self.post(self.client, f"cuentas/{self.cuenta['id']}/autorizar/", {}, 200)
        self.assertEqual(self.pedir(self.client, "get", "parametros/")["modo_acceso"], "sesion")
        # «Una sesión a la vez»: entrar desde otro navegador cierra la sesión anterior, sin bloquear.
        primero, segundo = APIClient(), APIClient()
        self.entrar(primero, "navegador-aaaa")
        self.entrar(segundo, "navegador-bbbb")
        self.pedir(primero, "get", "biblioteca/", status=401)
        self.pedir(segundo, "get", "biblioteca/")
        # «Un dispositivo»: queda vinculado el primero; otro navegador es rechazado y no cuenta como acceso.
        self.pedir(self.client, "put", "parametros/", {"max_mb":20, "retencion":30, "modo_acceso":"dispositivo"})
        self.entrar(primero, "navegador-aaaa")
        self.assertTrue(self.ficha()["vinculada"])
        acceso = Usuario.objects.get(username=self.cuenta["codigo"]).last_login
        rechazo = self.entrar(segundo, "navegador-bbbb", status=403)
        self.assertEqual(rechazo["motivo"], "otro_dispositivo")
        self.assertEqual(Usuario.objects.get(username=self.cuenta["codigo"]).last_login, acceso)
        self.assertTrue(EventoAuditoria.objects.filter(accion="login.rechazado").exists())
        self.entrar(segundo, None, status=400)
        # Liberar el dispositivo cierra sus sesiones y permite vincular otro.
        self.pedir(self.client, "post", f"cuentas/{self.cuenta['id']}/desvincular/")
        self.pedir(primero, "get", "biblioteca/", status=401)
        self.entrar(segundo, "navegador-bbbb")
        self.assertEqual(Cuenta.objects.get(pk=self.cuenta["id"]).dispositivo != "", True)
        # Modo propio de la cuenta: «libre» deja varias sesiones abiertas aunque el general sea «dispositivo».
        self.pedir(self.client, "patch", f"cuentas/{self.cuenta['id']}/", {"modo_acceso":"libre"})
        tercero = APIClient()
        self.entrar(tercero, "navegador-cccc")
        self.pedir(segundo, "get", "biblioteca/")
        self.pedir(tercero, "get", "biblioteca/")
        self.pedir(self.client, "patch", f"cuentas/{self.cuenta['id']}/", {"modo_acceso":"otro"}, status=400)
        # El huella guardada nunca es el identificador original.
        self.assertFalse(AccesoDispositivo.objects.filter(huella__contains="navegador").exists())

    def test_senal_de_dispositivos(self):
        self.post(self.client, f"cuentas/{self.cuenta['id']}/autorizar/", {}, 200)
        for i in range(3):
            self.entrar(APIClient(), f"navegador-{i:04}")
        ficha = self.ficha()
        self.assertEqual((ficha["dispositivos_30d"], ficha["alerta_dispositivos"]), (3, True))
        self.assertEqual(self.pedir(self.client, "get", "resumen/")["alertas_dispositivos"], 1)
        # Un navegador usado hace más de 30 días ya no cuenta.
        AccesoDispositivo.objects.filter(huella=AccesoDispositivo.objects.first().huella).update(
            ultimo_acceso=timezone.now() - timedelta(days=40))
        ficha = self.ficha()
        self.assertEqual((ficha["dispositivos_30d"], ficha["alerta_dispositivos"]), (2, False))

    def test_marcadores_por_version(self):
        self.habilitar()
        doc = self.subir()
        base = f"biblioteca/{doc['id']}/marcadores/"
        self.pedir(self.lector, "put", base + "1/", {"tipo":"repasar"})
        self.pedir(self.lector, "put", base + "1/", {"tipo":"otro"}, status=400)
        self.pedir(self.lector, "put", base + "3/", {"tipo":"importante"}, status=400)
        self.assertEqual(self.pedir(self.lector, "get", base), [{"pagina":1, "tipo":"repasar", "version_documento":1}])
        # Con una versión nueva, el marcador queda en la versión 1 y la nueva empieza sin marcadores.
        respuesta = self.client.put(f"/api/documentos/{doc['id']}/", {"archivos":SimpleUploadedFile("v2.pdf", pdf_bytes(2))},
                                    format="multipart")
        self.assertEqual(respuesta.status_code, 200, respuesta.data)
        self.assertEqual(self.pedir(self.lector, "get", base), [])
        self.assertEqual(self.pedir(self.lector, "get", base + "?version=1")[0]["version_documento"], 1)
        self.pedir(self.lector, "put", base + "1/", {"tipo":"pregunta", "version_documento":1}, status=400)
        self.pedir(self.lector, "put", base + "2/", {"tipo":"pregunta"})
        self.pedir(self.lector, "delete", base + "2/", status=204)
        self.assertEqual(len(self.pedir(self.lector, "get", base + "?version=1")), 1)
        # El mapa del autor cuenta solo los marcadores de la versión vigente.
        self.pedir(self.lector, "put", base + "2/", {"tipo":"importante"})
        mapa = self.pedir(self.client, "get", f"documentos/{doc['id']}/mapa/")
        self.assertEqual([p["marcadores"] for p in mapa["paginas"]], [0, 1])

    def test_lectura_progreso_y_racha(self):
        self.habilitar()
        doc = self.subir()
        self.pedir(self.lector, "get", f"biblioteca/{doc['id']}/contenido/")
        fila = self.pedir(self.lector, "get", "biblioteca/")[0]
        self.assertIsNotNone(fila["abierto_en"])
        url = f"biblioteca/{doc['id']}/lectura/"
        self.assertEqual(self.pedir(self.lector, "put", url, {"pagina":1}), {"terminado":False, "primera_vez":False})
        self.assertEqual(self.pedir(self.lector, "put", url, {"pagina":2}), {"terminado":True, "primera_vez":True})
        self.assertEqual(self.pedir(self.lector, "put", url, {"pagina":2}), {"terminado":True, "primera_vez":False})
        self.pedir(self.lector, "put", url, {"pagina":3}, status=400)
        progreso = self.pedir(self.lector, "get", "biblioteca/progreso/")
        self.assertEqual((progreso["racha"], progreso["hoy"], progreso["terminados"]), (1, True, 1))
        cuenta = Cuenta.objects.get(pk=self.cuenta["id"])
        for dias in (1, 2):
            DiaEstudio.objects.create(cuenta=cuenta, fecha=self.hoy - timedelta(days=dias))
        self.assertEqual(self.pedir(self.lector, "get", "biblioteca/progreso/")["racha"], 3)
        # Si hoy aún no estudió, la racha se cuenta desde ayer.
        DiaEstudio.objects.filter(cuenta=cuenta, fecha=self.hoy).delete()
        progreso = self.pedir(self.lector, "get", "biblioteca/progreso/")
        self.assertEqual((progreso["racha"], progreso["hoy"]), (2, False))

    def test_repaso_espaciado(self):
        self.habilitar()
        doc = self.subir()
        tarjeta = self.marcar(doc, texto="La fotosíntesis ocurre en los cloroplastos")
        self.marcar(doc, texto="corto")
        url = "biblioteca/repaso/"
        datos = self.pedir(self.lector, "get", url)
        self.assertEqual((datos["total"], datos["pendientes"], [t["id"] for t in datos["tarjetas"]]), (1, 1, [tarjeta["id"]]))
        self.assertTrue(datos["tarjetas"][0]["nueva"])
        manana = self.hoy + timedelta(days=1)
        self.assertEqual(self.pedir(self.lector, "post", url + f"{tarjeta['id']}/", {"calificacion":2})["vence"], manana)
        datos = self.pedir(self.lector, "get", url)
        self.assertEqual((datos["pendientes"], datos["proxima"]), (0, manana))
        self.assertEqual(self.pedir(self.lector, "post", url + f"{tarjeta['id']}/", {"calificacion":2})["intervalo"], 3)
        self.assertEqual(self.pedir(self.lector, "post", url + f"{tarjeta['id']}/", {"calificacion":0})["intervalo"], 0)
        self.pedir(self.lector, "post", url + f"{tarjeta['id']}/", {"calificacion":4}, status=400)
        # Otro estudiante no puede calificar tarjetas ajenas.
        otra = self.post(self.client, "cuentas/", {"codigo":"otra", "estado":"habilitada"})[0]
        ajeno = APIClient()
        self.login(ajeno, otra["codigo"], otra["clave"])
        self.pedir(ajeno, "post", url + f"{tarjeta['id']}/", {"calificacion":2}, status=404)

    def test_preferencias_en_la_cuenta(self):
        tokens = self.habilitar()
        self.assertEqual(tokens["preferencias"], {})
        url = "preferencias/"
        self.assertEqual(self.pedir(self.lector, "get", url), {})
        self.pedir(self.lector, "patch", url, {"tema": "oscuro", "animaciones": False})
        self.pedir(self.lector, "patch", url, {"avisos_ocultos": [3, 5], "bienvenida": True})
        guardadas = {"tema": "oscuro", "animaciones": False, "avisos_ocultos": [3, 5], "bienvenida": True}
        self.assertEqual(self.pedir(self.lector, "get", url), guardadas)
        # Otro dispositivo: al iniciar sesión recibe las mismas preferencias.
        otro = APIClient()
        self.assertEqual(self.login(otro, self.cuenta["codigo"], self.cuenta["clave"])["preferencias"], guardadas)
        self.lector = otro  # la sesión anterior se cierra al entrar desde otro equipo
        for malo in ({"tema": "rosado"}, {"animaciones": "no"}, {"repaso_nuevas": 7}, {"repaso_nuevas": True},
                     {"avisos_ocultos": ["1"]}, {"avisos_ocultos": list(range(1, 52))}, {"color": "azul"}, {}):
            self.pedir(self.lector, "patch", url, malo, status=400)
        self.assertEqual(self.pedir(self.lector, "get", url), guardadas)
        # El administrador guarda su tema, pero no las preferencias del estudiante.
        self.pedir(self.client, "patch", url, {"tema": "claro"})
        self.pedir(self.client, "patch", url, {"animaciones": True}, status=400)
        self.assertEqual(self.pedir(self.client, "get", url), {"tema": "claro"})
        self.assertEqual(self.pedir(self.lector, "get", url)["tema"], "oscuro")
        APIClient().get("/api/" + url).status_code == 401 or self.fail("sin sesión debe pedir autenticación")
        # Repaso: el estudiante elige cuántas tarjetas nuevas ve por día (nunca más de 15).
        doc = self.subir()
        for i in range(6):
            self.marcar(doc, texto=f"Frase de estudio número {i} bastante larga")
        self.assertEqual(len(self.pedir(self.lector, "get", "biblioteca/repaso/")["tarjetas"]), 6)
        self.pedir(self.lector, "patch", url, {"repaso_nuevas": 5})
        datos = self.pedir(self.lector, "get", "biblioteca/repaso/")
        self.assertEqual((len(datos["tarjetas"]), datos["pendientes"]), (5, 6))

    def test_pedazos_de_un_resaltado_heredan_el_repaso(self):
        """Borrador por partes: los pedazos de un resaltado cortado conservan su avance en el Repaso."""
        self.habilitar()
        doc = self.subir()
        frase = self.marcar(doc, texto="Durante el tercer trimestre el proyecto avanzó")
        otra = self.marcar(doc, texto="Otra frase de estudio bastante larga")
        self.pedir(self.lector, "post", f"biblioteca/repaso/{frase['id']}/", {"calificacion": 3})
        self.pedir(self.lector, "post", f"biblioteca/repaso/{otra['id']}/", {"calificacion": 2})
        antes = Repaso.objects.get(destacado_id=frase["id"])
        lote = self.url + "lote/"
        pedazo = lambda texto, **extra: {"pagina":1, "tipo":"resaltado", "color":"#ffd666", "texto":texto,
                                         "rectangulos":[[0.1,0.1,0.2,0.1]], **extra}
        # Dos pedazos de «frase» heredan; uno que apunta a «otra», que no se elimina en este lote, no hereda.
        res = self.post(self.lector, lote, {"version_documento":1, "eliminar":[frase["id"]], "crear":[
            pedazo("Durante el tercer trimestre el", hereda=frase["id"]),
            pedazo("avanzó según lo planificado", hereda=frase["id"]),
            pedazo("pedazo que no corresponde", hereda=otra["id"]),
            pedazo("sin origen indicado"), pedazo("origen inválido", hereda="x")]}, 200)
        a, b, c, d, e = res["creadas"]
        for pk in (a, b):
            r = Repaso.objects.get(destacado_id=pk)
            self.assertEqual((r.intervalo, r.facilidad, r.repeticiones, r.vence),
                             (antes.intervalo, antes.facilidad, antes.repeticiones, antes.vence))
        self.assertFalse(Repaso.objects.filter(destacado_id__in=[c, d, e]).exists())
        self.assertFalse(Repaso.objects.filter(destacado_id=frase["id"]).exists())
        self.assertTrue(Repaso.objects.filter(destacado_id=otra["id"]).exists())
        # Un dibujo no hereda aunque lo pida, y un estudiante no puede heredar de anotaciones ajenas.
        trazo = {"puntos":[[0.1,0.1],[0.2,0.2]], "grosor":0.004}
        res = self.post(self.lector, lote, {"version_documento":1, "eliminar":[a], "crear":[
            {"pagina":1, "tipo":"dibujo", "color":"#4d8ff7", "trazos":[trazo], "hereda": a}]}, 200)
        self.assertFalse(Repaso.objects.filter(destacado_id=res["creadas"][0]).exists())
        tarjetas = {t["texto"]: t for t in self.pedir(self.lector, "get", "biblioteca/repaso/")["tarjetas"]}
        self.assertNotIn("avanzó según lo planificado", {t for t, v in tarjetas.items() if v["nueva"]})

    def test_resaltados_avisos_y_filtros_del_registro(self):
        self.habilitar()
        doc = self.subir()
        self.marcar(doc)
        self.pedir(self.lector, "put", f"biblioteca/{doc['id']}/marcadores/2/", {"tipo":"pregunta"})
        grupo = self.pedir(self.lector, "get", "biblioteca/resaltados/")[0]
        self.assertEqual((grupo["documento"]["id"], len(grupo["anotaciones"]), grupo["marcadores"][0]["pagina"]), (doc["id"], 1, 2))
        creados = [self.post(self.client, "avisos/", {"texto":f"Aviso {i}"}) for i in range(4)]
        self.post(self.client, "avisos/", {"texto":"x" * 501}, status=400)
        self.pedir(self.client, "patch", f"avisos/{creados[3]['id']}/", {"activo":False})
        visibles = self.pedir(self.lector, "get", "biblioteca/avisos/")
        self.assertEqual([a["texto"] for a in visibles], ["Aviso 2", "Aviso 1", "Aviso 0"])
        self.pedir(self.client, "delete", f"avisos/{creados[0]['id']}/", status=204)
        self.pedir(self.lector, "get", "avisos/", status=403)
        acciones = {e["accion"] for e in self.pedir(self.client, "get", "auditoria/?categoria=avisos")}
        self.assertEqual(acciones, {"aviso.crear", "aviso.editar", "aviso.eliminar"})
        self.pedir(self.client, "get", "auditoria/?categoria=inventada", status=400)
        actores = {e["actor"] for e in self.pedir(self.client, "get", f"auditoria/?actor={self.cuenta['codigo']}")}
        self.assertEqual(actores, {self.cuenta["codigo"]})
        de_estudiantes = self.pedir(self.client, "get", "auditoria/?grupo=estudiantes")
        self.assertTrue(de_estudiantes)
        self.assertNotIn(self.admin.username, {e["actor"] for e in de_estudiantes})
        self.assertIn(self.cuenta["codigo"], {e["actor"] for e in de_estudiantes})
        self.pedir(self.client, "get", "auditoria/?grupo=inventado", status=400)
        # Ícono del perfil: lo elige el estudiante, el administrador solo lo ve.
        self.pedir(self.lector, "put", "biblioteca/icono/", {"icono": "gris:birrete"})
        self.assertEqual(self.pedir(self.lector, "get", "biblioteca/progreso/")["icono"], "gris:birrete")
        fila = next(c for c in self.pedir(self.client, "get", "cuentas/") if c["id"] == self.cuenta["id"])
        self.assertEqual(fila["icono"], "gris:birrete")
        self.pedir(self.lector, "put", "biblioteca/icono/", {"icono": "verde:capa"}, status=400)
        self.pedir(self.client, "put", "biblioteca/icono/", {"icono": "gris:lentes"}, status=403)
        self.pedir(self.client, "patch", f"cuentas/{self.cuenta['id']}/", {"icono": "negro:lentes"})
        fila = next(c for c in self.pedir(self.client, "get", "cuentas/") if c["id"] == self.cuenta["id"])
        self.assertEqual(fila["icono"], "gris:birrete")
        self.pedir(self.lector, "put", "biblioteca/icono/", {"icono": ""})

    def test_miniatura_vista_previa_resumen_y_actividad(self):
        self.habilitar()
        imagen = "data:image/png;base64,iVBORw0KGgo="
        respuesta = self.client.post("/api/documentos/", {"archivos":SimpleUploadedFile("a.pdf", pdf_bytes(2)),
                                                           "miniatura":imagen}, format="multipart")
        self.assertEqual(respuesta.status_code, 201, respuesta.data)
        doc = respuesta.data[0]
        self.assertEqual(doc["miniatura"], imagen)
        self.pedir(self.client, "put", f"documentos/{doc['id']}/miniatura/", {"imagen":"javascript:alert(1)"}, status=400)
        self.pedir(self.client, "put", f"documentos/{doc['id']}/miniatura/", {"imagen":"data:image/png;base64," + "A" * 150_000}, status=400)
        self.pedir(self.client, "put", f"documentos/{doc['id']}/miniatura/", {"imagen":""}, status=204)
        previa = self.client.get(f"/api/documentos/{doc['id']}/contenido/")
        self.assertEqual((previa.status_code, previa["Cache-Control"]), (200, "private, no-store"))
        cerrar(previa)
        self.pedir(self.lector, "get", f"documentos/{doc['id']}/contenido/", status=403)
        carpeta = self.post(self.client, "carpetas/", {"nombre":"Biología", "color":"azul"})
        self.post(self.client, "carpetas/", {"nombre":"Otra", "color":"fucsia"}, status=400)
        self.pedir(self.client, "patch", f"documentos/{doc['id']}/", {"carpeta":carpeta["id"]})
        self.post(self.client, "asignaciones/", {"cuentas":[self.cuenta["id"]], "documentos":[doc["id"]]}, 204)
        self.marcar(doc)
        self.assertEqual(self.pedir(self.lector, "get", "biblioteca/")[0]["carpeta"]["color"], "azul")
        self.assertEqual(self.pedir(self.client, "get", "documentos/")[0]["anotaciones"], 1)
        resumen = self.pedir(self.client, "get", "resumen/")
        self.assertEqual((resumen["documentos"], resumen["anotaciones"], resumen["cuentas"]["habilitada"]), (1, 1, 1))
        actividad = self.pedir(self.client, "get", f"cuentas/{self.cuenta['id']}/actividad/")
        self.assertEqual(actividad["documentos"][doc["id"]]["anotaciones"], 1)
        self.assertIn("cuenta.autorizar", {e["accion"] for e in actividad["eventos"]})

    # ---------- PDF por partes, consulta mínima del visor y mantenimiento ----------

    def partes(self, doc, rango, cliente=None, consulta=""):
        return (cliente or self.lector).get(f"/api/biblioteca/{doc['id']}/contenido/{consulta}", HTTP_RANGE=rango)

    def aperturas(self):
        return EventoAuditoria.objects.filter(accion="documento.abrir").count()

    def test_partes_iguales_al_archivo_y_una_sola_apertura(self):
        self.habilitar()
        doc = self.subir()
        original = Path(Documento.objects.get().archivo.path).read_bytes()
        total, armado, inicio = len(original), b"", 0
        while inicio < total:
            r = self.partes(doc, f"bytes={inicio}-{inicio + 99}")
            fin = min(inicio + 99, total - 1)
            self.assertEqual((r.status_code, r["Content-Range"], r["Cache-Control"]),
                             (206, f"bytes {inicio}-{fin}/{total}", "private, no-store"))
            armado += r.content
            inicio += 100
        self.assertEqual(armado, original)
        self.assertEqual(self.aperturas(), 1)
        r = self.partes(doc, f"bytes={total}-")
        self.assertEqual((r.status_code, r["Content-Range"]), (416, f"bytes */{total}"))
        # Un rango mal escrito se ignora: se entrega el archivo completo, como antes.
        r = self.partes(doc, "bytes=9-3")
        self.assertEqual((r.status_code, b"".join(r.streaming_content)), (200, original))

    def test_las_partes_exigen_los_mismos_permisos(self):
        self.habilitar()
        doc = self.subir()
        self.assertEqual(self.partes(doc, "bytes=100-199").status_code, 206)
        self.assertEqual(self.partes(doc, "bytes=100-199", APIClient()).status_code, 401)
        self.assertEqual(self.partes(doc, "bytes=100-199", consulta="?version=9").status_code, 404)
        self.client.delete("/api/asignaciones/", {"cuentas":[self.cuenta["id"]], "documentos":[doc["id"]]}, format="json")
        self.assertEqual(self.partes(doc, "bytes=100-199").status_code, 404)

    def test_ficha_y_estado(self):
        self.habilitar()
        doc = self.subir()
        ficha = self.pedir(self.lector, "get", f"biblioteca/{doc['id']}/")
        self.assertEqual((ficha["titulo"], ficha["version"], ficha["directo"], len(ficha["versiones"])), ("Guía", 1, False, 1))
        self.assertIn("asignado_en", ficha)
        self.assertNotIn("miniatura", ficha)
        self.assertEqual(self.pedir(self.lector, "get", f"biblioteca/{doc['id']}/estado/"), {"version": 1})
        self.assertEqual(self.pedir(self.client, "get", f"documentos/{doc['id']}/")["version"], 1)
        self.pedir(self.lector, "get", f"documentos/{doc['id']}/", status=403)
        self.client.delete("/api/asignaciones/", {"cuentas":[self.cuenta["id"]], "documentos":[doc["id"]]}, format="json")
        for ruta in ("", "estado/", "medidas/", "enlace/"):
            self.pedir(self.lector, "get", f"biblioteca/{doc['id']}/{ruta}", status=404)

    def test_medidas_de_las_paginas(self):
        self.habilitar()
        pdf = PdfWriter()
        pdf.add_blank_page(200, 300)
        pdf.add_blank_page(400, 200)
        pdf.add_blank_page(200, 300).rotate(90)
        archivo = io.BytesIO()
        pdf.write(archivo)
        doc = self.client.post("/api/documentos/", {"archivos":SimpleUploadedFile("m.pdf", archivo.getvalue())}, format="multipart").data[0]
        self.post(self.client, "asignaciones/", {"cuentas":[self.cuenta["id"]], "documentos":[doc["id"]]}, 204)
        for cliente, base in ((self.lector, "biblioteca"), (self.client, "documentos")):
            self.assertEqual(self.pedir(cliente, "get", f"{base}/{doc['id']}/medidas/")["proporciones"], [1.5, 0.5, 0.66667])

    def test_ordenar_pdf(self):
        self.habilitar()
        doc = self.subir()
        version = DocumentoVersion.objects.get()
        with version.archivo.open("rb") as archivo:   # lo nuevo ya se guarda ordenado
            self.assertTrue(ya_ordenado(archivo))
        self.assertEqual(version.tamano, version.archivo.size)
        # Un PDF subido antes de este cambio.
        antiguo = self.root / "antiguo.pdf"
        antiguo.write_bytes(pdf_bytes(2))
        DocumentoVersion.objects.update(archivo="antiguo.pdf")
        Documento.objects.update(archivo="antiguo.pdf")
        call_command("ordenar_pdf", stdout=io.StringIO())
        version.refresh_from_db()
        self.assertNotEqual(version.archivo.name, "antiguo.pdf")
        self.assertEqual(Documento.objects.get().archivo.name, version.archivo.name)
        self.assertTrue(antiguo.exists())
        with version.archivo.open("rb") as archivo:
            self.assertTrue(ya_ordenado(archivo))
        self.assertEqual(self.partes(doc, "bytes=0-4").content, b"%PDF-")
        salida = io.StringIO()
        call_command("ordenar_pdf", stdout=salida)
        self.assertIn("0 reordenados, 1 ya estaban", salida.getvalue())

    def test_modo_mantenimiento(self):
        with override_settings(MODO_MANTENIMIENTO=True):
            r = self.client.get("/api/documentos/")
            self.assertEqual((r.status_code, "mejora" in r.json()["detail"]), (503, True))
        self.assertEqual(self.client.get("/api/documentos/").status_code, 200)


class MigracionDeDatos(TransactionTestCase):
    """Comprueba que 0005 convierte rentas en estados y une las anotaciones a la cuenta sin borrar nada."""

    antes = [("biblioteca", "0003_parametros_ultimo_codigo")]
    despues = [("biblioteca", "0005_migrar_datos_existentes")]

    def tearDown(self):
        MigrationExecutor(connection).migrate(MigrationExecutor(connection).loader.graph.leaf_nodes())

    def test_conversion(self):
        ejecutor = MigrationExecutor(connection)
        ejecutor.migrate(self.antes)
        viejo = ejecutor.loader.project_state(self.antes).apps
        U, C, A, R, D, Doc = (viejo.get_model("biblioteca", n) for n in
                              ("Usuario", "Cuenta", "Arrendatario", "Renta", "Destacado", "Documento"))
        hoy = timezone.localdate()
        vigente = C.objects.create(usuario=U.objects.create(username="vigente"))
        sin_renta = C.objects.create(usuario=U.objects.create(username="sin_renta"))
        suspendida = C.objects.create(usuario=U.objects.create(username="suspendida"), suspendida=True)
        vencida = C.objects.create(usuario=U.objects.create(username="vencida"))
        ana = A.objects.create(nombre="Ana Pérez", contacto="ana@correo.cl")
        beto = A.objects.create(nombre="Beto", contacto="+56 9 1234")
        renta = R.objects.create(cuenta=vigente, codigo="vigente", arrendatario=ana, inicio=hoy, fin=hoy+timedelta(days=5))
        R.objects.create(cuenta=vencida, codigo="vencida", arrendatario=beto, inicio=hoy-timedelta(days=9),
                         fin=hoy-timedelta(days=2), cerrada=hoy-timedelta(days=2))
        doc = Doc.objects.create(titulo="Guía", archivo="no-existe.pdf", original="guia.pdf", paginas=2)
        D.objects.create(renta=renta, documento=doc, pagina=1, texto="t", rectangulos=[[0.1,0.1,0.1,0.1]], color="#ffffff")

        ejecutor = MigrationExecutor(connection)
        ejecutor.migrate(self.despues)
        nuevo = ejecutor.loader.project_state(self.despues).apps
        C2, D2, V2, R2 = (nuevo.get_model("biblioteca", n) for n in ("Cuenta", "Destacado", "DocumentoVersion", "Renta"))
        estados = {c.usuario.username: c.estado for c in C2.objects.select_related("usuario")}
        self.assertEqual(estados, {"vigente":"habilitada", "sin_renta":"pendiente", "suspendida":"suspendida",
                                   "vencida":"pendiente"})
        self.assertEqual((C2.objects.get(pk=vigente.pk).nombre, C2.objects.get(pk=vigente.pk).correo),
                         ("Ana Pérez", "ana@correo.cl"))
        self.assertEqual((C2.objects.get(pk=vencida.pk).nombre, C2.objects.get(pk=vencida.pk).correo), ("Beto", ""))
        marca = D2.objects.get()
        self.assertEqual((marca.cuenta_id, marca.tipo, marca.renta_id), (vigente.pk, "resaltado", renta.pk))
        self.assertEqual(V2.objects.get().numero, 1)
        self.assertEqual(R2.objects.count(), 2)


class IngresosSimultaneos(TransactionTestCase):
    """Con la base atendiendo varias escrituras a la vez, el ingreso conserva sus dos protecciones."""

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("Se prueba en PostgreSQL: la base SQLite de pruebas vive en memoria y no admite varios hilos.")
        usuario = Usuario.objects.create_user("lector", password="Clave-larga-77")
        cuenta = Cuenta(usuario=usuario)
        cuenta.cambiar_estado(Cuenta.HABILITADA)
        cuenta.save()
        Parametros.objects.get_or_create(pk=1)

    def a_la_vez(self, cantidad, clave):
        salida, partida = [None] * cantidad, threading.Barrier(cantidad)

        def ingresar(i):
            try:
                partida.wait()
                salida[i] = APIClient().post("/api/auth/login/", {"username":"lector", "password":clave,
                                                                  "dispositivo":f"navegador-{i}-abc"}, format="json")
            finally:
                connections.close_all()
        hilos = [threading.Thread(target=ingresar, args=(i,)) for i in range(cantidad)]
        for h in hilos: h.start()
        for h in hilos: h.join()
        return salida

    def test_una_sesion_a_la_vez(self):
        for _ in range(5):
            abiertas = 0
            for r in self.a_la_vez(2, "Clave-larga-77"):
                self.assertEqual(r.status_code, 200, r.data)
                c = APIClient()
                c.credentials(HTTP_AUTHORIZATION="Bearer " + r.data["access"])
                abiertas += c.get("/api/biblioteca/").status_code == 200
            self.assertEqual(abiertas, 1)

    def test_limite_de_intentos(self):
        codigos = [r.status_code for r in self.a_la_vez(12, "incorrecta")]
        self.assertEqual((codigos.count(401), codigos.count(429)), (5, 7))
        self.assertIsNotNone(Usuario.objects.get().bloqueo)


class TraspasoDesdeSqlite(TransactionTestCase):
    """El comando copia un archivo SQLite a PostgreSQL sin alterar datos, y no escribe nada si algo no calza."""

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("El destino del traspaso es PostgreSQL.")
        # Django impide que una prueba consulte bases no declaradas; el comando agrega esta mientras trabaja.
        type(self).databases = {"default", "origen_sqlite"}
        self.carpeta = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.carpeta)
        self.archivo = self.carpeta / "origen.sqlite3"
        entorno = {**os.environ, "DATABASE_URL":"", "NEXUM_DATA_DIR":str(self.carpeta), "DJANGO_SETTINGS_MODULE":"config.settings"}
        guion = ("import django; from django.conf import settings; "
                 f"settings.DATABASES['default']['NAME'] = r'{self.archivo}'; django.setup(); "
                 "from django.core.management import call_command as c; c('migrate', verbosity=0); "
                 "from biblioteca.models import *; import datetime as d; "
                 "u = Usuario.objects.create_user('ñandú', password='Clave-larga-77', preferencias={'tema':'oscuro'}); "
                 "q = Cuenta.objects.create(usuario=u, nombre='José'); "
                 "x = Documento.objects.create(titulo='Guía', archivo='a.pdf', original='a.pdf', paginas=2); "
                 "Destacado.objects.create(cuenta=q, documento=x, pagina=1, color='#ffffff', rectangulos=[[0.1, 0.25, 1e-05, 1]]); "
                 "Documento.objects.update(creado_en=d.datetime(2026, 1, 2, 3, 4, 5, 678901, tzinfo=d.UTC))")
        subprocess.run([sys.executable, "-c", guion], check=True, env=entorno, cwd=Path(__file__).resolve().parent.parent)

    def sqlite(self, sql):
        with contextlib.closing(sqlite3.connect(self.archivo)) as c, c:
            c.execute(sql)

    def test_copia_fiel(self):
        antes = self.archivo.read_bytes()
        call_command("traspasar_sqlite", str(self.archivo), stdout=io.StringIO())
        self.assertEqual(self.archivo.read_bytes(), antes)
        self.assertTrue(Usuario.objects.get(username="ñandú").check_password("Clave-larga-77"))
        self.assertEqual(Documento.objects.get().creado_en.isoformat(), "2026-01-02T03:04:05.678901+00:00")
        self.assertEqual(Destacado.objects.get().rectangulos, [[0.1, 0.25, 1e-05, 1]])
        nuevo = Usuario.objects.create_user("siguiente")   # el contador de id quedó después del último
        self.assertGreater(nuevo.pk, Usuario.objects.get(username="ñandú").pk)
        with self.assertRaisesMessage(CommandError, "ya tiene datos"):
            call_command("traspasar_sqlite", str(self.archivo), stdout=io.StringIO())

    def test_dato_que_no_cabe(self):
        self.sqlite("UPDATE biblioteca_documento SET titulo = printf('%.*c', 201, 'x')")
        with self.assertRaisesMessage(CommandError, "«titulo» tiene 201 caracteres"):
            call_command("traspasar_sqlite", str(self.archivo), stdout=io.StringIO())
        self.assertFalse(Usuario.objects.exists())

    def test_migraciones_distintas(self):
        self.sqlite("DELETE FROM django_migrations WHERE name = '0008_usuario_preferencias'")
        with self.assertRaisesMessage(CommandError, "biblioteca.0008_usuario_preferencias"):
            call_command("traspasar_sqlite", str(self.archivo), stdout=io.StringIO())

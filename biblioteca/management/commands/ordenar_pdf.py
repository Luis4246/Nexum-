"""Reordena por dentro los PDF subidos antes de que el visor los abriera por partes. El contenido no cambia."""
import shutil

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from biblioteca.archivos import reordenar, ya_ordenado
from biblioteca.models import Documento, DocumentoVersion


class Command(BaseCommand):
    help = "Reordena los PDF ya subidos para que abran más rápido. Guarda el archivo nuevo junto al anterior."

    def add_arguments(self, parser):
        parser.add_argument("--borrar-anteriores", action="store_true",
                            help="Borra cada archivo anterior después de guardar el nuevo (ocupa menos disco; no se puede deshacer).")

    def handle(self, *args, borrar_anteriores, **options):
        listos = nuevos = 0
        for nombre in sorted(set(DocumentoVersion.objects.values_list("archivo", flat=True))):
            campo = DocumentoVersion.objects.filter(archivo=nombre).first().archivo
            almacen = campo.storage
            if not almacen.exists(nombre):
                self.stderr.write(f"{nombre}: no se encontró el archivo; se deja como está.")
                continue
            with almacen.open(nombre, "rb") as archivo:
                if ya_ordenado(archivo):
                    listos += 1
                    continue
                nuevo = reordenar(archivo)
            if nuevo is None:
                self.stderr.write(f"{nombre}: no se pudo reordenar; se deja como está.")
                continue
            if not settings.R2_BUCKET and shutil.disk_usage(settings.MEDIA_ROOT).free < nuevo.size + 50 * 1024 * 1024:
                raise CommandError("Queda poco espacio en el disco. Lo ya procesado quedó bien; libera espacio y repite el comando.")
            guardado = almacen.save(campo.field.generate_filename(None, nombre), nuevo)
            try:
                with transaction.atomic():
                    DocumentoVersion.objects.filter(archivo=nombre).update(archivo=guardado, tamano=nuevo.size)
                    Documento.objects.filter(archivo=nombre).update(archivo=guardado)
            except Exception:
                almacen.delete(guardado)
                raise
            nuevos += 1
            self.stdout.write(f"{nombre} → {guardado}")
            if borrar_anteriores:
                almacen.delete(nombre)
        self.stdout.write(self.style.SUCCESS(f"Listo: {nuevos} reordenados, {listos} ya estaban ordenados."))

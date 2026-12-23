"""Copia a Cloudflare R2 los PDF guardados en el disco (MEDIA_ROOT). No borra nada del disco."""
import hashlib
from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand, CommandError

from biblioteca.models import Documento, DocumentoVersion


def huella(archivo):
    resumen = hashlib.sha256()
    for parte in iter(lambda: archivo.read(1024 * 1024), b""):
        resumen.update(parte)
    return resumen.hexdigest()


class Command(BaseCommand):
    help = "Copia los PDF del disco a Cloudflare R2 y comprueba que cada uno quedó idéntico. Se puede repetir."

    def handle(self, *args, **options):
        if not settings.R2_BUCKET:
            raise CommandError("R2 no está configurado. Define R2_BUCKET y las demás variables antes de ejecutar este comando.")
        nombres = sorted({*Documento.objects.values_list("archivo", flat=True),
                          *DocumentoVersion.objects.values_list("archivo", flat=True)})
        copiados, faltan = 0, []
        for nombre in nombres:
            local = Path(settings.MEDIA_ROOT) / nombre
            en_r2 = default_storage.exists(nombre)
            if not local.is_file():
                if not en_r2:
                    faltan.append(nombre)
                continue
            with local.open("rb") as archivo:
                if not en_r2:
                    default_storage.save(nombre, File(archivo, name=nombre))
                    copiados += 1
                archivo.seek(0)
                with default_storage.open(nombre, "rb") as remoto:
                    if huella(archivo) != huella(remoto):
                        raise CommandError(f"{nombre} no quedó igual en R2. Revisa ese archivo; el del disco sigue intacto.")
        if faltan:
            raise CommandError("Estos PDF no están en el disco ni en R2: " + ", ".join(faltan))
        self.stdout.write(self.style.SUCCESS(f"{len(nombres)} PDF comprobados en R2 ({copiados} copiados ahora)."))

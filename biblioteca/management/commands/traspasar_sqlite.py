"""Copia todos los datos de un archivo SQLite de JHApuntes a la base PostgreSQL configurada en DATABASE_URL.

Lee el archivo sin modificarlo y escribe por lotes, así que usa poca memoria. Todo ocurre en una sola transacción:
si algo falla o no calza, PostgreSQL queda como estaba.
"""
from pathlib import Path

from django.apps import apps
from django.contrib.contenttypes.models import ContentType
from django.contrib.sessions.models import Session
from django.contrib.auth.models import Permission
from django.core.management.base import BaseCommand, CommandError
from django.core.management.color import no_style
from django.db import connections, models, transaction
from django.db.migrations.recorder import MigrationRecorder

ORIGEN, LOTE = "origen_sqlite", 500
# Las crea Django en cada base («migrate»); las sesiones del panel de Django no se usan.
OMITIDOS = {ContentType, Permission, Session}


def aplicadas(alias):
    return set(MigrationRecorder(connections[alias]).applied_migrations())


class Command(BaseCommand):
    help = "Copia los datos de un archivo SQLite a la base PostgreSQL de DATABASE_URL y comprueba que quedaron iguales."

    def add_arguments(self, parser):
        parser.add_argument("archivo", help="Archivo SQLite de origen, por ejemplo db.sqlite3")
        parser.add_argument("--revisar", action="store_true", help="Solo revisa si los datos caben; no escribe nada.")

    def handle(self, *args, archivo, revisar, **options):
        ruta = Path(archivo).resolve()
        if not ruta.is_file():
            raise CommandError(f"No existe el archivo {ruta}.")
        destino = connections["default"]
        if destino.vendor != "postgresql":
            raise CommandError("La base de destino no es PostgreSQL. Define DATABASE_URL antes de ejecutar este comando.")
        connections.databases[ORIGEN] = {**connections.databases["default"], "ENGINE": "django.db.backends.sqlite3",
                                         "NAME": f"{ruta.as_uri()}?mode=ro", "OPTIONS": {"uri": True},
                                         "CONN_MAX_AGE": 0, "CONN_HEALTH_CHECKS": False}
        try:
            self.traspasar(destino, revisar)
        finally:
            connections[ORIGEN].close()
            del connections[ORIGEN]
            connections.databases.pop(ORIGEN, None)

    def traspasar(self, destino, revisar):
        propias = {a.label for a in apps.get_app_configs()}
        en_origen, en_destino = ({m for m in aplicadas(a) if m[0] in propias} for a in (ORIGEN, "default"))
        if en_origen != en_destino:
            distintas = ", ".join(sorted(".".join(m) for m in en_origen ^ en_destino))
            raise CommandError(f"Las dos bases no tienen las mismas migraciones ({distintas}). "
                               "Ejecuta «migrate» en ambas antes de copiar.")
        modelos = [m for m in apps.get_models(include_auto_created=True)
                   if m._meta.managed and not m._meta.proxy and m not in OMITIDOS]
        with transaction.atomic(using=ORIGEN):   # una sola foto del origen
            problemas = [p for m in modelos for p in self.revisar(m)]
            if problemas:
                raise CommandError("PostgreSQL no aceptaría estos datos:\n  " + "\n  ".join(problemas[:50]))
            self.stdout.write("Revisión: todos los datos caben en PostgreSQL.")
            if revisar:
                return
            ocupadas = [m._meta.db_table for m in modelos if m._base_manager.using("default").exists()]
            if ocupadas:
                raise CommandError("La base de destino ya tiene datos (" + ", ".join(ocupadas) + "). No se copió nada.")
            total = 0
            with transaction.atomic(using="default"):
                for modelo in modelos:
                    total += self.copiar(modelo)
                # Los contadores de id siguen después del último registro copiado.
                with destino.cursor() as cursor:
                    for sql in destino.ops.sequence_reset_sql(no_style(), modelos):
                        cursor.execute(sql)
                destino.check_constraints()
        self.stdout.write(self.style.SUCCESS(f"Listo: {total} registros copiados y comprobados uno a uno."))

    def filas(self, modelo, alias):
        return modelo._base_manager.using(alias).order_by("pk")

    def revisar(self, modelo):
        """SQLite no hace cumplir los largos máximos ni rechaza el carácter nulo; PostgreSQL sí."""
        textos = [f for f in modelo._meta.concrete_fields if isinstance(f, (models.CharField, models.TextField, models.FileField))]
        jsons = [f for f in modelo._meta.concrete_fields if isinstance(f, models.JSONField)]
        enteros = [f for f in modelo._meta.concrete_fields if isinstance(f, models.IntegerField) and not f.primary_key]
        for fila in self.filas(modelo, ORIGEN).iterator(LOTE):
            donde = f"{modelo._meta.db_table}, id {fila.pk}"
            for f in textos:
                valor = str(getattr(fila, f.attname) or "")
                if f.max_length and not isinstance(f, models.TextField) and len(valor) > f.max_length:
                    yield f"{donde}: «{f.column}» tiene {len(valor)} caracteres y el máximo es {f.max_length}"
                if "\x00" in valor:
                    yield f"{donde}: «{f.column}» tiene un carácter nulo"
            for f in jsons:
                if self.con_nulo(getattr(fila, f.attname)):
                    yield f"{donde}: «{f.column}» tiene un carácter nulo"
            for f in enteros:
                valor = getattr(fila, f.attname)
                minimo, maximo = connections["default"].ops.integer_field_range(f.get_internal_type())
                if valor is not None and not minimo <= valor <= maximo:
                    yield f"{donde}: «{f.column}» vale {valor}, fuera de lo permitido"

    def con_nulo(self, valor):
        if isinstance(valor, str):
            return "\x00" in valor
        if isinstance(valor, dict):
            return any(self.con_nulo(x) for par in valor.items() for x in par)
        return isinstance(valor, list) and any(self.con_nulo(x) for x in valor)

    def copiar(self, modelo):
        campos = modelo._meta.local_concrete_fields
        lote, total = [], 0
        for fila in self.filas(modelo, ORIGEN).iterator(LOTE):
            lote.append(fila)
            if len(lote) == LOTE:
                total += self.guardar(modelo, campos, lote)
                lote = []
        total += self.guardar(modelo, campos, lote)
        if self.filas(modelo, "default").count() != total:
            raise CommandError(f"{modelo._meta.db_table}: la cantidad de registros no calza. No se copió nada.")
        if total:
            self.stdout.write(f"  {modelo._meta.db_table}: {total}")
        return total

    def guardar(self, modelo, campos, lote):
        if not lote:
            return 0
        # raw=True guarda los valores tal cual: sin él, «creado_en» y «actualizado_en» quedarían con la hora del traspaso.
        modelo._base_manager.using("default")._insert(lote, fields=campos, using="default", raw=True)
        copia = modelo._base_manager.using("default").in_bulk([f.pk for f in lote])
        for fila in lote:
            for f in campos:
                antes, ahora = getattr(fila, f.attname), getattr(copia.get(fila.pk), f.attname, None)
                if (str(antes) != str(ahora)) if isinstance(f, models.FileField) else antes != ahora:
                    raise CommandError(f"{modelo._meta.db_table}, id {fila.pk}: «{f.column}» quedó distinto. No se copió nada.")
        return len(lote)

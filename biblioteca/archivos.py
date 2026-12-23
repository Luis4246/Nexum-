"""Preparación de los PDF para que el visor los abra por partes."""
import logging
import tempfile

import pikepdf
from django.core.files import File
from pypdf import PdfReader

registro = logging.getLogger(__name__)


def ya_ordenado(archivo):
    """Indica si los datos de todas las páginas ya están agrupados (ver «reordenar»)."""
    archivo.seek(0)
    lector = PdfReader(archivo)
    return all(p.indirect_reference and p.indirect_reference.idnum in lector.xref_objStm for p in lector.pages)


def _contenido(pagina):
    partes = pagina.obj.get("/Contents")
    if partes is None:
        return []
    return [p.read_raw_bytes() for p in (partes if isinstance(partes, pikepdf.Array) else [partes])]


def reordenar(archivo):
    """Devuelve el mismo PDF con los datos de sus páginas agrupados, o None si no se pudo.

    En muchos PDF esos datos están repartidos por todo el archivo y el visor tendría que pedir una parte por página solo
    para abrirlo. Aquí se juntan. El contenido no cambia: no se recomprimen imágenes ni se altera el texto."""
    salida = tempfile.TemporaryFile()
    try:
        archivo.seek(0)
        with pikepdf.open(archivo) as original:
            original.save(salida, object_stream_mode=pikepdf.ObjectStreamMode.generate, compress_streams=False,
                          stream_decode_level=pikepdf.StreamDecodeLevel.none)
            with pikepdf.open(salida) as nuevo:
                if len(nuevo.pages) != len(original.pages):
                    raise ValueError("cambió la cantidad de páginas")
                for a, b in zip(original.pages, nuevo.pages):
                    if list(a.cropbox) != list(b.cropbox) or _contenido(a) != _contenido(b):
                        raise ValueError("cambió el contenido de una página")
        salida.seek(0)
        return File(salida, name=getattr(archivo, "name", None))
    except Exception as error:
        registro.warning("El PDF se guarda sin reordenar: %s", error)
        salida.close()
        return None
    finally:
        archivo.seek(0)

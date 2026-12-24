import { api } from '../api'
import { lectorDePartes } from './pdf'
import { miniaturaDePdf } from '../pdf'

export const listarDocumentos = () => api.get('documentos/').then(r => r.data)
export const listarVersiones = id => api.get(`documentos/${id}/versiones/`).then(r => r.data)
export const editarDocumento = (id, datos) => api.patch(`documentos/${id}/`, datos).then(r => r.data)
export const eliminarDocumento = id => api.delete(`documentos/${id}/`)

// Sube un archivo por petición para informar el avance y el error de cada uno, como en el diseño.
export function subirDocumento(archivo, { carpeta, miniatura, alAvanzar } = {}) {
  const datos = new FormData()
  datos.append('archivos', archivo)
  if (carpeta) datos.append('carpeta', carpeta)
  if (miniatura) datos.append('miniatura', miniatura)
  return api.post('documentos/', datos, { onUploadProgress: e => alAvanzar?.(e.total ? e.loaded / e.total : 0) }).then(r => r.data[0])
}

export function reemplazarDocumento(id, archivo, alAvanzar, miniatura) {
  const datos = new FormData()
  datos.append('archivos', archivo)
  if (miniatura) datos.append('miniatura', miniatura)
  return api.put(`documentos/${id}/`, datos, { onUploadProgress: e => alAvanzar?.(e.total ? e.loaded / e.total : 0) }).then(r => r.data[0])
}

export const asignar = (cuentas, documentos) => api.post('asignaciones/', { cuentas, documentos })
export const quitarAsignacion = (cuentas, documentos) => api.delete('asignaciones/', { data: { cuentas, documentos } })

export const listarCarpetas = () => api.get('carpetas/').then(r => r.data)
export const crearCarpeta = (nombre, color) => api.post('carpetas/', { nombre, color }).then(r => r.data)
export const editarCarpeta = (id, datos) => api.patch(`carpetas/${id}/`, datos).then(r => r.data)
export const renombrarCarpeta = (id, nombre) => editarCarpeta(id, { nombre })

// Portada del documento: imagen pequeña generada en el navegador (data URL) o vacía para quitarla.
export const guardarMiniatura = (id, imagen) => api.put(`documentos/${id}/miniatura/`, { imagen })
// Vista previa del administrador: cualquier versión, por partes en el visor o completa para generar la portada.
export const verDocumento = id => api.get(`documentos/${id}/`).then(r => r.data)
export const medidasVistaPrevia = (id, version) => api.get(`documentos/${id}/medidas/`, { params: { version } }).then(r => r.data.proporciones)
export const partesVistaPrevia = (id, version, directo) => lectorDePartes(`documentos/${id}/`, version, directo)
export const vistaPrevia = (id, version) =>
  api.get(`documentos/${id}/contenido/`, { responseType: 'arraybuffer', params: version ? { version } : {} }).then(r => r.data)
export const eliminarCarpeta = id => api.delete(`carpetas/${id}/`)
// «Qué resaltan»: anotaciones por página, frases más resaltadas y avance de lectura (versión vigente).
export const mapaDocumento = id => api.get(`documentos/${id}/mapa/`).then(r => r.data)

// Genera, de a una y en segundo plano, las portadas de los documentos que no tienen (por ejemplo, los subidos
// antes de que existieran las miniaturas). Devuelve cuántas guardó. Cada documento se intenta una vez por visita.
const intentadas = new Set()
export async function completarMiniaturas(documentos) {
  let guardadas = 0
  for (const d of documentos.filter(d => !d.miniatura && !intentadas.has(d.id))) {
    intentadas.add(d.id)
    try {
      const imagen = await miniaturaDePdf(await vistaPrevia(d.id))
      if (imagen) { await guardarMiniatura(d.id, imagen); guardadas++ }
    } catch { /* sin portada: se sigue mostrando la ilustración genérica */ }
  }
  return guardadas
}

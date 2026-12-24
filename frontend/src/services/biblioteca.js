import { api } from '../api'
import { lectorDePartes } from './pdf'

export const miBiblioteca = () => api.get('biblioteca/').then(r => r.data)

// Un solo documento, para abrirlo en el visor, y lo mínimo para comprobar que sigue asignado.
export const miDocumento = id => api.get(`biblioteca/${id}/`).then(r => r.data)
export const estadoDocumento = id => api.get(`biblioteca/${id}/estado/`).then(r => r.data)
// Proporción (alto/ancho) de cada página, para reservar su espacio sin descargar el PDF completo.
export const medidasDocumento = (id, version) => api.get(`biblioteca/${id}/medidas/`, { params: { version } }).then(r => r.data.proporciones)
// El PDF llega por partes, como datos binarios; nunca como enlace de descarga visible.
export const partesDocumento = (id, version, directo) => lectorDePartes(`biblioteca/${id}/`, version, directo)

export const anotaciones = (id, version) =>
  api.get(`biblioteca/${id}/destacados/`, { params: { version } }).then(r => r.data)

// Guardado del editor: crea y elimina en una sola operación; si algo falla, no se aplica nada.
export const guardarAnotaciones = (id, version, crear, eliminar) =>
  api.post(`biblioteca/${id}/destacados/lote/`, { version_documento: version, crear, eliminar }).then(r => r.data)

// Página que el estudiante está leyendo; al llegar a la última, el documento queda terminado.
export const registrarLectura = (id, pagina) => api.put(`biblioteca/${id}/lectura/`, { pagina }).then(r => r.data)
export const miProgreso = () => api.get('biblioteca/progreso/').then(r => r.data)
export const guardarIcono = icono => api.put('biblioteca/icono/', { icono }).then(r => r.data)
export const avisosActivos = () => api.get('biblioteca/avisos/').then(r => r.data)

// Marcadores de página de una versión. Las versiones anteriores solo se consultan.
export const leerMarcadores = (id, version) => api.get(`biblioteca/${id}/marcadores/`, { params: { version } }).then(r => r.data)
export const marcarPagina = (id, pagina, tipo, version) => api.put(`biblioteca/${id}/marcadores/${pagina}/`, { tipo, version_documento: version }).then(r => r.data)
export const quitarMarcador = (id, pagina, version) => api.delete(`biblioteca/${id}/marcadores/${pagina}/`, { data: { version_documento: version } })

// Mis resaltados (anotaciones y marcadores de la versión vigente, por documento) y repaso espaciado.
export const misResaltados = () => api.get('biblioteca/resaltados/').then(r => r.data)
export const leerRepaso = () => api.get('biblioteca/repaso/').then(r => r.data)
export const calificarTarjeta = (id, calificacion) => api.post(`biblioteca/repaso/${id}/`, { calificacion }).then(r => r.data)

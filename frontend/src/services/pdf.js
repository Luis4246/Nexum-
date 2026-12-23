// Cómo llegan las partes de un PDF. El permiso siempre lo decide el servidor:
// - PDF en el disco del servidor: cada parte se pide a la API con la sesión del usuario.
// - PDF en Cloudflare R2 («directo»): la API entrega un enlace que vence pronto y se renueva durante la lectura.
import axios from 'axios'
import { api } from '../api'

// Sin la sesión: a Cloudflare solo va el enlace firmado.
const externo = axios.create()

function leer(respuesta) {
  const datos = new Uint8Array(respuesta.data)
  const total = Number(/\/(\d+)$/.exec(respuesta.headers['content-range'] || '')?.[1])
  // Un 200 (o un 206 cuyo tamaño no se puede leer) se trata como archivo completo solo si realmente lo es.
  if (respuesta.status === 206 && !total) throw new Error('El servidor no informó el tamaño del PDF.')
  return respuesta.status === 206 ? { datos, total, completo: false } : { datos, total: datos.length, completo: true }
}

export function lectorDePartes(ruta, version, directo) {
  const params = version ? { version } : {}
  const opciones = (inicio, fin, alAvanzar) => ({ responseType: 'arraybuffer', headers: { Range: `bytes=${inicio}-${fin - 1}` },
    onDownloadProgress: e => alAvanzar(e.loaded, e.total) })
  if (!directo) return (inicio, fin, alAvanzar) => api.get(ruta + 'contenido/', { params, ...opciones(inicio, fin, alAvanzar) }).then(leer)

  let enlace, vence = 0
  // Varias partes pedidas a la vez comparten la misma renovación.
  const pedirEnlace = () => {
    const renovar = enlace ? { renovar: 1 } : {}
    vence = Infinity
    enlace = api.get(ruta + 'enlace/', { params: { ...params, ...renovar } }).then(r => {
      vence = Date.now() + (r.data.segundos - 15) * 1000
      return r.data.url
    })
    enlace.catch(() => { vence = 0 })
    return enlace
  }
  return async (inicio, fin, alAvanzar) => {
    const usado = Date.now() < vence ? enlace : pedirEnlace()
    try {
      return leer(await externo.get(await usado, opciones(inicio, fin, alAvanzar)))
    } catch (e) {
      // Enlace vencido (por ejemplo, el equipo estuvo suspendido): se pide otro y se repite una vez.
      if (e.response?.status !== 403 || e.config?.baseURL) throw e
      return leer(await externo.get(await (usado === enlace ? pedirEnlace() : enlace), opciones(inicio, fin, alAvanzar)))
    }
  }
}

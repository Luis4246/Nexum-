import { api, authApi, guardarSesion, sesion, terminar } from '../api'

// Identificador de este navegador, para el control de acceso por dispositivo. El backend guarda solo su huella.
export function identificadorDispositivo() {
  try {
    let id = localStorage.getItem('nx-dispositivo')
    if (!id || !/^[A-Za-z0-9-]{8,100}$/.test(id)) {
      id = crypto.randomUUID ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem('nx-dispositivo', id)
    }
    return id
  } catch { return null }  // sin almacenamiento el backend lo trata como navegador sin identificar
}

// Nombre legible del navegador para la ficha del estudiante, p. ej. «Chrome en Windows».
export function nombreDispositivo(ua = navigator.userAgent) {
  const navegador = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador'
  const sistema = /iPhone/.test(ua) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'otro sistema'
  return `${navegador} en ${sistema}`
}

// Inicia sesión. Si el backend niega el acceso, devuelve { denegado: motivo, mensaje } en vez de lanzar error,
// porque la cuenta pendiente tiene su propia pantalla (G-04).
export async function iniciarSesion(usuario, clave, recordar) {
  try {
    const { data } = await api.post('auth/login/', { username: usuario, password: clave,
      dispositivo: identificadorDispositivo(), dispositivo_nombre: nombreDispositivo() })
    guardarSesion(data, recordar)
    return { sesion: data }
  } catch (e) {
    const datos = e.response?.data
    if (e.response?.status === 403 && datos?.motivo) return { denegado: datos.motivo, mensaje: datos.detail }
    throw e
  }
}

export async function cerrarSesion() {
  const actual = sesion()
  try { if (actual) await authApi.post('auth/salir/', { refresh: actual.refresh }, { headers: { Authorization: 'Bearer ' + actual.access } }) }
  finally { terminar() }
}

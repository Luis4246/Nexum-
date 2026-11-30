import axios from 'axios'

const baseURL = import.meta.env.VITE_API_URL || '/api/'
export const authApi = axios.create({ baseURL })
export const api = axios.create({ baseURL })
// La sesión vive en sessionStorage (se borra al cerrar el navegador) salvo que el usuario marque
// «Recordar sesión», que la guarda en localStorage.
const almacen = () => localStorage.getItem('sesion') ? localStorage : sessionStorage
export const sesion = () => JSON.parse(sessionStorage.getItem('sesion') || localStorage.getItem('sesion') || 'null')
export function guardarSesion(datos, recordar) {
  const destino = recordar === undefined ? almacen() : recordar ? localStorage : sessionStorage
  sessionStorage.removeItem('sesion'); localStorage.removeItem('sesion')
  destino.setItem('sesion', JSON.stringify(datos))
}
// Cambia datos de la sesión guardada (por ejemplo, el ícono del perfil) y avisa a la app para que los muestre.
export function actualizarSesion(cambios) {
  const actual = sesion()
  if (!actual) return
  const destino = localStorage.getItem('sesion') ? localStorage : sessionStorage
  destino.setItem('sesion', JSON.stringify({ ...actual, ...cambios }))
  window.dispatchEvent(new Event('sesion'))
}
// motivo «expirada»: la sesión se cerró sola (venció o se inició sesión en otro equipo). La pantalla de ingreso lo explica.
export function terminar(motivo) {
  if (motivo) sessionStorage.setItem('nx-salida', motivo)
  sessionStorage.removeItem('sesion')
  localStorage.removeItem('sesion')
  window.dispatchEvent(new Event('salir'))
}
api.interceptors.request.use(config => {
  const actual = sesion()
  if (actual) config.headers.Authorization = 'Bearer ' + actual.access
  return config
})
let renovando
api.interceptors.response.use(res => res, async error => {
  const config = error.config
  const actual = sesion()
  if (!actual || error.response?.status !== 401 || config.reintento || config.url === 'auth/login/') throw error
  config.reintento = true
  try {
    renovando ??= authApi.post('auth/refrescar/', { refresh: actual.refresh }).finally(() => { renovando = null })
    const { data } = await renovando
    if (sesion()?.refresh !== actual.refresh) throw error
    guardarSesion({ ...actual, access: data.access })
    return api(config)
  } catch (fallo) {
    if (sesion()?.refresh === actual.refresh) terminar('expirada')
    throw fallo
  }
})
export function mensaje(error) {
  const data = error.response?.data
  if (!data) return error.message
  // Una página de error (HTML) o texto suelto no se muestra: se explica con el código de la respuesta.
  if (typeof data !== 'object') return `El servidor respondió con un error inesperado (código ${error.response.status}).`
  if (data.detail) return data.detail
  return Object.values(data).flat().join(' · ')
}


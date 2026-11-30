import { actualizarSesion, api, sesion } from '../api'
import { elegirTema, temaGuardado } from '../utils/tema'

// Preferencias guardadas en la cuenta: acompañan al usuario en cualquier dispositivo. La sesión guarda una copia
// para usarlas al instante; el servidor es el que manda y revisa cada valor.
export const NUEVAS_POR_DIA = [5, 10, 15]
export const preferencias = () => sesion()?.preferencias || {}
export const animacionesActivas = () => preferencias().animaciones !== false

function aplicar(prefs, cambios) {
  actualizarSesion({ preferencias: prefs })
  if ('tema' in cambios) elegirTema(temaGuardado())
}

// Guarda uno o varios cambios. Se ven de inmediato; si el servidor los rechaza, se deshacen y se lanza el error.
export async function guardarPreferencias(cambios) {
  const antes = preferencias()
  aplicar({ ...antes, ...cambios }, cambios)
  try {
    const { data } = await api.patch('preferencias/', cambios)
    actualizarSesion({ preferencias: data })
    return data
  } catch (error) {
    aplicar(antes, cambios)
    throw error
  }
}

// Claves que antes vivían solo en el navegador. La primera vez que un estudiante entra con esta versión, su cuenta
// adopta los avisos que ya había ocultado y la guía ya vista; después se borran del navegador. El tema no se adopta:
// en un equipo compartido podría ser la elección de otra persona.
const ANTIGUAS = { avisos: 'nx-avisos-cerrados', guia: 'nx-bienvenida-pasos' }
function adoptarAntiguas(remotas) {
  const adoptar = {}
  try {
    const avisos = JSON.parse(localStorage.getItem(ANTIGUAS.avisos) || '[]')
    if (!('avisos_ocultos' in remotas) && Array.isArray(avisos) && avisos.length)
      adoptar.avisos_ocultos = avisos.filter(n => Number.isInteger(n) && n > 0).slice(-50)
    if (!('bienvenida' in remotas) && localStorage.getItem(ANTIGUAS.guia) === '1') adoptar.bienvenida = true
    Object.values(ANTIGUAS).forEach(c => localStorage.removeItem(c))
  } catch { /* sin almacenamiento */ }
  if (!adoptar.avisos_ocultos?.length) delete adoptar.avisos_ocultos
  return adoptar
}

// Trae las preferencias de la cuenta (al entrar y al abrir la app) y las aplica en este dispositivo.
export async function sincronizarPreferencias() {
  let { data } = await api.get('preferencias/')
  if (!sesion()?.admin) {
    const adoptar = adoptarAntiguas(data)
    if (Object.keys(adoptar).length) data = (await api.patch('preferencias/', adoptar)).data
  }
  actualizarSesion({ preferencias: data })
  elegirTema(temaGuardado())
  return data
}

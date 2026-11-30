import { useEffect, useState } from 'react'
import { sesion } from '../api'

// Tema de la interfaz: «hora» (según la hora de Perú), «claro», «oscuro» o «sistema» (preferencia del equipo).
// La elección se guarda en la cuenta (services/preferencias.js) y este navegador guarda una copia para pintar la
// página antes de iniciar sesión. Sin elección, las cuentas de estudiante usan «hora» y el resto «sistema».
// index.html aplica la misma regla antes de dibujar la página para que no parpadee.
const CLAVE = 'nx-tema'
export const TEMAS = [['hora', 'Según la hora', 'clock'], ['claro', 'Claro', 'sun'], ['oscuro', 'Oscuro', 'moon'], ['sistema', 'Sistema', 'monitor']]
const consulta = () => window.matchMedia?.('(prefers-color-scheme: dark)')

// Franjas del día en hora de Perú (Lima), sin importar la zona del equipo:
// 06:00–17:59 «Buenos días» (claro) · 18:00–19:59 «Buenas tardes» (claro) · 20:00–05:59 «Buenas noches» (oscuro).
export const ZONA = 'America/Lima'
export function franjaDelDia(ahora = new Date()) {
  const hora = Number(new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23' }).format(ahora))
  if (hora >= 6 && hora < 18) return { saludo: 'Buenos días', oscuro: false }
  if (hora >= 18 && hora < 20) return { saludo: 'Buenas tardes', oscuro: false }
  return { saludo: 'Buenas noches', oscuro: true }
}
export const fechaDeHoy = (ahora = new Date()) =>
  new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' }).format(ahora)

const porDefecto = () => { try { const s = sesion(); return s && !s.admin ? 'hora' : 'sistema' } catch { return 'sistema' } }

const valido = t => TEMAS.some(([v]) => v === t)
export function temaGuardado() {
  try {
    const s = sesion()
    if (s) return valido(s.preferencias?.tema) ? s.preferencias.tema : porDefecto()
    const t = localStorage.getItem(CLAVE)
    return valido(t) ? t : porDefecto()
  } catch { return porDefecto() }
}

export function aplicarTema(tema = temaGuardado()) {
  const oscuro = tema === 'oscuro' || (tema === 'sistema' && !!consulta()?.matches) || (tema === 'hora' && franjaDelDia().oscuro)
  if (oscuro) document.documentElement.setAttribute('data-theme', 'dark')
  else document.documentElement.removeAttribute('data-theme')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#15100C' : '#FFF8F1')
}

// Aplica el tema en este navegador y avisa a los selectores. Para guardarlo en la cuenta, usar guardarPreferencias.
const avisos = new Set()
export function elegirTema(tema) {
  try { localStorage.setItem(CLAVE, tema) } catch { /* sin almacenamiento, el tema dura hasta recargar */ }
  aplicarTema(tema)
  avisos.forEach(f => f(tema))
}

// Hook para los selectores: devuelve el tema elegido y la función para cambiarlo.
export function useTema() {
  const [tema, setTema] = useState(temaGuardado)
  useEffect(() => {
    avisos.add(setTema)
    return () => { avisos.delete(setTema) }
  }, [])
  return [tema, elegirTema]
}

// «sistema» sigue al equipo cuando cambia entre claro y oscuro; «hora» se revisa cada minuto para cambiar
// solo a las 06:00 y a las 20:00 (hora de Perú) aunque la página quede abierta.
export function seguirSistema() {
  const c = consulta()
  const cambio = () => { if (temaGuardado() === 'sistema') aplicarTema('sistema') }
  c?.addEventListener?.('change', cambio)
  setInterval(() => { if (temaGuardado() === 'hora') aplicarTema('hora') }, 60 * 1000)
}

// Saludo según la franja, que se actualiza solo al cambiar de franja.
export function useFranja() {
  const [franja, setFranja] = useState(franjaDelDia)
  useEffect(() => {
    const t = setInterval(() => setFranja(f => { const n = franjaDelDia(); return n.saludo === f.saludo ? f : n }), 60 * 1000)
    return () => clearInterval(t)
  }, [])
  return franja
}

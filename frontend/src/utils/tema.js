import { useEffect, useState } from 'react'

// Tema de la interfaz: «claro», «oscuro» o «sistema» (sigue la preferencia del equipo).
// La elección se guarda en este navegador. index.html aplica el mismo valor antes de dibujar la página.
const CLAVE = 'nx-tema'
export const TEMAS = [['claro', 'Claro', 'sun'], ['oscuro', 'Oscuro', 'moon'], ['sistema', 'Sistema', 'monitor']]
const consulta = () => window.matchMedia?.('(prefers-color-scheme: dark)')

export function temaGuardado() {
  try { const t = localStorage.getItem(CLAVE); return TEMAS.some(([v]) => v === t) ? t : 'sistema' } catch { return 'sistema' }
}

export function aplicarTema(tema = temaGuardado()) {
  const oscuro = tema === 'oscuro' || (tema === 'sistema' && !!consulta()?.matches)
  if (oscuro) document.documentElement.setAttribute('data-theme', 'dark')
  else document.documentElement.removeAttribute('data-theme')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#15100C' : '#FFF8F1')
}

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

// Si el tema es «sistema», se actualiza solo cuando el equipo cambia entre claro y oscuro.
export function seguirSistema() {
  const c = consulta()
  const cambio = () => { if (temaGuardado() === 'sistema') aplicarTema('sistema') }
  c?.addEventListener?.('change', cambio)
}

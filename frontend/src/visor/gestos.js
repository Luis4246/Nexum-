// Estado compartido de los gestos del visor (lápiz apoyado y dos dedos), para que la página, la vista Hojas y el
// zoom no se pisen entre sí.

// «Solo lápiz»: mientras el lápiz toca la pantalla (y un instante después), la palma apoyada no mueve la hoja
// ni empieza un zoom.
let lapizHasta = 0
// Dos dedos: mientras dura el gesto (y un instante después) el dedo que queda no dibuja ni pasa de hoja.
let dosDedosHasta = 0

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', e => { if (e.pointerType === 'pen') lapizHasta = Infinity }, true)
  const soltarLapiz = e => { if (e.pointerType === 'pen') lapizHasta = performance.now() + 400 }
  window.addEventListener('pointerup', soltarLapiz, true)
  window.addEventListener('pointercancel', soltarLapiz, true)
}

export const lapizApoyado = () => performance.now() < lapizHasta
export const dosDedosRecientes = () => performance.now() < dosDedosHasta
export const EVENTO_DOS_DEDOS = 'nx-dos-dedos'
export function empiezanDosDedos() {
  dosDedosHasta = Infinity
  window.dispatchEvent(new Event(EVENTO_DOS_DEDOS))
}
export function terminanDosDedos() { dosDedosHasta = performance.now() + 400 }

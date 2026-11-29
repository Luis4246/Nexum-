import { useEffect, useState } from 'react'

// Modo de entrada del visor:
//  - mouse: selección de texto clásica para resaltar y subrayar.
//  - tactil: se resalta barriendo con el dedo o el lápiz; el resaltado se ajusta a palabras completas.
//  - lapiz: solo el lápiz anota; los dedos solo desplazan la página.
// Si no hay preferencia guardada, las pantallas táctiles empiezan en «tactil».
export const ENTRADAS = [['mouse', 'Mouse', 'mouse'], ['tactil', 'Táctil', 'hand'], ['lapiz', 'Solo lápiz', 'pen-tool']]
const tactil = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

function leer(clave, valido, porDefecto) {
  try { const v = localStorage.getItem(clave); return valido(v) ? v : porDefecto } catch { return porDefecto }
}
export function guardarPreferencia(clave, valor) {
  try { localStorage.setItem(clave, String(valor)) } catch { /* sin almacenamiento: la preferencia dura la visita */ }
}
export const preferencia = (clave, opciones, porDefecto) => leer(clave, v => opciones.includes(v), porDefecto)

export default function useEntrada() {
  const [entrada, setEntrada] = useState(() => preferencia('nx-entrada', ENTRADAS.map(e => e[0]), tactil() ? 'tactil' : 'mouse'))
  const [lapizVisto, setLapizVisto] = useState(() => leer('nx-lapiz-visto', v => v === '1', null) === '1')
  // La primera vez que se usa un lápiz se recuerda, para ofrecer el modo «Solo lápiz».
  useEffect(() => {
    if (lapizVisto) return
    const ver = e => { if (e.pointerType === 'pen') { setLapizVisto(true); guardarPreferencia('nx-lapiz-visto', 1) } }
    window.addEventListener('pointerdown', ver, true)
    return () => window.removeEventListener('pointerdown', ver, true)
  }, [lapizVisto])
  const elegir = v => { setEntrada(v); guardarPreferencia('nx-entrada', v) }
  return [entrada, elegir, lapizVisto]
}

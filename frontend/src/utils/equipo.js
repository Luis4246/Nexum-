import { guardarPreferencia } from '../visor/useEntrada'

// «¿Desde dónde estudias?»: el estudiante dice qué equipo usa y el visor queda listo para él
// (modo de marcar, vista y zoom). Se guarda en el navegador porque depende del equipo, no de la cuenta:
// el mismo estudiante puede usar la laptop en casa y la tablet en clase.
const CLAVE = 'nx-equipo'

export const EQUIPOS = [
  ['computador', 'Laptop o computadora', 'laptop'],
  ['celular', 'Celular', 'smartphone'],
  ['tablet', 'Tablet', 'tablet'],
]
export const TABLETS = [
  ['ipad', 'iPad con Apple Pencil', 'pen-tool'],
  ['samsung', 'Samsung con S Pen', 'pen-tool'],
  ['lapiz', 'Otra tablet con lápiz', 'pencil'],
  ['dedo', 'Tablet sin lápiz (con el dedo)', 'hand'],
]

// Cómo queda el visor con cada opción. entrada: mouse | tactil | lapiz («Solo lápiz»).
export const PERFILES = {
  computador: { nombre: 'Laptop o computadora', icono: 'laptop', entrada: 'mouse', vista: 'continua', zoom: 1, consejos: [
    'Para resaltar, elige el resaltador y selecciona el texto con el mouse.',
    'Ctrl + rueda del mouse (o pellizcar en el touchpad) acerca y aleja el documento.',
    'Pulsa ? dentro del visor para ver todos los atajos de teclado.'] },
  celular: { nombre: 'Celular', icono: 'smartphone', entrada: 'tactil', vista: 'continua', zoom: 1, consejos: [
    'Para resaltar, elige el resaltador y pasa el dedo sobre el texto.',
    'Pellizca con dos dedos para acercar; con dos dedos juntos te desplazas por la hoja.',
    'Gira el celular para leer la hoja más grande.'] },
  ipad: { nombre: 'iPad con Apple Pencil', icono: 'pen-tool', entrada: 'lapiz', vista: 'continua', zoom: 1, consejos: [
    'El Apple Pencil escribe y resalta; el dedo solo desplaza la hoja, así la mano apoyada no marca.',
    'Pellizca con dos dedos para acercar, aunque tengas el lápiz elegido.',
    'Para borrar, elige la goma: «Borrar una parte» corta solo por donde pasas.'] },
  samsung: { nombre: 'Samsung con S Pen', icono: 'pen-tool', entrada: 'lapiz', vista: 'continua', zoom: 1, consejos: [
    'El S Pen escribe y resalta; el dedo solo desplaza la hoja, así la mano apoyada no marca.',
    'Mantén apretado el botón lateral del S Pen para borrar sin ir a la barra.',
    'Pellizca con dos dedos para acercar, aunque tengas el lápiz elegido.'] },
  lapiz: { nombre: 'Tablet con lápiz', icono: 'pencil', entrada: 'lapiz', vista: 'continua', zoom: 1, consejos: [
    'El lápiz escribe y resalta; el dedo solo desplaza la hoja.',
    'Si tu lápiz tiene goma en el otro extremo, úsala para borrar.',
    'Pellizca con dos dedos para acercar, aunque tengas el lápiz elegido.'] },
  dedo: { nombre: 'Tablet con el dedo', icono: 'hand', entrada: 'tactil', vista: 'continua', zoom: 1, consejos: [
    'Para resaltar, elige el resaltador y pasa el dedo sobre el texto.',
    'Pellizca con dos dedos para acercar; con dos dedos juntos te desplazas por la hoja.',
    'Para borrar, elige la goma y pasa el dedo por encima de lo que quieras quitar.'] },
}

const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent)
const ipad = () => /iPad/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1)

// Equipo probable según el navegador. Solo sirve para marcar una opción como «Detectado»: el estudiante elige.
export function detectarEquipo() {
  const u = ua()
  if (ipad()) return { equipo: 'tablet', tablet: 'ipad' }
  if (/iPhone|iPod/.test(u) || (/Android/.test(u) && /Mobile/.test(u))) return { equipo: 'celular' }
  if (/Android/.test(u)) return { equipo: 'tablet', tablet: /SM-[TPX]|Samsung/i.test(u) ? 'samsung' : null }
  return { equipo: 'computador' }
}

export function equipoGuardado() {
  try { const v = localStorage.getItem(CLAVE); return PERFILES[v] ? v : null } catch { return null }
}

// Se pregunta una sola vez por equipo: al elegir o al cerrar con «Ahora no».
export function marcarEquipoVisto() { guardarPreferencia(CLAVE + '-visto', 1) }
export function preguntarEquipo() {
  if (equipoGuardado()) return false
  try { return localStorage.getItem(CLAVE + '-visto') !== '1' } catch { return false }
}

// Guarda la elección y deja el visor listo: modo de marcar, vista y zoom.
export function aplicarEquipo(clave) {
  const p = PERFILES[clave]
  if (!p) return
  guardarPreferencia(CLAVE, clave); marcarEquipoVisto()
  guardarPreferencia('nx-entrada', p.entrada)
  guardarPreferencia('nx-vista2', p.vista)
  guardarPreferencia('nx-zoom', p.zoom)
}

// Aviso para que un visor ya abierto tome la nueva configuración sin recargar.
export const EVENTO_EQUIPO = 'nx-equipo'
export function avisarEquipo(clave) { window.dispatchEvent(new CustomEvent(EVENTO_EQUIPO, { detail: PERFILES[clave] })) }

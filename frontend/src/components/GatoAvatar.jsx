// Ícono del perfil del estudiante: la cabeza del gato del logo con un pelaje y un accesorio.
// Se guarda en la cuenta como «pelaje:accesorio» (las mismas listas valida el servidor en estudio.py).
// El dibujo usa colores fijos para verse igual en tema claro y oscuro.
const LINEA = '#2B1B11'

export const PELAJES = [
  ['naranja', 'Naranja', '#E8730F', '#FFEAD5'],
  ['gris', 'Gris', '#9AA3AD', '#E9ECEF'],
  ['negro', 'Negro', '#3A2E28', '#E6DED7'],
  ['crema', 'Crema', '#F3E2C7', '#FBF3E6'],
  ['cafe', 'Café', '#9A6038', '#F1E2D3'],
  ['atigrado', 'Atigrado', '#D8892F', '#FDE8C8'],
  ['blanco', 'Blanco', '#FFFFFF', '#EFE7DE'],
]

// Cada accesorio: [clave, nombre, dibujo detrás de la cabeza, dibujo delante, ojos cerrados].
export const ACCESORIOS = [
  ['lentes', 'Lentes', null, null],
  ['birrete', 'Birrete', null, <>
    <path d="M21 14 32 9.6 43 14 32 18.4Z" fill={LINEA} />
    <path d="M26 16.2v3q6 2.4 12 0v-3" fill={LINEA} />
    <path d="M43 14v6" stroke="#F5B041" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="43" cy="20.6" r="1.3" fill="#F5B041" /></>],
  ['lapiz', 'Lápiz', <>
    <path d="M40 5.5 50.5 16" stroke="#F5B041" strokeWidth="3.6" strokeLinecap="round" />
    <path d="M38.6 4.1 40 5.5" stroke={LINEA} strokeWidth="3.6" strokeLinecap="round" /></>, null],
  ['audifonos', 'Audífonos', null, <>
    <path d="M12.5 26q0-15.5 19.5-15.5T51.5 26" fill="none" stroke={LINEA} strokeWidth="2.4" />
    <rect x="9.6" y="23" width="5.4" height="9" rx="2.4" fill="#A78CDB" stroke={LINEA} strokeWidth="1.8" />
    <rect x="49" y="23" width="5.4" height="9" rx="2.4" fill="#A78CDB" stroke={LINEA} strokeWidth="1.8" /></>],
  ['dormilon', 'Dormilón', null, <>
    <text x="47" y="12" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight="800" fontSize="7" fill={LINEA}>z</text>
    <text x="51.5" y="7.5" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight="800" fontSize="5" fill={LINEA}>z</text></>, true],
  ['brillante', 'Brillante', null, <>
    <path fill="#F5B041" stroke={LINEA} strokeWidth="1" d="M49 3.5c.5 3 1.6 4.1 4.6 4.6-3 .5-4.1 1.6-4.6 4.6-.5-3-1.6-4.1-4.6-4.6 3-.5 4.1-1.6 4.6-4.6Z" />
    <path fill="#F5B041" d="M12 6c.3 1.7.9 2.3 2.6 2.6-1.7.3-2.3.9-2.6 2.6-.3-1.7-.9-2.3-2.6-2.6C11.1 8.3 11.7 7.7 12 6Z" /></>],
  ['mono', 'Moño', null, <>
    <path d="M16 15 9 9.6v10.8Z" fill="#EE91C0" stroke={LINEA} strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M16 15 23 9.6v10.8Z" fill="#EE91C0" stroke={LINEA} strokeWidth="1.6" strokeLinejoin="round" />
    <circle cx="16" cy="15" r="2.4" fill="#EE91C0" stroke={LINEA} strokeWidth="1.6" /></>],
]

const buscar = (lista, clave) => lista.find(([c]) => c === clave)

// «gris:birrete» → { pelaje, accesorio } con las claves válidas, o null si no hay ícono o no es válido.
export function leerIcono(icono) {
  const [p, a] = String(icono || '').split(':')
  return buscar(PELAJES, p) && buscar(ACCESORIOS, a) ? { pelaje: p, accesorio: a } : null
}

export default function GatoAvatar({ pelaje = 'naranja', accesorio = 'lentes', size = 32, className = '', titulo }) {
  const [, , piel, fondo] = buscar(PELAJES, pelaje) || PELAJES[0]
  const [, , detras, delante, dormido] = buscar(ACCESORIOS, accesorio) || ACCESORIOS[0]
  const atributos = titulo ? { role: 'img', 'aria-label': titulo } : { 'aria-hidden': true }
  return <span className={'nx-gato-avatar ' + className} style={{ width: size, height: size, background: fondo }} {...atributos}>
    <svg width={size * 0.92} height={size * 0.92 * 38 / 48} viewBox="8 4 48 38" focusable="false">
      {detras}
      <path d="M15 37 13.5 12.5 23 19q9-3 18 0l9.5-6.5L49 37Z" fill={piel} stroke={LINEA} strokeWidth="2.4" strokeLinejoin="round" />
      {pelaje === 'atigrado' && <path d="M27.5 18.4v2.6M32 17.6v3M36.5 18.4v2.6" stroke={LINEA} strokeWidth="1.5" strokeLinecap="round" />}
      <circle cx="26" cy="27" r="5.2" fill="#FFF8F1" stroke={LINEA} strokeWidth="2.4" />
      <circle cx="38" cy="27" r="5.2" fill="#FFF8F1" stroke={LINEA} strokeWidth="2.4" />
      <path d="M31.2 27h1.6" stroke={LINEA} strokeWidth="2.4" strokeLinecap="round" />
      {dormido
        ? <path d="M23.6 27.6q2.4 2.4 4.8 0M35.6 27.6q2.4 2.4 4.8 0" fill="none" stroke={LINEA} strokeWidth="1.8" strokeLinecap="round" />
        : <><circle cx="26.6" cy="29" r="1.8" fill={LINEA} /><circle cx="38.6" cy="29" r="1.8" fill={LINEA} /></>}
      <path d="M30.6 33h2.8L32 34.4Z" fill={LINEA} />
      {delante}
    </svg>
  </span>
}

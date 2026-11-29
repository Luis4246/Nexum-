// Formatos en español de Chile, como en el diseño: «12 nov 2026», «2,4 MB».
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']

export function fecha(valor) {
  if (!valor) return ''
  const d = new Date(valor)
  return `${String(d.getDate()).padStart(2, '0')} ${MESES[d.getMonth()]} ${d.getFullYear()}`
}

export function tamano(bytes) {
  if (bytes == null) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

export function iniciales(nombre = '') {
  const partes = nombre.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean)
  return ((partes[0]?.[0] || '') + (partes[1]?.[0] || partes[0]?.[1] || '')).toUpperCase() || '··'
}

export function plural(n, uno, varios) {
  return `${n} ${n === 1 ? uno : varios}`
}

// Nombre para mostrar de una cuenta: su nombre si lo tiene; si no, su usuario de acceso.
export const nombreCuenta = c => c?.nombre || c?.codigo || ''

// «12 nov 2026, 18:30»
export function fechaHora(valor) {
  if (!valor) return ''
  const d = new Date(valor)
  return `${fecha(valor)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// «hace un momento», «hace 5 min», «hace 3 h», «ayer», «hace 4 días»; desde una semana, la fecha.
export function relativo(valor, ahora = new Date()) {
  if (!valor) return ''
  const d = new Date(valor), minutos = Math.round((ahora - d) / 60000)
  if (minutos < 1) return 'hace un momento'
  if (minutos < 60) return `hace ${minutos} min`
  if (minutos < 24 * 60) return `hace ${Math.round(minutos / 60)} h`
  const inicio = x => new Date(x.getFullYear(), x.getMonth(), x.getDate())
  const dias = Math.round((inicio(ahora) - inicio(d)) / 86400000)
  if (dias === 1) return 'ayer'
  if (dias < 7) return `hace ${dias} días`
  return fecha(valor)
}

// Borrador por partes (como Samsung Notes o GoodNotes): corta trazos y resaltados solo donde pasa la goma.
// La goma es una sucesión de círculos en píxeles de la hoja; las anotaciones guardan coordenadas relativas (0 a 1).

const redondear = v => Math.round(v * 10000) / 10000

// Tamaños de la goma: radio en píxeles de pantalla (no cambia con el zoom, como en las apps de notas).
export const RADIOS_GOMA = [6, 14, 28]

// Tramo [t1, t2] del segmento A→B que queda dentro del círculo (c, R), o null.
function dentro(ax, ay, bx, by, cx, cy, R) {
  const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy
  const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - R * R
  if (a < 1e-9) return c <= 0 ? [0, 1] : null
  const disc = b * b - 4 * a * c
  if (disc < 0) return null
  const s = Math.sqrt(disc), t1 = (-b - s) / (2 * a), t2 = (-b + s) / (2 * a)
  if (t2 < 0 || t1 > 1) return null
  return [Math.max(0, t1), Math.min(1, t2)]
}

// Partes del segmento que sobreviven a todos los círculos: lista de [t1, t2] ordenada.
function quedan(ax, ay, bx, by, circulos, R) {
  const fuera = circulos.map(([cx, cy]) => dentro(ax, ay, bx, by, cx, cy, R)).filter(Boolean).sort((p, q) => p[0] - q[0])
  if (!fuera.length) return null
  const partes = []
  let t = 0
  for (const [a, b] of fuera) { if (a > t) partes.push([t, a]); t = Math.max(t, b) }
  if (t < 1) partes.push([t, 1])
  return partes
}

// Círculos intermedios entre dos posiciones de la goma, para que un movimiento rápido no deje huecos.
export function recorrido(desde, hasta, radio) {
  if (!desde) return [hasta]
  const d = Math.hypot(hasta[0] - desde[0], hasta[1] - desde[1]), pasos = Math.max(1, Math.ceil(d / (radio / 2)))
  return Array.from({ length: pasos }, (_, i) => [desde[0] + (hasta[0] - desde[0]) * (i + 1) / pasos, desde[1] + (hasta[1] - desde[1]) * (i + 1) / pasos])
}

// Corta un trazo (puntos relativos) con los círculos. Devuelve null si no lo toca, o la lista de pedazos que quedan.
function cortarPuntos(puntos, grosor, circulos, radio, W, H) {
  const R = radio + Math.max(0.5, grosor * W / 2)
  const px = puntos.map(([x, y]) => [x * W, y * H])
  const pedazos = []
  let actual = null, tocado = false
  const cerrar = () => { if (actual && actual.length > 1) pedazos.push(actual); actual = null }
  const agregar = p => { const r = [redondear(p[0] / W), redondear(p[1] / H)]; if (!actual) actual = [r]; else actual.push(r) }
  for (let i = 1; i < px.length; i++) {
    const [a, b] = [px[i - 1], px[i]]
    const partes = quedan(a[0], a[1], b[0], b[1], circulos, R)
    if (!partes) { if (!actual) agregar(a); agregar(b); continue }
    tocado = true
    for (const [t1, t2] of partes) {
      const p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1], p2 = [a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2]
      if (t1 > 0) { cerrar(); agregar(p1) } else if (!actual) agregar(p1)
      agregar(p2)
      if (t2 < 1) cerrar()
    }
    if (!partes.length) cerrar()
  }
  cerrar()
  if (!tocado) return null
  // Un pedazo de menos de un píxel no se ve: se descarta.
  return pedazos.filter(p => p.some(([x, y]) => Math.hypot((x - p[0][0]) * W, (y - p[0][1]) * H) > 1))
}

// Dibujo o lápiz: cada pedazo que queda pasa a ser una anotación propia (como un trazo nuevo).
export function cortarTrazo(a, circulos, radio, W, H) {
  let tocada = false
  const pedazos = []
  for (const t of a.trazos) {
    const r = cortarPuntos(t.puntos, t.grosor, circulos, radio, W, H)
    if (r === null) pedazos.push([t]); else { tocada = true; r.forEach(puntos => pedazos.push([{ puntos, grosor: t.grosor }])) }
  }
  if (!tocada) return null
  return pedazos.map(trazos => ({ tipo: a.tipo, pagina: a.pagina, color: a.color, trazos }))
}

// Palabras de la capa de texto con su rectángulo en pantalla (para cortar resaltados por palabras completas).
export function palabrasDe(divs) {
  const lista = []
  for (const span of divs) {
    const nodo = span.firstChild
    if (!nodo?.data) continue
    const re = /\S+/g
    let m
    while ((m = re.exec(nodo.data))) {
      const rango = document.createRange()
      rango.setStart(nodo, m.index); rango.setEnd(nodo, m.index + m[0].length)
      const r = rango.getBoundingClientRect()
      if (r.width && r.height) lista.push({ nodo, inicio: m.index, fin: m.index + m[0].length, r })
    }
  }
  return lista
}

// Margen (px) alrededor de una palabra o renglón para considerar que el puntero lo toca.
const MARGEN = 3
const contiene = (r, [x, y], m = MARGEN) => x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m

// Resaltado o subrayado. Con la goma importa solo dónde está el puntero (no el tamaño del círculo), así nunca se
// tocan las líneas vecinas:
//  - «parte»: se quita la palabra bajo el puntero; al mantener y deslizar, cada palabra por la que pasa.
//  - «entera»: se quita el renglón completo de la marca bajo el puntero; al deslizar, cada renglón por el que pasa.
// Cada grupo seguido de palabras que queda es un resaltado nuevo, ajustado a palabras completas y con su propio texto
// (para Mis resaltados y el Repaso). «puntos» son posiciones del puntero en pantalla; «hoja», el rectángulo de la página.
export function cortarResaltado(a, palabras, puntos, modo, hoja, rangoARectangulos, textoDe = r => r.toString().replace(/\s+/g, ' ').trim()) {
  const W = hoja.width, H = hoja.height
  const enPantalla = a.rectangulos.map(([x, y, w, h]) => ({ left: hoja.left + x * W, top: hoja.top + y * H, right: hoja.left + (x + w) * W, bottom: hoja.top + (y + h) * H }))
  const tocados = enPantalla.filter(r => puntos.some(p => contiene(r, p)))
  if (!tocados.length) return null
  // Renglones tocados: la franja vertical de cada rectángulo tocado (un renglón puede tener más de un rectángulo).
  const enRenglon = r => tocados.some(t => Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top) > Math.min(r.bottom - r.top, t.bottom - t.top) * 0.5)
  // Palabras de esta marca: su centro cae dentro de uno de sus rectángulos.
  const centro = p => [(p.r.left + p.r.right) / 2, (p.r.top + p.r.bottom) / 2]
  const propias = palabras.filter(p => enPantalla.some(r => contiene(r, centro(p), 0)))
  if (!propias.length) {
    // Sin capa de texto: se quitan los renglones tocados.
    const resto = a.rectangulos.filter((_, i) => !enRenglon(enPantalla[i]))
    return resto.length ? [{ ...sinIds(a), hereda: a.id ?? a.hereda, rectangulos: resto }] : []
  }
  let borrar
  if (modo === 'entera') borrar = p => enRenglon(p.r)
  else {
    // La palabra bajo el puntero; si el puntero cae en el espacio entre dos palabras del renglón, la más cercana.
    const elegidas = new Set()
    for (const q of puntos) {
      if (!tocados.some(r => contiene(r, q))) continue
      const encima = propias.find(p => contiene(p.r, q, 1))
      if (encima) { elegidas.add(encima); continue }
      let cerca = null, d = 10
      for (const p of propias) {
        if (q[1] < p.r.top - MARGEN || q[1] > p.r.bottom + MARGEN) continue
        const dx = Math.max(p.r.left - q[0], 0, q[0] - p.r.right)
        if (dx < d) { d = dx; cerca = p }
      }
      if (cerca) elegidas.add(cerca)
    }
    borrar = p => elegidas.has(p)
  }
  const grupos = []
  let grupo = []
  for (const p of propias) {
    if (borrar(p)) { if (grupo.length) grupos.push(grupo); grupo = [] } else grupo.push(p)
  }
  if (grupo.length) grupos.push(grupo)
  if (grupos.length === 1 && grupos[0].length === propias.length) return null   // el puntero quedó entre palabras
  return grupos.map(g => {
    const rango = document.createRange()
    rango.setStart(g[0].nodo, g[0].inicio); rango.setEnd(g.at(-1).nodo, g.at(-1).fin)
    const rectangulos = rangoARectangulos(rango)
    const texto = textoDe(rango)
    // «hereda»: el servidor copia a cada pedazo el avance del Repaso que tenía el resaltado original.
    return rectangulos.length && texto ? { ...sinIds(a), hereda: a.id ?? a.hereda, texto: texto.slice(0, 10000), rectangulos: rectangulos.slice(0, 500) } : null
  }).filter(Boolean)
}

function sinIds(a) {
  const { id, temp, local, creado_en, version_documento, ...resto } = a
  return resto
}

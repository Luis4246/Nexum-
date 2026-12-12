// Cálculos del visor que no dependen de React: búsqueda sin tildes, texto de cada página,
// rectángulos de una selección y qué anotación hay bajo un punto (para el borrador del lápiz).
// Todas las coordenadas de anotaciones son relativas a la página (0 a 1).

const redondear = v => Math.round(v * 10000) / 10000

// Normaliza para buscar sin distinguir mayúsculas ni tildes, y junta espacios seguidos.
// «mapa[j]» dice de qué posición del texto original salió el carácter j del texto normalizado.
export function normalizar(texto) {
  let t = ''
  const mapa = []
  for (let i = 0; i < texto.length; i++) {
    let c = texto[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    if (/\s/.test(c)) { if (t.endsWith(' ') || !t) continue; c = ' ' }
    for (const letra of c) { t += letra; mapa.push(i) }
  }
  return { t, mapa }
}

// Texto de una página a partir de los elementos de pdf.js que tienen texto (los mismos y en el mismo orden
// que los fragmentos de la capa de texto). Un salto de línea del PDF se cuenta como un espacio.
export function textoDePagina(items) {
  let texto = ''
  const inicios = []
  for (const item of items) {
    inicios.push(texto.length)
    texto += item.str
    if (item.hasEOL) texto += ' '
  }
  return { texto, inicios }
}

// Coincidencias de «consulta» en un texto: lista de [inicio, fin) en el texto original.
export function coincidencias(texto, consulta) {
  const q = normalizar(consulta).t.trim()
  if (q.length < 2) return []
  const { t, mapa } = normalizar(texto)
  const encontradas = []
  for (let j = t.indexOf(q); j !== -1; j = t.indexOf(q, j + q.length)) encontradas.push([mapa[j], mapa[j + q.length - 1] + 1])
  return encontradas
}

// Rectángulos relativos a la hoja de un rango del documento (selección del mouse o barrido con el dedo).
export function rectangulosDeRango(rango, hoja) {
  const l = hoja.getBoundingClientRect()
  return [...rango.getClientRects()].map(r => {
    const x = Math.max(r.left, l.left), y = Math.max(r.top, l.top)
    return [(x - l.left) / l.width, (y - l.top) / l.height, (Math.min(r.right, l.right) - x) / l.width, (Math.min(r.bottom, l.bottom) - y) / l.height]
  }).filter(r => r[2] > 0.001 && r[3] > 0.001).map(r => r.map(redondear))
}

// Fragmento de la capa de texto más cercano a un punto de la pantalla y la posición aproximada dentro de él.
function fragmentoEn(fragmentos, x, y) {
  let mejor = null, distancia = Infinity
  for (const span of fragmentos) {
    const nodo = span.firstChild
    if (!nodo?.length) continue
    const r = span.getBoundingClientRect()
    const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
    const d = dy * 4 + dx  // pesa más estar en la misma línea
    if (d < distancia) { distancia = d; mejor = { span, nodo, r } }
  }
  if (!mejor) return null
  const proporcion = Math.min(1, Math.max(0, (x - mejor.r.left) / mejor.r.width))
  return { nodo: mejor.nodo, offset: Math.round(proporcion * mejor.nodo.length) }
}

// Rango de palabras completas entre dos puntos de la pantalla (resaltado por barrido con dedo o lápiz).
// Texto de un rango de la capa de texto, con un espacio donde termina cada renglón del PDF (la capa de texto no
// tiene separadores entre renglones y el texto quedaría pegado: «frentesprincipales»).
export function textoDeRango(rango, divs, items) {
  let texto = ''
  divs.forEach((div, k) => {
    const nodo = div.firstChild
    if (!nodo || !rango.intersectsNode(nodo)) return
    const inicio = nodo === rango.startContainer ? rango.startOffset : 0
    const fin = nodo === rango.endContainer ? rango.endOffset : nodo.length
    if (fin <= inicio) return
    texto += nodo.data.slice(inicio, fin)
    if (items[k]?.hasEOL && !/\s$/.test(texto)) texto += ' '
  })
  return texto.replace(/\s+/g, ' ').trim()
}

export function rangoDePalabras(fragmentos, desde, hasta) {
  let a = fragmentoEn(fragmentos, desde[0], desde[1]), b = fragmentoEn(fragmentos, hasta[0], hasta[1])
  if (!a || !b) return null
  const orden = a.nodo === b.nodo ? Math.sign(b.offset - a.offset) : (a.nodo.compareDocumentPosition(b.nodo) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1)
  if (orden < 0) [a, b] = [b, a]
  const ta = a.nodo.data, tb = b.nodo.data
  let i = Math.min(a.offset, ta.length), j = Math.max(Math.min(b.offset, tb.length), 0)
  while (i > 0 && !/\s/.test(ta[i - 1])) i--
  while (j < tb.length && !/\s/.test(tb[j])) j++
  if (a.nodo === b.nodo && j <= i) return null
  const rango = document.createRange()
  rango.setStart(a.nodo, i); rango.setEnd(b.nodo, j)
  return rango.toString().trim() ? rango : null
}

// Distancia de un punto a un segmento (todo en píxeles).
function distanciaSegmento(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, largo = dx * dx + dy * dy
  const t = largo ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / largo)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

// Anotaciones que tocan el punto (x, y) relativo a la página, con una tolerancia en píxeles.
export function anotacionesEn(anotaciones, x, y, W, H, tolerancia = 8) {
  const px = x * W, py = y * H
  return anotaciones.filter(a => {
    // Las marcas de texto llegan del servidor con «trazos: []»: solo los dibujos y el lápiz se miden por sus trazos.
    if (a.trazos?.length) return a.trazos.some(t => t.puntos.some((p, i) => i > 0 &&
      distanciaSegmento(px, py, t.puntos[i - 1][0] * W, t.puntos[i - 1][1] * H, p[0] * W, p[1] * H) <= Math.max(tolerancia, t.grosor * W / 2)))
    return (a.rectangulos || []).some(([rx, ry, rw, rh]) =>
      px >= rx * W - tolerancia && px <= (rx + rw) * W + tolerancia && py >= ry * H - tolerancia && py <= (ry + rh) * H + tolerancia)
  })
}

// Colores del resaltador (los mismos de --nx-annotation-*; se guardan como hex en cada anotación).
export const COLORES = [['Amarillo', '#F7D046'], ['Verde', '#5BC98C'], ['Azul', '#4D8FF7'], ['Rosa', '#EC6FA6'], ['Tinta', '#111C30']]
export const NOMBRES_MARCADOR = { importante: 'Importante', repasar: 'Para repasar', pregunta: 'Pregunta de examen' }

// Resumen legible de una anotación para la lista del panel lateral.
export const NOMBRES_TIPO = { resaltado: 'Resaltado', subrayado: 'Subrayado', texto: 'Nota', dibujo: 'Dibujo libre', lapiz: 'Lápiz' }
export const resumen = a => a.texto || a.contenido || (a.tipo === 'dibujo' || a.tipo === 'lapiz' ? 'Trazo a mano' : '')

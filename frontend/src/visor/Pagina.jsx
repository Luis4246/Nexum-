import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { TextLayer } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { anotacionesEn, coincidencias, NOMBRES_MARCADOR, rangoDePalabras, rectangulosDeRango, textoDePagina, textoDeRango } from './geometria'
import { cortarResaltado, cortarTrazo, palabrasDe, RADIOS_GOMA, recorrido } from './borrador'
import { dosDedosRecientes, EVENTO_DOS_DEDOS, lapizApoyado } from './gestos'

// Grosor de cada herramienta de trazo, relativo al ancho de la página (S, M, L).
export const GROSORES = { dibujo: [0.008, 0.012, 0.018], lapiz: [0.0015, 0.0025, 0.004] }
const TAMANO_TEXTO = 13 / 680   // 13 px con la página a 680 px (100 %), como en el diseño.
// iPhone y iPad (iPadOS se presenta como Mac, pero con pantalla táctil), y celulares y tablets Android.
const UA = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)
const MOVIL = IOS || /Android/.test(UA)
// Tope de píxeles por lienzo. Celulares y tablets tienen poca memoria para lienzos (en iPhone y iPad, si se supera,
// las hojas salen en blanco; en Android la pestaña puede cerrarse): allí la hoja completa se dibuja con a lo sumo
// 3 millones de píxeles y la parte visible, con zoom, en un lienzo de detalle (en iPhone y iPad, hasta 5 242 880,
// el mismo tope por lienzo del visor de pdf.js; en Android, hasta 6 millones). En computadores la hoja completa usa
// hasta 4 millones (nítida hasta cerca de 170 % en pantallas comunes): con más, cada cambio de zoom ponía en pantalla
// dos o tres lienzos de 16 millones de píxeles y el navegador se congelaba un momento. Con zoom alto la nitidez la da
// el lienzo de detalle (hasta 16 millones, el límite de Safari de escritorio es de unos 16,7 millones por lienzo).
export const MAX_PIXELES = MOVIL ? 3_000_000 : 4_000_000
export const MAX_DETALLE = IOS ? 5_242_880 : MOVIL ? 6_000_000 : 16_000_000
export { NOMBRES_MARCADOR }
const porcentaje = v => v * 100 + '%'
// Captura el puntero para seguir el gesto aunque salga del elemento (si el navegador no lo permite, se sigue sin captura).
const capturar = e => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* puntero ya liberado */ } }
const redondear = v => Math.round(v * 10000) / 10000
// Un trazo se guarda al llegar a este número de puntos y sigue en uno nuevo (el servidor acepta hasta 4000).
const TOPE_PUNTOS = 3900
// Dibujos de hojas que están en pantalla. Tras un cambio de zoom, las hojas de alrededor (montadas pero fuera de la
// vista) esperan a que estos terminen: lo que se está mirando queda nítido primero.
const enPantalla = new Set()
const seVe = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth }

// Las marcas ya hechas, en su propia capa: no se vuelven a dibujar mientras se escribe ni con cada movimiento.
const CapaMarcas = memo(function CapaMarcas({ lista, W, H }) {
  return lista.map(a => {
    const clave = a.id ?? a.temp ?? 'g' + a.local
    if (a.tipo === 'resaltado') return <g key={clave} className="nx-resaltado" data-borrable>
      {a.rectangulos.map(([x, y, w, h], i) => <rect key={i} x={x * W} y={y * H} width={w * W} height={h * H} fill={a.color} fillOpacity=".45" />)}</g>
    if (a.tipo === 'subrayado') return <g key={clave} data-borrable>
      {a.rectangulos.map(([x, y, w, h], i) => <rect key={i} x={x * W} y={(y + h) * H - Math.max(1.5, W * 0.003)} width={w * W} height={Math.max(1.5, W * 0.003)} fill={a.color} />)}</g>
    if (a.tipo === 'dibujo' || a.tipo === 'lapiz') return <g key={clave} data-borrable opacity={a.tipo === 'dibujo' ? 0.5 : 1}>
      {a.trazos.map((t, i) => <polyline key={i} points={t.puntos.map(([x, y]) => `${x * W},${y * H}`).join(' ')} fill="none" stroke={a.color}
        strokeWidth={Math.max(1, t.grosor * W)} strokeLinecap="round" strokeLinejoin="round" />)}</g>
    return null
  })
})

// Una página del PDF: lienzo de pdf.js, capa de texto seleccionable, anotaciones, resultados de búsqueda,
// marcador de página y marca de agua en mosaico. Las coordenadas de las anotaciones son relativas (0 a 1),
// así se ven igual con cualquier zoom.
function Pagina({ pdf, numero, ancho, altoInicial, anotaciones, herramienta, color, grosor, editable, marca, entrada = 'mouse',
  consulta = '', activa = -1, salto = 0, marcador, goma = 'parte', tamanoGoma = 1, onCrear, onReemplazar, onTexto, onMedida, informar, irDestino, abrirWeb, alArrastrar }) {
  const hoja = useRef(null), capaLienzos = useRef(null), capaTexto = useRef(null)
  // Página de pdf.js ya cargada, su capa de texto y el lienzo dibujado (para no volver a dibujar si queda igual).
  const pag = useRef(null)
  const [cargada, setCargada] = useState(0)
  const anchoActual = useRef(ancho)
  anchoActual.current = ancho
  const detalle = useRef({ tarea: null, region: null, cv: null, espera: 0 })
  // Al salir de la página se suelta la memoria de los lienzos de inmediato (Safari en iOS la cuenta hasta que el
  // recolector de basura pasa; pdf.js hace lo mismo).
  useEffect(() => {
    const capa = capaLienzos.current, d = detalle.current
    return () => {
      clearTimeout(d.espera); d.tarea?.cancel()
      capa?.querySelectorAll('canvas').forEach(cv => { cv.width = 0; cv.height = 0 })
    }
  }, [])
  const fragmentos = useRef({ items: [], divs: [] })
  const [alto, setAlto] = useState(altoInicial ?? ancho * 1.414)
  const [listo, setListo] = useState(0)            // aumenta cada vez que la capa de texto termina de dibujarse
  // Trazo en curso: se pinta directo en el SVG una vez por cuadro, sin volver a dibujar la página con React.
  const vivo = useRef(null), lineaViva = useRef(null), limpiarViva = useRef(false)
  const cuadroBarrido = useRef(0)
  const [barrido, setBarrido] = useState(null)      // rectángulos de vista previa del resaltado por barrido
  const [entradaTexto, setEntradaTexto] = useState(null)
  const [enlaces, setEnlaces] = useState([])
  const [hallazgos, setHallazgos] = useState([])
  const gesto = useRef(null)
  const cursorGoma = useRef(null)
  // Mientras se borra, lo quitado y los pedazos que quedan se ven al instante; al soltar se guarda todo en un paso.
  const [borrando, setBorrando] = useState(null)   // { quitadas: Set de claves, nuevas: [anotaciones locales] }

  useEffect(() => {
    let activo = true
    setEnlaces([])
    async function cargar() {
      const pagina = await pdf.getPage(numero)
      const vista = pagina.getViewport({ scale: 1 })
      const elementos = await pagina.getAnnotations({ intent: 'display' })
      // Enlaces internos (a otra hoja del PDF) y a páginas web (solo http, https y mailto; el resto se ignora).
      const web = a => { try { return ['http:', 'https:', 'mailto:'].includes(new URL(a.url || a.unsafeUrl).protocol) ? (a.url || a.unsafeUrl) : null } catch { return null } }
      const utiles = elementos.filter(a => a.subtype === 'Link' && a.rect?.length === 4 && (a.dest != null || web(a)))
      if (activo) setEnlaces(utiles.map(a => {
        const [x1, y1, x2, y2] = vista.convertToViewportRectangle(a.rect)
        const caja = [Math.min(x1, x2) / vista.width, Math.min(y1, y2) / vista.height, Math.abs(x2 - x1) / vista.width, Math.abs(y2 - y1) / vista.height]
        return { id: a.id, dest: a.dest ?? null, url: a.dest == null ? web(a) : null, titulo: a.contentsObj?.str || a.titleObj?.str, caja,
          style: { left: porcentaje(caja[0]), top: porcentaje(caja[1]), width: porcentaje(caja[2]), height: porcentaje(caja[3]) } }
      }))
    }
    cargar().catch(() => { if (activo) setEnlaces([]) })
    return () => { activo = false }
  }, [pdf, numero])

  // Carga de la página: medidas y capa de texto seleccionable. La capa de texto se crea una sola vez; con el zoom
  // solo se reescala (no se vuelve a construir).
  useEffect(() => {
    let cancelado = false, texto
    pag.current = null
    async function cargar() {
      const pagina = await pdf.getPage(numero)
      // La hoja puede haberse desmontado mientras se esperaba (al desplazarse rápido en la vista continua).
      if (cancelado || !hoja.current) return
      const base = pagina.getViewport({ scale: 1 })
      onMedida?.(base.height / base.width)
      pag.current = { pagina, base, texto: null, lienzo: null }
      setCargada(c => c + 1)
      const contenido = await pagina.getTextContent()
      if (cancelado || !capaTexto.current) return
      onTexto?.(contenido.items.some(i => i.str?.trim()))
      const usado = anchoActual.current
      capaTexto.current.replaceChildren()
      texto = new TextLayer({ textContentSource: contenido, container: capaTexto.current, viewport: pagina.getViewport({ scale: usado / base.width }) })
      await texto.render()
      if (cancelado) return
      // Si el zoom cambió mientras se construía, se ajusta ahora.
      if (anchoActual.current !== usado) texto.update({ viewport: pagina.getViewport({ scale: anchoActual.current / base.width }) })
      pag.current.texto = texto
      fragmentos.current = { items: contenido.items.filter(i => i.str !== undefined), divs: texto.textDivs }
      setListo(n => n + 1)
    }
    cargar().catch(e => { if (!cancelado && e?.name !== 'RenderingCancelledException') informar(e.message) })
    return () => { cancelado = true; texto?.cancel() }
  }, [pdf, numero, informar, onTexto, onMedida])

  // Dibujo de la hoja con el ancho actual. Se dibuja en un lienzo nuevo y se reemplaza al terminar: mientras tanto
  // sigue a la vista el dibujo anterior, estirado al tamaño nuevo (nunca queda la hoja en blanco). Si el lienzo iba a
  // quedar del mismo tamaño en píxeles (zoom alto, con el tope de memoria), no se vuelve a dibujar.
  // Va antes de pintar la pantalla (useLayoutEffect): el tamaño de la hoja, la capa de texto y el dibujo cambian en
  // el mismo cuadro, sin que la hoja se vea un instante deformada o corrida.
  useLayoutEffect(() => {
    const p = pag.current
    if (!p) return
    const { pagina, base } = p
    const viewport = pagina.getViewport({ scale: ancho / base.width })
    if (altoInicial == null) setAlto(viewport.height)
    hoja.current.style.setProperty('--total-scale-factor', viewport.scale * pagina.userUnit)
    p.texto?.update({ viewport })
    escalarDetalle(ancho)
    let densidad = Math.min(window.devicePixelRatio || 1, 2)
    const area = viewport.width * viewport.height
    if (area * densidad * densidad > MAX_PIXELES) densidad = Math.sqrt(MAX_PIXELES / area)
    const w = Math.floor(viewport.width * densidad), h = Math.floor(viewport.height * densidad)
    p.densidad = densidad
    // Tras un cambio de zoom, el detalle de lo que se ve se dibuja de inmediato (sin la espera que se usa al desplazarse).
    if (p.lienzo && p.lienzo.width === w && p.lienzo.height === h) { programarDetalle(0, true); return }
    let vigente = true, render = null
    const visible = seVe(hoja.current)
    const dibujar = () => {
      if (!vigente) return
      const cv = document.createElement('canvas')
      cv.width = w; cv.height = h
      render = pagina.render({ canvas: cv, viewport, transform: [densidad, 0, 0, densidad, 0, 0] })
      const hecho = render.promise.then(() => {
        if (!vigente || !capaLienzos.current) { cv.width = 0; cv.height = 0; return }
        const viejo = p.lienzo
        if (viejo) { viejo.replaceWith(cv); viejo.width = 0; viejo.height = 0 } else capaLienzos.current.prepend(cv)
        p.lienzo = cv
        programarDetalle(0, true)
      }).catch(e => { cv.width = 0; cv.height = 0; if (vigente && e?.name !== 'RenderingCancelledException') informar(e.message) })
      if (visible) { enPantalla.add(hecho); hecho.finally(() => enPantalla.delete(hecho)) }
    }
    if (visible || !enPantalla.size) dibujar()
    else Promise.allSettled([...enPantalla]).then(() => requestAnimationFrame(dibujar))
    return () => { vigente = false; render?.cancel() }
  }, [ancho, cargada])

  // Lienzo de detalle: con zoom alto, la parte de la hoja que está en pantalla se dibuja aparte, a la resolución
  // completa del equipo, para que el texto y las líneas se vean nítidos con cualquier zoom. Se rehace al dejar
  // de moverse (no en cada cuadro) y solo si lo que se ve ya no está cubierto.
  // Con un zoom nuevo, el detalle anterior se agranda o achica junto con la hoja (se ve igual que el dibujo completo,
  // estirado) hasta que se dibuja el nuevo; así el cambio de zoom no muestra un salto de nitidez ni un hueco.
  function escalarDetalle(nuevoAncho) {
    const d = detalle.current
    clearTimeout(d.espera); d.urgente = false; d.tarea?.cancel(); d.tarea = null
    if (!d.cv || !d.region) return quitarDetalle()
    const k = nuevoAncho / d.region.ancho
    if (k === 1) return
    Object.assign(d.cv.style, { left: d.region.x0 * k + 'px', top: d.region.y0 * k + 'px',
      width: (d.region.x1 - d.region.x0) * k + 'px', height: (d.region.y1 - d.region.y0) * k + 'px' })
    d.region = { ...d.region, viejo: true }
  }
  function quitarDetalle() {
    const d = detalle.current
    clearTimeout(d.espera); d.urgente = false; d.tarea?.cancel(); d.tarea = null; d.region = null
    if (d.cv) { d.cv.remove(); d.cv.width = 0; d.cv.height = 0; d.cv = null }
  }
  // Al desplazarse se espera a que el movimiento pare (150 ms). Tras un cambio de zoom va de inmediato (urgente): el
  // desplazamiento que hace el propio zoom para dejar el punto bajo el puntero no lo vuelve a postergar.
  function programarDetalle(espera = 150, urgente = false) {
    const d = detalle.current
    if (d.urgente && !urgente) return
    clearTimeout(d.espera)
    d.urgente = urgente
    d.espera = setTimeout(() => { d.urgente = false; dibujarDetalle() }, espera)
  }
  async function dibujarDetalle() {
    const p = pag.current, h = hoja.current, d = detalle.current
    if (!p?.lienzo || !h || document.documentElement.classList.contains('nx-pellizcando')) return
    const nitidez = Math.min(window.devicePixelRatio || 1, 3)
    if (p.densidad >= nitidez * 0.95) return quitarDetalle()
    const r = h.getBoundingClientRect(), W = r.width, H = r.height
    const vis = [Math.max(0, -r.left), Math.max(0, -r.top), Math.min(W, window.innerWidth - r.left), Math.min(H, window.innerHeight - r.top)]
    if (vis[2] <= vis[0] || vis[3] <= vis[1]) return
    const a = d.region
    if (a && !a.viejo && a.ancho === anchoActual.current && a.x0 <= vis[0] + 1 && a.y0 <= vis[1] + 1 && a.x1 >= vis[2] - 1 && a.y1 >= vis[3] - 1) return
    // Se dibuja un poco más que lo visible, para que un desplazamiento corto no muestre el borde. Si con ese margen
    // no alcanza la memoria para la nitidez completa, primero se achica el margen y solo después la nitidez.
    const region = margen => {
      const mx = (vis[2] - vis[0]) * margen, my = (vis[3] - vis[1]) * margen
      return [Math.max(0, Math.floor(vis[0] - mx)), Math.max(0, Math.floor(vis[1] - my)), Math.min(W, Math.ceil(vis[2] + mx)), Math.min(H, Math.ceil(vis[3] + my))]
    }
    const cabe = ([a0, b0, a1, b1]) => (a1 - a0) * (b1 - b0) * nitidez * nitidez <= MAX_DETALLE
    const [x0, y0, x1, y1] = [0.25, 0.1, 0].map(region).find(cabe) || region(0)
    let densidad = nitidez
    const area = (x1 - x0) * (y1 - y0)
    if (area * densidad * densidad > MAX_DETALLE) densidad = Math.sqrt(MAX_DETALLE / area)
    if (densidad <= p.densidad * 1.05) return quitarDetalle()
    const usado = anchoActual.current
    const viewport = p.pagina.getViewport({ scale: usado / p.base.width, offsetX: -x0, offsetY: -y0 })
    const cv = document.createElement('canvas')
    cv.className = 'nx-detalle'
    cv.width = Math.ceil((x1 - x0) * densidad); cv.height = Math.ceil((y1 - y0) * densidad)
    d.tarea?.cancel()
    const tarea = d.tarea = p.pagina.render({ canvas: cv, viewport, transform: [densidad, 0, 0, densidad, 0, 0] })
    try { await tarea.promise } catch { cv.width = 0; cv.height = 0; return }
    if (d.tarea !== tarea || anchoActual.current !== usado || !capaLienzos.current) { cv.width = 0; cv.height = 0; return }
    d.tarea = null
    Object.assign(cv.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' })
    if (d.cv) { d.cv.replaceWith(cv); d.cv.width = 0; d.cv.height = 0 } else capaLienzos.current.append(cv)
    d.cv = cv
    d.region = { ancho: usado, x0, y0, x1, y1 }
  }
  // Al desplazarse (en la página o dentro del visor) o cambiar el tamaño de la ventana se revisa el detalle.
  useEffect(() => {
    if (!cargada) return
    const revisar = () => { if (pag.current && pag.current.densidad < Math.min(window.devicePixelRatio || 1, 3) * 0.95) programarDetalle() }
    document.addEventListener('scroll', revisar, { capture: true, passive: true })
    window.addEventListener('resize', revisar)
    window.addEventListener('nx-zoom-fin', revisar)
    return () => { document.removeEventListener('scroll', revisar, { capture: true }); window.removeEventListener('resize', revisar); window.removeEventListener('nx-zoom-fin', revisar) }
  }, [cargada])

  useLayoutEffect(() => {
    if (limpiarViva.current && !vivo.current) { limpiarViva.current = false; vaciarViva() }
  }, [anotaciones])
  useEffect(() => () => cancelAnimationFrame(cuadroBarrido.current), [])
  // Al apoyar un segundo dedo (zoom o desplazamiento con dos dedos) se descarta lo que el primero había empezado:
  // un trazo, un resaltado, un borrado o un desplazamiento. Lo del lápiz no se toca.
  useEffect(() => {
    const cancelar = () => {
      if (gesto.current?.puntero === 'touch' || vivo.current?.puntero === 'touch') {
        if (vivo.current) { cancelAnimationFrame(vivo.current.cuadro); vivo.current = null; vaciarViva() }
        gesto.current = null
        setBarrido(null); setBorrando(null); ocultarCursor()
      }
    }
    window.addEventListener(EVENTO_DOS_DEDOS, cancelar)
    return () => window.removeEventListener(EVENTO_DOS_DEDOS, cancelar)
  }, [])

  // Resultados de búsqueda: mismo cálculo que useBusqueda, convertido en rectángulos sobre la capa de texto.
  useEffect(() => {
    const { items, divs } = fragmentos.current
    if (!listo || consulta.trim().length < 2 || !items.length) { setHallazgos([]); return }
    const { texto, inicios } = textoDePagina(items)
    setHallazgos(coincidencias(texto, consulta).map(([a, b]) => {
      const rects = []
      items.forEach((item, k) => {
        const inicio = inicios[k], fin = inicio + item.str.length
        const desde = Math.max(a, inicio), hasta = Math.min(b, fin)
        const nodo = divs[k]?.firstChild
        if (desde >= hasta || !nodo) return
        const rango = document.createRange()
        rango.setStart(nodo, Math.min(desde - inicio, nodo.length)); rango.setEnd(nodo, Math.min(hasta - inicio, nodo.length))
        rects.push(...rectangulosDeRango(rango, hoja.current))
      })
      return rects
    }))
  }, [listo, consulta])

  // Al ir a una coincidencia, esta se centra en pantalla.
  useEffect(() => {
    if (activa < 0 || !salto) return
    hoja.current?.querySelector('.nx-hallazgo--activo')?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [salto, activa, hallazgos])

  const relativo = e => {
    const r = hoja.current.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
  }

  // Resaltado y subrayado con el mouse: se crean al soltar una selección de texto con la herramienta activa.
  function seleccion() {
    if (!editable || entrada !== 'mouse' || !['resaltado', 'subrayado'].includes(herramienta)) return
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    const rango = sel.getRangeAt(0)
    if (!capaTexto.current.contains(rango.commonAncestorContainer)) return
    const rectangulos = rectangulosDeRango(rango, hoja.current)
    const texto = sel.toString().trim()
    sel.removeAllRanges()
    if (rectangulos.length && texto) onCrear({ tipo: herramienta, pagina: numero, texto: texto.slice(0, 10000), rectangulos: rectangulos.slice(0, 500), color })
  }

  // Borrador: con el mouse, el dedo o el lápiz. «parte» corta solo donde pasa la goma; «entera» quita la marca que toca.
  const radioGoma = RADIOS_GOMA[tamanoGoma] ?? RADIOS_GOMA[1]
  function iniciarGoma(e) {
    gesto.current = { tipo: 'goma', ultimo: null, quitadas: new Map(), nuevas: [], palabras: null, n: 0, puntero: e.pointerType }
    moverGoma(e)
  }
  function moverGoma(e) {
    const g = gesto.current, r = hoja.current.getBoundingClientRect()
    mostrarCursor(e)
    const punto = [e.clientX, e.clientY]
    const circulos = recorrido(g.ultimo, punto, radioGoma)
    // Para resaltados y subrayados cuenta la posición del puntero, punto a punto (cada 2 px), sin saltarse palabras.
    const puntos = recorrido(g.ultimo, punto, 4)
    g.ultimo = punto
    const enHoja = circulos.map(([x, y]) => [x - r.left, y - r.top])
    const visibles = [...anotaciones.filter(a => !g.quitadas.has(a.id ?? a.temp)), ...g.nuevas]
    let cambio = false
    for (const a of visibles) {
      const local = a.local != null, clave = a.id ?? a.temp
      let resultado = null
      if (a.tipo === 'resaltado' || a.tipo === 'subrayado') {
        if (!g.palabras) g.palabras = palabrasDe(fragmentos.current.divs)
        resultado = cortarResaltado(a, g.palabras, puntos, goma, r, rango => rectangulosDeRango(rango, hoja.current),
          rango => textoDeRango(rango, fragmentos.current.divs, fragmentos.current.items))
      } else if (goma === 'entera' || a.tipo === 'texto') {
        // Dibujos (en «Marca entera») y notas: se quitan completos si la goma los toca.
        const toca = enHoja.some(([x, y]) => anotacionesEn([a], x / r.width, y / r.height, r.width, r.height, radioGoma).length)
        resultado = toca ? [] : null
      } else if (a.trazos?.length) resultado = cortarTrazo(a, enHoja, radioGoma, r.width, r.height)
      if (resultado === null) continue
      cambio = true
      if (local) g.nuevas = g.nuevas.filter(x => x.local !== a.local)
      else g.quitadas.set(clave, a)
      g.nuevas.push(...resultado.map(d => ({ ...d, local: ++g.n })))
    }
    if (cambio) setBorrando({ quitadas: new Set(g.quitadas.keys()), nuevas: g.nuevas })
  }
  function terminarGoma() {
    const g = gesto.current
    gesto.current = null
    if (!g?.quitadas.size) { setBorrando(null); return }
    onReemplazar([...g.quitadas.values()], g.nuevas.map(({ local, ...d }) => d))
    setBorrando(null)
  }
  // Círculo que sigue al lápiz o al mouse con el borrador (se mueve sin volver a dibujar la página).
  function mostrarCursor(e) {
    const c = cursorGoma.current
    if (!c) return
    const r = hoja.current.getBoundingClientRect()
    c.style.display = 'block'
    c.style.transform = `translate(${e.clientX - r.left - radioGoma}px, ${e.clientY - r.top - radioGoma}px)`
  }
  const ocultarCursor = () => { if (cursorGoma.current) cursorGoma.current.style.display = 'none' }
  // El extremo de goma del lápiz (botón 5) o el botón lateral apretado (S Pen) borran con cualquier herramienta.
  const lapizGoma = e => e.pointerType === 'pen' && (e.button === 5 || e.button === 2 || (e.buttons & 32) || (e.buttons & 2))
  function lapizBorrador(e) {
    if (!editable || !lapizGoma(e)) return
    e.preventDefault(); e.stopPropagation()
    capturar(e)
    iniciarGoma(e)
  }

  const deslizar = e => entrada === 'lapiz' && e.pointerType === 'touch'
  const modoBarrido = editable && entrada !== 'mouse' && ['resaltado', 'subrayado'].includes(herramienta)
  const modoGoma = editable && herramienta === 'borrador'
  const dibujando = editable && (herramienta === 'dibujo' || herramienta === 'lapiz')

  function bajar(e) {
    // Mientras dura un gesto con dos dedos, el dedo que queda apoyado no empieza nada.
    if (e.pointerType === 'touch' && dosDedosRecientes()) return
    if (deslizar(e)) {   // «Solo lápiz»: el dedo desplaza la página (salvo la palma mientras se escribe)
      if (lapizApoyado()) return
      gesto.current = { tipo: 'deslizar', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), puntero: 'touch' }
      capturar(e)
      return
    }
    if (modoBarrido) { capturar(e); gesto.current = { tipo: 'barrido', desde: [e.clientX, e.clientY], puntero: e.pointerType }; return }
    if (modoGoma) { capturar(e); iniciarGoma(e); return }
    if (dibujando) { capturar(e); iniciarTrazo(e) }
    else if (editable && herramienta === 'texto') {
      e.preventDefault()  // evita que el clic le quite el foco al campo recién creado
      if (entradaTexto) return confirmarTexto()
      const [x, y] = relativo(e); setEntradaTexto({ x, y, valor: '' })
    }
  }
  function mover(e) {
    const g = gesto.current
    if (g?.tipo === 'deslizar') { alArrastrar?.(g.x - e.clientX, g.y - e.clientY, false); g.x = e.clientX; g.y = e.clientY; return }
    if (g?.tipo === 'goma') return moverGoma(e)
    if (g?.tipo === 'barrido') {
      // La vista previa del resaltado se calcula como máximo una vez por cuadro de pantalla.
      g.hasta = [e.clientX, e.clientY]
      if (!cuadroBarrido.current) cuadroBarrido.current = requestAnimationFrame(() => {
        cuadroBarrido.current = 0
        const actual = gesto.current
        if (actual?.tipo !== 'barrido' || !hoja.current) return
        const rango = rangoDePalabras(fragmentos.current.divs, actual.desde, actual.hasta)
        setBarrido(rango ? rectangulosDeRango(rango, hoja.current) : null)
      })
      return
    }
    seguirTrazo(e)
  }
  function iniciarTrazo(e) {
    const r = hoja.current.getBoundingClientRect()
    vaciarViva()
    vivo.current = { r, W, H, puntos: [relativoEn(e, r).map(redondear)], prediccion: [], cuadro: 0, puntero: e.pointerType }
    limpiarViva.current = false
    pintarTrazo()
  }
  const relativoEn = (ev, r) => [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))]
  function seguirTrazo(e) {
    const v = vivo.current
    if (!v) return
    // Todos los puntos que entregó el lápiz desde el último evento (no solo el último), y la predicción de la punta.
    const nativo = e.nativeEvent ?? e
    const juntos = nativo.getCoalescedEvents?.()
    for (const ev of juntos?.length ? juntos : [nativo]) {
      const p = relativoEn(ev, v.r), u = v.puntos.at(-1)
      if (Math.hypot((p[0] - u[0]) * v.r.width, (p[1] - u[1]) * v.r.height) >= 1) v.puntos.push(p.map(redondear))
    }
    v.prediccion = (nativo.getPredictedEvents?.() || []).slice(-2).map(ev => relativoEn(ev, v.r))
    // Un trazo muy largo se guarda y continúa en uno nuevo desde el mismo punto, sin que se note.
    if (v.puntos.length >= TOPE_PUNTOS) {
      onCrear({ tipo: herramienta, pagina: numero, color, trazos: [{ puntos: v.puntos, grosor: GROSORES[herramienta][grosor] }] })
      v.puntos = [v.puntos.at(-1)]
    }
    if (!v.cuadro) v.cuadro = requestAnimationFrame(pintarTrazo)
  }
  function pintarTrazo() {
    const v = vivo.current, linea = lineaViva.current
    if (!v || !linea) return
    v.cuadro = 0
    const p = [...v.puntos, ...v.prediccion].map(([x, y]) => `${x * v.W} ${y * v.H}`)
    linea.setAttribute('d', 'M' + p[0] + (p.length > 1 ? ' L' + p.slice(1).join(' L') : ' L' + p[0]))
  }
  const vaciarViva = () => lineaViva.current?.setAttribute('d', '')
  function terminarTrazo(cancelar) {
    const v = vivo.current
    vivo.current = null
    if (!v) return
    cancelAnimationFrame(v.cuadro)
    v.prediccion = []
    if (cancelar && v.puntos.length < 2) { vaciarViva(); return }
    const puntos = v.puntos.length === 1 ? [v.puntos[0], v.puntos[0]] : v.puntos
    // El trazo en vivo se borra cuando la anotación nueva ya está dibujada en su capa (sin parpadeo).
    limpiarViva.current = true
    onCrear({ tipo: herramienta, pagina: numero, color, trazos: [{ puntos, grosor: GROSORES[herramienta][grosor] }] })
  }
  function soltar(e) {
    const g = gesto.current
    if (g?.tipo === 'goma') { if (e.pointerType !== 'mouse') ocultarCursor(); return terminarGoma() }
    gesto.current = null
    if (g?.tipo === 'deslizar') {
      // «Solo lápiz»: un toque corto del dedo sobre un enlace del PDF lo sigue, aunque esté elegido el lápiz.
      const toque = e.type !== 'pointercancel' && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 10 && performance.now() - g.t0 < 350
      if (toque && seguirEnlaceEn(e)) return
      alArrastrar?.(e.clientX - g.x0, e.clientY - g.y0, true); return
    }
    if (g?.tipo === 'barrido') {
      setBarrido(null)
      if (e.type === 'pointercancel') return
      const rango = rangoDePalabras(fragmentos.current.divs, g.desde, [e.clientX, e.clientY])
      const rectangulos = rango ? rectangulosDeRango(rango, hoja.current) : []
      const texto = rango && textoDeRango(rango, fragmentos.current.divs, fragmentos.current.items)
      if (rectangulos.length && texto) onCrear({ tipo: herramienta, pagina: numero, texto: texto.slice(0, 10000), rectangulos: rectangulos.slice(0, 500), color })
      return
    }
    terminarTrazo(e.type === 'pointercancel')
  }
  function seguirEnlaceEn(e) {
    const [x, y] = relativo(e)
    const enlace = enlaces.find(({ caja: [ex, ey, ew, eh] }) => x >= ex && x <= ex + ew && y >= ey && y <= ey + eh)
    if (!enlace) return false
    seguir(enlace)
    return true
  }
  const seguir = enlace => enlace.url ? abrirWeb?.(enlace.url) : irDestino(enlace.dest)
  function confirmarTexto() {
    const contenido = entradaTexto?.valor.trim()
    if (contenido) {
      const ancho = Math.min(1 - entradaTexto.x, Math.max(0.05, contenido.length * TAMANO_TEXTO * 0.55))
      onCrear({ tipo: 'texto', pagina: numero, color, contenido: contenido.slice(0, 2000), rectangulos: [[entradaTexto.x, entradaTexto.y, Math.round(ancho * 10000) / 10000, TAMANO_TEXTO * 1.4]] })
    }
    setEntradaTexto(null)
  }

  // El alto sale de la proporción de la hoja (la calcula el visor), así cambia en el mismo cuadro que el ancho.
  const W = ancho, H = altoInicial ?? alto, fuente = TAMANO_TEXTO * W
  const conCaptura = editable && (dibujando || herramienta === 'texto' || modoBarrido || modoGoma)
  const clase = 'nx-hoja' + (herramienta === 'borrador' && editable ? ' nx-hoja--borrador' : '')
    + (!['resaltado', 'subrayado', 'seleccion'].includes(herramienta) || modoBarrido ? ' nx-hoja--sin-texto' : '')
  const captura = modoBarrido ? 'barrido' : modoGoma ? 'goma' : herramienta === 'texto' ? 'texto' : 'dibujo'
  // Marca de agua: una sola por hoja, en diagonal por el centro (opción A). Ocupa a lo sumo el 70 % de la diagonal
  // de la hoja, así nunca se corta con ningún zoom ni tamaño de página.
  const diagonal = Math.hypot(W, H)
  const letra = Math.max(9, Math.min(W * 0.042, (diagonal * 0.7) / ((marca?.length || 20) * 0.6)))
  const angulo = -Math.atan2(H, W) * 180 / Math.PI * 0.75
  // Lo que se ve mientras se borra: sin lo quitado y con los pedazos que quedan.
  const lista = borrando ? [...anotaciones.filter(a => !borrando.quitadas.has(a.id ?? a.temp)), ...borrando.nuevas] : anotaciones
  // Gestos que la hoja sigue por sí misma (goma del lápiz): llegan con la hoja como destino porque ella capturó el puntero.
  const propio = e => gesto.current?.tipo === 'goma' && e.currentTarget === e.target
  return <div ref={hoja} className={clase} style={{ width: W, height: H }} onKeyUp={seleccion}
    onPointerUp={e => { if (propio(e)) { ocultarCursor(); terminarGoma() } else seleccion() }}
    onPointerDownCapture={lapizBorrador}
    onPointerMove={e => { if (propio(e)) moverGoma(e); else if (modoGoma && e.pointerType !== 'touch') mostrarCursor(e) }}
    onPointerLeave={ocultarCursor}
    onLostPointerCapture={e => { if (propio(e)) terminarGoma() }} onContextMenu={e => e.preventDefault()}>
    <div ref={capaLienzos} className="nx-lienzos" />
    <div ref={capaTexto} className="textLayer" />
    {herramienta === 'seleccion' && enlaces.map((enlace, i) =>
      <button key={enlace.id} className="nx-enlace-pdf" type="button" style={enlace.style}
        aria-label={enlace.titulo || (enlace.url ? `Abrir enlace a ${enlace.url}` : `Seguir enlace interno ${i + 1}`)} onClick={() => seguir(enlace)} />)}
    <svg className="nx-capa" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <CapaMarcas lista={lista} W={W} H={H} />
      {barrido?.map(([x, y, w, h], i) => herramienta === 'resaltado'
        ? <rect key={i} x={x * W} y={y * H} width={w * W} height={h * H} fill={color} fillOpacity=".35" />
        : <rect key={i} x={x * W} y={(y + h) * H - Math.max(1.5, W * 0.003)} width={w * W} height={Math.max(1.5, W * 0.003)} fill={color} opacity=".7" />)}
    </svg>
    {/* El trazo en curso va en su propia capa: al pintarlo no se vuelven a pintar las marcas ya hechas. */}
    {dibujando && <svg className="nx-trazo-vivo" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path ref={lineaViva} d="" fill="none" stroke={color} opacity={herramienta === 'dibujo' ? 0.5 : 1}
        strokeWidth={Math.max(1, GROSORES[herramienta][grosor] * W)} strokeLinecap="round" strokeLinejoin="round" /></svg>}
 <div className="nx-hallazgos" aria-hidden="true">{hallazgos.map((rects, i) => rects.map((r, j) =>
      <span key={i + '-' + j} className={'nx-hallazgo' + (i === activa ? ' nx-hallazgo--activo' : '')}
        style={{ left: porcentaje(r[0]), top: porcentaje(r[1]), width: porcentaje(r[2]), height: porcentaje(r[3]) }} />))}</div>}
    {lista.filter(a => a.tipo === 'texto').map(a => { const [x, y] = a.rectangulos[0]
      return <div key={a.id ?? a.temp ?? 'g' + a.local} className="nx-nota" style={{ left: x * W, top: y * H, color: a.color, fontSize: fuente, maxWidth: (1 - x) * W }}>{a.contenido}</div> })}
    <svg className="nx-agua" width={W} height={H} aria-hidden="true">
      <text x={W / 2} y={H / 2} fontSize={letra} textAnchor="middle" dominantBaseline="central"
        transform={`rotate(${angulo} ${W / 2} ${H / 2})`}>{marca}</text>
    </svg>
    {marcador && <span className={'nx-cinta nx-cinta--' + marcador} role="img" aria-label={'Página marcada: ' + NOMBRES_MARCADOR[marcador]} title={NOMBRES_MARCADOR[marcador]} />}
    {modoGoma && <div ref={cursorGoma} className="nx-goma-cursor" style={{ width: radioGoma * 2, height: radioGoma * 2 }} aria-hidden="true" />}
    {conCaptura && <div className={'nx-captura nx-captura--' + captura}
      onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} />}
    {entradaTexto && <input className="nx-entrada-texto" autoFocus aria-label="Texto de la anotación" value={entradaTexto.valor} maxLength={2000}
      style={{ left: entradaTexto.x * W, top: entradaTexto.y * H, '--fuente': fuente + 'px', color }}
      onChange={e => setEntradaTexto(v => ({ ...v, valor: e.target.value }))} onBlur={confirmarTexto}
      onKeyDown={e => { if (e.key === 'Enter') confirmarTexto(); if (e.key === 'Escape') setEntradaTexto(null) }} />}
  </div>
}

export default memo(Pagina)

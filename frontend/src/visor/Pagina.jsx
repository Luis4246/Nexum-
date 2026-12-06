import { memo, useEffect, useRef, useState } from 'react'
import { TextLayer } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { anotacionesEn, coincidencias, NOMBRES_MARCADOR, rangoDePalabras, rectangulosDeRango, textoDePagina } from './geometria'

// Grosor de cada herramienta de trazo, relativo al ancho de la página (S, M, L).
export const GROSORES = { dibujo: [0.008, 0.012, 0.018], lapiz: [0.0015, 0.0025, 0.004] }
const TAMANO_TEXTO = 13 / 680   // 13 px con la página a 680 px (100 %), como en el diseño.
// iPhone y iPad (iPadOS se presenta como Mac, pero con pantalla táctil).
const IOS = typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
// Tope de píxeles por lienzo. Safari en iPhone y iPad limita la memoria total de lienzos de la página: si se supera,
// las páginas salen en blanco. Allí se usa el mismo tope que el visor de pdf.js (5 242 880 px); en el resto, el
// límite de Safari de escritorio (unos 16,7 millones de píxeles por lienzo).
export const MAX_PIXELES = IOS ? 5_242_880 : 16_000_000
export { NOMBRES_MARCADOR }
const porcentaje = v => v * 100 + '%'
// Captura el puntero para seguir el gesto aunque salga del elemento (si el navegador no lo permite, se sigue sin captura).
const capturar = e => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* puntero ya liberado */ } }

// Una página del PDF: lienzo de pdf.js, capa de texto seleccionable, anotaciones, resultados de búsqueda,
// marcador de página y marca de agua en mosaico. Las coordenadas de las anotaciones son relativas (0 a 1),
// así se ven igual con cualquier zoom.
function Pagina({ pdf, numero, ancho, altoInicial, anotaciones, herramienta, color, grosor, editable, marca, entrada = 'mouse',
  consulta = '', activa = -1, salto = 0, marcador, onCrear, onBorrar, onTexto, onMedida, informar, irDestino, alArrastrar }) {
  const hoja = useRef(null), lienzo = useRef(null), capaTexto = useRef(null)
  // Al salir de la página se suelta la memoria del lienzo de inmediato (Safari en iOS la cuenta hasta que el
  // recolector de basura pasa; pdf.js hace lo mismo).
  useEffect(() => { const cv = lienzo.current; return () => { if (cv) { cv.width = 0; cv.height = 0 } } }, [])
  const fragmentos = useRef({ items: [], divs: [] })
  const [alto, setAlto] = useState(altoInicial ?? ancho * 1.414)
  const [listo, setListo] = useState(0)            // aumenta cada vez que la capa de texto termina de dibujarse
  const [trazo, setTrazo] = useState(null)
  const [barrido, setBarrido] = useState(null)      // rectángulos de vista previa del resaltado por barrido
  const [entradaTexto, setEntradaTexto] = useState(null)
  const [enlaces, setEnlaces] = useState([])
  const [hallazgos, setHallazgos] = useState([])
  const gesto = useRef(null)

  useEffect(() => {
    let activo = true
    setEnlaces([])
    async function cargar() {
      const pagina = await pdf.getPage(numero)
      const vista = pagina.getViewport({ scale: 1 })
      const elementos = await pagina.getAnnotations({ intent: 'display' })
      const internos = elementos.filter(a => a.subtype === 'Link' && a.dest != null && a.rect?.length === 4)
      if (activo) setEnlaces(internos.map(a => {
        const [x1, y1, x2, y2] = vista.convertToViewportRectangle(a.rect)
        return { id: a.id, dest: a.dest, titulo: a.contentsObj?.str || a.titleObj?.str,
          style: { left: porcentaje(Math.min(x1, x2) / vista.width), top: porcentaje(Math.min(y1, y2) / vista.height),
            width: porcentaje(Math.abs(x2 - x1) / vista.width), height: porcentaje(Math.abs(y2 - y1) / vista.height) } }
      }))
    }
    cargar().catch(() => { if (activo) setEnlaces([]) })
    return () => { activo = false }
  }, [pdf, numero])

  useEffect(() => {
    let cancelado = false, render, texto
    async function dibujar() {
      const pagina = await pdf.getPage(numero)
      if (cancelado) return
      const base = pagina.getViewport({ scale: 1 })
      const viewport = pagina.getViewport({ scale: ancho / base.width })
      setAlto(viewport.height)
      onMedida?.(viewport.height / viewport.width)
      hoja.current.style.setProperty('--total-scale-factor', viewport.scale * pagina.userUnit)
      let densidad = Math.min(window.devicePixelRatio || 1, 2)
      const area = viewport.width * viewport.height
      if (area * densidad * densidad > MAX_PIXELES) densidad = Math.sqrt(MAX_PIXELES / area)
      const cv = lienzo.current
      cv.width = Math.floor(viewport.width * densidad); cv.height = Math.floor(viewport.height * densidad)
      render = pagina.render({ canvas: cv, viewport, transform: [densidad, 0, 0, densidad, 0, 0] })
      render.promise.catch(() => { /* si se cancela al salir, el error se ignora aquí y en dibujar() */ })
      const contenido = await pagina.getTextContent()
      if (cancelado) return
      onTexto?.(contenido.items.some(i => i.str?.trim()))
      capaTexto.current.replaceChildren()
      texto = new TextLayer({ textContentSource: contenido, container: capaTexto.current, viewport })
      await Promise.all([render.promise, texto.render()])
      if (cancelado) return
      fragmentos.current = { items: contenido.items.filter(i => i.str !== undefined), divs: texto.textDivs }
      setListo(n => n + 1)
    }
    dibujar().catch(e => { if (!cancelado && e?.name !== 'RenderingCancelledException') informar(e.message) })
    return () => { cancelado = true; render?.cancel(); texto?.cancel() }
  }, [pdf, numero, ancho, informar, onTexto, onMedida])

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

  // Borrado por contacto: el borrador en modo táctil y el extremo borrador del lápiz.
  function borrarEn(e) {
    const [x, y] = relativo(e)
    const r = hoja.current.getBoundingClientRect()
    for (const a of anotacionesEn(anotaciones, x, y, r.width, r.height)) {
      const clave = a.id ?? a.temp
      if (!gesto.current.borradas.has(clave)) { gesto.current.borradas.add(clave); onBorrar(a) }
    }
  }
  // El extremo borrador del lápiz (botón 5) borra con cualquier herramienta, si el equipo lo informa.
  function lapizBorrador(e) {
    if (!editable || e.pointerType !== 'pen' || !(e.button === 5 || (e.buttons & 32))) return
    e.preventDefault(); e.stopPropagation()
    capturar(e)
    gesto.current = { tipo: 'goma', borradas: new Set() }
    borrarEn(e)
  }

  const deslizar = e => entrada === 'lapiz' && e.pointerType === 'touch'
  const modoBarrido = editable && entrada !== 'mouse' && ['resaltado', 'subrayado'].includes(herramienta)
  const modoGoma = editable && entrada !== 'mouse' && herramienta === 'borrador'
  const dibujando = editable && (herramienta === 'dibujo' || herramienta === 'lapiz')

  function bajar(e) {
    if (deslizar(e)) {   // «Solo lápiz»: el dedo desplaza la página
      gesto.current = { tipo: 'deslizar', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }
      capturar(e)
      return
    }
    if (modoBarrido) { capturar(e); gesto.current = { tipo: 'barrido', desde: [e.clientX, e.clientY] }; return }
    if (modoGoma) { capturar(e); gesto.current = { tipo: 'goma', borradas: new Set() }; borrarEn(e); return }
    if (dibujando) { capturar(e); setTrazo([relativo(e)]) }
    else if (editable && herramienta === 'texto') {
      e.preventDefault()  // evita que el clic le quite el foco al campo recién creado
      if (entradaTexto) return confirmarTexto()
      const [x, y] = relativo(e); setEntradaTexto({ x, y, valor: '' })
    }
  }
  function mover(e) {
    const g = gesto.current
    if (g?.tipo === 'deslizar') { alArrastrar?.(g.x - e.clientX, g.y - e.clientY, false); g.x = e.clientX; g.y = e.clientY; return }
    if (g?.tipo === 'goma') return borrarEn(e)
    if (g?.tipo === 'barrido') {
      const rango = rangoDePalabras(fragmentos.current.divs, g.desde, [e.clientX, e.clientY])
      setBarrido(rango ? rectangulosDeRango(rango, hoja.current) : null)
      return
    }
    if (!trazo) return
    const p = relativo(e), u = trazo.at(-1)
    if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 0.002 && trazo.length < 4000) setTrazo(t => [...t, p.map(v => Math.round(v * 10000) / 10000)])
  }
  function soltar(e) {
    const g = gesto.current
    gesto.current = null
    if (g?.tipo === 'deslizar') { alArrastrar?.(e.clientX - g.x0, e.clientY - g.y0, true); return }
    if (g?.tipo === 'goma') return
    if (g?.tipo === 'barrido') {
      setBarrido(null)
      if (e.type === 'pointercancel') return
      const rango = rangoDePalabras(fragmentos.current.divs, g.desde, [e.clientX, e.clientY])
      const rectangulos = rango ? rectangulosDeRango(rango, hoja.current) : []
      const texto = rango?.toString().trim()
      if (rectangulos.length && texto) onCrear({ tipo: herramienta, pagina: numero, texto: texto.slice(0, 10000), rectangulos: rectangulos.slice(0, 500), color })
      return
    }
    if (!trazo) return
    const puntos = trazo.length === 1 ? [trazo[0], trazo[0]] : trazo
    onCrear({ tipo: herramienta, pagina: numero, color, trazos: [{ puntos, grosor: GROSORES[herramienta][grosor] }] })
    setTrazo(null)
  }
  function confirmarTexto() {
    const contenido = entradaTexto?.valor.trim()
    if (contenido) {
      const ancho = Math.min(1 - entradaTexto.x, Math.max(0.05, contenido.length * TAMANO_TEXTO * 0.55))
      onCrear({ tipo: 'texto', pagina: numero, color, contenido: contenido.slice(0, 2000), rectangulos: [[entradaTexto.x, entradaTexto.y, Math.round(ancho * 10000) / 10000, TAMANO_TEXTO * 1.4]] })
    }
    setEntradaTexto(null)
  }

  const W = ancho, H = alto, fuente = TAMANO_TEXTO * W
  const borrar = a => () => herramienta === 'borrador' && editable && onBorrar(a)
  const conCaptura = editable && (dibujando || herramienta === 'texto' || modoBarrido || modoGoma)
  const clase = 'nx-hoja' + (herramienta === 'borrador' && editable ? ' nx-hoja--borrador' : '')
    + (!['resaltado', 'subrayado', 'seleccion'].includes(herramienta) || modoBarrido ? ' nx-hoja--sin-texto' : '')
  const captura = modoBarrido ? 'barrido' : modoGoma ? 'goma' : herramienta === 'texto' ? 'texto' : 'dibujo'
  // Marca de agua: una sola por hoja, en diagonal por el centro (opción A). Ocupa a lo sumo el 70 % de la diagonal
  // de la hoja, así nunca se corta con ningún zoom ni tamaño de página.
  const diagonal = Math.hypot(W, H)
  const letra = Math.max(9, Math.min(W * 0.042, (diagonal * 0.7) / ((marca?.length || 20) * 0.6)))
  const angulo = -Math.atan2(H, W) * 180 / Math.PI * 0.75
  return <div ref={hoja} className={clase} style={{ width: W, height: H }} onPointerUp={seleccion} onKeyUp={seleccion}
    onPointerDownCapture={lapizBorrador} onPointerMove={e => gesto.current?.tipo === 'goma' && e.currentTarget === e.target && borrarEn(e)}
    onLostPointerCapture={() => { if (gesto.current?.tipo === 'goma') gesto.current = null }} onContextMenu={e => e.preventDefault()}>
    <canvas ref={lienzo} />
    <div ref={capaTexto} className="textLayer" />
    {herramienta === 'seleccion' && enlaces.map((enlace, i) =>
      <button key={enlace.id} className="nx-enlace-pdf" type="button" style={enlace.style}
        aria-label={enlace.titulo || `Seguir enlace interno ${i + 1}`} onClick={() => irDestino(enlace.dest)} />)}
    <svg className="nx-capa" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {anotaciones.map(a => {
        const clave = a.id ?? a.temp
        if (a.tipo === 'resaltado') return <g key={clave} className="nx-resaltado" data-borrable onClick={borrar(a)}>
          {a.rectangulos.map(([x, y, w, h], i) => <rect key={i} x={x * W} y={y * H} width={w * W} height={h * H} fill={a.color} fillOpacity=".45" />)}</g>
        if (a.tipo === 'subrayado') return <g key={clave} data-borrable onClick={borrar(a)}>
          {a.rectangulos.map(([x, y, w, h], i) => <rect key={i} x={x * W} y={(y + h) * H - Math.max(1.5, W * 0.003)} width={w * W} height={Math.max(1.5, W * 0.003)} fill={a.color} />)}</g>
        if (a.tipo === 'dibujo' || a.tipo === 'lapiz') return <g key={clave} data-borrable onClick={borrar(a)} opacity={a.tipo === 'dibujo' ? 0.5 : 1}>
          {a.trazos.map((t, i) => <polyline key={i} points={t.puntos.map(([x, y]) => `${x * W},${y * H}`).join(' ')} fill="none" stroke={a.color}
            strokeWidth={Math.max(1, t.grosor * W)} strokeLinecap="round" strokeLinejoin="round" />)}</g>
        return null
      })}
      {barrido?.map(([x, y, w, h], i) => herramienta === 'resaltado'
        ? <rect key={i} x={x * W} y={y * H} width={w * W} height={h * H} fill={color} fillOpacity=".35" />
        : <rect key={i} x={x * W} y={(y + h) * H - Math.max(1.5, W * 0.003)} width={w * W} height={Math.max(1.5, W * 0.003)} fill={color} opacity=".7" />)}
      {trazo && <polyline points={trazo.map(([x, y]) => `${x * W},${y * H}`).join(' ')} fill="none" stroke={color} opacity={herramienta === 'dibujo' ? 0.5 : 1}
        strokeWidth={Math.max(1, GROSORES[herramienta][grosor] * W)} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
    {hallazgos.length > 0 && <div className="nx-hallazgos" aria-hidden="true">{hallazgos.map((rects, i) => rects.map((r, j) =>
      <span key={i + '-' + j} className={'nx-hallazgo' + (i === activa ? ' nx-hallazgo--activo' : '')}
        style={{ left: porcentaje(r[0]), top: porcentaje(r[1]), width: porcentaje(r[2]), height: porcentaje(r[3]) }} />))}</div>}
    {anotaciones.filter(a => a.tipo === 'texto').map(a => { const [x, y] = a.rectangulos[0]
      return <div key={a.id ?? a.temp} className="nx-nota" onClick={borrar(a)} style={{ left: x * W, top: y * H, color: a.color, fontSize: fuente, maxWidth: (1 - x) * W }}>{a.contenido}</div> })}
    <svg className="nx-agua" width={W} height={H} aria-hidden="true">
      <text x={W / 2} y={H / 2} fontSize={letra} textAnchor="middle" dominantBaseline="central"
        transform={`rotate(${angulo} ${W / 2} ${H / 2})`}>{marca}</text>
    </svg>
    {marcador && <span className={'nx-cinta nx-cinta--' + marcador} role="img" aria-label={'Página marcada: ' + NOMBRES_MARCADOR[marcador]} title={NOMBRES_MARCADOR[marcador]} />}
    {conCaptura && <div className={'nx-captura nx-captura--' + captura}
      onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} />}
    {entradaTexto && <input className="nx-entrada-texto" autoFocus aria-label="Texto de la anotación" value={entradaTexto.valor} maxLength={2000}
      style={{ left: entradaTexto.x * W, top: entradaTexto.y * H, '--fuente': fuente + 'px', color }}
      onChange={e => setEntradaTexto(v => ({ ...v, valor: e.target.value }))} onBlur={confirmarTexto}
      onKeyDown={e => { if (e.key === 'Enter') confirmarTexto(); if (e.key === 'Escape') setEntradaTexto(null) }} />}
  </div>
}

export default memo(Pagina)

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import 'pdfjs-dist/web/pdf_viewer.css'
import '../styles/visor.css'
import { mensaje } from '../api'
import Icon from '../components/Icon'
import { Button, IconButton } from '../components/Button'
import { EmptyState, InlineAlert, Spinner } from '../components/Feedback'
import { SearchField } from '../components/Field'
import { Menu } from '../components/Menu'
import { Modal } from '../components/Overlay'
import ElegirEquipo from '../components/ElegirEquipo'
import { EVENTO_EQUIPO } from '../utils/equipo'
import { navigate } from '../router'
import { anotaciones as leerAnotaciones, estadoDocumento, leerMarcadores, marcarPagina, medidasDocumento, miDocumento, partesDocumento, quitarMarcador, registrarLectura } from '../services/biblioteca'
import { medidasVistaPrevia, partesVistaPrevia, verDocumento } from '../services/documentos'
import { fecha, fechaHora, plural } from '../utils/formato'
import { Atajos, Celebracion, MARCADORES } from './Flotantes'
import { COLORES } from './geometria'
import Hojas from './Hojas'
import Lateral from './Lateral'
import Pagina from './Pagina'
import { abrirPorPartes } from './partes'
import useAnotaciones from './useAnotaciones'
import useBusqueda from './useBusqueda'
import useEntrada, { ENTRADAS, guardarPreferencia, preferencia } from './useEntrada'
import { empiezanDosDedos, lapizApoyado, terminanDosDedos } from './gestos'

GlobalWorkerOptions.workerSrc = worker

// Barra del diseño (C07) sin la herramienta de comentarios, descartada en los requisitos.
const HERRAMIENTAS = [['seleccion', 'mouse-pointer-2', 'Seleccionar (V)'], ['dibujo', 'brush', 'Dibujo libre (B)'], ['lapiz', 'pencil', 'Lápiz (P)'],
  ['resaltado', 'highlighter', 'Resaltador (H)'], ['subrayado', 'underline', 'Subrayado (U)'], ['texto', 'type', 'Texto (T)'], ['borrador', 'eraser', 'Borrador (E)']]
const ATAJOS = { v: 'seleccion', b: 'dibujo', p: 'lapiz', h: 'resaltado', u: 'subrayado', t: 'texto', e: 'borrador' }
const COLOR_INICIAL = { resaltado: '#F7D046', subrayado: '#4D8FF7', dibujo: '#EC6FA6', lapiz: '#111C30', texto: '#EC6FA6' }
// Pasos de los botones de zoom. Con pellizco, Ctrl + rueda o el touchpad el zoom es continuo entre 50 % y 600 %.
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6]
const ZOOM_MIN = ZOOMS[0], ZOOM_MAX = ZOOMS.at(-1)
const acotarZoom = z => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100))
function zoomGuardado() {
  try { const v = Number(localStorage.getItem('nx-zoom')); return v >= ZOOM_MIN && v <= ZOOM_MAX ? v : 1 } catch { return 1 }
}
const ESTADO_GUARDADO = { guardado: ['Guardado', 'circle-check'], pendiente: ['Sin guardar'], guardando: ['Guardando…'], error: ['No se pudo guardar', 'circle-alert'] }
const VISTAS = [['continua', 'Vista continua', 'gallery-vertical'], ['hojas', 'Vista Hojas', 'rectangle-vertical']]
// Modos de la goma: [valor, texto, texto corto para celulares]
const GOMAS = [['parte', 'Borrar una parte', 'Una parte'], ['entera', 'Marca entera', 'Entera']]
const PAPELES = [['blanco', 'Papel blanco'], ['sepia', 'Papel sepia'], ['noche', 'Papel noche']]
const ANCHO_PANEL = 1100   // bajo este ancho el panel lateral se abre sobre el documento
const VACIO = []
const FALLA_PARTE = 'No se pudo cargar una parte del documento. Vuelve a abrirlo; tus anotaciones guardadas no se pierden.'
// La API responde 404 con un detalle cuando el documento ya no está asignado. Un 404 sin detalle es otra cosa
// (por ejemplo, el servidor actualizándose) y no debe sacar al estudiante del documento.
const noDisponible = e => e.response?.status === 404 && !!e.response.data?.detail
const pantallaCompletaDisponible = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled)
const enPantallaCompleta = () => !!(document.fullscreenElement || document.webkitFullscreenElement)

// C-12 · Visor y editor PDF del estudiante. Las anotaciones se guardan solas (useAnotaciones).
// modo="admin": vista previa del administrador de cualquier versión, sin anotaciones ni marcadores de estudiantes.
export default function Visor({ id, version: versionPedida, usuario, paginaInicial, modo = 'estudiante' }) {
  const admin = modo === 'admin'
  const base_ = admin ? '/admin/documentos' : '/biblioteca'
  const [doc, setDoc] = useState(null)
  const [pdf, setPdf] = useState(null)
  const [error, setError] = useState('')
  const [sinRed, setSinRed] = useState(false)              // se cortó la conexión mientras llegaba una hoja
  const [avance, setAvance] = useState(0)                  // porcentaje al abrir el documento
  const anot = useAnotaciones()
  const [herramienta, setHerramienta] = useState('seleccion')
  const [color, setColor] = useState(COLOR_INICIAL.resaltado)
  const [grosor, setGrosor] = useState(1)
  const [pagina, setPagina] = useState(1)
  const [zoom, setZoom] = useState(zoomGuardado)
  // El visor abre en vista continua en todos los equipos (la clave nueva deja atrás la preferencia anterior).
  const [vista, setVista] = useState(() => preferencia('nx-vista2', VISTAS.map(v => v[0]), 'continua'))
  const [goma, setGoma] = useState(() => preferencia('nx-goma', GOMAS.map(g => g[0]), 'parte'))
  const [tamanoGoma, setTamanoGoma] = useState(() => Number(preferencia('nx-goma-tam', ['0', '1', '2'], '1')))
  const [equipo, setEquipo] = useState(false)
  const [enlaceWeb, setEnlaceWeb] = useState(null)   // dirección de un enlace del PDF a una página web, por confirmar
  const [papel, setPapel] = useState(() => preferencia('nx-papel', PAPELES.map(p => p[0]), 'blanco'))
  const [entrada, setEntrada, lapizVisto] = useEntrada()
  const [rango, setRango] = useState([1, 1])               // primera y última página visibles en pantalla
  const [proporciones, setProporciones] = useState({})     // alto/ancho de cada página
  const [textos, setTextos] = useState({})                 // si cada página dibujada tiene texto seleccionable
  const [marcadores, setMarcadores] = useState({})         // página → tipo de marcador
  const [salir, setSalir] = useState(null)
  const [aviso, setAviso] = useState('')
  const [recarga, setRecarga] = useState(0)
  const [base, setBase] = useState(() => Math.min(680, window.innerWidth - 24))
  const [panelAbierto, setPanelAbierto] = useState(() => window.innerWidth >= ANCHO_PANEL && preferencia('nx-lateral', ['1', '0'], '1') === '1')
  const [buscador, setBuscador] = useState(false)
  const [consulta, setConsulta] = useState('')
  const [activa, setActiva] = useState(-1)
  const [salto, setSalto] = useState(0)
  const [atajos, setAtajos] = useState(false)
  const [celebrar, setCelebrar] = useState(false)
  const [barraOculta, setBarraOculta] = useState(false)
  const [completa, setCompleta] = useState(enPantallaCompleta)
  const [apertura] = useState(() => new Date())
  const navegacion = useRef(0)
  const campoBusqueda = useRef(null)
  useEffect(() => () => { navegacion.current++ }, [pdf])
  const busqueda = useBusqueda(pdf, buscador ? consulta : '')

  // Lectura continua: cada página tiene una ranura en la columna; solo se dibujan las cercanas a la pantalla.
  const ranuras = useRef(new Map())
  const avisosPorPagina = useRef(new Map())
  const fraccion = useRef(0)
  // Funciones estables por página, para que Pagina no vuelva a dibujarse cuando cambia la página actual.
  function avisosDe(n) {
    if (!avisosPorPagina.current.has(n)) avisosPorPagina.current.set(n, {
      texto: v => setTextos(t => t[n] === v ? t : { ...t, [n]: v }),
      medida: p => setProporciones(m => m[n] === p ? m : { ...m, [n]: p }),
    })
    return avisosPorPagina.current.get(n)
  }
  // Altura de lectura: el borde superior queda bajo la cabecera y la barra de herramientas (scroll-margin-top del CSS).
  const lineaLectura = () => {
    const margen = parseFloat(getComputedStyle(ranuras.current.get(1)).scrollMarginTop) || 0
    return margen + (window.innerHeight - margen) * 0.25
  }

  function desplazar(numero, suave = false) {
    if (vista === 'hojas') { if (numero >= 1 && numero <= (pdf?.numPages || 1)) setPagina(numero); return }
    const ranura = ranuras.current.get(numero)
    if (!ranura) return
    setPagina(numero)
    ranura.scrollIntoView({ block: 'start', behavior: suave ? 'smooth' : 'auto' })
  }

  function irPagina(numero) {
    navegacion.current++
    if (!Number.isInteger(numero) || numero < 1 || numero > pdf.numPages) return
    desplazar(numero)
    if (window.innerWidth < ANCHO_PANEL) setPanelAbierto(false)
  }

  // Enlaces internos del PDF (y entradas del índice): llevan a la hoja y, si el destino la indica, a la altura exacta.
  async function irDestino(destino) {
    const solicitud = ++navegacion.current
    try {
      const datos = typeof destino === 'string' ? await pdf.getDestination(destino) : destino
      if (!Array.isArray(datos)) throw new Error()
      const indice = Number.isInteger(datos[0]) ? datos[0] : await pdf.getPageIndex(datos[0])
      if (!Number.isInteger(indice) || indice < 0 || indice >= pdf.numPages) throw new Error()
      // Altura del destino: XYZ [ref, XYZ, izquierda, arriba, zoom] y FitH/FitBH [ref, FitH, arriba].
      const tipo = datos[1]?.name, arriba = tipo === 'XYZ' ? datos[3] : ['FitH', 'FitBH'].includes(tipo) ? datos[2] : null
      let fy = 0
      if (typeof arriba === 'number') {
        const vp = (await pdf.getPage(indice + 1)).getViewport({ scale: 1 })
        fy = Math.min(1, Math.max(0, vp.convertToViewportPoint(0, arriba)[1] / vp.height))
      }
      if (solicitud !== navegacion.current) return
      irPagina(indice + 1)
      if (fy > 0) setTimeout(() => {
        const el = vista === 'hojas' ? document.querySelector('.nx-hojas__hoja .nx-hoja') : ranuras.current.get(indice + 1)
        if (!el) return
        // El destino queda justo sobre la altura de lectura (así el contador muestra esa misma hoja).
        const r = el.getBoundingClientRect()
        const linea = vista === 'hojas' ? (parseFloat(getComputedStyle(el).scrollMarginTop) || 140) : lineaLectura() - 12
        window.scrollBy(0, r.top + fy * r.height - linea)
      }, vista === 'hojas' ? 80 : 0)
    } catch {
      if (solicitud === navegacion.current) setError('No se pudo localizar el destino de este enlace en el PDF.')
    }
  }

  // Abre en la página pedida (?pagina=, por ejemplo desde «Continuar leyendo») cuando las páginas ya están en la columna.
  const salto0 = useRef(null)
  useEffect(() => {
    if (!pdf || !salto0.current) return
    const numero = Math.min(Math.max(1, salto0.current), pdf.numPages)
    salto0.current = null
    const t = setTimeout(() => desplazar(numero), 50)
    return () => clearTimeout(t)
  }, [pdf])

  const vigente = doc?.version
  const numeroVersion = versionPedida || vigente
  const editable = !admin && !!doc && numeroVersion === vigente

  // Avance de lectura: la página actual se informa al servidor un momento después de llegar a ella.
  // Solo cuando el estudiante se mueve, para que abrir el documento no borre la página a la que había llegado.
  // La primera vez que llega a la última página, el servidor responde «primera_vez» y aparece la celebración.
  const movido = useRef(false)
  useEffect(() => { movido.current = false }, [pdf])
  useEffect(() => {
    if (!pdf || !editable) return
    if (!movido.current && pagina === (paginaInicial || 1) && pdf.numPages > 1) return
    movido.current = true
    const t = setTimeout(() => registrarLectura(id, pagina).then(r => { if (r?.primera_vez) setCelebrar(true) })
      .catch(() => { /* el avance no es crítico */ }), pdf.numPages === 1 ? 5000 : 1500)
    return () => clearTimeout(t)
  }, [pagina, pdf, editable])
  const informar = useCallback(m => setError(m), [])

  // Carga del documento (metadatos, PDF, anotaciones y marcadores de la versión abierta).
  useEffect(() => {
    let vigenteCarga = true, tarea
    setPdf(null); setAvance(0); setSinRed(false); setError(''); setPagina(1); setRango([1, 1]); setProporciones({}); setTextos({}); setMarcadores({})
    async function cargar() {
      const meta = await (admin ? verDocumento(id) : miDocumento(id)).catch(e => { if (noDisponible(e)) return null; throw e })
      if (!vigenteCarga) return
      if (!meta) { setDoc(false); return }
      const numero = versionPedida || meta.version
      tarea = abrirPorPartes((admin ? partesVistaPrevia : partesDocumento)(id, numero, meta.directo), {
        alAvanzar: n => { if (vigenteCarga) setAvance(n) },
        alFallar: e => { if (vigenteCarga) { setError(FALLA_PARTE); console.error(e) } },
        alCortar: si => { if (vigenteCarga) setSinRed(si) },
      })
      const [cargado, marcas, paginas] = await Promise.all([tarea.promesa,
        ...(admin ? [[], []] : [leerAnotaciones(id, numero), leerMarcadores(id, numero).catch(() => [])])])
      if (!vigenteCarga) return
      anot.reiniciar({ id, version: meta.version, editable: !admin && numero === meta.version }, marcas)
      setDoc(meta); setMarcadores(Object.fromEntries(paginas.map(m => [m.pagina, m.tipo]))); setPdf(cargado); salto0.current = paginaInicial
    }
    cargar().catch(e => { if (vigenteCarga) setError(e.response?.status === 404 ? 'Esta versión del documento no está disponible.' : mensaje(e)) })
    return () => { vigenteCarga = false; tarea?.cerrar() }
  }, [id, versionPedida, recarga])

  // Protección existente: cada 15 s se comprueba que el documento siga asignado y en la misma versión.
  useEffect(() => {
    if (!doc || admin) return
    const revisar = async () => {
      try {
        const actual = await estadoDocumento(id)
        if (actual.version !== doc.version) setAviso(`Tu administrador subió la versión ${actual.version} de este documento.`)
      } catch (e) {
        if (noDisponible(e)) setDoc(false)
        /* si la sesión terminó, el cliente HTTP ya redirige al inicio de sesión */
      }
    }
    const t = setInterval(revisar, 15000)
    return () => clearInterval(t)
  }, [doc, id])

  // En pantallas angostas la página se ajusta al ancho disponible (100 % = ancho de la pantalla).
  useEffect(() => {
    const medir = () => setBase(Math.min(680, window.innerWidth - 24))
    const completaCambio = () => setCompleta(enPantallaCompleta())
    window.addEventListener('resize', medir)
    document.addEventListener('fullscreenchange', completaCambio)
    document.addEventListener('webkitfullscreenchange', completaCambio)
    return () => { window.removeEventListener('resize', medir); document.removeEventListener('fullscreenchange', completaCambio); document.removeEventListener('webkitfullscreenchange', completaCambio) }
  }, [])

  const ancho = Math.round(base * zoom)
  const altoDe = n => ancho * (proporciones[n] ?? proporciones[1] ?? 1.414)

  // Los marcos vacíos tienen su tamaño real desde el principio, para que la vista no salte en PDF con páginas de
  // distinto tamaño. Las medidas las informa el servidor: leerlas del PDF obligaría a descargarlo casi completo.
  useEffect(() => {
    if (!pdf) return
    let activo = true
    ;(admin ? medidasVistaPrevia : medidasDocumento)(id, versionPedida || doc?.version).then(lista => {
      if (activo) setProporciones(m => ({ ...Object.fromEntries(lista.map((p, i) => [i + 1, p]).filter(([, p]) => p)), ...m }))
    }).catch(() => { /* si falla, se usan las medidas de las páginas ya dibujadas */ })
    return () => { activo = false }
  }, [pdf])

  // Al desplazarse se calcula qué páginas están en pantalla y cuál es la actual (la que cruza la altura de lectura).
  useEffect(() => {
    if (!pdf || vista !== 'continua') return
    let cuadro = 0
    const medir = () => {
      cuadro = 0
      const total = pdf.numPages, caja = n => ranuras.current.get(n)?.getBoundingClientRect()
      if (!caja(1)) return
      // Búsqueda binaria de la primera página cuyo borde inferior queda bajo la altura y.
      const primeraBajo = y => { let a = 1, b = total; while (a < b) { const m = (a + b) >> 1; if (caja(m).bottom < y) a = m + 1; else b = m } return a }
      const linea = lineaLectura()
      const desde = primeraBajo(0), hasta = primeraBajo(window.innerHeight)
      const alFinal = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      const actual = alFinal ? hasta : primeraBajo(linea)
      const r = caja(actual)
      fraccion.current = (linea - r.top) / r.height
      setPagina(actual)
      setRango(v => v[0] === desde && v[1] === hasta ? v : [desde, hasta])
    }
    const programar = () => { if (!cuadro) cuadro = requestAnimationFrame(medir) }
    programar()
    window.addEventListener('scroll', programar, { passive: true })
    window.addEventListener('resize', programar)
    return () => { cancelAnimationFrame(cuadro); window.removeEventListener('scroll', programar); window.removeEventListener('resize', programar) }
  }, [pdf, ancho, vista])

  // Zoom con ancla: el punto de la hoja que estaba bajo los dedos, el puntero o el centro de lectura queda en el
  // mismo lugar de la pantalla después de ampliar o reducir (vertical y horizontal).
  const ancla = useRef(null)
  const contenedorHorizontal = () => document.querySelector(vista === 'hojas' ? '.nx-hojas__hoja' : '.nx-page-wrap')
  // Hoja bajo un punto de la pantalla, con la posición relativa (0 a 1) del punto dentro de ella.
  function anclaEn(cx, cy) {
    const cajas = vista === 'hojas' ? [[pagina, document.querySelector('.nx-hojas__hoja .nx-hoja')]]
      : Array.from({ length: rango[1] - rango[0] + 3 }, (_, i) => rango[0] - 1 + i).map(n => [n, ranuras.current.get(n)])
    let mejor = null
    for (const [n, el] of cajas) {
      const r = el?.getBoundingClientRect()
      if (!r) continue
      const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0
      if (!mejor || d < mejor.d) mejor = { d, n, fx: (cx - r.left) / r.width, fy: (cy - r.top) / r.height }
    }
    return mejor && { n: mejor.n, fx: mejor.fx, fy: Math.min(1, Math.max(0, mejor.fy)), cx, cy }
  }
  const anchoPrevio = useRef(ancho)
  useLayoutEffect(() => {
    if (anchoPrevio.current === ancho) return
    anchoPrevio.current = ancho
    const a = ancla.current
    ancla.current = null
    if (!a) {
      // Cambio de tamaño de la ventana: se mantiene la altura de lectura de la página actual.
      const ranura = vista === 'continua' && ranuras.current.get(pagina)
      if (ranura) { const r = ranura.getBoundingClientRect(); window.scrollBy(0, r.top + Math.min(1, Math.max(0, fraccion.current)) * r.height - lineaLectura()) }
      return
    }
    const el = vista === 'hojas' ? document.querySelector('.nx-hojas__hoja .nx-hoja') : ranuras.current.get(a.n)
    if (!el) return
    const r = el.getBoundingClientRect(), alto = ancho * (proporciones[a.n] ?? proporciones[1] ?? 1.414)
    window.scrollBy(0, r.top + a.fy * alto - a.cy)
    const c = contenedorHorizontal()
    if (c) c.scrollLeft += r.left + a.fx * ancho - a.cx
    window.dispatchEvent(new Event('nx-zoom-fin'))
  }, [ancho])

  // Al volver a la vista continua se muestra la página en la que se estaba en «Hojas».
  const vistaAnterior = useRef(vista)
  useEffect(() => {
    if (vistaAnterior.current === vista || !pdf) return
    vistaAnterior.current = vista
    if (vista === 'continua') { const n = pagina; setTimeout(() => ranuras.current.get(n)?.scrollIntoView({ block: 'start' }), 50) }
  }, [vista, pdf])

  // Aviso del navegador si se intenta cerrar la pestaña con cambios que aún no llegan al servidor.
  useEffect(() => {
    if (!anot.pendiente) return
    const avisar = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [anot.pendiente])

  // La barra inferior se esconde al bajar leyendo y vuelve al subir, al acercar el puntero o al usar el teclado.
  useEffect(() => {
    let ultimo = window.scrollY
    const desplazamiento = () => {
      const y = window.scrollY
      if (document.activeElement?.closest('.nx-page-controls')) { ultimo = y; return }
      if (y > ultimo + 40) { setBarraOculta(true); ultimo = y } else if (y < ultimo - 10) { setBarraOculta(false); ultimo = y }
    }
    const puntero = e => { if (e.clientY > window.innerHeight - 140) setBarraOculta(false) }
    const mostrar = () => setBarraOculta(false)
    window.addEventListener('scroll', desplazamiento, { passive: true })
    window.addEventListener('pointermove', puntero, { passive: true })
    window.addEventListener('keydown', mostrar)
    return () => { window.removeEventListener('scroll', desplazamiento); window.removeEventListener('pointermove', puntero); window.removeEventListener('keydown', mostrar) }
  }, [])

  // Anotaciones agrupadas por página; las páginas sin anotaciones reciben siempre la misma lista vacía
  // para que no se vuelvan a dibujar sin necesidad.
  const porPagina = useMemo(() => {
    const mapa = new Map()
    for (const a of anot.visibles) { if (!mapa.has(a.pagina)) mapa.set(a.pagina, []); mapa.get(a.pagina).push(a) }
    return mapa
  }, [anot.visibles])

  // «Solo lápiz»: el dedo desplaza la página (vista continua) o la cambia al deslizar de lado (vista Hojas).
  const actual = useRef({})
  actual.current = { vista, pagina, total: pdf?.numPages || 1 }
  const alArrastrar = useCallback((dx, dy, fin) => {
    const { vista: v, pagina: p, total } = actual.current
    if (!fin) { window.scrollBy(0, dy); if (v === 'continua') document.querySelector('.nx-page-wrap')?.scrollBy(dx, 0); return }
    if (v === 'hojas' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) setPagina(Math.min(total, Math.max(1, p + (dx < 0 ? 1 : -1))))
  }, [])

  // Vista continua con el dedo, sin inercia: la hoja sigue al dedo y se detiene en cuanto se levanta. El navegador
  // lanzaba el documento con un deslizamiento rápido y pasaban varias páginas solas. Aquí el CSS le quita al
  // navegador el desplazamiento con el dedo (touch-action: none) y se hace a mano, también desde la cabecera y las barras.
  // No interviene cuando el toque lo usa la hoja (herramientas de dibujo, resaltado y borrador, o el dedo en
  // «Solo lápiz» con una herramienta, que ya desplaza sin inercia), ni con dos dedos (zoom), ni al mantener
  // presionado para seleccionar texto.
  const modoArrastre = useRef({})
  modoArrastre.current = { vista, entrada }
  useEffect(() => {
    if (!pdf) return
    let a = null
    const toques = new Set()
    function bajar(e) {
      if (e.pointerType === 'touch') toques.add(e.pointerId)
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
      a = null
      const { vista: v, entrada: en } = modoArrastre.current
      if (v !== 'continua' || toques.size > 1) return
      const t = e.target
      if (!t.closest?.('.nx-visor') || t.closest('.nx-lateral, [role="dialog"], [role="menu"], input, textarea, select')) return
      // La hoja usa el toque cuando tiene una herramienta activa (dibujar, resaltar, borrar) o, en «Solo lápiz»,
      // para desplazar con el dedo por su cuenta: su capa de captura lo recibe.
      if (t.closest('.nx-captura')) return
      // En «Solo lápiz» el lápiz no desplaza.
      if (e.pointerType === 'pen' && en === 'lapiz') return
      a = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, activo: false }
    }
    function mover(e) {
      if (!a || e.pointerId !== a.id) return
      if (toques.size > 1) { a = null; return }
      const dx = e.clientX - a.x, dy = e.clientY - a.y
      if (!a.activo) {
        if (Math.hypot(dx, dy) < 8) return
        // Se mantuvo presionado sin moverse: el navegador está seleccionando texto, no se desplaza.
        if (e.timeStamp - a.t > 450) { a = null; return }
        a.activo = true
      }
      window.scrollBy(0, -dy)
      document.querySelector('.nx-page-wrap')?.scrollBy(-dx, 0)
      a.x = e.clientX; a.y = e.clientY
    }
    function soltar(e) {
      toques.delete(e.pointerId)
      if (a && e.pointerId === a.id) a = null
    }
    document.addEventListener('pointerdown', bajar, true)
    document.addEventListener('pointermove', mover, true)
    document.addEventListener('pointerup', soltar, true)
    document.addEventListener('pointercancel', soltar, true)
    return () => {
      document.removeEventListener('pointerdown', bajar, true)
      document.removeEventListener('pointermove', mover, true)
      document.removeEventListener('pointerup', soltar, true)
      document.removeEventListener('pointercancel', soltar, true)
    }
  }, [pdf])

  // Búsqueda: al llegar resultados nuevos se va a la primera coincidencia desde la página actual.
  const ubicacion = activa >= 0 ? busqueda.ubicar(activa) : null
  function irCoincidencia(i) {
    if (!busqueda.total) return
    const indice = (i + busqueda.total) % busqueda.total
    const u = busqueda.ubicar(indice)
    setActiva(indice); setSalto(s => s + 1)
    if (u) desplazar(u.pagina)
  }
  useEffect(() => {
    if (!busqueda.total) { setActiva(-1); return }
    const primera = busqueda.paginas.find(p => p.pagina >= pagina) || busqueda.paginas[0]
    irCoincidencia(primera.desde)
  }, [busqueda.paginas])
  // El campo toma el foco en el mismo toque (autoFocus), así el teclado del teléfono se abre y la primera letra no se pierde.
  function abrirBuscador() {
    if (buscador) { campoBusqueda.current?.focus(); campoBusqueda.current?.select() } else setBuscador(true)
  }
  function cerrarBuscador() { setBuscador(false); setActiva(-1) }

  // Marcadores de página (tecla M o botón de la barra inferior). Se actualizan al instante y se deshacen si el servidor falla.
  async function marcar(tipo) {
    if (!editable) return
    const n = pagina, previo = marcadores[n]
    setMarcadores(m => { const r = { ...m }; if (tipo) r[n] = tipo; else delete r[n]; return r })
    try {
      if (tipo) await marcarPagina(id, n, tipo, vigente); else await quitarMarcador(id, n, vigente)
    } catch (e) {
      setMarcadores(m => { const r = { ...m }; if (previo) r[n] = previo; else delete r[n]; return r })
      setError(mensaje(e))
    }
  }

  function alternarPantallaCompleta() {
    const el = document.documentElement
    const accion = enPantallaCompleta() ? (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)
      : (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)
    Promise.resolve(accion).catch(() => setError('Tu navegador no permitió la pantalla completa.'))
  }

  const elegirVista = v => { setVista(v); guardarPreferencia('nx-vista2', v) }
  const elegirGoma = g => { setGoma(g); guardarPreferencia('nx-goma', g) }
  const elegirTamanoGoma = t => { setTamanoGoma(t); guardarPreferencia('nx-goma-tam', t) }
  const elegirPapel = p => { setPapel(p); guardarPreferencia('nx-papel', p) }
  // Cambia el zoom manteniendo fijo un punto de la pantalla (por omisión, el centro de la altura de lectura).
  function cambiarZoom(z, punto) {
    const nuevo = acotarZoom(z)
    if (nuevo === zoom) return
    const etapa = document.querySelector('.nx-visor__stage')?.getBoundingClientRect()
    const [cx, cy] = punto || [etapa ? (etapa.left + etapa.right) / 2 : window.innerWidth / 2, pdf && vista === 'continua' ? lineaLectura() : window.innerHeight / 2]
    ancla.current = pdf ? anclaEn(cx, cy) : null
    setZoom(nuevo); guardarPreferencia('nx-zoom', nuevo)
  }
  const acercar = () => cambiarZoom(ZOOMS.find(z => z > zoom + 0.001) ?? ZOOM_MAX)
  const alejar = () => cambiarZoom([...ZOOMS].reverse().find(z => z < zoom - 0.001) ?? ZOOM_MIN)
  const alternarPanel = () => setPanelAbierto(a => {
    if (window.innerWidth >= ANCHO_PANEL) guardarPreferencia('nx-lateral', a ? 0 : 1)
    return !a
  })

  function elegir(h) {
    setHerramienta(h)
    if (COLOR_INICIAL[h]) setColor(COLOR_INICIAL[h])
  }

  // Zoom del documento con pellizco (dos dedos), Ctrl + rueda, el pellizco del touchpad y Ctrl + / Ctrl −.
  // Dentro del visor se amplía el documento, nunca la ventana del navegador. Mientras dura el gesto las hojas solo
  // se estiran (transform) y se ven exactamente donde quedarán: el punto bajo los dedos o el puntero se queda quieto
  // y, si la hoja queda más angosta que la pantalla, se centra como quedará al soltar. Al soltar se aplica el zoom en
  // el mismo cuadro (sin mostrar el tamaño anterior) y la hoja se vuelve a dibujar nítida. Dos dedos que se mueven
  // juntos desplazan la hoja, con cualquier herramienta elegida.
  const zoomGesto = useRef({})
  zoomGesto.current = { zoom, cambiarZoom, anclaEn, vista, contenedorHorizontal, hojaDe: n => vista === 'hojas' ? document.querySelector('.nx-hojas__hoja .nx-hoja') : ranuras.current.get(n) }
  useEffect(() => {
    if (!pdf) return
    const raiz = document.documentElement
    let g = null
    // Lo que se estira es el contenedor de las hojas completo (no su contenido), así su tamaño en la página no
    // cambia durante el gesto y nada se recentra ni se corre.
    const objetivo = () => zoomGesto.current.contenedorHorizontal()
    const acotar = s => { const z = zoomGesto.current.zoom; return Math.min(ZOOM_MAX / z, Math.max(ZOOM_MIN / z, s)) }
    // Franja horizontal donde se acomodan las hojas: el escenario sin sus márgenes (vista continua) o el espacio
    // entre las flechas laterales (vista Hojas).
    function franja(el) {
      const padre = zoomGesto.current.vista === 'hojas' ? el.parentElement : document.querySelector('.nx-visor__stage')
      const r = padre.getBoundingClientRect(), cs = getComputedStyle(padre)
      let izq = r.left + parseFloat(cs.paddingLeft), der = r.right - parseFloat(cs.paddingRight)
      if (zoomGesto.current.vista === 'hojas') {
        const ocupado = [...padre.children].filter(h => h !== el && getComputedStyle(h).position !== 'absolute')
          .reduce((t, h) => t + h.getBoundingClientRect().width, 0) + (parseFloat(cs.columnGap) || 0) * (padre.children.length - 1)
        const libre = der - izq - ocupado
        izq = r.left + (r.width - libre) / 2; der = izq + libre
      }
      return [izq, der]
    }
    // Medidas al empezar (o al pasar de desplazar a ampliar con dos dedos).
    function medir(tipo, cx, cy) {
      const el = objetivo()
      const ancla = zoomGesto.current.anclaEn(cx, cy)
      const hoja = ancla && zoomGesto.current.hojaDe(ancla.n)
      if (!el || !hoja) return null
      // El contenedor se desplaza de lado (zoom alto) y recorta lo que queda fuera. Durante el gesto deja ver todo
      // su contenido: así, al alejar, aparecen los bordes de la hoja que estaban fuera de la pantalla, en vez de
      // franjas vacías. Se fija su ancho y se compensa el desplazamiento para que nada se mueva al empezar; el
      // escenario recorta lo que pase del panel lateral.
      const dx = el.scrollLeft, dy = el.scrollTop
      el.style.width = el.getBoundingClientRect().width + 'px'
      el.style.overflow = 'visible'
      for (const h of el.children) h.style.translate = `${-dx}px ${-dy}px`
      const re = el.getBoundingClientRect(), rh = hoja.getBoundingClientRect()
      el.style.transformOrigin = '0 0'
      raiz.classList.add('nx-pellizcando')
      return { tipo, el, ancla, franja: franja(el), base: [re.left, re.top], x0: rh.left, w: rh.width, c0: [cx, cy], c: [cx, cy], s: 1, desp: [dx, dy] }
    }
    // Dónde quedará la hoja con el zoom actual del gesto, y la transformación que la muestra ahí desde ya.
    function pintar() {
      const { s, c, c0, base, x0, w, franja: [izq, der], ancla } = g
      const w1 = w * s
      const x1 = w1 <= der - izq ? izq + (der - izq - w1) / 2 : Math.min(izq, Math.max(der - w1, c[0] - ancla.fx * w1))
      const tx = x1 - base[0] - (x0 - base[0]) * s
      const ty = c[1] - base[1] - (c0[1] - base[1]) * s
      g.x1 = x1
      g.el.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`
    }
    // Deja el contenedor como estaba: con su desplazamiento lateral si no hubo zoom (con zoom, la hoja se acomoda sola).
    function limpiar(fin, conservar = false) {
      const el = fin.el, dx = conservar ? fin.desp[0] : 0, dy = conservar ? fin.desp[1] : 0
      el.style.transform = ''; el.style.transformOrigin = ''; el.style.width = ''; el.style.overflow = ''
      for (const h of el.children) h.style.translate = ''
      el.scrollLeft = dx; el.scrollTop = dy
      raiz.classList.remove('nx-pellizcando')
    }
    function terminar() {
      const fin = g
      g = null
      if (!fin) return
      clearTimeout(fin.espera)
      const z = zoomGesto.current.zoom
      if (fin.ancla && Math.abs(fin.s - 1) > 0.01) {
        // El zoom nuevo se aplica de inmediato (flushSync) y recién entonces se quita el estiramiento: en pantalla
        // se pasa de la vista previa a la hoja con su tamaño nuevo en el mismo cuadro.
        // El ancla se toma con la vista previa todavía puesta (lo que el usuario ve bajo el puntero); el estiramiento
        // se quita antes de que React mida la hoja nueva.
        flushSync(() => { zoomGesto.current.cambiarZoom(z * fin.s, fin.c); limpiar(fin) })
      } else {
        // Solo desplazamiento (dos dedos juntos): se desplaza lo que se movieron los dedos.
        limpiar(fin, true)
        const c = zoomGesto.current.contenedorHorizontal()
        if (c && fin.x1 != null) c.scrollLeft += fin.x0 - fin.x1
        window.scrollBy(0, fin.c0[1] - fin.c[1])
        window.dispatchEvent(new Event('nx-zoom-fin'))
      }
    }
    // Desplazamiento en vivo con dos dedos mientras todavía no hay zoom: vertical en la página, horizontal en el
    // contenedor de las hojas.
    function desplazar(dx, dy) {
      const c = zoomGesto.current.contenedorHorizontal()
      window.scrollBy(0, dy); if (c) c.scrollLeft += dx
    }
    const centro = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2]
    const distancia = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    function tocar(e) {
      if (e.touches.length !== 2 || !e.target.closest?.('.nx-visor') || e.target.closest('[role="dialog"], .nx-floating, .nx-page-controls, .nx-visor__head')) return
      if (lapizApoyado()) return   // palma apoyada mientras se escribe con el lápiz
      e.preventDefault()
      empiezanDosDedos()
      if (g) terminar()
      const [cx, cy] = centro(e.touches)
      // Mientras los dos dedos solo se desplazan, la hoja se desplaza de verdad (se ven las hojas siguientes);
      // cuando empiezan a separarse o juntarse, comienza la vista previa del zoom.
      g = { tipo: 'toque', d0: distancia(e.touches), c: [cx, cy], zoom: false }
    }
    function moverToque(e) {
      if (!g || g.tipo !== 'toque' || e.touches.length < 2) return
      e.preventDefault()
      const c = centro(e.touches), d = distancia(e.touches)
      if (!g.zoom) {
        if (Math.abs(d / g.d0 - 1) < 0.06) { desplazar(g.c[0] - c[0], g.c[1] - c[1]); g.c = c; return }
        const m = medir('toque', c[0], c[1])
        if (!m) return
        // El zoom sigue la distancia entre los dedos desde que se apoyaron (el umbral no se pierde).
        g = { ...m, d0: g.d0, zoom: true }
      }
      g.s = acotar(d / g.d0)
      g.c = c
      pintar()
    }
    function soltarToque(e) {
      if (!g || g.tipo !== 'toque' || e.touches.length >= 2) return
      terminanDosDedos()
      if (!g.zoom) { g = null; window.dispatchEvent(new Event('nx-zoom-fin')); return }
      terminar()
    }
    // Ctrl + rueda y el pellizco del touchpad (que el navegador entrega como rueda con Ctrl).
    function rueda(e) {
      if (!e.ctrlKey || !e.target.closest?.('.nx-visor') || e.target.closest('[role="dialog"]')) return
      e.preventDefault()
      if (!g) g = medir('rueda', e.clientX, e.clientY)
      if (!g || g.tipo !== 'rueda') return
      // El touchpad entrega pasos pequeños (se sigue el pellizco tal cual); cada «clic» de la rueda del mouse
      // amplía o reduce como máximo un 28 %.
      const paso = Math.max(-25, Math.min(25, e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY))
      g.s = acotar(g.s * Math.exp(-paso * 0.01))
      pintar()
      clearTimeout(g.espera)
      g.espera = setTimeout(terminar, 250)
    }
    // Safari en Mac (pellizco del touchpad) y en iPad: sus gestos propios ampliarían la página entera.
    function gestoSafari(e) {
      e.preventDefault()
      if (e.type === 'gesturestart' && !g && e.target.closest?.('.nx-visor') && !('ontouchstart' in window)) g = medir('safari', e.clientX, e.clientY)
      if (g?.tipo !== 'safari') return
      if (e.type === 'gesturechange') { g.s = acotar(e.scale); pintar() }
      if (e.type === 'gestureend') terminar()
    }
    function teclas(e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const k = e.key
      if (k === '+' || k === '=') { e.preventDefault(); acercarRef.current() }
      else if (k === '-') { e.preventDefault(); alejarRef.current() }
      else if (k === '0') { e.preventDefault(); zoomGesto.current.cambiarZoom(1) }
    }
    const opciones = { passive: false, capture: true }
    document.addEventListener('touchstart', tocar, opciones)
    document.addEventListener('touchmove', moverToque, opciones)
    document.addEventListener('touchend', soltarToque, true)
    document.addEventListener('touchcancel', soltarToque, true)
    window.addEventListener('wheel', rueda, { passive: false })
    for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, gestoSafari, { passive: false })
    window.addEventListener('keydown', teclas, true)
    return () => {
      if (g) { clearTimeout(g.espera); if (g.el) limpiar(g, true); g = null }
      document.removeEventListener('touchstart', tocar, opciones)
      document.removeEventListener('touchmove', moverToque, opciones)
      document.removeEventListener('touchend', soltarToque, true)
      document.removeEventListener('touchcancel', soltarToque, true)
      window.removeEventListener('wheel', rueda)
      for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.removeEventListener(t, gestoSafari)
      window.removeEventListener('keydown', teclas, true)
    }
  }, [pdf])
  const acercarRef = useRef(acercar), alejarRef = useRef(alejar)
  acercarRef.current = acercar; alejarRef.current = alejar

  // Al elegir equipo desde el visor, la configuración se aplica sin recargar.
  useEffect(() => {
    const aplicar = e => { const p = e.detail; if (!p) return; setEntrada(p.entrada); setVista(p.vista); setZoom(acotarZoom(p.zoom)) }
    window.addEventListener(EVENTO_EQUIPO, aplicar)
    return () => window.removeEventListener(EVENTO_EQUIPO, aplicar)
  }, [])

  // Atajos de teclado: herramientas, deshacer/rehacer, guardar, buscar, marcar, pantalla completa, ayuda y páginas.
  useEffect(() => {
    const tecla = e => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'f' && pdf) { e.preventDefault(); abrirBuscador(); return }
      if (e.key === 'Escape' && buscador && !e.target.closest('[role="dialog"]')) { cerrarBuscador(); return }
      if (e.target.closest('input, textarea, select, [role="dialog"]')) return
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (editable) anot.guardar(); return }
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (editable) (e.shiftKey ? anot.rehacer : anot.deshacer)(); return }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); if (editable) anot.rehacer(); return }
      if (mod || e.altKey) return
      if (e.key === '?') { setAtajos(true); return }
      if (e.key.toLowerCase() === 'f' && pantallaCompletaDisponible()) { alternarPantallaCompleta(); return }
      if (e.key.toLowerCase() === 'm' && pdf && editable) { marcar(marcadores[pagina] ? null : 'importante'); return }
      if (editable && ATAJOS[e.key.toLowerCase()]) elegir(ATAJOS[e.key.toLowerCase()])
      if (!pdf) return
      const siguiente = e.key === 'PageDown' || (vista === 'hojas' && e.key === 'ArrowRight')
      const anterior = e.key === 'PageUp' || (vista === 'hojas' && e.key === 'ArrowLeft')
      if (siguiente) { e.preventDefault(); desplazar(Math.min(pdf.numPages, pagina + 1), true) }
      if (anterior) { e.preventDefault(); desplazar(Math.max(1, pagina - 1), true) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  // Al salir se guarda lo pendiente; solo si eso falla se pregunta qué hacer.
  async function salirA(destino, alternativa) {
    if (anot.pendiente && !(await anot.guardar())) return setSalir(destino)
    alternativa ? alternativa() : navigate(destino)
  }
  const volver = () => salirA(base_)
  const abrirVersion = n => {
    const destino = base_ + '/' + id + (n == null || n === vigente ? '' : '?version=' + n)
    salirA(destino, destino === base_ + '/' + id && !versionPedida ? () => setRecarga(r => r + 1) : null)
  }

  if (doc === false) return <main className="nx-visor"><div className="nx-page">{admin
    ? <EmptyState icon="file-text" title="Este documento ya no existe" action={<Button onClick={() => navigate(base_)}>Volver a documentos</Button>}>Puede que se haya eliminado desde otra sesión.</EmptyState>
    : <EmptyState icon="lock" title="Este documento ya no está disponible"
    action={<Button onClick={() => navigate('/biblioteca')}>Volver a mis documentos</Button>}>Tu administrador lo quitó de tu biblioteca o cambió tu acceso.</EmptyState>}</div></main>

  const guardado = ESTADO_GUARDADO[anot.estado]
  const opciones = editable && ['dibujo', 'lapiz', 'resaltado', 'subrayado', 'texto', 'borrador'].includes(herramienta)
  const conTexto = textos[pagina] ?? true
  const sinTexto = !conTexto && ['resaltado', 'subrayado'].includes(herramienta)
  const marca = `${usuario} · ${fechaHora(apertura)}`
  const marcadorActual = marcadores[pagina]
  const total = pdf?.numPages || doc?.paginas || 1
  const consultaPagina = buscador && busqueda.total ? busqueda.consulta : ''
  const pagina_ = (n, w, alto) => <Pagina key={n} pdf={pdf} numero={n} ancho={w} altoInicial={alto} anotaciones={porPagina.get(n) || VACIO}
    herramienta={editable ? herramienta : 'seleccion'} color={color} grosor={grosor} editable={editable} marca={marca} entrada={entrada}
    consulta={consultaPagina} activa={ubicacion?.pagina === n ? ubicacion.local : -1} salto={ubicacion?.pagina === n ? salto : 0}
    marcador={marcadores[n]} goma={goma} tamanoGoma={tamanoGoma} onCrear={anot.crear} onReemplazar={anot.reemplazar} onTexto={avisosDe(n).texto} onMedida={avisosDe(n).medida}
    informar={informar} irDestino={irDestino} abrirWeb={setEnlaceWeb} alArrastrar={alArrastrar} />
  const opcionesLectura = [
    ...VISTAS.map(([v, texto, icono]) => ({ label: texto, icon: icono, checked: vista === v, onSelect: () => elegirVista(v) })), 'divider',
    ...PAPELES.map(([p, texto]) => ({ label: texto, icon: p === 'noche' ? 'moon' : p === 'sepia' ? 'sun-dim' : 'sun', checked: papel === p, onSelect: () => elegirPapel(p) })),
    ...(editable ? ['divider', { titulo: 'Modo de uso' }, ...ENTRADAS.map(([e, texto, icono]) => ({ label: texto + (e === 'lapiz' && lapizVisto && entrada !== 'lapiz' ? ' (lápiz detectado)' : ''),
      icon: icono, checked: entrada === e, onSelect: () => setEntrada(e) })), { label: 'Elegir mi equipo…', icon: 'tablet', onSelect: () => setEquipo(true) }] : []),
    'divider',
    pantallaCompletaDisponible() && { label: completa ? 'Salir de pantalla completa (F)' : 'Pantalla completa (F)', icon: completa ? 'minimize' : 'fullscreen', onSelect: alternarPantallaCompleta },
    { label: 'Atajos de teclado (?)', icon: 'keyboard', onSelect: () => setAtajos(true) },
  ]
  return <div className={'nx-visor nx-papel--' + papel + (vista === 'hojas' ? ' nx-visor--hojas' : '')}>
    <header className="nx-visor__head">
      <div className="nx-visor__left">
        <Button variant="text" size="sm" icon="chevron-left" onClick={volver} aria-label={admin ? 'Volver a documentos' : 'Volver a mis documentos'}><span className="nx-visor__back-text">{admin ? 'Documentos' : 'Mis documentos'}</span></Button>
        <span className="nx-visor__divider" />
        {pdf && <Button variant="secondary" size="sm" icon="panel-left" aria-expanded={panelAbierto} aria-label="Índice" onClick={alternarPanel}><span className="nx-visor__panel-text">Índice</span></Button>}
        <div className="nx-visor__title"><strong>{doc?.titulo || 'Abriendo documento…'}</strong>
          {doc && <span className="nx-caption nx-muted nx-visor__meta">{plural(total, 'página', 'páginas')}{doc.asignado_en ? ' · Asignado el ' + fecha(doc.asignado_en) : ''}</span>}</div>
        {doc && doc.versiones.length > 1 && <Menu label="Versiones" items={doc.versiones.map(v => ({ label: `Versión ${v.numero}${v.numero === vigente ? ' (vigente)' : ''} · ${fecha(v.creado_en)}`,
          icon: v.numero === numeroVersion ? 'check' : 'file-text', onSelect: () => abrirVersion(v.numero) }))}
          trigger={p => <Button variant="secondary" size="sm" {...p}>Versión {numeroVersion}{numeroVersion === vigente ? '' : ' (anterior)'}</Button>} />}
      </div>
      <div className="nx-visor__right">
        {buscador && <div className="nx-buscador" role="search">
          <SearchField label="Buscar en el documento" placeholder="Buscar en el documento" value={consulta} ref={campoBusqueda} autoFocus
            onFocus={e => e.target.select()}
            onChange={e => setConsulta(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); irCoincidencia(activa + (e.shiftKey ? -1 : 1)) } }} />
          <output className="nx-caption nx-muted nx-buscador__cuenta" aria-live="polite">{consulta.trim().length < 2 ? 'Escribe al menos 2 letras'
            : busqueda.buscando ? (busqueda.avance != null ? `Buscando… ${busqueda.avance} %` : 'Buscando…') : busqueda.total ? `${activa + 1} de ${busqueda.total}` : 'Sin resultados'}</output>
          <IconButton icon="chevron-up" size="sm" label="Coincidencia anterior (Mayús+Enter)" tooltip={false} disabled={!busqueda.total} onClick={() => irCoincidencia(activa - 1)} />
          <IconButton icon="chevron-down" size="sm" label="Coincidencia siguiente (Enter)" tooltip={false} disabled={!busqueda.total} onClick={() => irCoincidencia(activa + 1)} />
          <IconButton icon="x" size="sm" label="Cerrar búsqueda (Esc)" tooltip={false} onClick={cerrarBuscador} />
        </div>}
        {editable && guardado && <span className={'nx-save nx-save--' + anot.estado} role="status" title={guardado[0]}>{guardado[1] && <Icon name={guardado[1]} size={16} />}<span className="nx-save__texto">{guardado[0]}</span></span>}
        {editable && anot.estado === 'error' && <Button variant="text" size="sm" onClick={anot.reintentar}>Reintentar</Button>}
        {pdf && <IconButton icon="search" label="Buscar (Ctrl+F)" tooltip={false} pressed={buscador} onClick={() => buscador ? cerrarBuscador() : abrirBuscador()} />}
      </div>
      {pdf && <div className="nx-avance" role="progressbar" aria-label="Avance de lectura" aria-valuemin={1} aria-valuemax={total} aria-valuenow={pagina}>
        <i style={{ width: (pagina / total * 100) + '%' }} /></div>}
    </header>
    <div className={pdf && panelAbierto ? 'nx-visor__lectura con-temario' : 'nx-visor__lectura'}>
    {pdf && panelAbierto && <Lateral pdf={pdf} pagina={pagina} irDestino={irDestino} irPagina={irPagina} marcadores={marcadores}
      anotaciones={anot.visibles} proporciones={proporciones} editable={editable} onBorrar={anot.borrar} onCerrar={() => setPanelAbierto(false)} />}
    <div className="nx-visor__stage">
      {doc && <div className="nx-floating">
        {editable ? <div className="nx-toolbar" role="toolbar" aria-label="Herramientas de anotación">
          {HERRAMIENTAS.map(([h, icono, nombre]) => <IconButton key={h} icon={icono} label={nombre} pressed={herramienta === h} onClick={() => elegir(h)}
            disabled={!conTexto && ['resaltado', 'subrayado'].includes(h)} />)}
          <span className="nx-toolbar__divider" />
          <IconButton icon="undo-2" label="Deshacer (Ctrl+Z)" onClick={anot.deshacer} disabled={!anot.puedeDeshacer} />
          <IconButton icon="redo-2" label="Rehacer (Ctrl+Mayús+Z)" onClick={anot.rehacer} disabled={!anot.puedeRehacer} />
        </div> : <div className="nx-readonly"><Icon name={admin ? 'eye' : 'lock'} size={16} />{admin ? `Vista previa · versión ${numeroVersion}${numeroVersion === vigente ? ' (vigente)' : ''} · sin anotaciones de estudiantes`
          : 'Versión anterior · Solo consulta de tus anotaciones'}</div>}
        {opciones && herramienta === 'borrador' && <div className="nx-tool-options" role="group" aria-label="Opciones del borrador">
          <fieldset className="nx-segmento nx-segmento--barra"><legend className="nx-sr-only">Qué borra la goma</legend>
            <div className="nx-segmento__opciones">{GOMAS.map(([g, texto, corto]) => <label key={g} className="nx-segmento__opcion">
              <input type="radio" name="goma" value={g} checked={goma === g} onChange={() => elegirGoma(g)} aria-label={texto} />
              <span className="nx-solo-ancho" aria-hidden="true">{texto}</span><span className="nx-solo-angosto" aria-hidden="true">{corto}</span></label>)}</div>
          </fieldset>
          <span className="nx-toolbar__divider" style={{ height: 20 }} /><span className="nx-caption nx-muted nx-solo-ancho">Tamaño</span>
          {[8, 13, 20].map((d, i) => <button key={d} type="button" className="nx-thickness nx-thickness--goma" aria-pressed={tamanoGoma === i}
            aria-label={'Goma ' + ['pequeña', 'mediana', 'grande'][i]} onClick={() => elegirTamanoGoma(i)}><i style={{ width: d, height: d }} /></button>)}
        </div>}
        {opciones && herramienta !== 'borrador' && <div className="nx-tool-options" role="group" aria-label="Opciones de la herramienta">
          <span className="nx-caption nx-muted">Color</span>
          {COLORES.map(([nombre, valor]) => <button key={valor} type="button" className="nx-swatch" aria-pressed={color === valor} aria-label={nombre}
            title={nombre} onClick={() => setColor(valor)}><i style={{ background: valor }} /></button>)}
          {['dibujo', 'lapiz'].includes(herramienta) && <><span className="nx-toolbar__divider" style={{ height: 20 }} /><span className="nx-caption nx-muted">Grosor</span>
            {[4, 7, 11].map((d, i) => <button key={d} type="button" className="nx-thickness" aria-pressed={grosor === i} aria-label={['Fino', 'Medio', 'Grueso'][i]}
              onClick={() => setGrosor(i)}><i style={{ width: d, height: d }} /></button>)}</>}
          {['resaltado', 'subrayado'].includes(herramienta) && entrada !== 'mouse' && <span className="nx-caption nx-muted nx-tool-options__ayuda">
            {entrada === 'lapiz' ? 'Pasa el lápiz sobre el texto' : 'Pasa el dedo o el lápiz sobre el texto'}</span>}
        </div>}
      </div>}
      {aviso && !admin && <div className="nx-visor__alert"><InlineAlert type="info">{aviso} {editable && 'Tus anotaciones ya están guardadas; '}
        <Button variant="text" size="sm" onClick={() => { setAviso(''); abrirVersion(null) }}>abre la versión nueva</Button>.</InlineAlert></div>}
      {editable && anot.estado === 'error' && anot.falla && <div className="nx-visor__alert"><InlineAlert type="warning"
        action={<Button variant="text" size="sm" onClick={anot.reintentar}>Reintentar</Button>}>{anot.falla}</InlineAlert></div>}
      {sinTexto && <div className="nx-visor__alert"><InlineAlert type="info">Esta página no tiene texto seleccionable (por ejemplo, un PDF escaneado). Usa el dibujo libre, el lápiz o el texto.</InlineAlert></div>}
      {sinRed && <div className="nx-visor__alert"><InlineAlert type="warning">Se cortó la conexión. Las hojas que faltan se cargarán solas cuando vuelva tu internet.</InlineAlert></div>}
      {error && <div className="nx-visor__alert"><InlineAlert type="error" action={<Button variant="text" size="sm" onClick={() => setError('')}>Cerrar</Button>}>{error}</InlineAlert></div>}
      {!pdf ? !error && <Spinner label={avance ? `Abriendo documento… ${avance} %` : 'Abriendo documento…'} />
        : vista === 'hojas' ? <Hojas total={pdf.numPages} pagina={pagina} ir={setPagina} proporcion={proporciones[pagina]} base={base} zoom={zoom}
          deslizable={!editable || herramienta === 'seleccion'}>{w => pagina_(pagina, w, w * (proporciones[pagina] ?? 1.414))}</Hojas>
        : <div className="nx-page-wrap nx-paginas">
          {Array.from({ length: pdf.numPages }, (_, i) => i + 1).map(n => <div key={n} className="nx-ranura" data-pagina={n}
            style={{ width: ancho, height: altoDe(n) }} ref={el => { if (el) ranuras.current.set(n, el); else ranuras.current.delete(n) }}>
            {n >= rango[0] - 1 && n <= rango[1] + 1 && pagina_(n, ancho, altoDe(n))}
          </div>)}
        </div>}
    </div>
    </div>
    {pdf && <nav className={'nx-page-controls' + (barraOculta ? ' nx-page-controls--oculta' : '')} aria-label="Páginas y zoom">
      <IconButton icon="chevron-left" size="sm" label="Página anterior" tooltip={false} disabled={pagina === 1} onClick={() => desplazar(pagina - 1, true)} />
      <output aria-live="polite">{pagina} / {pdf.numPages}</output>
      <IconButton icon="chevron-right" size="sm" label="Página siguiente" tooltip={false} disabled={pagina === pdf.numPages} onClick={() => desplazar(pagina + 1, true)} />
      <span className="nx-page-controls__divider" />
      <IconButton icon="zoom-out" size="sm" label="Alejar" tooltip={false} disabled={zoom <= ZOOM_MIN} onClick={alejar} />
      <output>{Math.round(zoom * 100)} %</output>
      <IconButton icon="zoom-in" size="sm" label="Acercar" tooltip={false} disabled={zoom >= ZOOM_MAX} onClick={acercar} />
      <span className="nx-page-controls__divider nx-page-controls__ajustar" />
      <IconButton icon="maximize-2" size="sm" label="Ajustar a la pantalla" tooltip={false} onClick={() => cambiarZoom(1)} className="nx-page-controls__ajustar" />
      <span className="nx-page-controls__divider" />
      {editable ? <Menu arriba label="Marcar página" items={[
        ...MARCADORES.map(([t, texto]) => ({ label: texto, icon: 'bookmark', checked: marcadorActual === t, onSelect: () => marcar(t) })),
        marcadorActual && 'divider', marcadorActual && { label: 'Quitar marcador', icon: 'x', onSelect: () => marcar(null) }]}
        trigger={p => <IconButton {...p} icon={marcadorActual ? 'bookmark-check' : 'bookmark'} size="sm" tooltip={false}
          className={marcadorActual ? 'nx-marcar nx-marcar--' + marcadorActual : 'nx-marcar'}
          label={marcadorActual ? `Página marcada: ${MARCADORES.find(m => m[0] === marcadorActual)[1]} (M)` : 'Marcar página (M)'} />} />
        : marcadorActual && <Icon name="bookmark-check" size={16} className={'nx-marcar nx-marcar--' + marcadorActual} />}
      {/* Ajustes del visor (vista, papel, modo de uso, pantalla completa y atajos): la tuerca, como en Configuración. */}
      <Menu arriba label="Ajustes del visor" items={opcionesLectura}
        trigger={p => <IconButton {...p} icon="settings" size="sm" label="Ajustes del visor" tooltip={false} />} />
    </nav>}
    {atajos && <Atajos onClose={() => setAtajos(false)} />}
    {equipo && <ElegirEquipo onClose={() => setEquipo(false)} />}
    {enlaceWeb && <Modal size="sm" title="¿Abrir este enlace?" onClose={() => setEnlaceWeb(null)} footer={<>
      <Button variant="secondary" onClick={() => setEnlaceWeb(null)}>Cancelar</Button>
      <Button icon="external-link" onClick={() => { window.open(enlaceWeb, '_blank', 'noopener,noreferrer'); setEnlaceWeb(null) }}>Abrir en otra pestaña</Button></>}>
      <p className="nx-body-sm nx-muted">Este enlace del documento lleva a una página fuera de JHApuntes:</p>
      <p className="nx-body-sm nx-enlace-web">{enlaceWeb}</p>
    </Modal>}
    {celebrar && <Celebracion titulo={doc?.titulo} onSeguir={() => setCelebrar(false)} onSalir={() => { setCelebrar(false); volver() }} />}
    {salir && <Modal size="sm" title="No se pudieron guardar tus últimos cambios" onClose={() => setSalir(null)} footer={<>
      <Button variant="text" onClick={() => setSalir(null)}>Seguir aquí</Button>
      <Button variant="secondary" onClick={() => { const d = salir; setSalir(null); anot.reiniciar(null, []); navigate(d) }}>Salir sin guardar</Button>
      <Button onClick={async () => { const d = salir; if (await anot.reintentar()) { setSalir(null); navigate(d) } }}>Reintentar</Button></>}>
      <p className="nx-body-sm nx-muted">{anot.falla || 'No hay conexión con el servidor.'} Si sales ahora, se perderán las anotaciones que hiciste desde el último guardado.</p>
    </Modal>}
  </div>
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { IconButton } from '../components/Button'
import Icon from '../components/Icon'
import { guardarPreferencia, preferencia } from './useEntrada'
import { NOMBRES_TIPO, resumen } from './geometria'
import { NOMBRES_MARCADOR } from './Pagina'
import { Entradas, IrAPagina, useTemario } from './Temario'

const FILTROS = [['todas', 'Todas'], ['resaltado', 'Resaltados'], ['subrayado', 'Subrayados'], ['texto', 'Notas'], ['trazo', 'Dibujos']]
const ANCHO_MINIATURA = 104

// Miniatura de una página: se dibuja solo cuando entra en el panel y se guarda para no repetir el trabajo.
function Miniatura({ pdf, numero, cache, proporcion }) {
  const caja = useRef(null)
  const [src, setSrc] = useState(() => cache.get(numero))
  useEffect(() => {
    if (src) return
    let activo = true, tarea
    const observador = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return
      observador.disconnect()
      try {
        const pagina = await pdf.getPage(numero)
        const base = pagina.getViewport({ scale: 1 })
        const vista = pagina.getViewport({ scale: ANCHO_MINIATURA * Math.min(window.devicePixelRatio || 1, 2) / base.width })
        const cv = document.createElement('canvas')
        cv.width = Math.floor(vista.width); cv.height = Math.floor(vista.height)
        tarea = pagina.render({ canvas: cv, viewport: vista })
        await tarea.promise
        const url = cv.toDataURL('image/jpeg', 0.7)
        cv.width = 0; cv.height = 0  // suelta la memoria del lienzo temporal (importante en iPhone y iPad)
        cache.set(numero, url)
        if (activo) setSrc(url)
      } catch { /* la miniatura es opcional: queda el número de página */ }
    }, { root: caja.current.closest('.nx-lateral__cuerpo'), rootMargin: '200px' })
    observador.observe(caja.current)
    return () => { activo = false; observador.disconnect(); tarea?.cancel() }
  }, [pdf, numero, src, cache])
  return <span ref={caja} className="nx-miniatura" style={{ aspectRatio: `1 / ${proporcion || 1.414}` }}>{src && <img src={src} alt="" draggable="false" />}</span>
}

// Panel lateral del visor: Índice (temario del PDF, si lo trae), Páginas (miniaturas con marcadores)
// y Anotaciones (lista con filtros). Ocupa el lugar del «Temario» del diseño; bajo 1024 px se abre sobre el documento.
export default function Lateral({ pdf, pagina, irDestino, irPagina, marcadores, anotaciones, proporciones, editable, onBorrar, onCerrar }) {
  const temario = useTemario(pdf)
  const conIndice = temario?.length > 0
  const [pestana, setPestana] = useState(() => preferencia('nx-lateral-pestana', ['indice', 'paginas', 'anotaciones'], 'indice'))
  const [soloMarcadas, setSoloMarcadas] = useState(false)
  const [filtro, setFiltro] = useState('todas')
  const cache = useMemo(() => new Map(), [pdf])
  const actual = useRef(null)
  const elegir = p => { setPestana(p); guardarPreferencia('nx-lateral-pestana', p) }
  const vista = pestana === 'indice' && temario !== null && !conIndice ? 'paginas' : pestana

  // La página actual queda a la vista en la lista de miniaturas.
  useEffect(() => { if (vista === 'paginas') actual.current?.scrollIntoView({ block: 'nearest' }) }, [vista, pagina])

  const paginas = Array.from({ length: pdf.numPages }, (_, i) => i + 1).filter(n => !soloMarcadas || marcadores[n])
  const cantidadMarcadas = Object.keys(marcadores).length
  const filtradas = anotaciones.filter(a => filtro === 'todas' || a.tipo === filtro || (filtro === 'trazo' && (a.tipo === 'dibujo' || a.tipo === 'lapiz')))
    .sort((a, b) => a.pagina - b.pagina || (a.rectangulos?.[0]?.[1] ?? 0) - (b.rectangulos?.[0]?.[1] ?? 0))
  const grupos = []
  for (const a of filtradas) { if (grupos.at(-1)?.pagina !== a.pagina) grupos.push({ pagina: a.pagina, items: [] }); grupos.at(-1).items.push(a) }

  const pestanas = [conIndice && ['indice', 'Índice'], ['paginas', 'Páginas'], ['anotaciones', `Anotaciones${anotaciones.length ? ` (${anotaciones.length})` : ''}`]].filter(Boolean)
  return <aside className="nx-lateral nx-temario" aria-label="Panel del documento">
    <div className="nx-lateral__head">
      <div className="nx-lateral__tabs" role="tablist" aria-label="Secciones del panel">
        {pestanas.map(([id, texto]) => <button key={id} type="button" role="tab" id={'lat-' + id} aria-selected={vista === id}
          aria-controls="lat-cuerpo" className="nx-lateral__tab" onClick={() => elegir(id)}>{texto}</button>)}
      </div>
      {onCerrar && <IconButton icon="x" size="sm" label="Cerrar panel" tooltip={false} onClick={onCerrar} className="nx-lateral__cerrar" />}
    </div>
    <div className="nx-lateral__cuerpo" id="lat-cuerpo" role="tabpanel" aria-labelledby={'lat-' + vista}>
      {vista === 'indice' && (temario === null ? <p className="nx-caption nx-muted">Cargando índice…</p> : <>
        <IrAPagina pdf={pdf} pagina={pagina} irPagina={irPagina} />
        <Entradas items={temario} ir={irDestino} /></>)}
      {vista === 'paginas' && <>
        <IrAPagina pdf={pdf} pagina={pagina} irPagina={irPagina} />
        <div className="nx-folder-tabs nx-chips" role="toolbar" aria-label="Mostrar páginas">
          <button type="button" className="nx-folder-tab" aria-pressed={!soloMarcadas} onClick={() => setSoloMarcadas(false)}>Todas<span className="nx-folder-tab__count">{pdf.numPages}</span></button>
          <button type="button" className="nx-folder-tab" aria-pressed={soloMarcadas} onClick={() => setSoloMarcadas(true)} disabled={!cantidadMarcadas}>
            <Icon name="bookmark" size={14} />Marcadas<span className="nx-folder-tab__count">{cantidadMarcadas}</span></button>
        </div>
        <ol className="nx-paginas-lista">{paginas.map(n => <li key={n}>
          <button type="button" ref={n === pagina ? actual : null} className="nx-pagina-item" aria-current={n === pagina ? 'page' : undefined}
            aria-label={`Página ${n}${marcadores[n] ? ', marcada: ' + NOMBRES_MARCADOR[marcadores[n]] : ''}`} onClick={() => irPagina(n)}>
            <Miniatura pdf={pdf} numero={n} cache={cache} proporcion={proporciones[n]} />
            {marcadores[n] && <span className={'nx-cinta nx-cinta--' + marcadores[n]} aria-hidden="true" />}
            <span className="nx-caption">{n}</span>
          </button></li>)}</ol>
      </>}
      {vista === 'anotaciones' && <>
        <div className="nx-folder-tabs nx-chips" role="toolbar" aria-label="Filtrar anotaciones">
          {FILTROS.map(([id, texto]) => <button key={id} type="button" className="nx-folder-tab" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{texto}</button>)}
        </div>
        {grupos.length ? grupos.map(g => <section key={g.pagina} className="nx-anot-grupo">
          <h3 className="nx-caption nx-muted">Página {g.pagina}</h3>
          <ul>{g.items.map(a => <li key={a.id ?? a.temp} className="nx-anot-item">
            <button type="button" onClick={() => irPagina(a.pagina)}>
              <i className="nx-anot-item__color" style={{ background: a.color }} />
              <span><strong className="nx-caption">{NOMBRES_TIPO[a.tipo]}</strong><span className="nx-body-sm">{resumen(a)}</span></span>
            </button>
            {editable && <IconButton icon="trash-2" size="sm" label="Borrar anotación" tooltip={false} onClick={() => onBorrar(a)} />}
          </li>)}</ul>
        </section>) : <p className="nx-body-sm nx-muted">{anotaciones.length ? 'No hay anotaciones de este tipo.' : 'Todavía no tienes anotaciones en esta versión. Usa el resaltador, el subrayado, el dibujo o las notas de la barra de herramientas.'}</p>}
      </>}
    </div>
  </aside>
}

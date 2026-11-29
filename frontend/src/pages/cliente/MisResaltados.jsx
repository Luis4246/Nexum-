import { useMemo, useState } from 'react'
import { Button } from '../../components/Button'
import { EmptyState, InlineAlert, Spinner } from '../../components/Feedback'
import { SearchField } from '../../components/Field'
import Icon from '../../components/Icon'
import { FileTile } from '../../components/Library'
import useDatos from '../../hooks/useDatos'
import { navigate } from '../../router'
import { misResaltados } from '../../services/biblioteca'
import { plural } from '../../utils/formato'
import { COLORES, NOMBRES_MARCADOR, NOMBRES_TIPO, normalizar, resumen } from '../../visor/geometria'

const TIPOS = [['todos', 'Todo'], ['resaltado', 'Resaltados'], ['subrayado', 'Subrayados'], ['texto', 'Notas'], ['trazo', 'Dibujos'], ['marcador', 'Páginas marcadas']]
const esTipo = (item, tipo) => tipo === 'todos' || item.clase === tipo || (tipo === 'trazo' && (item.clase === 'dibujo' || item.clase === 'lapiz'))

// Todo lo que el estudiante resaltó, anotó y marcó, agrupado por guía. Solo la versión vigente de cada documento.
// Cada fila abre el documento en esa página.
export default function MisResaltados() {
  const { datos, error } = useDatos(misResaltados)
  const [tipo, setTipo] = useState('todos')
  const [color, setColor] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  // Anotaciones y marcadores en una sola lista por documento, ordenada por página.
  const grupos = useMemo(() => (datos || []).map(g => ({
    documento: g.documento,
    items: [...g.anotaciones.map(a => ({ clave: 'a' + a.id, clase: a.tipo, pagina: a.pagina, color: a.color, texto: resumen(a), orden: a.rectangulos?.[0]?.[1] ?? 0 })),
      ...g.marcadores.map(m => ({ clave: 'm' + m.pagina, clase: 'marcador', pagina: m.pagina, marcador: m.tipo, texto: NOMBRES_MARCADOR[m.tipo], orden: -1 }))]
      .sort((a, b) => a.pagina - b.pagina || a.orden - b.orden),
  })), [datos])
  if (!datos) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />

  const q = normalizar(busqueda).t.trim()
  const coincide = i => esTipo(i, tipo) && (!color || i.color === color) && (!q || normalizar(i.texto + ' ' + i.clase).t.includes(q))
  const visibles = grupos.map(g => ({ ...g, items: g.items.filter(coincide) })).filter(g => g.items.length)
  const total = grupos.reduce((n, g) => n + g.items.length, 0)
  const usados = COLORES.filter(([, valor]) => grupos.some(g => g.items.some(i => i.color === valor)))
  const contar = t => grupos.reduce((n, g) => n + g.items.filter(i => esTipo(i, t)).length, 0)
  const abrir = (doc, pagina) => navigate(`/biblioteca/${doc.id}${pagina > 1 ? '?pagina=' + pagina : ''}`)
  const limpiar = () => { setTipo('todos'); setColor(null); setBusqueda('') }

  return <main className="nx-page">
    <div className="nx-page__top">
      <div className="nx-page__title"><h1 className="nx-h1">Mis resaltados</h1>
        <p className="nx-body nx-muted">{total ? `${plural(total, 'elemento', 'elementos')} en ${plural(grupos.length, 'guía', 'guías')}. Toca uno para abrir el documento en esa página.`
          : 'Aquí aparecerá todo lo que resaltes, subrayes, anotes o marques en tus documentos.'}</p></div>
      {total > 0 && <div className="nx-page__tools"><SearchField label="Buscar en mis resaltados" placeholder="Buscar en mis resaltados" value={busqueda} onChange={e => setBusqueda(e.target.value)} /></div>}
    </div>
    {total > 0 && <div className="nx-filter-row">
      <div className="nx-folder-tabs" role="toolbar" aria-label="Filtrar por tipo">{TIPOS.map(([valor, texto]) =>
        <button key={valor} type="button" className="nx-folder-tab" aria-pressed={tipo === valor} onClick={() => setTipo(valor)}>
          {texto}<span className="nx-folder-tab__count">{contar(valor)}</span></button>)}</div>
      {usados.length > 1 && <div className="nx-color-filter" role="group" aria-label="Filtrar por color">
        {usados.map(([nombre, valor]) => <button key={valor} type="button" className="nx-swatch" aria-pressed={color === valor} aria-label={nombre} title={nombre}
          onClick={() => setColor(c => c === valor ? null : valor)}><i style={{ background: valor }} /></button>)}</div>}
    </div>}
    {visibles.length ? visibles.map(({ documento: d, items }) => <section key={d.id} className="nx-card nx-resaltados">
      <div className="nx-resaltados__head">
        <FileTile miniatura={d.miniatura} />
        <div className="nx-resaltados__titulo"><h2 className="nx-h3 nx-ellipsis">{d.titulo}</h2>
          <span className="nx-caption nx-muted">{plural(items.length, 'elemento', 'elementos')}{d.carpeta ? ' · ' + d.carpeta.nombre : ''}</span></div>
        <Button variant="secondary" size="sm" onClick={() => abrir(d, 1)}>Abrir</Button>
      </div>
      <ul className="nx-resaltados__lista">{items.map(i => <li key={i.clave}>
        <button type="button" className="nx-resaltado-item" onClick={() => abrir(d, i.pagina)}>
          {i.clase === 'marcador' ? <Icon name="bookmark" size={16} className={'nx-c-' + i.marcador} />
            : <i className="nx-anot-color" style={{ background: i.color }} aria-hidden="true" />}
          <span className="nx-resaltado-item__texto">
            <span className="nx-caption nx-muted">Página {i.pagina} · {i.clase === 'marcador' ? 'Página marcada' : NOMBRES_TIPO[i.clase]}</span>
            <span className="nx-body-sm">{i.texto}</span>
          </span>
          <Icon name="chevron-right" size={16} />
        </button></li>)}</ul>
    </section>)
      : <div className="nx-card">{total ? <EmptyState icon="search" title="Nada coincide con estos filtros"
        action={<Button variant="secondary" onClick={limpiar}>Quitar filtros</Button>}>Prueba con otra palabra, otro tipo o todos los colores.</EmptyState>
        : <EmptyState icon="highlighter" title="Todavía no tienes resaltados"
          action={<Button onClick={() => navigate('/biblioteca')}>Ir a mis documentos</Button>}>
          Abre un documento y usa el resaltador, el subrayado, las notas o la tecla M para marcar páginas. Todo se reúne aquí.</EmptyState>}</div>}
  </main>
}

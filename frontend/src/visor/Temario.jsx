import { useEffect, useState } from 'react'
import Icon from '../components/Icon'

// Árbol del temario del PDF (getOutline). Cada entrada salta a su destino.
export function Entradas({ items, ir }) {
  return <ul>{items.map((item, i) => <li key={i}>
    {item.dest != null
      ? <button type="button" onClick={() => ir(item.dest)}>{item.title}</button>
      : <span>{item.title}</span>}
    {item.items?.length > 0 && <Entradas items={item.items} ir={ir} />}
  </li>)}</ul>
}

// Ir directamente a un número de página.
// Paginador del panel: flechas a la página anterior y siguiente, y al centro «2 / 7», donde se escribe un número
// y Enter salta a esa página. Usa la letra y los colores de la app (antes era el campo nativo del navegador).
export function IrAPagina({ pdf, pagina, irPagina }) {
  const total = pdf.numPages
  const [numero, setNumero] = useState(String(pagina))
  useEffect(() => { setNumero(String(pagina)) }, [pagina])
  const saltar = e => {
    e.preventDefault()
    const n = Number(numero)
    if (n >= 1 && n <= total) irPagina(n)
    else setNumero(String(pagina))
  }
  return <form className="nx-paginador" onSubmit={saltar}>
    <button type="button" className="nx-paginador__paso" aria-label="Página anterior" disabled={pagina <= 1}
      onClick={() => irPagina(pagina - 1)}><Icon name="chevron-left" size={16} /></button>
    <label className="nx-paginador__actual">
      <input inputMode="numeric" autoComplete="off" value={numero} style={{ width: `${String(total).length + 1}ch` }}
        aria-label={`Página actual, de ${total}. Escribe un número y presiona Enter para ir.`}
        onChange={e => setNumero(e.target.value.replace(/\D/g, '').slice(0, String(total).length))}
        onBlur={() => setNumero(String(pagina))} />
      <span aria-hidden="true">/ {total}</span>
    </label>
    <button type="button" className="nx-paginador__paso" aria-label="Página siguiente" disabled={pagina >= total}
      onClick={() => irPagina(pagina + 1)}><Icon name="chevron-right" size={16} /></button>
  </form>
}

// Temario del PDF: null mientras carga, [] si el PDF no trae temario.
export function useTemario(pdf) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    let activo = true
    setItems(null)
    pdf.getOutline().then(resultado => { if (activo) setItems(resultado || []) }).catch(() => { if (activo) setItems([]) })
    return () => { activo = false }
  }, [pdf])
  return items
}

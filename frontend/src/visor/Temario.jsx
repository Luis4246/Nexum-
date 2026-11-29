import { useEffect, useState } from 'react'
import { Button } from '../components/Button'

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
export function IrAPagina({ pdf, pagina, irPagina }) {
  const [numero, setNumero] = useState(String(pagina))
  useEffect(() => { setNumero(String(pagina)) }, [pagina])
  return <form className="nx-ir-pagina" onSubmit={e => { e.preventDefault(); irPagina(Number(numero)) }}>
    <label>Página <input required type="number" min="1" max={pdf.numPages} value={numero}
      onChange={e => setNumero(e.target.value)} /></label>
    <span>de {pdf.numPages}</span><Button size="sm" type="submit">Ir</Button>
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

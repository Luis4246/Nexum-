import { useCallback, useState } from 'react'
import { Button } from '../../components/Button'
import { plural } from '../../utils/formato'

// Selección para acciones en lote: un conjunto de ids y una función que marca o desmarca varios a la vez.
export function useSeleccion() {
  const [seleccion, setSeleccion] = useState(() => new Set())
  const seleccionar = useCallback((ids, valor) => setSeleccion(s => {
    const nueva = new Set(s)
    for (const id of ids) valor ? nueva.add(id) : nueva.delete(id)
    return nueva
  }), [])
  const limpiar = useCallback(() => setSeleccion(new Set()), [])
  return [seleccion, seleccionar, limpiar]
}

// Barra que aparece al seleccionar filas: cuántas hay y qué se puede hacer con ellas.
export default function BarraLote({ cantidad, nombre, onLimpiar, children }) {
  return <div className="nx-lote" role="region" aria-label="Acciones en lote">
    <strong className="nx-label-strong" aria-live="polite">{plural(cantidad, nombre[0], nombre[1])}</strong>
    <div className="nx-lote__acciones">{children}</div>
    <Button variant="text" size="sm" onClick={onLimpiar}>Quitar selección</Button>
  </div>
}

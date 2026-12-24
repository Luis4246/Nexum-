import { useEffect, useRef, useState } from 'react'
import { coincidencias, textoDePagina } from './geometria'

// Búsqueda en todo el documento sin distinguir mayúsculas ni tildes.
// Devuelve cuántas coincidencias hay en cada página; cada página marca las suyas al dibujarse (Pagina.jsx)
// con el mismo cálculo, así el número de la coincidencia activa siempre corresponde.
export default function useBusqueda(pdf, consulta) {
  const textos = useRef(new Map())
  const [resultado, setResultado] = useState({ consulta: '', paginas: [], total: 0, buscando: false })
  // Un documento abierto por partes se termina de descargar con la primera búsqueda (partes.js); se muestra el avance.
  const [avance, setAvance] = useState(null)
  const completo = useRef(null)
  useEffect(() => { textos.current = new Map(); completo.current = null; setAvance(null) }, [pdf])

  useEffect(() => {
    if (!pdf || consulta.trim().length < 2) { setResultado({ consulta: '', paginas: [], total: 0, buscando: false }); return }
    let activo = true
    setResultado(r => ({ ...r, buscando: true }))
    const t = setTimeout(async () => {
      if (pdf.completar && !completo.current) {
        setAvance(0)
        completo.current = pdf.completar(setAvance).then(() => setAvance(null), () => { completo.current = null; setAvance(null) })
      }
      const paginas = []
      let total = 0
      for (let n = 1; n <= pdf.numPages && activo; n++) {
        if (!textos.current.has(n)) {
          const contenido = await (await pdf.getPage(n)).getTextContent()
          textos.current.set(n, textoDePagina(contenido.items.filter(i => i.str !== undefined)).texto)
        }
        const cantidad = coincidencias(textos.current.get(n), consulta).length
        if (cantidad) { paginas.push({ pagina: n, desde: total, cantidad }); total += cantidad }
      }
      if (textos.current.size === pdf.numPages) pdf.liberar?.()
      if (activo) setResultado({ consulta, paginas, total, buscando: false })
    }, 250)
    return () => { activo = false; clearTimeout(t) }
  }, [pdf, consulta])

  // Coincidencia número «i» (0 a total-1) → página y posición dentro de la página.
  const ubicar = i => {
    const p = resultado.paginas.find(x => i >= x.desde && i < x.desde + x.cantidad)
    return p ? { pagina: p.pagina, local: i - p.desde } : null
  }
  return { ...resultado, avance, ubicar }
}

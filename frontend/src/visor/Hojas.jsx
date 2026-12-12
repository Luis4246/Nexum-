import { useEffect, useRef, useState } from 'react'
import { IconButton } from '../components/Button'
import { dosDedosRecientes } from './gestos'

// Alto que ocupan la cabecera, la barra de herramientas y los controles inferiores del visor.
const ESPACIO_VERTICAL = 56 + 84 + 96

// Vista «Hojas»: una página a la vez, ajustada al alto de la pantalla. Se pasa con las flechas del teclado
// (en Visor.jsx), con la rueda al llegar al borde, deslizando con el dedo o con los botones de los costados.
export default function Hojas({ total, pagina, ir, proporcion, base, zoom, deslizable, children }) {
  const [alto, setAlto] = useState(window.innerHeight)
  const rueda = useRef({ suma: 0, hasta: 0 })
  const toque = useRef(null)
  useEffect(() => {
    const medir = () => setAlto(window.innerHeight)
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [pagina])

  // La hoja entera cabe en la altura; en pantallas bajas (celular acostado) eso la dejaría diminuta,
  // así que ahí se ajusta al ancho y la hoja se recorre deslizando hacia abajo.
  const bajo = alto - ESPACIO_VERTICAL < 320
  const ancho = Math.round(Math.max(200, bajo ? base : Math.min(base, (alto - ESPACIO_VERTICAL) / (proporcion || 1.414))) * zoom)
  const anterior = () => pagina > 1 && ir(pagina - 1)
  const siguiente = () => pagina < total && ir(pagina + 1)

  // La rueda cambia de página solo cuando la hoja ya está en su borde (si hay zoom, primero se recorre la hoja).
  function alGirar(e) {
    const abajo = e.deltaY > 0
    const enBorde = abajo ? window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2 : window.scrollY <= 0
    const ahora = performance.now()
    if (!enBorde || ahora < rueda.current.hasta) { rueda.current.suma = 0; return }
    rueda.current.suma += e.deltaY
    if (Math.abs(rueda.current.suma) > 80) {
      rueda.current = { suma: 0, hasta: ahora + 400 }
      abajo ? siguiente() : anterior()
    }
  }
  // Deslizar con el dedo o el lápiz cuando la herramienta activa es «Seleccionar».
  const bajar = e => { if (deslizable && e.pointerType !== 'mouse' && !dosDedosRecientes()) toque.current = { x: e.clientX, y: e.clientY } }
  function soltar(e) {
    const t = toque.current
    toque.current = null
    // Con dos dedos (zoom o desplazamiento) no se pasa de hoja al levantar uno de ellos.
    if (!t || dosDedosRecientes()) return
    const dx = e.clientX - t.x, dy = e.clientY - t.y
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) dx < 0 ? siguiente() : anterior()
  }

  // Con la hoja ajustada (sin zoom) el gesto horizontal es de la app: pasa de página en vez de desplazar.
  return <div className={'nx-hojas' + (zoom <= 1 ? ' nx-hojas--ajustada' : '')} onWheel={alGirar} onPointerDown={bajar} onPointerUp={soltar} onPointerCancel={() => { toque.current = null }}>
    <IconButton icon="chevron-left" label="Página anterior" tooltip={false} className="nx-hojas__borde nx-hojas__borde--izq" disabled={pagina === 1} onClick={anterior} />
    <div className="nx-hojas__hoja" key={pagina}>{children(ancho)}</div>
    <IconButton icon="chevron-right" label="Página siguiente" tooltip={false} className="nx-hojas__borde nx-hojas__borde--der" disabled={pagina === total} onClick={siguiente} />
  </div>
}

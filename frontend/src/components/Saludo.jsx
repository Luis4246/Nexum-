import { useEffect, useRef, useState } from 'react'
import Logo from './Logo'
import { fechaDeHoy, useFranja } from '../utils/tema'
import { animacionesActivas } from '../services/preferencias'

const COLORES_CHISPA = ['#E8730F', '#F5B041', '#C0550A', '#FFC86B']
const quieto = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const temaOscuro = () => document.documentElement.getAttribute('data-theme') === 'dark'

// El gato del saludo lee su libro (los ojos recorren las líneas). Al pasar el mouse por el arco, en tema oscuro
// una linterna lo ilumina y en tema claro salen estrellitas; si se pasa tres veces seguidas sobre él, se ríe.
// Si el estudiante apagó las animaciones en Configuración, el gato queda quieto y no reacciona al mouse.
function GatoSaludo() {
  const vivo = animacionesActivas()
  const arco = useRef(null)
  const pasadas = useRef([])
  const ultima = useRef(0)
  const siguiente = useRef(0)
  const [risa, setRisa] = useState(false)
  const [chispas, setChispas] = useState([])
  useEffect(() => { if (!risa) return; const t = setTimeout(() => setRisa(false), 2000); return () => clearTimeout(t) }, [risa])
  const mover = e => {
    const r = arco.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    arco.current.style.setProperty('--nx-luz-x', x + 'px')
    arco.current.style.setProperty('--nx-luz-y', y + 'px')
    if (temaOscuro() || quieto() || e.timeStamp - ultima.current < 60) return
    ultima.current = e.timeStamp
    const id = ++siguiente.current
    const chispa = { id, x: x + Math.random() * 16 - 8, y: y + Math.random() * 16 - 8, tamano: 8 + Math.random() * 10, color: COLORES_CHISPA[id % COLORES_CHISPA.length] }
    setChispas(c => [...c.slice(-17), chispa])
    setTimeout(() => setChispas(c => c.filter(ch => ch.id !== id)), 900)
  }
  const pasar = () => {
    const ahora = Date.now()
    pasadas.current = [...pasadas.current.filter(t => ahora - t < 3000), ahora]
    if (pasadas.current.length >= 3) { pasadas.current = []; setRisa(true) }
  }
  return <div ref={arco} className="nx-saludo__gato" aria-hidden="true" onPointerMove={vivo ? mover : undefined}>
    <span className="nx-saludo__cuerpo" onPointerEnter={vivo ? pasar : undefined}><Logo variante="isotipo" ancho={236} decorativo estado={risa && vivo ? 'risa' : undefined} className={vivo ? 'nx-logo--leyendo' : undefined} /></span>
    {vivo && <span className="nx-saludo__luz" />}
    {chispas.map(ch => <svg key={ch.id} className="nx-saludo__chispa" viewBox="0 0 24 24" width={ch.tamano} height={ch.tamano}
      style={{ left: ch.x, top: ch.y, color: ch.color }}><path fill="currentColor" d="M12 0C13 8 16 11 24 12 16 13 13 16 12 24 11 16 8 13 0 12 8 11 11 8 12 0Z" /></svg>)}
  </div>
}

// Saludo de la biblioteca del estudiante: fecha y saludo según la hora de Perú, las líneas que se pasen como hijos
// (continuar leyendo y racha) y el gato lector a la derecha.
export default function Saludo({ children }) {
  const { saludo } = useFranja()
  return <section className="nx-saludo" aria-labelledby="saludo-titulo">
    <div className="nx-saludo__texto">
      <p className="nx-eyebrow nx-saludo__fecha">{fechaDeHoy()}</p>
      <h1 id="saludo-titulo" className="nx-h1">{saludo}</h1>
      {children}
    </div>
    <GatoSaludo />
  </section>
}

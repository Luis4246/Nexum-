import { useEffect, useRef } from 'react'
import Logo from '../../components/Logo'

// El gato mira hacia el puntero: mueve las pupilas dentro de los lentes y gira un poco la cabeza.
// Con «reducir movimiento» activado en el equipo, se queda quieto.
function useMirada(ref) {
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let cuadro = 0
    const mover = e => {
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.4)
        const limitar = (v, max) => Math.max(-max, Math.min(max, v))
        el.style.setProperty('--nx-mirar-x', limitar(dx / 160, 1.4).toFixed(2) + 'px')
        el.style.setProperty('--nx-mirar-y', limitar(dy / 160, 1.1).toFixed(2) + 'px')
        el.style.setProperty('--nx-giro', limitar(dx / 90, 6).toFixed(1) + 'deg')
      })
    }
    window.addEventListener('pointermove', mover)
    return () => { window.removeEventListener('pointermove', mover); cancelAnimationFrame(cuadro) }
  }, [ref])
}

// G-02 a G-04: panel de marca de 560 px a la izquierda y el contenido centrado a la derecha.
// gato: «tapado» mientras se escribe la contraseña, «error» cuando el ingreso falla.
export default function AuthLayout({ children, gato }) {
  const mirada = useRef(null)
  useMirada(mirada)
  return <div className="nx-auth">
    <aside className="nx-auth__brand">
      <a className="nx-auth__logo" href="#/" aria-label="JHApuntes, ir al inicio">
        <span ref={mirada} className="nx-auth__gato"><Logo variante="apilado" tono="claro" ancho={300} vivo estado={gato} decorativo /></span>
        <span className="nx-auth__logo-movil"><Logo tono="claro" ancho={150} decorativo /></span>
      </a>
      <div className="nx-auth__message">
        <p className="nx-h1" style={{ color: 'var(--nx-text-on-inverse)' }}>Tus documentos, en un espacio de trabajo privado.</p>
        <p className="nx-body-sm">El acceso se otorga solo con una cuenta creada por el administrador.</p>
      </div>
    </aside>
    <main className="nx-auth__main">{children}</main>
  </div>
}

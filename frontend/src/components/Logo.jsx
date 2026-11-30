import { APUNTES, JH, PALABRA } from './logoPalabra'

// Logo de JHApuntes: el gato estudioso asomado al libro y la palabra en Bricolage Grotesque.
// Todo es vectorial y toma los colores de las variables --nx-gato-* y --nx-logo-*, así que se adapta solo al
// tema oscuro. En los dos temas el dibujo es el mismo: no se invierte.
//
// variante: «completo» (gato + palabra en línea), «isotipo» (solo el gato) o «apilado» (el gato apoyado en la palabra).
// tono «claro» es la versión sobre superficies inversas (panel de acceso).
// vivo activa la respiración y el parpadeo; estado («tapado» o «risa») lo usa la pantalla de acceso.

// El gato se dibuja en una cuadrícula de 64 × 48. Sin libro, ocupa de (10, 10) a (54, 40).
export function Gato({ libro = true }) {
  return <g className="nx-gato">
    <g className="nx-gato__cuerpo">
      <g className="nx-gato__cabeza">
        <path className="nx-gato__piel" d="M15 35 13.5 12.5 23 19q9-3 18 0l9.5-6.5L49 35Z" />
        <circle className="nx-gato__lente" cx="26" cy="27" r="5.2" />
        <circle className="nx-gato__lente" cx="38" cy="27" r="5.2" />
        <path className="nx-gato__trazo" d="M31.2 27h1.6" />
        <g className="nx-gato__pupilas">
          <circle className="nx-gato__ojo" cx="26.6" cy="29" r="1.8" />
          <circle className="nx-gato__ojo" cx="38.6" cy="29" r="1.8" />
        </g>
        <path className="nx-gato__feliz" d="M23.4 28.6q2.6-3.2 5.2 0M35.4 28.6q2.6-3.2 5.2 0" />
        <path className="nx-gato__sonrisa" d="M30 31.4q2 2.2 4 0" />
      </g>
    </g>
    {libro && <>
      <path className="nx-gato__hoja" d="M4 35q14-6 28 0 14-6 28 0v10q-14-6-28 0-14-6-28 0Z" />
      <path className="nx-gato__trazo" d="M32 35v10" />
    </>}
    <ellipse className="nx-gato__pata nx-gato__pata--izq" cx="22" cy="35.6" rx="4" ry="3" />
    <ellipse className="nx-gato__pata nx-gato__pata--der" cx="42" cy="35.6" rx="4" ry="3" />
  </g>
}

function Palabra({ x, base, tamano }) {
  return <g className="nx-logo__palabra" transform={`translate(${x} ${base}) scale(${tamano / 100})`}>
    <path className="nx-logo__jh" d={JH} />
    <path className="nx-logo__texto" d={APUNTES} />
  </g>
}

// Medidas de cada variante (en unidades del dibujo).
const ANCHO_LINEA = 74 + PALABRA.ancho * 0.3
const ANCHO_APILADO = PALABRA.ancho * 0.4
const VARIANTES = {
  completo: { ancho: ANCHO_LINEA, alto: 48, contenido: <><Gato /><Palabra x={74} base={36} tamano={30} /></> },
  isotipo: { ancho: 64, alto: 48, contenido: <Gato /> },
  apilado: {
    ancho: ANCHO_APILADO, alto: 104,
    contenido: <><g transform={`translate(${ANCHO_APILADO / 2 - 76.8} -24) scale(2.4)`}><Gato libro={false} /></g>
      <Palabra x={0} base={92.4} tamano={40} /></>,
  },
}

export default function Logo({ variante = 'completo', tono = 'oscuro', ancho = 150, vivo = false, estado, decorativo = false, className = '' }) {
  const v = VARIANTES[variante] || VARIANTES.completo
  const alto = Math.round(ancho * v.alto / v.ancho)
  const clases = ['nx-logo', `nx-logo--${tono}`, vivo && 'nx-logo--vivo', estado && `nx-logo--${estado}`, className].filter(Boolean).join(' ')
  return <svg className={clases} width={ancho} height={alto} viewBox={`0 0 ${v.ancho.toFixed(1)} ${v.alto}`}
    {...(decorativo ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'JHApuntes' })} focusable="false">
    {v.contenido}
  </svg>
}

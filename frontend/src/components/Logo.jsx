// Logo provisional de JHApuntes, mientras llega el logo oficial del cliente.
// Conserva la forma del logo de Figma (isotipo cuadrado + nombre) y sus medidas: el alto sale del ancho con la
// misma proporción que tenía el logotipo de NEXUM, así ocupa el mismo espacio en todas las pantallas.
// Usa las variables de color, por lo que se adapta solo al modo oscuro. Para el logo oficial basta cambiar este archivo.
const PROPORCION = 123.45 / 34.38

// tono «claro» es la variante sobre superficies inversas (panel de acceso, banda de la portada).
export default function Logo({ variante = 'completo', tono = 'oscuro', ancho = 120, className = '' }) {
  const completo = variante === 'completo'
  const alto = Math.round(completo ? ancho / PROPORCION : ancho)
  return <span role="img" aria-label="JHApuntes" style={{ height: alto }}
    className={`nx-logo nx-logo--${tono}${completo ? '' : ' nx-logo--isotipo'} ${className}`}>
    <span className="nx-logo__mark" aria-hidden="true" style={{ width: alto, height: alto, fontSize: Math.round(alto * 0.44) }}>JH</span>
    {completo && <span className="nx-logo__word" aria-hidden="true" style={{ fontSize: Math.round(alto * 0.62) }}>JH<span>Apuntes</span></span>}
  </span>
}

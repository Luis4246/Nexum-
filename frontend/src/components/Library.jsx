import Icon from './Icon'
import { iniciales } from '../utils/formato'

// C06 · Avatar con iniciales.
export function Avatar({ nombre, size }) {
  // Tamaño base 32 px; el avatar grande de A-09 escala también sus iniciales (componente ×2).
  const estilo = size ? { width: size, height: size, fontSize: size * 13 / 32, lineHeight: 1 } : undefined
  return <span className="nx-avatar" style={estilo} aria-hidden="true">{iniciales(nombre)}</span>
}

// C08 · Document card. Muestra la portada real si el administrador la generó al subir el PDF; si no,
// la ilustración genérica del diseño. «progreso» (0 a 1) dibuja una barra fina de avance de lectura.
export function DocumentCard({ nombre, meta, onOpen, miniatura, progreso, etiqueta }) {
  return <button type="button" className="nx-doc-card" onClick={onOpen}>
    <span className={'nx-doc-card__thumb' + (miniatura ? ' nx-doc-card__thumb--img' : '')} aria-hidden="true">
      {miniatura ? <img className="nx-doc-card__img" src={miniatura} alt="" draggable="false" /> : <span className="nx-doc-card__page">
        {[56, 88, 80, 88, 64, 88, 72, 88, 40].map((w, i) => <i key={i} style={{ width: w }} />)}
      </span>}
      {etiqueta && <span className="nx-doc-card__tag">{etiqueta}</span>}
      {progreso != null && <span className="nx-progress nx-doc-card__progress"><span style={{ width: `${Math.round(progreso * 100)}%` }} /></span>}
    </span>
    <span className="nx-doc-card__info">
      <span className="nx-doc-card__name">{nombre}</span>
      <span className="nx-caption nx-muted">{meta}</span>
    </span>
  </button>
}

// Punto de color de una carpeta (siete colores, definidos como variables del diseño).
export function ColorDot({ color }) {
  return color ? <span className="nx-color-dot" style={{ '--nx-dot': `var(--nx-carpeta-${color})` }} aria-hidden="true" /> : null
}

// C10 · Pestañas de carpeta con conteo. «Todos» usa la misma pieza.
export function FolderTabs({ carpetas, actual, onChange, total, extra }) {
  return <div className="nx-folder-tabs" role="toolbar" aria-label="Carpetas">
    <button type="button" className="nx-folder-tab" aria-pressed={actual === null} onClick={() => onChange(null)}>
      <Icon name="folder" size={16} />Todos<span className="nx-folder-tab__count">{total}</span>
    </button>
    {carpetas.map(c => <button key={c.id} type="button" className="nx-folder-tab" aria-pressed={actual === c.id} onClick={() => onChange(c.id)}>
      <Icon name="folder" size={16} /><ColorDot color={c.color} />{c.nombre}<span className="nx-folder-tab__count">{c.cantidad}</span>
    </button>)}
    {extra}
  </div>
}

export function FolderTag({ nombre, color }) {
  return <span className="nx-folder-tag"><Icon name="folder" size={14} /><ColorDot color={color} />{nombre}</span>
}

export function FileTile({ large, miniatura }) {
  return <span className={'nx-file-tile' + (large ? ' nx-file-tile--lg' : '') + (miniatura ? ' nx-file-tile--img' : '')} aria-hidden="true">
    {miniatura ? <img src={miniatura} alt="" draggable="false" /> : <Icon name="file-text" size={18} />}
  </span>
}

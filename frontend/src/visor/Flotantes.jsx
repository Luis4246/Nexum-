import { Button } from '../components/Button'
import Icon from '../components/Icon'
import { Modal } from '../components/Overlay'

export const MARCADORES = [['importante', 'Importante'], ['repasar', 'Para repasar'], ['pregunta', 'Pregunta de examen']]

const ATAJOS = [
  ['Herramientas', [['V', 'Seleccionar'], ['H', 'Resaltador'], ['U', 'Subrayado'], ['B', 'Dibujo libre'], ['P', 'Lápiz'], ['T', 'Nota de texto'], ['E', 'Borrador'], ['Botón del lápiz', 'Borrar mientras lo mantienes apretado']]],
  ['Edición', [['Ctrl + Z', 'Deshacer'], ['Ctrl + Mayús + Z', 'Rehacer'], ['Ctrl + S', 'Guardar ahora (se guarda solo)']]],
  ['Lectura', [['Ctrl + F', 'Buscar en el documento'], ['M', 'Marcar o desmarcar la página'], ['F', 'Pantalla completa'],
    ['← →', 'Página anterior o siguiente (vista Hojas)'], ['Re Pág / Av Pág', 'Página anterior o siguiente'], ['?', 'Ver estos atajos']]],
]

// Ventana con los atajos de teclado del visor (tecla ?).
export function Atajos({ onClose }) {
  return <Modal title="Atajos de teclado" onClose={onClose} footer={<Button onClick={onClose}>Entendido</Button>}>
    <div className="nx-atajos">{ATAJOS.map(([grupo, lista]) => <section key={grupo}>
      <h3 className="nx-caption nx-muted">{grupo}</h3>
      <dl>{lista.map(([tecla, accion]) => <div key={tecla}><dt><kbd>{tecla}</kbd></dt><dd className="nx-body-sm">{accion}</dd></div>)}</dl>
    </section>)}</div>
  </Modal>
}

// Celebración la primera vez que el estudiante llega a la última página de una guía.
// El confeti es decorativo y no se anima si el sistema pide reducir el movimiento.
const PIEZAS = Array.from({ length: 28 }, (_, i) => ({ x: (i * 37) % 100, retraso: (i % 7) * 0.12, giro: (i * 53) % 360, tono: i % 6 }))
export function Celebracion({ titulo, onSeguir, onSalir }) {
  return <>
    <div className="nx-confeti" aria-hidden="true">{PIEZAS.map((p, i) => <i key={i} className={'nx-confeti--' + p.tono}
      style={{ left: p.x + '%', animationDelay: p.retraso + 's', '--giro': p.giro + 'deg' }} />)}</div>
    <Modal size="sm" title="¡Terminaste esta guía!" onClose={onSeguir} footer={<>
      <Button variant="secondary" onClick={onSeguir}>Seguir aquí</Button>
      <Button onClick={onSalir}>Volver a mis documentos</Button></>}>
      <div className="nx-celebracion">
        <Icon name="party-popper" size={32} />
        <p className="nx-body-sm">Llegaste a la última página de «{titulo}». Quedó marcada como leída en tu biblioteca y tus anotaciones siguen guardadas para repasar.</p>
      </div>
    </Modal>
  </>
}

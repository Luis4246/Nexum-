import { useState } from 'react'
import { Button } from './Button'
import Icon from './Icon'
import Logo from './Logo'
import { Modal } from './Overlay'

const PASOS = [
  ['book-open', 'Tus documentos', 'Aquí encuentras las guías que te asignó tu administrador, ordenadas por carpeta. «Continuar leyendo» te deja en la página donde quedaste.'],
  ['highlighter', 'Resalta y anota', 'En el visor puedes resaltar, subrayar, dibujar, escribir notas y marcar páginas con la tecla M. Todo se guarda solo.'],
  ['flame', 'Repasa a diario', 'En «Mis resaltados» reúnes todo lo que marcaste, y en «Repaso» tus frases se vuelven tarjetas. Estudiar cada día mantiene tu racha.'],
]
const CLAVE = 'nx-bienvenida-pasos'

export function bienvenidaVista() {
  try { return localStorage.getItem(CLAVE) === '1' } catch { return true }
}

// Bienvenida de tres pasos la primera vez que un estudiante entra en este navegador.
export default function Bienvenida({ onClose }) {
  const [paso, setPaso] = useState(0)
  const cerrar = () => { try { localStorage.setItem(CLAVE, '1') } catch { /* sin almacenamiento */ } onClose() }
  const [icono, titulo, texto] = PASOS[paso]
  const ultimo = paso === PASOS.length - 1
  return <Modal size="sm" title="Te damos la bienvenida a JHApuntes" onClose={cerrar} closeOnBackdrop={false} footer={<>
    <Button variant="text" onClick={cerrar}>{ultimo ? 'Cerrar' : 'Saltar'}</Button>
    {paso > 0 && <Button variant="secondary" onClick={() => setPaso(p => p - 1)}>Anterior</Button>}
    <Button onClick={() => ultimo ? cerrar() : setPaso(p => p + 1)}>{ultimo ? 'Empezar' : 'Siguiente'}</Button></>}>
    <div className="nx-bienvenida" aria-live="polite">
      <div className="nx-bienvenida__cabecera">
        <span className="nx-feature__icon"><Icon name={icono} size={24} /></span>
        <span className="nx-bienvenida__gato"><Logo variante="isotipo" ancho={120} decorativo /></span>
      </div>
      <h3 className="nx-h3">{titulo}</h3>
      <p className="nx-body-sm nx-muted">{texto}</p>
      <span className="nx-bienvenida__pasos" aria-label={`Paso ${paso + 1} de ${PASOS.length}`}>
        {PASOS.map((_, i) => <i key={i} className={i === paso ? 'activo' : undefined} />)}</span>
    </div>
  </Modal>
}

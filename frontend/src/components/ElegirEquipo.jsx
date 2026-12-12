import { useState } from 'react'
import { Button } from './Button'
import Icon from './Icon'
import { Modal } from './Overlay'
import { EQUIPOS, PERFILES, TABLETS, aplicarEquipo, avisarEquipo, detectarEquipo, equipoGuardado, marcarEquipoVisto } from '../utils/equipo'

// Opciones como tarjetas de radio (las mismas de Apariencia en Configuración), con «Detectado» en la que coincide.
function Opciones({ nombre, opciones, valor, detectado, onChange }) {
  return <fieldset className="nx-option-group nx-equipos">
    <legend className="nx-sr-only">{nombre}</legend>
    {opciones.map(([v, texto, icono]) => <label key={v} className={'nx-option-card' + (valor === v ? ' nx-option-card--checked' : '')}>
      <input type="radio" name={nombre} value={v} checked={valor === v} onChange={() => onChange(v)} />
      <span className="nx-option-card__dot" aria-hidden="true" />
      <span className="nx-label-strong nx-option-card__text"><Icon name={icono} size={18} />{texto}</span>
      {detectado === v && <span className="nx-tag nx-tag--info nx-equipos__detectado">Detectado</span>}
    </label>)}
  </fieldset>
}

// «¿Desde dónde estudias?»: aparece una vez en cada equipo después de entrar, y desde Configuración o el visor.
export default function ElegirEquipo({ onClose }) {
  const [detectado] = useState(detectarEquipo)
  const guardado = equipoGuardado()
  const inicial = guardado ? (TABLETS.some(t => t[0] === guardado) ? 'tablet' : guardado) : detectado.equipo
  const [paso, setPaso] = useState('equipo')
  const [equipo, setEquipo] = useState(inicial)
  const [tablet, setTablet] = useState(TABLETS.some(t => t[0] === guardado) ? guardado : detectado.tablet || null)
  const clave = equipo === 'tablet' ? tablet : equipo
  const perfil = PERFILES[clave]
  // Cerrar sin elegir cuenta como visto (no se vuelve a preguntar en este equipo) y no cambia el visor.
  const omitir = () => { marcarEquipoVisto(); onClose() }
  const confirmar = () => { aplicarEquipo(clave); avisarEquipo(clave); onClose(clave) }
  const siguiente = () => setPaso(equipo === 'tablet' && paso === 'equipo' ? 'tablet' : 'listo')

  const pie = paso === 'listo' ? <>
    <Button variant="secondary" onClick={() => setPaso(equipo === 'tablet' ? 'tablet' : 'equipo')}>Atrás</Button>
    <Button onClick={confirmar}>Listo</Button></> : <>
    {paso === 'equipo' ? <Button variant="text" onClick={omitir}>Ahora no</Button>
      : <Button variant="secondary" onClick={() => setPaso('equipo')}>Atrás</Button>}
    <Button onClick={siguiente} disabled={paso === 'equipo' ? !equipo : !tablet}>Siguiente</Button></>

  return <Modal size="sm" title={paso === 'listo' ? 'Tu visor quedó listo' : '¿Desde dónde estudias?'} onClose={omitir} closeOnBackdrop={false} footer={pie}>
    {paso === 'equipo' && <>
      <p className="nx-body-sm nx-muted nx-equipos__intro">Así dejamos el visor listo para tu equipo. Puedes cambiarlo cuando quieras en Configuración.</p>
      <Opciones nombre="equipo" opciones={EQUIPOS} valor={equipo} detectado={detectado.equipo} onChange={setEquipo} />
    </>}
    {paso === 'tablet' && <>
      <p className="nx-body-sm nx-muted nx-equipos__intro">¿Con qué escribes en tu tablet?</p>
      <Opciones nombre="tablet" opciones={TABLETS} valor={tablet} detectado={detectado.tablet} onChange={setTablet} />
    </>}
    {paso === 'listo' && perfil && <div className="nx-equipos__listo">
      <p className="nx-body-sm nx-equipos__elegido"><Icon name={perfil.icono} size={18} /><strong>{perfil.nombre}</strong></p>
      <ul className="nx-consejos">{perfil.consejos.map(c => <li key={c} className="nx-body-sm"><Icon name="lightbulb" size={16} />{c}</li>)}</ul>
    </div>}
  </Modal>
}

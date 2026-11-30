import { useState } from 'react'
import { mensaje } from '../../api'
import { Button, IconButton } from '../../components/Button'
import { Toggle } from '../../components/Choice'
import { InlineAlert, Spinner } from '../../components/Feedback'
import { TextArea } from '../../components/Field'
import Icon from '../../components/Icon'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import Confirmar from '../../overlays/Confirmar'
import { crearAviso, editarAviso, eliminarAviso, listarAvisos } from '../../services/cuentas'
import { fecha } from '../../utils/formato'

const MAXIMO = 500
const VISIBLES = 3   // el servidor muestra a los estudiantes los 3 avisos activos más recientes
const TIPOS = [['info', 'Información', 'info'], ['importante', 'Importante', 'triangle-alert']]
const EN_LISTA = 5   // en el Inicio se listan los 5 más recientes; el resto, al pedirlo

// Avisos para los estudiantes (se ven arriba de su biblioteca). Va en el Inicio del administrador.
export default function Avisos() {
  const { datos, error, recargar } = useDatos(listarAvisos)
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState('info')
  const [ocupado, setOcupado] = useState(false)
  const [falla, setFalla] = useState('')
  const [borrar, setBorrar] = useState(null)
  const [todos, setTodos] = useState(false)
  const avisar = useToast()

  async function publicar(e) {
    e.preventDefault()
    if (!texto.trim()) return setFalla('Escribe el texto del aviso.')
    setOcupado(true); setFalla('')
    try { await crearAviso({ texto: texto.trim(), tipo }); setTexto(''); setTipo('info'); avisar('Aviso publicado', 'Los estudiantes lo verán al abrir su biblioteca.'); recargar() }
    catch (err) { setFalla(mensaje(err)) }
    setOcupado(false)
  }
  async function alternar(a) {
    try { await editarAviso(a.id, { activo: !a.activo }); recargar() } catch (err) { setFalla(mensaje(err)) }
  }

  const activos = (datos || []).filter(a => a.activo)
  return <section className="nx-card nx-avisos" aria-labelledby="avisos-titulo">
    <div className="nx-section-title"><h2 id="avisos-titulo" className="nx-h3">Avisos para estudiantes</h2>
      <p className="nx-body-sm nx-muted">Aparecen arriba de la biblioteca de cada estudiante. Se muestran los {VISIBLES} activos más recientes.</p></div>
    <form className="nx-avisos__form" onSubmit={publicar} noValidate>
      <TextArea label="Texto del aviso" value={texto} maxLength={MAXIMO} placeholder="Por ejemplo: mañana se publica la guía 3."
        onChange={e => setTexto(e.target.value)} help={`${texto.length} de ${MAXIMO} caracteres`} />
      <div className="nx-avisos__fila">
        <fieldset className="nx-segmento">
          <legend className="nx-field__label">Tipo</legend>
          <div className="nx-segmento__opciones">
            {TIPOS.map(([v, texto, icono]) => <label key={v} className="nx-segmento__opcion">
              <input type="radio" name="tipo-aviso" value={v} checked={tipo === v} onChange={() => setTipo(v)} />
              <Icon name={icono} size={16} />{texto}
            </label>)}
          </div>
        </fieldset>
        <Button type="submit" icon="megaphone" loading={ocupado}>Publicar aviso</Button>
      </div>
    </form>
    {(falla || error) && <InlineAlert type="error">{falla || error}</InlineAlert>}
    {activos.length > VISIBLES && <InlineAlert type="info">Hay {activos.length} avisos activos: los estudiantes solo ven los {VISIBLES} más recientes.</InlineAlert>}
    {!datos ? !error && <Spinner /> : datos.length > 0 && <ul className="nx-avisos__lista">{(todos ? datos : datos.slice(0, EN_LISTA)).map(a => <li key={a.id} className={a.activo ? undefined : 'nx-avisos__inactivo'}>
      <div className="nx-avisos__texto">
        <span className={'nx-tag ' + (a.tipo === 'importante' ? 'nx-tag--alerta' : 'nx-tag--info')}>{a.tipo === 'importante' ? 'Importante' : 'Información'}</span>
        <p className="nx-body-sm">{a.texto}</p>
        <span className="nx-caption nx-muted">Publicado el {fecha(a.creado_en)}</span>
      </div>
      <Toggle label={a.activo ? 'Visible' : 'Oculto'} checked={a.activo} onChange={() => alternar(a)} aria-label={(a.activo ? 'Ocultar' : 'Mostrar') + ' el aviso'} />
      <IconButton icon="trash-2" size="sm" tone="danger" label="Eliminar aviso" onClick={() => setBorrar(a)} />
    </li>)}</ul>}
    {datos?.length > EN_LISTA && <Button variant="text" size="sm" onClick={() => setTodos(t => !t)}>
      {todos ? 'Mostrar solo los más recientes' : `Ver los ${datos.length} avisos`}</Button>}
    {borrar && <Confirmar titulo="Eliminar este aviso" confirmar="Eliminar aviso" onClose={() => setBorrar(null)}
      onConfirm={async () => { await eliminarAviso(borrar.id); setBorrar(null); avisar('Aviso eliminado'); recargar() }}>
      «{borrar.texto}» dejará de verse y no se puede recuperar. Si solo quieres esconderlo por un tiempo, usa el interruptor.</Confirmar>}
  </section>
}

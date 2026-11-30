import { useState } from 'react'
import { mensaje, sesion } from '../../api'
import { Button } from '../../components/Button'
import { InlineAlert, Spinner } from '../../components/Feedback'
import { SelectField, TextField } from '../../components/Field'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import { guardarParametros, leerAuditoria, leerParametros, listarCuentas } from '../../services/cuentas'
import { CATEGORIAS, textoEvento } from '../../utils/actividad'
import { fechaHora, nombreCuenta } from '../../utils/formato'
import { TEMAS, useTema } from '../../utils/tema'
import { guardarPreferencias } from '../../services/preferencias'
import Icon from '../../components/Icon'

// Funciones del backend sin pantalla en Figma: apariencia, parámetros, modo de acceso y registro de actividad.
// Se presentan con los mismos componentes del diseño.
const MODOS = [
  ['sesion', 'Una sesión a la vez', 'Se puede entrar desde cualquier equipo, pero cada inicio de sesión cierra la sesión anterior. Nadie queda bloqueado y compartir una cuenta se vuelve impráctico.'],
  ['dispositivo', 'Un dispositivo', 'Cada cuenta queda vinculada al primer navegador con el que entra. Otro navegador es rechazado hasta que liberes el dispositivo desde la ficha del estudiante.'],
  ['libre', 'Libre', 'Sin restricción. Solo se anota desde qué navegador entra cada estudiante.'],
]

export default function Configuracion() {
  const { datos: parametros, recargar: recargarParametros } = useDatos(leerParametros)
  const { datos: cuentas } = useDatos(listarCuentas)
  // persona: '' (estudiantes y administrador), 'estudiantes' (solo cuentas de estudiantes) o el usuario de una cuenta.
  const [filtros, setFiltros] = useState({ categoria: '', persona: '' })
  const consulta = f => ({ categoria: f.categoria, ...(f.persona === 'estudiantes' ? { grupo: 'estudiantes' } : { actor: f.persona }) })
  const { datos: primeros, error } = useDatos(() => { setMas([]); setFin(false); return leerAuditoria(consulta(filtros)) }, [filtros.categoria, filtros.persona])
  const [modo, setModo] = useState(null)
  const [guardandoModo, setGuardandoModo] = useState(false)
  const [mas, setMas] = useState([])
  const [fin, setFin] = useState(false)
  const [max, setMax] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [errorMax, setErrorMax] = useState('')
  const avisar = useToast()
  const [tema] = useTema()
  const eventos = [...(primeros || []), ...mas]
  const valor = max ?? parametros?.max_mb ?? ''
  const modoActual = modo ?? parametros?.modo_acceso

  async function guardar(e) {
    e.preventDefault()
    const n = Number(valor)
    if (!Number.isInteger(n) || n < 1 || n > 1024) return setErrorMax('Indica un número entero entre 1 y 1024.')
    setOcupado(true); setErrorMax('')
    try { await guardarParametros({ max_mb: n, retencion: parametros.retencion }); avisar('Límite actualizado', `Cada PDF puede pesar hasta ${n} MB.`) }
    catch (err) { setErrorMax(mensaje(err)) } finally { setOcupado(false) }
  }
  async function guardarModo(e) {
    e.preventDefault()
    setGuardandoModo(true)
    try {
      const nuevo = await guardarParametros({ max_mb: parametros.max_mb, retencion: parametros.retencion, modo_acceso: modoActual })
      avisar('Modo de acceso actualizado', MODOS.find(([v]) => v === nuevo.modo_acceso)[1]); setModo(null); recargarParametros()
    } catch (err) { avisar('No se pudo guardar', mensaje(err), 'error') } finally { setGuardandoModo(false) }
  }
  async function anteriores() {
    const lote = await leerAuditoria({ ...consulta(filtros), antes: eventos.at(-1).id })
    setMas(m => [...m, ...lote]); if (lote.length < 100) setFin(true)
  }

  return <main className="nx-page">
    <div className="nx-page__title"><h1 className="nx-h1">Ajustes de tu biblioteca</h1><p className="nx-body nx-muted">Apariencia, acceso de tus estudiantes y actividad reciente.</p></div>
    <section className="nx-card" style={{ maxWidth: 760 }}>
      <div className="nx-section-title"><h2 className="nx-h3">Apariencia</h2>
        <p className="nx-body-sm nx-muted">Se guarda en tu cuenta y te acompaña en cualquier dispositivo. «Según la hora» usa la hora de Perú: claro de 06:00 a 19:59 y oscuro de 20:00 a 05:59.</p></div>
      <fieldset className="nx-option-group" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <legend className="nx-sr-only">Tema</legend>
        {TEMAS.map(([v, texto, icono]) => <label key={v} className={'nx-option-card' + (tema === v ? ' nx-option-card--checked' : '')}>
          <input type="radio" name="tema" value={v} checked={tema === v} onChange={() => guardarPreferencias({ tema: v }).catch(e => avisar('No se pudo guardar el tema', mensaje(e), 'error'))} />
          <span className="nx-option-card__dot" aria-hidden="true" />
          <span className="nx-label-strong" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Icon name={icono} size={16} />{v === 'sistema' ? 'Como el sistema' : texto}</span>
        </label>)}
      </fieldset>
    </section>
    <form className="nx-card" style={{ maxWidth: 560 }} onSubmit={guardar} noValidate>
      <h2 className="nx-h3">Documentos</h2>
      {parametros ? <TextField label="Tamaño máximo por PDF (MB)" type="number" min="1" max="1024" value={valor} onChange={e => setMax(e.target.value)} error={errorMax}
        help="Se aplica a cada archivo al subirlo o al reemplazar una versión." /> : <Spinner />}
      <Button type="submit" loading={ocupado} style={{ alignSelf: 'flex-start' }}>Guardar</Button>
    </form>
    <form className="nx-card" style={{ maxWidth: 760 }} onSubmit={guardarModo}>
      <div className="nx-section-title"><h2 className="nx-h3">Acceso de los estudiantes</h2>
        <p className="nx-body-sm nx-muted">Modo general para todas las cuentas. Desde la ficha de un estudiante puedes darle un modo propio.</p></div>
      {parametros ? <fieldset className="nx-option-group" style={{ gridTemplateColumns: '1fr' }}>
        <legend className="nx-sr-only">Modo de acceso</legend>
        {MODOS.map(([v, titulo, texto]) => <label key={v} className={'nx-option-card' + (modoActual === v ? ' nx-option-card--checked' : '')}>
          <input type="radio" name="modo" value={v} checked={modoActual === v} onChange={() => setModo(v)} />
          <span className="nx-option-card__dot" aria-hidden="true" />
          <span><span className="nx-label-strong">{titulo}</span><span className="nx-caption nx-muted" style={{ display: 'block' }}>{texto}</span></span>
        </label>)}
      </fieldset> : <Spinner />}
      <Button type="submit" loading={guardandoModo} disabled={!parametros || modoActual === parametros.modo_acceso} style={{ alignSelf: 'flex-start' }}>Guardar modo de acceso</Button>
    </form>
    <section className="nx-stack">
      <h2 className="nx-h2">Registro de actividad</h2>
      <div className="nx-stack" style={{ gap: 12 }}>
        <div className="nx-folder-tabs nx-chips" role="toolbar" aria-label="Filtrar actividad por categoría">
          {CATEGORIAS.map(([v, texto]) => <button key={v} type="button" className="nx-folder-tab" aria-pressed={filtros.categoria === v}
            onClick={() => setFiltros(f => ({ ...f, categoria: v }))}>{texto}</button>)}
        </div>
        <div style={{ width: 280 }}><SelectField label="Persona" hideLabel value={filtros.persona} onChange={e => setFiltros(f => ({ ...f, persona: e.target.value }))}>
          <option value="">Estudiantes y administrador</option>
          <option value="estudiantes">Todos los estudiantes</option>
          <option value={sesion()?.usuario}>Administrador</option>
          {!!cuentas?.length && <optgroup label="Estudiantes">{cuentas.map(c => <option key={c.id} value={c.codigo}>{nombreCuenta(c)}</option>)}</optgroup>}
        </SelectField></div>
      </div>
      {error && <InlineAlert type="error">{error}</InlineAlert>}
      {!primeros ? <Spinner /> : <div className="nx-table">
        <div className="nx-event nx-table__row--head" style={{ minHeight: 40, alignItems: 'center' }}><span>Fecha</span><span>Usuario</span><span>Acción</span></div>
        {eventos.map(ev => <div key={ev.id} className="nx-event">
          <span className="nx-body-sm nx-muted">{fechaHora(ev.creado_en)}</span>
          <span className="nx-body-sm nx-ellipsis">{ev.actor}</span>
          <span className="nx-body-sm">{textoEvento(ev)}</span></div>)}
        {!eventos.length && <p className="nx-body-sm nx-muted" style={{ padding: 20 }}>{filtros.categoria || filtros.persona ? 'No hay actividad con estos filtros.' : 'Aún no hay actividad registrada.'}</p>}
      </div>}
      {primeros?.length >= 100 && !fin && <Button variant="secondary" style={{ alignSelf: 'flex-start' }} onClick={anteriores}>Ver actividad anterior</Button>}
    </section>
  </main>
}

import { useState } from 'react'
import { mensaje } from '../../api'
import { Button } from '../../components/Button'
import { Toggle } from '../../components/Choice'
import { EmptyState, InlineAlert, Spinner, StatusTag } from '../../components/Feedback'
import { Avatar, FileTile, FolderTag } from '../../components/Library'
import { Menu } from '../../components/Menu'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import { navigate } from '../../router'
import { actividadCuenta, editarCuenta, leerParametros, listarRentas, operarCuenta } from '../../services/cuentas'
import { quitarAsignacion } from '../../services/documentos'
import { fecha, fechaHora, nombreCuenta, plural, relativo } from '../../utils/formato'
import { CATEGORIAS, textoEvento } from '../../utils/actividad'
import Confirmar from '../../overlays/Confirmar'
import { cargarTodo, documentosDe } from './datos'
import { OverlaysCuenta } from './AccionesCuenta'

const AVISOS = {
  pendiente: 'Esta cuenta está pendiente de autorización. El estudiante verá «Tu cuenta está pendiente de autorización» al intentar ingresar.',
  suspendida: 'El acceso de esta cuenta está suspendido. El estudiante no puede iniciar sesión hasta que lo reactives.',
  deshabilitada: 'Esta cuenta está deshabilitada. Sus documentos y anotaciones se conservan, pero el estudiante no puede iniciar sesión.',
}

export const MODOS = { sesion: 'Una sesión a la vez', dispositivo: 'Un dispositivo', libre: 'Libre' }
// Tarjetas de «Dispositivos»: el modo y una línea que lo explica (mismo comportamiento que se describe en Ajustes).
const MODOS_DETALLE = [
  ['sesion', 'Una sesión a la vez', 'Cada inicio de sesión cierra el anterior.'],
  ['dispositivo', 'Un dispositivo', 'Queda vinculada al primer navegador con el que entra.'],
  ['libre', 'Libre', 'Sin restricción.'],
]

// Avance de lectura de un documento asignado: «Página 3 de 6 · 2 anotaciones · abierto hace 2 h».
function avance(p) {
  if (!p) return null
  const partes = [p.terminado_en ? `Leído completo el ${fecha(p.terminado_en)}` : p.abierto_en ? `Página ${p.ultima_pagina || 1} de ${p.paginas}` : 'Sin abrir',
    plural(p.anotaciones, 'anotación', 'anotaciones')]
  if (p.abierto_en) partes.push('abierto ' + relativo(p.abierto_en))
  return partes.join(' · ')
}

// Actividad del estudiante (lo que hizo y lo que el administrador hizo sobre su cuenta), filtrable por categoría.
function ActividadCuenta({ id }) {
  const [categoria, setCategoria] = useState('')
  const { datos, error } = useDatos(() => actividadCuenta(id, { categoria }), [id, categoria])
  return <section className="nx-card">
    <div className="nx-auth__row nx-actividad__cabecera"><h2 className="nx-h3">Actividad</h2>
      <div className="nx-folder-tabs nx-chips" role="toolbar" aria-label="Filtrar actividad">
        {CATEGORIAS.map(([v, texto]) => <button key={v} type="button" className="nx-folder-tab" aria-pressed={categoria === v}
          onClick={() => setCategoria(v)}>{texto}</button>)}
      </div></div>
    {error && <InlineAlert type="error">{error}</InlineAlert>}
    {!datos ? <Spinner /> : datos.eventos.length ? <ul className="nx-feed">{datos.eventos.map(ev => <li key={ev.id}>
      <span className="nx-body-sm">{textoEvento(ev)}{ev.actor !== 'sistema' && ev.detalle?.cuenta ? <span className="nx-muted"> · por {ev.actor}</span> : null}</span>
      <time className="nx-caption nx-muted" dateTime={ev.creado_en} title={fechaHora(ev.creado_en)}>{relativo(ev.creado_en)}</time></li>)}</ul>
      : <p className="nx-body-sm nx-muted">No hay actividad {categoria ? 'en esta categoría' : 'registrada'}.</p>}
  </section>
}

// A-09 · Detalle de la cuenta de un estudiante: información, acceso, dispositivos, documentos con su avance y actividad.
export default function DetalleCliente({ id }) {
  const { datos, error, recargar } = useDatos(async () => {
    const [todo, rentas, actividad, parametros] = await Promise.all([cargarTodo(), listarRentas(id), actividadCuenta(id), leerParametros()])
    return { ...todo, rentas, progreso: actividad.documentos, parametros }
  }, [id])
  const [overlay, setOverlay] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const avisar = useToast()
  if (!datos) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />
  const cuenta = datos.cuentas.find(c => c.id === Number(id))
  if (!cuenta) return <main className="nx-page"><EmptyState icon="users" title="No encontramos esta cuenta"
    action={<Button variant="secondary" onClick={() => navigate('/admin/estudiantes')}>Ir a Estudiantes</Button>}>Puede que se haya eliminado.</EmptyState></main>
  const asignados = documentosDe(cuenta.id, datos.documentos)
  const nombre = nombreCuenta(cuenta)

  // El interruptor aplica el cambio al instante, como indica el componente Toggle del diseño.
  async function alternar(activo) {
    setOcupado(true)
    try { await operarCuenta(cuenta.id, activo ? 'reactivar' : 'suspender'); avisar(activo ? 'Acceso reactivado' : 'Acceso suspendido'); await recargar() }
    catch (e) { avisar('No se pudo cambiar el acceso', mensaje(e), 'error') }
    finally { setOcupado(false) }
  }
  async function cambiarModo(modo) {
    try { await editarCuenta(cuenta.id, { modo_acceso: modo }); avisar('Modo de acceso actualizado', modo ? MODOS[modo] : 'Usa el modo general.'); await recargar() }
    catch (e) { avisar('No se pudo cambiar el modo de acceso', mensaje(e), 'error') }
  }
  async function quitar(doc) {
    try { await quitarAsignacion([cuenta.id], [doc.id]); avisar('Documento quitado', `${doc.titulo} ya no aparece en su biblioteca. Sus anotaciones se conservan.`); recargar() }
    catch (e) { avisar('No se pudo quitar el documento', mensaje(e), 'error') }
  }

  return <main className="nx-page" style={{ gap: 24 }}>
    <Button variant="text" size="sm" icon="chevron-left" className="nx-auth__back" onClick={() => navigate('/admin/estudiantes')}>Estudiantes</Button>
    <div className="nx-detail-head">
      <Avatar nombre={nombre} size={64} icono={cuenta.icono} />
      <div className="nx-detail-head__text">
        <div className="nx-detail-head__name"><h1 className="nx-h1">{nombre}</h1><StatusTag estado={cuenta.estado} /></div>
        <p className="nx-body nx-muted">{cuenta.correo || cuenta.codigo} · Cuenta creada el {fecha(cuenta.creado_en)}</p>
      </div>
      <Button variant="secondary" icon="square-pen" onClick={() => setOverlay({ tipo: 'editar', cuenta })}>Editar datos</Button>
      <Menu label="Más acciones" items={[{ label: 'Generar contraseña nueva', icon: 'lock', onSelect: () => setOverlay({ tipo: 'clave', cuenta }) }, 'divider',
        { label: 'Eliminar cuenta', icon: 'trash-2', danger: true, onSelect: () => setOverlay({ tipo: 'eliminarCuenta', cuenta }) }]}
        trigger={p => <Button variant="text" icon="ellipsis" aria-label="Más acciones" {...p} />} />
    </div>
    {AVISOS[cuenta.estado] && <InlineAlert type="warning">{AVISOS[cuenta.estado]}</InlineAlert>}
    <div className="nx-two-cols">
      <div className="nx-stack" style={{ gap: 24 }}>
        <section className="nx-card">
          <h2 className="nx-h3">Información</h2>
          {[['Nombre', cuenta.nombre || '—'], ['Correo electrónico', cuenta.correo || '—'], ...(cuenta.codigo !== cuenta.correo ? [['Usuario de acceso', cuenta.codigo]] : []),
            ['Documentos asignados', plural(asignados.length, 'documento', 'documentos')], ...(cuenta.autorizada_en ? [['Autorizada el', fecha(cuenta.autorizada_en)]] : []),
            ['Último acceso', cuenta.ultimo_acceso ? `${fechaHora(cuenta.ultimo_acceso)} (${relativo(cuenta.ultimo_acceso)})` : 'Nunca']]
            .map(([k, v]) => <div key={k} className="nx-kv"><span className="nx-caption nx-muted">{k}</span><span className="nx-body-sm">{v}</span></div>)}
        </section>
        <section className="nx-card">
          <h2 className="nx-h3">Acceso</h2>
          {cuenta.estado === 'pendiente' && <><p className="nx-body-sm nx-muted">El estudiante aún no puede iniciar sesión. Autoriza la cuenta cuando corresponda.</p>
            <Button icon="lock-open" block onClick={() => setOverlay({ tipo: 'estado', accion: 'autorizar', cuenta })}>Autorizar acceso</Button></>}
          {['habilitada', 'suspendida'].includes(cuenta.estado) && <>
            <Toggle label={cuenta.estado === 'habilitada' ? 'Acceso activo' : 'Acceso suspendido'} checked={cuenta.estado === 'habilitada'} disabled={ocupado} onChange={alternar} />
            <p className="nx-caption nx-muted">{cuenta.estado === 'habilitada' ? 'Desactívalo para bloquear temporalmente el ingreso sin quitar documentos.' : 'Actívalo para que el estudiante pueda volver a ingresar.'}</p></>}
          {cuenta.estado === 'deshabilitada' && <><p className="nx-body-sm nx-muted">La cuenta está cerrada. Puedes volver a habilitarla con sus mismos documentos.</p>
            <Button icon="lock-open" block onClick={() => setOverlay({ tipo: 'estado', accion: 'habilitar', cuenta })}>Volver a habilitar</Button></>}
          {cuenta.estado !== 'deshabilitada' && <><div className="nx-rule" />
            <Button variant="danger" size="sm" icon="user-x" style={{ alignSelf: 'flex-start' }} onClick={() => setOverlay({ tipo: 'estado', accion: 'deshabilitar', cuenta })}>Deshabilitar cuenta</Button>
            <p className="nx-caption nx-muted">Cierra la cuenta sin borrar sus documentos ni sus anotaciones. Pide confirmación.</p></>}
        </section>
        <section className="nx-card">
          <div className="nx-section-title"><h2 className="nx-h3">Dispositivos</h2>
            <p className="nx-caption nx-muted">Desde dónde puede entrar esta cuenta. El modo general se cambia en Ajustes.</p></div>
          <fieldset className="nx-option-group nx-modos">
            <legend className="nx-field__label">Modo de acceso de esta cuenta</legend>
            {[['', 'Modo general', `Hoy: ${MODOS[datos.parametros.modo_acceso].toLowerCase()}.`], ...MODOS_DETALLE].map(([v, titulo, texto]) =>
              <label key={v || 'general'} className={'nx-option-card' + ((cuenta.modo_acceso || '') === v ? ' nx-option-card--checked' : '')}>
                <input type="radio" name="modo-cuenta" value={v} checked={(cuenta.modo_acceso || '') === v} onChange={() => cambiarModo(v)} />
                <span className="nx-option-card__dot" aria-hidden="true" />
                <span><span className="nx-label-strong">{titulo}</span><span className="nx-caption nx-muted" style={{ display: 'block' }}>{texto}</span></span>
              </label>)}
            {cuenta.modo_acceso && <p className="nx-caption nx-muted">Esta cuenta tiene un modo propio, distinto del general.</p>}
          </fieldset>
          {cuenta.vinculada && <div className="nx-kv"><span className="nx-caption nx-muted">Dispositivo vinculado</span>
            <span className="nx-body-sm">{cuenta.dispositivo_nombre || 'Navegador sin nombre'} · desde el {fecha(cuenta.dispositivo_en)}</span>
            <Button variant="secondary" size="sm" icon="lock-open" style={{ alignSelf: 'flex-start', marginTop: 8 }} onClick={() => setOverlay({ tipo: 'liberar' })}>Liberar dispositivo</Button></div>}
          <div className="nx-kv"><span className="nx-caption nx-muted">Últimos 30 días</span>
            <span className="nx-body-sm" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {cuenta.dispositivos_30d ? `Entró desde ${plural(cuenta.dispositivos_30d, 'navegador distinto', 'navegadores distintos')}` : 'Sin ingresos registrados'}
              {cuenta.alerta_dispositivos && <span className="nx-tag nx-tag--alerta">Revisar</span>}</span></div>
          {cuenta.alerta_dispositivos && (cuenta.modo_acceso || datos.parametros.modo_acceso) !== 'dispositivo' && <p className="nx-caption nx-muted">
            Si crees que esta cuenta se está compartiendo, cambia su modo a «Un dispositivo».</p>}
        </section>
        {datos.rentas.length > 0 && <section className="nx-card">
          <div className="nx-section-title"><h2 className="nx-h3">Historial de rentas</h2>
            <p className="nx-caption nx-muted">Registro anterior al cambio a cuentas autorizadas. Ya no afecta el acceso.</p></div>
          {datos.rentas.map(r => <div key={r.id} className="nx-kv"><span className="nx-body-sm">{r.nombre} · {fecha(r.inicio)} – {fecha(r.fin)}</span>
            <span className="nx-caption nx-muted">{r.contacto} · {r.estado}</span></div>)}
        </section>}
      </div>
      <section className="nx-card">
        <div className="nx-auth__row"><div className="nx-section-title"><h2 className="nx-h3">Documentos asignados</h2>
          <p className="nx-caption nx-muted">El estudiante solo ve estos documentos y puede anotarlos.</p></div>
          <Button size="sm" icon="plus" onClick={() => setOverlay({ tipo: 'asignar', cuenta })}>Asignar documentos</Button></div>
        {asignados.length ? <div className="nx-assigned-list">{asignados.map(d => <div key={d.id} className="nx-assigned">
          <FileTile miniatura={d.miniatura} />
          <span className="nx-assigned__text"><span className="nx-label-strong nx-ellipsis">{d.titulo}</span>
            <span className="nx-caption nx-muted">{avance(datos.progreso[d.id])}</span>
            {datos.progreso[d.id]?.abierto_en && <span className="nx-progress"><span style={{ width: `${Math.round(100 * (datos.progreso[d.id].terminado_en ? 1
              : (datos.progreso[d.id].ultima_pagina || 1) / datos.progreso[d.id].paginas))}%` }} /></span>}</span>
          {d.carpeta && <FolderTag nombre={d.carpeta.nombre} color={d.carpeta.color} />}
          <Button variant="text" size="sm" onClick={() => quitar(d)}>Quitar</Button></div>)}</div>
          : <EmptyState title="Sin documentos asignados">Asígnale documentos para que aparezcan en su biblioteca.</EmptyState>}
      </section>
    </div>
    <ActividadCuenta id={cuenta.id} />
    {overlay?.tipo === 'liberar' && <Confirmar titulo={`Liberar el dispositivo de ${nombre}`} confirmar="Liberar dispositivo" variante="primary"
      onClose={() => setOverlay(null)} onConfirm={async () => { await operarCuenta(cuenta.id, 'desvincular'); setOverlay(null); avisar('Dispositivo liberado', 'Podrá entrar desde otro navegador.'); recargar() }}>
      Se cerrarán sus sesiones abiertas y podrá vincular otro navegador la próxima vez que inicie sesión.</Confirmar>}
    <OverlaysCuenta overlay={overlay} setOverlay={setOverlay} documentos={datos.documentos} carpetas={datos.carpetas}
      alTerminar={(titulo, texto) => { setOverlay(null); avisar(titulo, texto); recargar() }}
      alEliminar={() => { avisar('Cuenta eliminada'); navigate('/admin/estudiantes') }} />
  </main>
}

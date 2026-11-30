import { useState } from 'react'
import Icon from '../../components/Icon'
import { Button } from '../../components/Button'
import { Dropzone } from '../../components/Carga'
import { EmptyState, InlineAlert, Spinner } from '../../components/Feedback'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import { navigate } from '../../router'
import { leerParametros, leerResumen } from '../../services/cuentas'
import { eliminarDocumento } from '../../services/documentos'
import Confirmar from '../../overlays/Confirmar'
import CrearCuenta from '../../overlays/CrearCuenta'
import EditarDocumento from '../../overlays/EditarDocumento'
import SubirDocumentos from '../../overlays/SubirDocumentos'
import { cargarTodo } from './datos'
import { plural } from '../../utils/formato'
import { TablaClientes, TablaDocumentos } from './Tablas'
import { accionesRapidas, OverlaysCuenta } from './AccionesCuenta'
import Avisos from './Avisos'
import Logo from '../../components/Logo'

// Saludo según la hora de Lima (zona de la biblioteca), sin importar la zona del equipo.
const ZONA = 'America/Lima'
export function saludoDelDia(ahora = new Date()) {
  const hora = Number(new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23' }).format(ahora))
  const saludo = hora >= 5 && hora < 12 ? 'Buenos días' : hora >= 12 && hora < 19 ? 'Buenas tardes' : 'Buenas noches'
  const fecha = new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' }).format(ahora)
  return { saludo, fecha }
}

// A-05 · Inicio del administrador: subir documentos, crear cuentas y lo más reciente de cada lista.
// Abre con un saludo (fecha, saludo según la hora y estado de la biblioteca) con las cifras del resumen,
// y muestra avisos cuando hay algo que atender.
export default function Inicio() {
  const { datos, error, recargar } = useDatos(async () => {
    const [todo, parametros, resumen] = await Promise.all([cargarTodo(), leerParametros(), leerResumen()])
    return { ...todo, parametros, resumen }
  })
  const [overlay, setOverlay] = useState(null)
  const avisar = useToast()
  if (!datos) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />
  const { documentos, cuentas, carpetas, parametros, resumen } = datos
  const cifras = [['Documentos', resumen.documentos], ['Estudiantes activos', resumen.cuentas.habilitada],
    ['Anotaciones', resumen.anotaciones], ['Aperturas en 7 días', resumen.aperturas_semana]]
  const pendientes = resumen.cuentas.pendiente
  const recientes = [...documentos].sort((a, b) => b.creado_en.localeCompare(a.creado_en)).slice(0, 4)
  const editando = overlay?.tipo === 'editar' && documentos.find(d => d.id === overlay.id)
  const cerrar = () => setOverlay(null)
  const { saludo, fecha } = saludoDelDia()
  const estado = pendientes > 0 ? `Tienes ${plural(pendientes, 'cuenta por autorizar', 'cuentas por autorizar')}` : 'Todo al día en tu biblioteca'

  return <main className="nx-page" style={{ gap: 40 }}>
    <section className="nx-saludo">
      <div className="nx-saludo__texto">
        <p className="nx-eyebrow nx-saludo__fecha">{fecha}</p>
        <h1 className="nx-h1">{saludo}</h1>
        <p className="nx-body nx-muted">{estado}</p>
        <dl className="nx-stats nx-saludo__cifras">{cifras.map(([texto, valor]) => <div key={texto}><dt className="nx-caption nx-muted">{texto}</dt><dd className="nx-h2">{valor.toLocaleString('es')}</dd></div>)}</dl>
      </div>
      <div className="nx-saludo__gato" aria-hidden="true"><Logo variante="isotipo" ancho={236} decorativo /></div>
    </section>
    {(pendientes > 0 || resumen.alertas_dispositivos > 0 || resumen.sin_asignar > 0) && <div className="nx-stack" style={{ gap: 8, marginTop: -16 }}>
      {pendientes > 0 && <InlineAlert type="warning" icon="user-plus" action={<Button variant="text" size="sm" onClick={() => navigate('/admin/estudiantes?filtro=pendiente')}>Revisar</Button>}>
        {pendientes === 1 ? 'Hay 1 cuenta pendiente de autorización.' : `Hay ${pendientes} cuentas pendientes de autorización.`}</InlineAlert>}
      {resumen.alertas_dispositivos > 0 && <InlineAlert type="warning" icon="users" action={<Button variant="text" size="sm" onClick={() => navigate('/admin/estudiantes?filtro=alerta')}>Ver cuentas</Button>}>
        {plural(resumen.alertas_dispositivos, 'cuenta entró', 'cuentas entraron')} desde varios navegadores en los últimos 30 días. Podría tratarse de cuentas compartidas.</InlineAlert>}
      {resumen.sin_asignar > 0 && <InlineAlert type="info" icon="file-text" action={<Button variant="text" size="sm" onClick={() => navigate('/admin/documentos')}>Ver documentos</Button>}>
        {resumen.sin_asignar === 1 ? '1 documento no está asignado a ningún estudiante.' : `${resumen.sin_asignar} documentos no están asignados a ningún estudiante.`}</InlineAlert>}
    </div>}
    <div className="nx-home-actions">
      <section className="nx-card nx-card--grow">
        <div className="nx-auth__row"><div className="nx-section-title"><h2 className="nx-h3">Subir documentos</h2>
          <p className="nx-body-sm nx-muted">Arrastra tus PDF o selecciónalos desde tu equipo. Luego eliges carpeta y estudiantes.</p></div>
          <Button icon="upload" onClick={() => setOverlay({ tipo: 'subir', archivos: [] })}>Subir documentos</Button></div>
        <Dropzone maxMb={parametros.max_mb} onFiles={archivos => setOverlay({ tipo: 'subir', archivos })} />
      </section>
      <section className="nx-card nx-card--side">
        <span className="nx-feature__icon"><Icon name="user-plus" size={24} /></span>
        <h2 className="nx-h3">Crear nueva cuenta</h2>
        <p className="nx-body-sm nx-muted">Define el correo y la contraseña del estudiante, su estado de acceso y los documentos que verá.</p>
        <span style={{ flex: 1 }} />
        <Button icon="user-plus" block onClick={() => setOverlay({ tipo: 'crear' })}>Crear cuenta</Button>
      </section>
    </div>
    <section className="nx-stack">
      <div className="nx-auth__row"><h2 className="nx-h2">Documentos cargados</h2>{documentos.length > 0 && <Button variant="text" size="sm" onClick={() => navigate('/admin/documentos')}>Ver biblioteca</Button>}</div>
      {documentos.length ? <TablaDocumentos documentos={recientes} cuentas={cuentas}
        onEditar={d => setOverlay({ tipo: 'editar', id: d.id })} onEliminar={d => setOverlay({ tipo: 'eliminar', doc: d })} />
        : <div className="nx-card"><EmptyState title="Aún no hay documentos">Sube tu primer PDF arrastrándolo a la zona de carga.</EmptyState></div>}
    </section>
    <section className="nx-stack">
      <div className="nx-auth__row"><h2 className="nx-h2">Cuentas de estudiantes</h2>{cuentas.length > 0 && <Button variant="text" size="sm" onClick={() => navigate('/admin/estudiantes')}>Ver todas</Button>}</div>
      {cuentas.length ? <TablaClientes cuentas={cuentas.slice(0, 4)} documentos={documentos} onGestionar={c => navigate('/admin/estudiantes/' + c.id)} acciones={c => accionesRapidas(c, setOverlay)} />
        : <div className="nx-card"><EmptyState icon="users" title="Aún no hay estudiantes" action={<Button onClick={() => setOverlay({ tipo: 'crear' })}>Crear la primera cuenta</Button>}>Crea la primera cuenta para darle acceso a un estudiante.</EmptyState></div>}
    </section>
    <Avisos />

    {overlay?.tipo === 'subir' && <SubirDocumentos iniciales={overlay.archivos} carpetas={carpetas} cuentas={cuentas} maxMb={parametros.max_mb}
      onClose={() => { cerrar(); recargar() }} onListo={() => { cerrar(); navigate('/admin/documentos') }} />}
    {overlay?.tipo === 'crear' && <CrearCuenta onClose={() => { cerrar(); recargar() }} onCreada={c => navigate('/admin/estudiantes/' + c.id)} />}
    {editando && <EditarDocumento documento={editando} carpetas={carpetas} cuentas={cuentas} maxMb={parametros.max_mb} onClose={cerrar}
      onGuardado={({ cerrar: c = true } = {}) => { if (c) { cerrar(); avisar('Documento actualizado') } else avisar('Nueva versión subida', 'La versión anterior se conserva con sus anotaciones.'); recargar() }} />}
    {overlay?.tipo === 'eliminar' && <Confirmar titulo={`Eliminar «${overlay.doc.titulo}»`} confirmar="Eliminar" onClose={cerrar}
      onConfirm={async () => { await eliminarDocumento(overlay.doc.id); cerrar(); avisar('Documento eliminado'); recargar() }}>
      El documento y todas sus versiones se quitarán de la biblioteca de {overlay.doc.cuentas.length === 1 ? 'su estudiante asignado' : `los ${overlay.doc.cuentas.length} estudiantes asignados`}, junto con sus anotaciones. Esta acción no se puede deshacer.
    </Confirmar>}
    <OverlaysCuenta overlay={overlay} setOverlay={setOverlay} documentos={documentos} carpetas={carpetas}
      alTerminar={(titulo, texto) => { cerrar(); avisar(titulo, texto); recargar() }} />
  </main>
}

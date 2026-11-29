import { useMemo, useState } from 'react'
import { Button } from '../../components/Button'
import { EmptyState, ESTADOS, InlineAlert, Spinner } from '../../components/Feedback'
import { SearchField, SelectField } from '../../components/Field'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import { navigate } from '../../router'
import CrearCuenta from '../../overlays/CrearCuenta'
import { Credenciales, CrearLote } from '../../overlays/Varios'
import { nombreCuenta, plural } from '../../utils/formato'
import { cargarTodo } from './datos'
import { accionesRapidas, OverlaysCuenta } from './AccionesCuenta'
import { AsignarDocumentosLote, EstadoLote, ESTADOS_LOTE } from '../../overlays/Lote'
import BarraLote, { useSeleccion } from './BarraLote'
import { TablaClientes } from './Tablas'

const FILTROS = [['todos', 'Todos'], ['habilitada', 'Activas'], ['pendiente', 'Pendientes'], ['suspendida', 'Suspendidas'], ['deshabilitada', 'Deshabilitadas']]
const ORDENES = { nombre: ['Nombre (A–Z)', (a, b) => nombreCuenta(a).localeCompare(nombreCuenta(b), 'es')],
  acceso: ['Último acceso', (a, b) => (b.ultimo_acceso || '').localeCompare(a.ultimo_acceso || '')],
  recientes: ['Más recientes primero', (a, b) => b.creado_en.localeCompare(a.creado_en)] }
// Filtro extra: cuentas que entraron desde varios navegadores (posible cuenta compartida).
const cumple = (c, filtro) => filtro === 'todos' || (filtro === 'alerta' ? c.alerta_dispositivos : c.estado === filtro)

// A-08 · Gestión de cuentas: búsqueda, filtros por estado, orden y acciones por fila.
// ?filtro= permite llegar ya filtrado desde los avisos del Inicio.
export default function Clientes({ query = {} }) {
  const { datos, error, recargar } = useDatos(cargarTodo)
  const [filtro, setFiltro] = useState(query.filtro || 'todos')
  const [orden, setOrden] = useState('nombre')
  const [busqueda, setBusqueda] = useState('')
  const [overlay, setOverlay] = useState(null)
  const avisar = useToast()
  const [seleccion, seleccionar, limpiar] = useSeleccion()
  const visibles = useMemo(() => (datos?.cuentas || []).filter(c => cumple(c, filtro)
    && (nombreCuenta(c) + ' ' + c.correo + ' ' + c.codigo).toLowerCase().includes(busqueda.toLowerCase())).sort(ORDENES[orden][1]),
  [datos, filtro, busqueda, orden])
  if (!datos) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />
  const { cuentas, documentos, carpetas } = datos
  const pendientes = cuentas.filter(c => c.estado === 'pendiente').length
  const alertas = cuentas.filter(c => c.alerta_dispositivos).length
  const filtros = alertas || filtro === 'alerta' ? [...FILTROS, ['alerta', 'Varios navegadores']] : FILTROS
  // Solo cuentan las seleccionadas que siguen a la vista con el filtro y la búsqueda actuales.
  const elegidas = visibles.filter(c => seleccion.has(c.id))
  const terminarLote = (titulo, texto) => { setOverlay(null); limpiar(); avisar(titulo, texto); recargar() }

  return <main className="nx-page">
    <div className="nx-page__top">
      <div className="nx-page__title"><h1 className="nx-h1">Estudiantes</h1>
        <p className="nx-body nx-muted">{plural(cuentas.length, 'cuenta', 'cuentas')}{pendientes ? ` · ${plural(pendientes, 'pendiente', 'pendientes')} de autorización` : ''}</p></div>
      <div className="nx-page__tools">
        <Button variant="text" icon="users" onClick={() => setOverlay({ tipo: 'lote' })}>Crear cuentas en lote</Button>
        <Button icon="user-plus" onClick={() => setOverlay({ tipo: 'crear' })}>Crear cuenta</Button>
      </div>
    </div>
    <div className="nx-filter-row">
      <SearchField label="Buscar por nombre o correo" placeholder="Buscar por nombre o correo" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
      <div className="nx-folder-tabs" role="toolbar" aria-label="Filtrar por estado">{filtros.map(([valor, texto]) =>
        <button key={valor} type="button" className="nx-folder-tab" aria-pressed={filtro === valor} onClick={() => setFiltro(valor)}>
          {texto}<span className="nx-folder-tab__count">{cuentas.filter(c => cumple(c, valor)).length}</span></button>)}</div>
      <div className="nx-search-row__sort"><SelectField label="Ordenar" hideLabel value={orden} onChange={e => setOrden(e.target.value)}>
        {Object.entries(ORDENES).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</SelectField></div>
    </div>
    {elegidas.length > 0 && <BarraLote cantidad={elegidas.length} nombre={['cuenta seleccionada', 'cuentas seleccionadas']} onLimpiar={limpiar}>
      <Button variant="secondary" size="sm" icon="file-text" onClick={() => setOverlay({ tipo: 'loteDocumentos' })}>Asignar documentos</Button>
      {Object.entries(ESTADOS_LOTE).filter(([, c]) => elegidas.some(e => c.desde.includes(e.estado))).map(([accion, c]) =>
        <Button key={accion} variant="secondary" size="sm" onClick={() => setOverlay({ tipo: 'loteEstado', accion })}>{c.boton}</Button>)}
    </BarraLote>}
    {visibles.length ? <TablaClientes cuentas={visibles} documentos={documentos} onGestionar={c => navigate('/admin/estudiantes/' + c.id)}
      acciones={c => accionesRapidas(c, setOverlay)} seleccion={seleccion} onSeleccion={seleccionar} />
      : <div className="nx-card">{busqueda ? <EmptyState icon="search" title={`No hay estudiantes que coincidan con «${busqueda}»`}
        action={<Button variant="secondary" onClick={() => setBusqueda('')}>Limpiar búsqueda</Button>}>Revisa el nombre o el correo, o crea una cuenta nueva.</EmptyState>
        : <EmptyState icon="users" title={filtro === 'todos' ? 'Aún no hay estudiantes' : filtro === 'alerta' ? 'Ninguna cuenta entró desde varios navegadores'
          : `No hay cuentas en estado «${ESTADOS[filtro]}»`}
          action={filtro === 'todos' && <Button onClick={() => setOverlay({ tipo: 'crear' })}>Crear la primera cuenta</Button>}>
          {filtro === 'todos' ? 'Crea la primera cuenta para darle acceso a un estudiante.' : 'Cambia el filtro para ver las demás cuentas.'}</EmptyState>}</div>}

    {overlay?.tipo === 'crear' && <CrearCuenta onClose={() => { setOverlay(null); recargar() }} onCreada={c => navigate('/admin/estudiantes/' + c.id)} />}
    {overlay?.tipo === 'lote' && <CrearLote onClose={() => setOverlay(null)} onCreadas={lista => { setOverlay({ tipo: 'credencialesLote', lista }); recargar() }} />}
    {overlay?.tipo === 'credencialesLote' && <Credenciales titulo="Cuentas creadas" credenciales={overlay.lista} onClose={() => setOverlay(null)} />}
    {overlay?.tipo === 'loteDocumentos' && <AsignarDocumentosLote cuentas={elegidas} documentos={documentos} carpetas={carpetas} onClose={() => setOverlay(null)}
      onGuardado={n => terminarLote('Documentos asignados', `${plural(n, 'documento', 'documentos')} a ${plural(elegidas.length, 'estudiante', 'estudiantes')}.`)} />}
    {overlay?.tipo === 'loteEstado' && <EstadoLote accion={overlay.accion} cuentas={elegidas} onClose={() => setOverlay(null)}
      onGuardado={(n, hecho) => terminarLote(`${plural(n, 'cuenta', 'cuentas')} ${n === 1 ? hecho.replace(/s$/, '') : hecho}`)} />}
    <OverlaysCuenta overlay={overlay} setOverlay={setOverlay} documentos={documentos} carpetas={carpetas}
      alTerminar={(titulo, texto) => { setOverlay(null); avisar(titulo, texto); recargar() }} />
  </main>
}

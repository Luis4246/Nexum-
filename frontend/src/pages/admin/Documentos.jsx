import { useEffect, useMemo, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
import { EmptyState, InlineAlert, Spinner } from '../../components/Feedback'
import { SearchField, SelectField } from '../../components/Field'
import { CarpetasGrandes, FolderTabs } from '../../components/Library'
import { Menu } from '../../components/Menu'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import { leerParametros } from '../../services/cuentas'
import { completarMiniaturas, eliminarCarpeta, eliminarDocumento } from '../../services/documentos'
import { plural } from '../../utils/formato'
import Confirmar from '../../overlays/Confirmar'
import EditarDocumento from '../../overlays/EditarDocumento'
import SubirDocumentos from '../../overlays/SubirDocumentos'
import { CarpetaForm } from '../../overlays/Varios'
import { cargarTodo } from './datos'
import { TablaDocumentos } from './Tablas'
import { navigate } from '../../router'
import MapaDocumento from '../../overlays/MapaDocumento'
import { AsignarEstudiantes, MoverCarpeta } from '../../overlays/Lote'
import BarraLote, { useSeleccion } from './BarraLote'

const ORDENES = { recientes: ['Más recientes primero', (a, b) => b.creado_en.localeCompare(a.creado_en)],
  antiguos: ['Más antiguos primero', (a, b) => a.creado_en.localeCompare(b.creado_en)],
  nombre: ['Nombre (A–Z)', (a, b) => a.titulo.localeCompare(b.titulo, 'es')] }

// A-10 · Biblioteca de documentos del administrador, con carpetas como pestañas.
export default function Documentos({ query = {} }) {
  const { datos, error, recargar } = useDatos(async () => ({ ...(await cargarTodo()), parametros: await leerParametros() }))
  const [carpeta, setCarpeta] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [orden, setOrden] = useState('recientes')
  // ?subir=1 abre directamente la ventana de carga (sirve para enlazar a esa acción).
  const [overlay, setOverlay] = useState(() => query.subir ? { tipo: 'subir' } : null)
  const avisar = useToast()
  const [seleccion, seleccionar, limpiar] = useSeleccion()
  // Portadas que faltan: se generan en este navegador y se guardan; al terminar se recarga la lista.
  useEffect(() => {
    if (!datos) return
    let activo = true
    completarMiniaturas(datos.documentos).then(n => { if (activo && n) recargar() })
    return () => { activo = false }
  }, [datos])
  const visibles = useMemo(() => datos ? datos.documentos.filter(d => (carpeta === null || d.carpeta?.id === carpeta)
    && d.titulo.toLowerCase().includes(busqueda.toLowerCase())).sort(ORDENES[orden][1]) : [], [datos, carpeta, busqueda, orden])
  if (!datos) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />
  const { documentos, cuentas, carpetas, parametros } = datos
  const conteo = carpetas.map(c => ({ ...c, cantidad: documentos.filter(d => d.carpeta?.id === c.id).length }))
  const actual = carpetas.find(c => c.id === carpeta)
  // En «Todos» y sin búsqueda se muestran las carpetas grandes; al elegir una quedan solo sus documentos.
  const verCarpetas = carpeta === null && !busqueda && carpetas.length > 0
  const editando = overlay?.tipo === 'editar' && documentos.find(d => d.id === overlay.id)
  const cerrar = () => setOverlay(null)
  // Solo cuentan los seleccionados que siguen a la vista con la carpeta y la búsqueda actuales.
  const elegidos = visibles.filter(d => seleccion.has(d.id))
  const terminarLote = (titulo, texto) => { cerrar(); limpiar(); avisar(titulo, texto); recargar() }

  return <main className="nx-page">
    <div className="nx-page__top">
      <div className="nx-page__title"><h1 className="nx-h1">Documentos</h1>
        <p className="nx-body nx-muted">{plural(documentos.length, 'documento', 'documentos')} en {plural(carpetas.length, 'carpeta', 'carpetas')}</p></div>
      <div className="nx-page__tools">
        <Button variant="secondary" icon="folder-plus" onClick={() => setOverlay({ tipo: 'carpeta' })}>Nueva carpeta</Button>
        <Button icon="upload" onClick={() => setOverlay({ tipo: 'subir' })}>Subir documentos</Button>
      </div>
    </div>
    {(carpetas.length > 0) && <FolderTabs carpetas={conteo} actual={carpeta} onChange={setCarpeta} total={documentos.length}
      extra={actual && <Menu label={'Acciones de la carpeta ' + actual.nombre} items={[
        { label: 'Editar carpeta', icon: 'square-pen', onSelect: () => setOverlay({ tipo: 'carpeta', carpeta: actual }) },
        { label: 'Eliminar carpeta', icon: 'trash-2', danger: true, onSelect: () => setOverlay({ tipo: 'borrarCarpeta', carpeta: actual }) }]}
        trigger={p => <IconButton icon="ellipsis" size="sm" label={'Acciones de la carpeta ' + actual.nombre} tooltip={false} {...p} />} />} />}
    {verCarpetas && <><CarpetasGrandes carpetas={conteo} documentos={documentos} onElegir={setCarpeta} />
      <h2 className="nx-h3 nx-documentos__todos">Todos los documentos</h2></>}
    <div className="nx-search-row">
      <div className="nx-search-row__search"><SearchField label="Buscar documentos" placeholder="Buscar documentos" value={busqueda} onChange={e => setBusqueda(e.target.value)} /></div>
      <div className="nx-search-row__sort"><SelectField label="Ordenar" hideLabel value={orden} onChange={e => setOrden(e.target.value)}>
        {Object.entries(ORDENES).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</SelectField></div>
    </div>
    {elegidos.length > 0 && <BarraLote cantidad={elegidos.length} nombre={['documento seleccionado', 'documentos seleccionados']} onLimpiar={limpiar}>
      <Button variant="secondary" size="sm" icon="users" onClick={() => setOverlay({ tipo: 'loteEstudiantes' })}>Asignar a estudiantes</Button>
      <Button variant="secondary" size="sm" icon="folder-input" onClick={() => setOverlay({ tipo: 'loteCarpeta' })}>Mover a carpeta</Button>
    </BarraLote>}
    {visibles.length ? <TablaDocumentos documentos={visibles} cuentas={cuentas} onEditar={d => setOverlay({ tipo: 'editar', id: d.id })} onEliminar={d => setOverlay({ tipo: 'eliminar', doc: d })}
      onVer={d => navigate('/admin/documentos/' + d.id)} onMapa={d => setOverlay({ tipo: 'mapa', doc: d })} seleccion={seleccion} onSeleccion={seleccionar} />
      : <div className="nx-card">{busqueda ? <EmptyState icon="search" title={`No encontramos «${busqueda}»`} action={<Button variant="secondary" onClick={() => setBusqueda('')}>Limpiar búsqueda</Button>}>Revisa el nombre del documento o busca en otra carpeta.</EmptyState>
        : <EmptyState icon={actual ? 'folder' : 'file-text'} title={actual ? 'Esta carpeta está vacía' : 'Aún no hay documentos'}
          action={<Button icon="upload" onClick={() => setOverlay({ tipo: 'subir' })}>Subir documentos</Button>}>
          {actual ? 'Sube documentos a esta carpeta o mueve otros desde «Editar».' : 'Sube tu primer PDF para empezar a organizar la biblioteca.'}</EmptyState>}</div>}

    {overlay?.tipo === 'mapa' && <MapaDocumento documento={overlay.doc} onClose={cerrar} />}
    {overlay?.tipo === 'loteEstudiantes' && <AsignarEstudiantes documentos={elegidos} cuentas={cuentas} onClose={cerrar}
      onGuardado={n => terminarLote('Documentos asignados', `${plural(elegidos.length, 'documento', 'documentos')} a ${plural(n, 'estudiante', 'estudiantes')}.`)} />}
    {overlay?.tipo === 'loteCarpeta' && <MoverCarpeta documentos={elegidos} carpetas={carpetas} onClose={cerrar}
      onGuardado={n => terminarLote('Documentos movidos', plural(n, 'documento', 'documentos'))} />}
    {overlay?.tipo === 'subir' && <SubirDocumentos carpetas={carpetas} cuentas={cuentas} maxMb={parametros.max_mb} carpetaInicial={carpeta || ''}
      onClose={() => { cerrar(); recargar() }} onListo={() => { cerrar(); recargar() }} />}
    {overlay?.tipo === 'carpeta' && <CarpetaForm carpeta={overlay.carpeta} onClose={cerrar}
      onGuardada={c => { cerrar(); avisar(overlay.carpeta ? 'Carpeta actualizada' : 'Carpeta creada', c.nombre); recargar() }} />}
    {overlay?.tipo === 'borrarCarpeta' && <Confirmar titulo={`Eliminar la carpeta «${overlay.carpeta.nombre}»`} confirmar="Eliminar carpeta" onClose={cerrar}
      onConfirm={async () => { await eliminarCarpeta(overlay.carpeta.id); cerrar(); setCarpeta(null); avisar('Carpeta eliminada', 'Sus documentos quedaron sin carpeta.'); recargar() }}>
      Los documentos de esta carpeta no se eliminan: quedan sin carpeta y siguen asignados a los mismos estudiantes.</Confirmar>}
    {editando && <EditarDocumento documento={editando} carpetas={carpetas} cuentas={cuentas} maxMb={parametros.max_mb} onClose={cerrar}
      onGuardado={({ cerrar: c = true } = {}) => { if (c) { cerrar(); avisar('Documento actualizado') } else avisar('Nueva versión subida', 'La versión anterior se conserva con sus anotaciones.'); recargar() }} />}
    {overlay?.tipo === 'eliminar' && <Confirmar titulo={`Eliminar «${overlay.doc.titulo}»`} confirmar="Eliminar" onClose={cerrar}
      onConfirm={async () => { await eliminarDocumento(overlay.doc.id); cerrar(); avisar('Documento eliminado'); recargar() }}>
      El documento y todas sus versiones se quitarán de la biblioteca de {overlay.doc.cuentas.length === 1 ? 'su estudiante asignado' : `los ${overlay.doc.cuentas.length} estudiantes asignados`}, junto con sus anotaciones. Esta acción no se puede deshacer.
    </Confirmar>}
  </main>
}

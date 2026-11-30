import Icon from '../../components/Icon'
import { Button, IconButton } from '../../components/Button'
import { StatusTag } from '../../components/Feedback'
import { Avatar, FileTile, FolderTag } from '../../components/Library'
import { Menu } from '../../components/Menu'
import { Checkbox } from '../../components/Choice'
import { fecha, nombreCuenta, plural, relativo, tamano } from '../../utils/formato'
import { asignadosTexto, documentosDe } from './datos'

// Casillas de selección para las acciones en lote: una por fila y una en el encabezado para todas las visibles.
function TodoCheck({ ids, seleccion, onSeleccion, nombre }) {
  const marcadas = ids.filter(id => seleccion.has(id)).length
  return <span className="nx-cell nx-cell--check" role="columnheader">
    <Checkbox label={`Seleccionar ${nombre} visibles`} hideLabel checked={marcadas > 0 && marcadas === ids.length}
      indeterminate={marcadas > 0 && marcadas < ids.length} onChange={v => onSeleccion(ids, v)} /></span>
}
const FilaCheck = ({ id, texto, seleccion, onSeleccion }) => <span className="nx-cell nx-cell--check" role="cell">
  <Checkbox label={'Seleccionar ' + texto} hideLabel checked={seleccion.has(id)} onChange={v => onSeleccion([id], v)} /></span>

// C10 · Tabla de documentos del administrador (A-05 y A-10). Con «seleccion» muestra casillas para el lote;
// con «onVer» y «onMapa», los botones de vista previa y «Qué resaltan».
export function TablaDocumentos({ documentos, cuentas, onEditar, onEliminar, onVer, onMapa, seleccion, onSeleccion }) {
  const acciones = 80 + (onVer ? 36 : 0) + (onMapa ? 36 : 0)
  return <div className="nx-table" role="table" aria-label="Documentos">
    <div className="nx-table__row nx-table__row--head" role="row">
      {seleccion && <TodoCheck ids={documentos.map(d => d.id)} seleccion={seleccion} onSeleccion={onSeleccion} nombre="los documentos" />}
      <span className="nx-cell nx-cell--grow" role="columnheader">Documento</span>
      <span className="nx-cell" style={{ width: 150 }} role="columnheader">Carpeta</span>
      <span className="nx-cell" style={{ width: 80 }} role="columnheader">Tamaño</span>
      <span className="nx-cell" style={{ width: 120 }} role="columnheader">Fecha de carga</span>
      <span className="nx-cell" style={{ width: 190 }} role="columnheader">Asignado a</span>
      <span className="nx-cell" style={{ width: acciones }} role="columnheader"><span className="nx-sr-only">Acciones</span></span>
    </div>
    {documentos.map(d => <div key={d.id} className={'nx-table__row nx-table__row--body' + (seleccion?.has(d.id) ? ' nx-table__row--selected' : '')} role="row">
      {seleccion && <FilaCheck id={d.id} texto={d.titulo} seleccion={seleccion} onSeleccion={onSeleccion} />}
      <span className="nx-cell nx-cell--grow" role="cell"><FileTile miniatura={d.miniatura} />
        <span className="nx-label-strong nx-ellipsis" title={d.titulo}>{d.titulo}</span>
        {d.version > 1 && <span className="nx-caption nx-muted">v{d.version}</span>}</span>
      <span className="nx-cell" style={{ width: 150 }} role="cell">{d.carpeta ? <FolderTag nombre={d.carpeta.nombre} color={d.carpeta.color} /> : <span className="nx-body-sm nx-muted">Sin carpeta</span>}</span>
      <span className="nx-cell nx-body-sm nx-muted" style={{ width: 80 }} role="cell">{tamano(d.tamano)}</span>
      <span className="nx-cell nx-body-sm nx-muted" style={{ width: 120 }} role="cell">{fecha(d.creado_en)}</span>
      <span className="nx-cell nx-body-sm" style={{ width: 190 }} role="cell">{asignadosTexto(d.cuentas, cuentas)}</span>
      <span className="nx-cell nx-cell--end" style={{ width: acciones }} role="cell">
        {onVer && <IconButton icon="eye" size="sm" label={'Vista previa de ' + d.titulo} onClick={() => onVer(d)} />}
        {onMapa && <IconButton icon="chart-column" size="sm" label={'Qué resaltan en ' + d.titulo} onClick={() => onMapa(d)} />}
        <IconButton icon="square-pen" size="sm" label={'Editar ' + d.titulo} onClick={() => onEditar(d)} />
        <IconButton icon="trash-2" size="sm" tone="danger" label={'Eliminar ' + d.titulo} onClick={() => onEliminar(d)} />
      </span>
    </div>)}
  </div>
}

// C10 · Tabla de clientes (A-05 y A-08). «Gestionar» abre el detalle; el menú reúne acciones rápidas.
export function TablaClientes({ cuentas, documentos, onGestionar, acciones, seleccion, onSeleccion }) {
  return <div className="nx-table" role="table" aria-label="Estudiantes">
    <div className="nx-table__row nx-table__row--head" role="row">
      {seleccion && <TodoCheck ids={cuentas.map(c => c.id)} seleccion={seleccion} onSeleccion={onSeleccion} nombre="los estudiantes" />}
      <span className="nx-cell nx-cell--grow" role="columnheader">Estudiante</span>
      <span className="nx-cell" style={{ width: 220 }} role="columnheader">Correo electrónico</span>
      <span className="nx-cell" style={{ width: 130 }} role="columnheader">Estado</span>
      <span className="nx-cell" style={{ width: 120 }} role="columnheader">Último acceso</span>
      <span className="nx-cell" style={{ width: 120 }} role="columnheader">Documentos</span>
      <span className="nx-cell" style={{ width: 160 }} role="columnheader"><span className="nx-sr-only">Acciones</span></span>
    </div>
    {cuentas.map(c => <div key={c.id} className={'nx-table__row nx-table__row--body nx-table__row--client' + (seleccion?.has(c.id) ? ' nx-table__row--selected' : '')} role="row">
      {seleccion && <FilaCheck id={c.id} texto={nombreCuenta(c)} seleccion={seleccion} onSeleccion={onSeleccion} />}
      <span className="nx-cell nx-cell--grow" role="cell" style={{ gap: 12 }}><Avatar nombre={nombreCuenta(c)} icono={c.icono} />
        <span className="nx-label-strong nx-ellipsis">{nombreCuenta(c)}</span>
        {c.alerta_dispositivos && <span className="nx-tag nx-tag--alerta" title={`Entró desde ${c.dispositivos_30d} navegadores distintos en los últimos 30 días`}>
          {c.dispositivos_30d} navegadores</span>}</span>
      <span className="nx-cell nx-body-sm nx-muted" style={{ width: 220 }} role="cell"><span className="nx-ellipsis">{c.correo || c.codigo}</span></span>
      <span className="nx-cell" style={{ width: 130 }} role="cell"><StatusTag estado={c.estado} /></span>
      <span className="nx-cell nx-body-sm nx-muted" style={{ width: 120 }} role="cell">{c.ultimo_acceso ? relativo(c.ultimo_acceso) : 'Nunca'}</span>
      <span className="nx-cell nx-body-sm" style={{ width: 120 }} role="cell">{plural(documentosDe(c.id, documentos).length, 'documento', 'documentos')}</span>
      <span className="nx-cell nx-cell--end" style={{ width: 160 }} role="cell">
        <Button variant="secondary" size="sm" onClick={() => onGestionar(c)}>Gestionar</Button>
        {acciones && <Menu label={'Acciones de ' + nombreCuenta(c)} items={acciones(c)} trigger={p =>
          <button type="button" className="nx-icon-btn nx-icon-btn--sm" aria-label={'Más acciones de ' + nombreCuenta(c)} {...p}>
            <Icon name="ellipsis" size={16} />
          </button>} />}
      </span>
    </div>)}
  </div>
}

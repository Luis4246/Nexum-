import { useState } from 'react'
import { mensaje } from '../api'
import { Button } from '../components/Button'
import { PickerRow } from '../components/Carga'
import { InlineAlert } from '../components/Feedback'
import { SearchField, SelectField } from '../components/Field'
import { Avatar, FileTile, FolderTabs } from '../components/Library'
import { Modal } from '../components/Overlay'
import { operarCuenta } from '../services/cuentas'
import { asignar, editarDocumento } from '../services/documentos'
import { nombreCuenta, plural } from '../utils/formato'
import Confirmar from './Confirmar'

// Acciones en lote del administrador. Usan los mismos endpoints que las acciones de a uno:
// asignaciones/ ya acepta varias cuentas y varios documentos en una sola petición.

// Asigna documentos a todas las cuentas seleccionadas (solo agrega; no quita lo que ya tenían).
export function AsignarDocumentosLote({ cuentas, documentos, carpetas, onClose, onGuardado }) {
  const [marcados, setMarcados] = useState([])
  const [carpeta, setCarpeta] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const visibles = documentos.filter(d => (carpeta === null || d.carpeta?.id === carpeta) && d.titulo.toLowerCase().includes(busqueda.toLowerCase()))
  const conteo = carpetas.map(c => ({ ...c, cantidad: documentos.filter(d => d.carpeta?.id === c.id).length }))
  async function guardar() {
    setOcupado(true); setError('')
    try { await asignar(cuentas.map(c => c.id), marcados); onGuardado(marcados.length) } catch (e) { setError(mensaje(e)); setOcupado(false) }
  }
  return <Modal size="lg" title={`Asignar documentos a ${plural(cuentas.length, 'estudiante', 'estudiantes')}`} onClose={ocupado ? undefined : onClose}
    footerInfo={plural(marcados.length, 'documento marcado', 'documentos marcados')}
    footer={<><Button variant="text" onClick={onClose} disabled={ocupado}>Cancelar</Button>
      <Button loading={ocupado} disabled={!marcados.length} onClick={guardar}>Asignar</Button></>}>
    <p className="nx-body-sm nx-muted">Los documentos marcados se suman a la biblioteca de: {cuentas.slice(0, 4).map(nombreCuenta).join(', ')}{cuentas.length > 4 ? ` y ${cuentas.length - 4} más` : ''}. Lo que ya tenían asignado no cambia.</p>
    {error && <InlineAlert type="error">{error}</InlineAlert>}
    <SearchField label="Buscar documentos" placeholder="Buscar documentos" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
    {carpetas.length > 0 && <FolderTabs carpetas={conteo} actual={carpeta} onChange={setCarpeta} total={documentos.length} />}
    <div className="nx-picker">{visibles.map(d => <PickerRow key={d.id} titulo={d.titulo} inicio={<FileTile miniatura={d.miniatura} />}
      detalle={[d.carpeta?.nombre, plural(d.paginas, 'página', 'páginas')].filter(Boolean).join(' · ')}
      seleccionado={marcados.includes(d.id)} onChange={v => setMarcados(m => v ? [...m, d.id] : m.filter(x => x !== d.id))} />)}
      {!visibles.length && <p className="nx-body-sm nx-muted" style={{ padding: 12 }}>Ningún documento coincide.</p>}</div>
  </Modal>
}

// Asigna los documentos seleccionados a las cuentas que se marquen (solo agrega).
export function AsignarEstudiantes({ documentos, cuentas, onClose, onGuardado }) {
  const [marcados, setMarcados] = useState([])
  const [busqueda, setBusqueda] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const visibles = cuentas.filter(c => (nombreCuenta(c) + ' ' + c.correo + ' ' + c.codigo).toLowerCase().includes(busqueda.toLowerCase()))
  const todos = visibles.length > 0 && visibles.every(c => marcados.includes(c.id))
  async function guardar() {
    setOcupado(true); setError('')
    try { await asignar(marcados, documentos.map(d => d.id)); onGuardado(marcados.length) } catch (e) { setError(mensaje(e)); setOcupado(false) }
  }
  return <Modal size="lg" title={`Asignar ${plural(documentos.length, 'documento', 'documentos')} a estudiantes`} onClose={ocupado ? undefined : onClose}
    footerInfo={plural(marcados.length, 'estudiante marcado', 'estudiantes marcados')}
    footer={<><Button variant="text" onClick={onClose} disabled={ocupado}>Cancelar</Button>
      <Button loading={ocupado} disabled={!marcados.length} onClick={guardar}>Asignar</Button></>}>
    <p className="nx-body-sm nx-muted">{documentos.slice(0, 3).map(d => '«' + d.titulo + '»').join(', ')}{documentos.length > 3 ? ` y ${documentos.length - 3} más` : ''} se sumarán a la biblioteca de los estudiantes que marques.</p>
    {error && <InlineAlert type="error">{error}</InlineAlert>}
    <div className="nx-auth__row">
      <SearchField label="Buscar estudiantes" placeholder="Buscar por nombre o correo" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
      <Button variant="text" size="sm" disabled={!visibles.length} onClick={() => setMarcados(m => todos ? m.filter(id => !visibles.some(c => c.id === id))
        : [...new Set([...m, ...visibles.map(c => c.id)])])}>{todos ? 'Desmarcar los visibles' : 'Marcar los visibles'}</Button>
    </div>
    <div className="nx-picker">{visibles.map(c => <PickerRow key={c.id} titulo={nombreCuenta(c)} inicio={<Avatar nombre={nombreCuenta(c)} icono={c.icono} />}
      detalle={[c.correo || c.codigo, c.estado !== 'habilitada' && 'cuenta ' + c.estado].filter(Boolean).join(' · ')}
      seleccionado={marcados.includes(c.id)} onChange={v => setMarcados(m => v ? [...m, c.id] : m.filter(x => x !== c.id))} />)}
      {!visibles.length && <p className="nx-body-sm nx-muted" style={{ padding: 12 }}>Ningún estudiante coincide.</p>}</div>
  </Modal>
}

// Mueve los documentos seleccionados a una carpeta (o los deja sin carpeta). Un PATCH por documento.
export function MoverCarpeta({ documentos, carpetas, onClose, onGuardado }) {
  const [carpeta, setCarpeta] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  async function mover() {
    setOcupado(true); setError('')
    let hechos = 0
    try {
      for (const d of documentos) { await editarDocumento(d.id, { carpeta: carpeta ? Number(carpeta) : null }); hechos++ }
      onGuardado(hechos)
    } catch (e) { setError(`${mensaje(e)} Se movieron ${hechos} de ${documentos.length}.`); setOcupado(false) }
  }
  return <Modal size="sm" title={`Mover ${plural(documentos.length, 'documento', 'documentos')}`} onClose={ocupado ? undefined : onClose}
    footer={<><Button variant="text" onClick={onClose} disabled={ocupado}>Cancelar</Button><Button loading={ocupado} onClick={mover}>Mover</Button></>}>
    <SelectField label="Carpeta de destino" icon="folder" value={carpeta} onChange={e => setCarpeta(e.target.value)}>
      <option value="">Sin carpeta</option>{carpetas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</SelectField>
    <p className="nx-body-sm nx-muted">Cambiar de carpeta no afecta a quién están asignados ni a las anotaciones.</p>
    {error && <InlineAlert type="error">{error}</InlineAlert>}
  </Modal>
}

// Cambio de acceso para varias cuentas. Solo se aplica a las que están en un estado que lo permite.
export const ESTADOS_LOTE = {
  autorizar: { desde: ['pendiente'], titulo: 'Autorizar el acceso', boton: 'Autorizar', variante: 'primary', hecho: 'autorizadas',
    texto: 'Podrán iniciar sesión de inmediato.' },
  suspender: { desde: ['habilitada'], titulo: 'Suspender el acceso', boton: 'Suspender', variante: 'primary', hecho: 'suspendidas',
    texto: 'No podrán iniciar sesión y se cerrarán sus sesiones abiertas. Sus documentos y anotaciones se conservan.' },
  reactivar: { desde: ['suspendida'], titulo: 'Reactivar el acceso', boton: 'Reactivar', variante: 'primary', hecho: 'reactivadas',
    texto: 'Podrán volver a iniciar sesión con su contraseña actual.' },
}
export function EstadoLote({ accion, cuentas, onClose, onGuardado }) {
  const cambio = ESTADOS_LOTE[accion]
  const aplica = cuentas.filter(c => cambio.desde.includes(c.estado))
  return <Confirmar titulo={`${cambio.titulo} de ${plural(aplica.length, 'cuenta', 'cuentas')}`} confirmar={cambio.boton} variante={cambio.variante} onClose={onClose}
    onConfirm={async () => {
      let hechas = 0
      try { for (const c of aplica) { await operarCuenta(c.id, accion); hechas++ } }
      catch (e) { throw new Error(`${mensaje(e)} Se aplicó a ${hechas} de ${aplica.length}.`) }
      onGuardado(hechas, cambio.hecho)
    }}>
    {cambio.texto}{aplica.length < cuentas.length && (cuentas.length - aplica.length === 1
      ? ' Se omite 1 cuenta que no está en un estado que lo permita.'
      : ` Se omiten ${cuentas.length - aplica.length} cuentas que no están en un estado que lo permita.`)}
  </Confirmar>
}


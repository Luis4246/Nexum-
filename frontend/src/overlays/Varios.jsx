import { useState } from 'react'
import { mensaje } from '../api'
import { Button } from '../components/Button'
import { InlineAlert } from '../components/Feedback'
import { TextField } from '../components/Field'
import { Modal } from '../components/Overlay'
import { crearCarpeta, editarCarpeta } from '../services/documentos'
import { crearCuentasEnLote } from '../services/cuentas'

// A-10 · Nueva carpeta (overlay). También sirve para renombrar una carpeta existente.
// Colores de carpeta en el orden del selector (los valores están en las variables --nx-carpeta-*).
export const COLORES_CARPETA = [['naranja', 'Naranja'], ['rojo', 'Rojo'], ['rosa', 'Rosa'], ['morado', 'Morado'],
  ['azul', 'Azul'], ['verde', 'Verde'], ['gris', 'Gris']]

export function CarpetaForm({ carpeta, onClose, onGuardada }) {
  const [nombre, setNombre] = useState(carpeta?.nombre || '')
  const [color, setColor] = useState(carpeta?.color || 'naranja')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function guardar(e) {
    e.preventDefault()
    if (!nombre.trim()) return setError('Escribe un nombre para la carpeta.')
    setOcupado(true)
    try { onGuardada(carpeta ? await editarCarpeta(carpeta.id, { nombre: nombre.trim(), color }) : await crearCarpeta(nombre.trim(), color)) }
    catch (err) { setError(mensaje(err)); setOcupado(false) }
  }
  return <Modal as="form" onSubmit={guardar} size="sm" title={carpeta ? 'Editar carpeta' : 'Nueva carpeta'} onClose={ocupado ? undefined : onClose}
    footer={<><Button variant="text" onClick={onClose} disabled={ocupado}>Cancelar</Button>
      <Button type="submit" icon={carpeta ? undefined : 'folder-plus'} loading={ocupado}>{carpeta ? 'Guardar cambios' : 'Crear carpeta'}</Button></>}>
    <TextField label="Nombre de la carpeta" placeholder="Por ejemplo, Capacitaciones" autoFocus value={nombre} onChange={e => { setNombre(e.target.value); setError('') }}
      error={error} help="Podrás mover documentos a esta carpeta al editarlos o al subirlos." />
    <fieldset className="nx-color-picker">
      <legend className="nx-label">Color</legend>
      <div role="radiogroup" aria-label="Color de la carpeta">
        {COLORES_CARPETA.map(([valor, texto]) => <button key={valor} type="button" role="radio" aria-checked={color === valor} aria-label={texto} title={texto}
          className="nx-swatch" onClick={() => setColor(valor)}><i style={{ background: `var(--nx-carpeta-${valor})` }} /></button>)}
      </div>
    </fieldset>
  </Modal>
}

// Contraseñas generadas por el backend: se muestran una sola vez para entregarlas al cliente.
// Copia texto al portapapeles. La API moderna solo existe en contextos seguros (https o localhost);
// si no está disponible, por ejemplo al entrar por http desde otro equipo, se usa el método clásico.
export async function copiar(texto) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(texto); return true } } catch { /* se intenta el método clásico */ }
  const area = document.createElement('textarea')
  area.value = texto; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0'
  document.body.appendChild(area); area.select()
  try { return document.execCommand('copy') } catch { return false } finally { area.remove() }
}

// Botón «Copiar» que confirma durante unos segundos que el texto quedó en el portapapeles.
export function BotonCopiar({ texto, children = 'Copiar', ...props }) {
  const [estado, setEstado] = useState(null)
  return <Button variant="secondary" size="sm" icon={estado === true ? 'check' : undefined} {...props}
    onClick={async () => { const ok = await copiar(texto); setEstado(ok); setTimeout(() => setEstado(null), 2500) }}>
    {estado === true ? 'Copiado' : estado === false ? 'No se pudo copiar' : children}</Button>
}

// Mensaje listo para enviar al estudiante con sus datos de acceso.
export function mensajeAcceso({ nombre, codigo, clave }) {
  return [`Hola${nombre ? ' ' + nombre.split(/\s+/)[0] : ''}: ya tienes acceso a la biblioteca de JHApuntes.`, '',
    `Entra en: ${location.origin}`, `Correo: ${codigo}`, `Contraseña: ${clave}`, '',
    'Guarda estos datos y no los compartas: la cuenta es personal.'].join('\n')
}

export function Credenciales({ titulo = 'Contraseña generada', credenciales, onClose }) {
  const [copiado, setCopiado] = useState(false)
  const texto = credenciales.map(c => `${c.codigo}\t${c.clave}`).join('\n')
  return <Modal size="sm" title={titulo} onClose={onClose} footer={<>
    <Button variant="secondary" onClick={async () => setCopiado(await copiar(texto))}>{copiado ? 'Copiado' : 'Copiar'}</Button>
    <Button onClick={onClose}>Listo</Button></>}>
    <InlineAlert type="warning">Guarda {credenciales.length > 1 ? 'estas contraseñas' : 'esta contraseña'} antes de cerrar: no se volverá a mostrar.</InlineAlert>
    <dl className="nx-credenciales">{credenciales.map(c => <div key={c.codigo}><dt className="nx-label">{c.codigo}</dt><dd className="nx-label" style={{ fontFamily: 'monospace' }}>{c.clave}</dd></div>)}</dl>
  </Modal>
}

// Función existente del backend: crear varias cuentas con código automático (estudiante001, estudiante002…).
export function CrearLote({ onClose, onCreadas }) {
  const [cantidad, setCantidad] = useState('1')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function crear(e) {
    e.preventDefault()
    const n = Number(cantidad)
    if (!Number.isInteger(n) || n < 1 || n > 500) return setError('Indica un número entre 1 y 500.')
    setOcupado(true)
    try { onCreadas(await crearCuentasEnLote(n)) } catch (err) { setError(mensaje(err)); setOcupado(false) }
  }
  return <Modal as="form" onSubmit={crear} size="sm" title="Crear cuentas en lote" onClose={ocupado ? undefined : onClose}
    footer={<><Button variant="text" onClick={onClose} disabled={ocupado}>Cancelar</Button><Button type="submit" loading={ocupado}>Crear cuentas</Button></>}>
    <p className="nx-body-sm nx-muted">Cada cuenta recibe un usuario automático (por ejemplo, estudiante003) y una contraseña al azar. Quedan pendientes de autorización hasta que las habilites.</p>
    <TextField label="Número de cuentas" type="number" min="1" max="500" value={cantidad} onChange={e => { setCantidad(e.target.value); setError('') }} error={error} autoFocus />
  </Modal>
}

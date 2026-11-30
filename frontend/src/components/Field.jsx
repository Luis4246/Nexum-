import { useEffect, useId, useState } from 'react'
import Icon from './Icon'

// C03 · Input: Type (default, icon, password) × State (default, focus, error, disabled).
// El error siempre se explica en texto, no solo con color.
export function Field({ label, error, help, icon, children, disabled, id, hideLabel = false }) {
  const generado = useId()
  const campo = id || generado
  const clases = ['nx-field', error && 'nx-field--error', disabled && 'nx-field--disabled'].filter(Boolean).join(' ')
  return <div className={clases}>
    {label && <label htmlFor={campo} className={hideLabel ? 'nx-sr-only' : 'nx-field__label'}>{label}</label>}
    <div className="nx-field__control">
      {icon && <Icon name={icon} size={20} />}
      {children(campo, error ? campo + '-ayuda' : help ? campo + '-ayuda' : undefined)}
    </div>
    {(error || help) && <div className="nx-field__help" id={campo + '-ayuda'}>
      {error && <Icon name="circle-alert" size={16} />}<span>{error || help}</span>
    </div>}
  </div>
}

export function TextField({ label, error, help, icon, hideLabel, disabled, ...props }) {
  return <Field label={label} error={error} help={help} icon={icon} hideLabel={hideLabel} disabled={disabled} id={props.id}>
    {(id, ayuda) => <input id={id} disabled={disabled} aria-invalid={!!error || undefined} aria-describedby={ayuda} {...props} />}
  </Field>
}

// Texto de varias líneas, con el mismo marco que los demás campos.
export function TextArea({ label, error, help, hideLabel, disabled, ...props }) {
  return <Field label={label} error={error} help={help} hideLabel={hideLabel} disabled={disabled} id={props.id}>
    {(id, ayuda) => <textarea id={id} disabled={disabled} aria-invalid={!!error || undefined} aria-describedby={ayuda} rows={3} {...props} />}
  </Field>
}

export function SearchField({ label = 'Buscar', ...props }) {
  return <TextField label={label} hideLabel icon="search" type="search" {...props} />
}

// Contraseña segura y fácil de dictar: tres bloques de 4 caracteres sin símbolos ambiguos (0/O, 1/l/I),
// con al menos una mayúscula, una minúscula y un número. Se genera con el azar criptográfico del navegador.
export function generarClave() {
  const grupos = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789']
  const todos = grupos.join('')
  const azar = n => crypto.getRandomValues(new Uint32Array(1))[0] % n
  for (;;) {
    const c = Array.from({ length: 12 }, () => todos[azar(todos.length)])
    if (grupos.every(g => c.some(x => g.includes(x)))) return [c.slice(0, 4), c.slice(4, 8), c.slice(8)].map(b => b.join('')).join('-')
  }
}

// «mostrar» fuerza a ver la contraseña (por ejemplo, después de generarla).
export function PasswordField({ label = 'Contraseña', error, help, disabled, mostrar, ...props }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => { if (mostrar) setVisible(true) }, [mostrar])
  return <Field label={label} error={error} help={help} disabled={disabled} id={props.id}>
    {(id, ayuda) => <>
      <input id={id} type={visible ? 'text' : 'password'} disabled={disabled} aria-invalid={!!error || undefined}
        aria-describedby={ayuda} {...props} />
      <button type="button" className="nx-field__toggle" onClick={() => setVisible(v => !v)} disabled={disabled}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        <Icon name={visible ? 'eye-off' : 'eye'} size={20} />
      </button>
    </>}
  </Field>
}

// Desplegable dibujado por la app (sin el aspecto nativo, que en Windows con tema oscuro agrega un marco propio).
export function SelectField({ label, error, help, icon, disabled, hideLabel, children, ...props }) {
  return <Field label={label} error={error} help={help} icon={icon} disabled={disabled} hideLabel={hideLabel} id={props.id}>
    {(id, ayuda) => <><select id={id} disabled={disabled} aria-describedby={ayuda} {...props}>{children}</select>
      <Icon name="chevron-down" size={16} className="nx-field__flecha" aria-hidden="true" /></>}
  </Field>
}

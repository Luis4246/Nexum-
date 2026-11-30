import { useState } from 'react'

// Mensaje cuando la sesión se cerró sola: venció o se inició sesión con la misma cuenta en otro equipo.
function avisoDeSalida() {
  try {
    const motivo = sessionStorage.getItem('nx-salida'); sessionStorage.removeItem('nx-salida')
    return motivo === 'expirada' ? { tipo: 'info', texto: 'Tu sesión se cerró. Vuelve a iniciar sesión. Si no la cerraste tú, puede que se haya iniciado sesión con tu cuenta en otro equipo.' } : null
  } catch { return null }
}
import { mensaje } from '../../api'
import { Button } from '../../components/Button'
import { Checkbox } from '../../components/Choice'
import { InlineAlert } from '../../components/Feedback'
import { PasswordField, TextField } from '../../components/Field'
import { navigate } from '../../router'
import { iniciarSesion } from '../../services/sesion'
import AuthLayout from './AuthLayout'

// G-02 · Iniciar sesión. Estados: por defecto, campos vacíos, ingresando, credenciales incorrectas y acceso
// suspendido, deshabilitado o vinculado a otro dispositivo. Una cuenta pendiente lleva a G-04.
export default function Login({ alEntrar }) {
  const [datos, setDatos] = useState({ usuario: '', clave: '', recordar: false })
  const [errores, setErrores] = useState({})
  const [aviso, setAviso] = useState(avisoDeSalida)
  const [enviando, setEnviando] = useState(false)
  // El gato del panel se tapa los ojos mientras se escribe la contraseña y suelta una risita cómplice si el ingreso falla.
  const [enClave, setEnClave] = useState(false)
  const [risa, setRisa] = useState(false)
  const reir = () => { setRisa(true); setTimeout(() => setRisa(false), 2000) }

  async function enviar(e) {
    e.preventDefault()
    const faltan = {}
    if (!datos.usuario.trim()) faltan.usuario = 'Ingresa tu correo electrónico.'
    if (!datos.clave) faltan.clave = 'Ingresa tu contraseña.'
    setErrores(faltan); setAviso(null)
    if (Object.keys(faltan).length) return
    setEnviando(true)
    try {
      const r = await iniciarSesion(datos.usuario.trim(), datos.clave, datos.recordar)
      if (r.denegado === 'pendiente') return navigate('/pendiente')
      if (r.denegado) return setAviso({ tipo: 'warning', texto: r.mensaje })
      alEntrar(r.sesion)
    } catch (error) {
      const estado = error.response?.status
      if (estado === 401) reir()  // solo con correo o contraseña incorrectos, no con cuentas suspendidas o fallas de red
      setAviso({ tipo: 'error', texto: estado === 401
        ? 'Correo o contraseña incorrectos. Revisa los datos que te entregó tu administrador.'
        : mensaje(error) })
    } finally { setEnviando(false) }
  }

  const cambiar = campo => e => setDatos(d => ({ ...d, [campo]: e.target.value }))
  return <AuthLayout gato={risa ? 'risa' : enClave ? 'tapado' : undefined}>
    <form className="nx-auth__form" onSubmit={enviar} noValidate>
      <div className="nx-auth__heading">
        <h1 className="nx-h1">Iniciar sesión</h1>
        <p className="nx-body-sm nx-muted">Ingresa con el correo y la contraseña que te entregó tu administrador.</p>
      </div>
      {aviso && <InlineAlert type={aviso.tipo}>{aviso.texto}</InlineAlert>}
      <TextField label="Correo electrónico" placeholder="nombre@correo.com" autoComplete="username" autoFocus
        value={datos.usuario} onChange={cambiar('usuario')} error={errores.usuario} />
      <PasswordField label="Contraseña" placeholder="Tu contraseña" autoComplete="current-password"
        value={datos.clave} onChange={cambiar('clave')} error={errores.clave} onFocus={() => setEnClave(true)} onBlur={() => setEnClave(false)} />
      <div className="nx-auth__row">
        <Checkbox label="Recordar sesión" checked={datos.recordar} onChange={v => setDatos(d => ({ ...d, recordar: v }))} />
        <Button variant="text" size="sm" onClick={() => navigate('/recuperar')}>¿Olvidaste tu contraseña?</Button>
      </div>
      <Button type="submit" block loading={enviando}>{enviando ? 'Ingresando…' : 'Iniciar sesión'}</Button>
      <div className="nx-auth__rule" />
      <p className="nx-caption nx-muted">¿No tienes cuenta? Solo el administrador puede crearla. Contáctalo para solicitar acceso.</p>
    </form>
  </AuthLayout>
}

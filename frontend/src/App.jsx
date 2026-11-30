import React, { useEffect, useState } from 'react'
import { sesion } from './api'
import { aplicarTema } from './utils/tema'
import { Spinner } from './components/Feedback'
import TopNav from './components/TopNav'
import { useToast } from './components/Toast'
import { match, navigate, useRoute } from './router'
import { cerrarSesion } from './services/sesion'
import Landing from './pages/general/Landing'
import Login from './pages/general/Login'
import { Pendiente, Recuperar } from './pages/general/Acceso'
import InicioAdmin from './pages/admin/Inicio'
import DocumentosAdmin from './pages/admin/Documentos'
import Clientes from './pages/admin/Clientes'
import DetalleCliente from './pages/admin/DetalleCliente'
import Configuracion from './pages/admin/Configuracion'
import CrearCuenta from './overlays/CrearCuenta'
import BibliotecaCliente from './pages/cliente/Biblioteca'
import MisResaltados from './pages/cliente/MisResaltados'
import Perfil from './pages/cliente/Perfil'
import Repaso from './pages/cliente/Repaso'
import ConfiguracionEstudiante from './pages/cliente/Configuracion'
import { leerResumen } from './services/cuentas'
import { leerRepaso } from './services/biblioteca'
import { sincronizarPreferencias } from './services/preferencias'

const Visor = React.lazy(() => import('./visor/Visor'))

// Rutas por rol. El backend valida cada petición; esto solo decide qué pantalla mostrar.
const ADMIN = [['/admin', InicioAdmin], ['/admin/documentos', DocumentosAdmin], ['/admin/estudiantes', Clientes],
  ['/admin/estudiantes/:id', DetalleCliente], ['/admin/configuracion', Configuracion]]
const CLIENTE = [['/biblioteca', BibliotecaCliente], ['/resaltados', MisResaltados], ['/repaso', Repaso], ['/perfil', Perfil], ['/configuracion', ConfiguracionEstudiante]]

export default function App() {
  const [usuario, setUsuario] = useState(sesion)
  const [crear, setCrear] = useState(false)
  const [version, setVersion] = useState(0)
  const [pendientes, setPendientes] = useState(0)
  const ruta = useRoute()
  const avisar = useToast()

  useEffect(() => {
    const salir = () => { setUsuario(null); navigate('/ingresar', { replace: true }) }
    const recargar = () => setUsuario(sesion())   // p. ej., el estudiante cambió su ícono en el perfil
    window.addEventListener('salir', salir)
    window.addEventListener('sesion', recargar)
    return () => { window.removeEventListener('salir', salir); window.removeEventListener('sesion', recargar) }
  }, [])

  // Al entrar o salir cambia el tema por defecto (los estudiantes, «según la hora»), así que se vuelve a aplicar.
  useEffect(() => { aplicarTema() }, [usuario])
  // Las preferencias viven en la cuenta: al entrar (o al abrir la app con la sesión guardada) se traen del servidor
  // para que el tema, los avisos ocultos y lo demás sean los mismos en cualquier dispositivo.
  const quien = usuario?.usuario
  useEffect(() => { if (quien) sincronizarPreferencias().catch(() => { /* se reintenta al volver a abrir la app */ }) }, [quien])

  const inicio = u => u.admin ? '/admin' : '/biblioteca'
  const publicas = ['/', '/ingresar', '/recuperar', '/pendiente']
  // Rutas propias de cada rol: un enlace pedido antes de iniciar sesión se respeta solo si es del rol que entra.
  const delRol = (u, ruta) => u.admin ? ruta.startsWith('/admin') : /^\/(biblioteca|perfil|configuracion|resaltados|repaso)(\/|\?|$)/.test(ruta)
  function alEntrar(u) {
    setUsuario(u)
    let destino = null
    try { destino = sessionStorage.getItem('nx-destino'); sessionStorage.removeItem('nx-destino') } catch { /* sin almacenamiento */ }
    navigate(destino && delRol(u, destino) ? destino : inicio(u), { replace: true })
  }

  // Redirecciones según la sesión y el rol.
  useEffect(() => {
    // La antigua sección «Clientes» ahora es «Estudiantes».
    if (ruta.path.startsWith('/admin/clientes')) return navigate(ruta.path.replace('/admin/clientes', '/admin/estudiantes'), { replace: true })
    if (!usuario && !publicas.includes(ruta.path)) {
      try { sessionStorage.setItem('nx-destino', location.hash.slice(1)) } catch { /* sin almacenamiento */ }
      navigate('/ingresar', { replace: true })
    }
    else if (usuario && (publicas.includes(ruta.path) || (usuario.admin !== ruta.path.startsWith('/admin') && !ruta.path.startsWith('/biblioteca/'))))
      navigate(inicio(usuario), { replace: true })
    else if (usuario?.admin && ruta.path.startsWith('/biblioteca/')) navigate('/admin', { replace: true })
  }, [usuario, ruta.path])

  // Contador de la barra: cuentas pendientes de autorización (admin) o tarjetas por repasar (estudiante).
  // Se actualiza al cambiar de pantalla; si falla, simplemente no se muestra.
  useEffect(() => {
    if (!usuario || /^\/(biblioteca|admin\/documentos)\/\d/.test(ruta.path)) return
    let activo = true
    const pedir = usuario.admin ? leerResumen().then(r => r.cuentas.pendiente) : leerRepaso().then(r => r.pendientes)
    pedir.then(n => { if (activo) setPendientes(n || 0) }).catch(() => { if (activo) setPendientes(0) })
    return () => { activo = false }
  }, [usuario, ruta.path, version])

  async function salir() {
    try { await cerrarSesion() } catch { /* la sesión local se cierra igual */ }
    avisar('Sesión cerrada', '', 'info')
  }

  if (!usuario) {
    if (ruta.path === '/ingresar') return <Login alEntrar={alEntrar} />
    if (ruta.path === '/recuperar') return <Recuperar />
    if (ruta.path === '/pendiente') return <Pendiente />
    return <Landing />
  }

  // Visor del estudiante y vista previa del administrador (el mismo visor en modo de solo lectura).
  const visor = !usuario.admin && match('/biblioteca/:id', ruta.path)
  const previa = usuario.admin && match('/admin/documentos/:id', ruta.path)
  if (visor || previa) return <React.Suspense fallback={<Spinner label="Abriendo documento…" />}>
    <Visor key={ruta.path} id={Number((visor || previa).id)} version={ruta.query.version ? Number(ruta.query.version) : null} usuario={usuario.usuario}
      paginaInicial={ruta.query.pagina ? Number(ruta.query.pagina) : null} modo={previa ? 'admin' : 'estudiante'} />
  </React.Suspense>

  const rutas = usuario.admin ? ADMIN : CLIENTE
  let Pagina = null, params = {}
  for (const [patron, componente] of rutas) {
    const m = match(patron, ruta.path)
    if (m) { Pagina = componente; params = m; break }
  }
  return <>
    <TopNav rol={usuario.admin ? 'admin' : 'cliente'} nombre={usuario.admin ? 'Administrador' : usuario.usuario} icono={usuario.icono} actual={ruta.path}
      onSalir={salir} onCrearCuenta={() => setCrear(true)} pendientes={pendientes} />
    {Pagina ? <Pagina key={ruta.path + JSON.stringify(ruta.query) + version} {...params} query={ruta.query} usuario={usuario} /> : <Spinner />}
    {crear && <CrearCuenta onClose={() => setCrear(false)} onCreada={c => { setCrear(false); setVersion(v => v + 1); navigate('/admin/estudiantes/' + c.id) }} />}
  </>
}

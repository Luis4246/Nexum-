import Icon from './Icon'
import Logo from './Logo'
import { Button } from './Button'
import { Menu } from './Menu'
import { Avatar } from './Library'
import { navigate } from '../router'
import { TEMAS, useTema } from '../utils/tema'

// C06 · Top nav, distinta por rol. Sin barra lateral.
// El contador (cuentas pendientes o tarjetas por repasar) se muestra junto al enlace que corresponde.
const ENLACES = {
  admin: [['Inicio', '/admin'], ['Documentos', '/admin/documentos'], ['Estudiantes', '/admin/estudiantes', 'pendientes de autorización']],
  cliente: [['Mis documentos', '/biblioteca'], ['Mis resaltados', '/resaltados'], ['Repaso', '/repaso', 'tarjetas por repasar']],
}

export default function TopNav({ rol, nombre, actual, onSalir, onCrearCuenta, pendientes = 0 }) {
  const [tema, elegirTema] = useTema()
  const activo = ruta => ruta === actual || (ruta !== '/admin' && actual.startsWith(ruta + '/'))
  const temas = TEMAS.map(([valor, texto, icono]) => ({ label: valor === 'sistema' ? 'Tema del sistema' : 'Tema ' + texto.toLowerCase(), icon: icono, checked: tema === valor, onSelect: () => elegirTema(valor) }))
  const cuenta = rol === 'admin'
    ? [{ label: 'Configuración', icon: 'settings', onSelect: () => navigate('/admin/configuracion') }, 'divider', ...temas, 'divider', { label: 'Cerrar sesión', icon: 'log-out', onSelect: onSalir }]
    : [{ label: 'Perfil', icon: 'user', onSelect: () => navigate('/perfil') }, 'divider', ...temas, 'divider', { label: 'Cerrar sesión', icon: 'log-out', onSelect: onSalir }]
  return <header className="nx-topnav">
    <div className="nx-topnav__left">
      <a className="nx-topnav__logo" href={rol === 'admin' ? '#/admin' : '#/biblioteca'} aria-label="JHApuntes, ir al inicio"><Logo ancho={150} /></a>
      <nav className="nx-topnav__links" aria-label="Navegación principal">
        {ENLACES[rol].map(([texto, ruta, cuenta]) => <a key={ruta} href={'#' + ruta} className="nx-navlink" aria-current={activo(ruta) ? 'page' : undefined}>{texto}
          {cuenta && pendientes > 0 && <span className="nx-navlink__cuenta" aria-label={`${pendientes} ${cuenta}`}>{pendientes > 99 ? '99+' : pendientes}</span>}</a>)}
      </nav>
    </div>
    <div className="nx-topnav__right">
      {rol === 'admin' && <Button size="sm" icon="user-plus" onClick={onCrearCuenta} aria-label="Crear cuenta"><span className="nx-topnav__crear">Crear cuenta</span></Button>}
      <Menu label="Cuenta" items={cuenta} trigger={props => <button type="button" className="nx-account" {...props}>
        <Avatar nombre={nombre} /><span className="nx-account__name">{nombre}</span><Icon name="chevron-right" size={16} />
      </button>} />
    </div>
  </header>
}

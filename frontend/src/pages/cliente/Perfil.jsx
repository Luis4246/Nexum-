import { useState } from 'react'
import { actualizarSesion, mensaje } from '../../api'
import { Button } from '../../components/Button'
import GatoAvatar, { ACCESORIOS, PELAJES, leerIcono } from '../../components/GatoAvatar'
import { Avatar } from '../../components/Library'
import { useToast } from '../../components/Toast'
import { StatusTag } from '../../components/Feedback'
import Icon from '../../components/Icon'
import { cerrarSesion } from '../../services/sesion'
import useDatos from '../../hooks/useDatos'
import { guardarIcono, miBiblioteca, miProgreso } from '../../services/biblioteca'
import { TEMAS, useTema } from '../../utils/tema'

// Tarjeta «Tu ícono»: el estudiante elige el pelaje y el accesorio del gato que lo representa. Se guarda en su
// cuenta (lo ve en cualquier equipo y el administrador lo ve en Estudiantes); sin ícono se usan sus iniciales.
function TuIcono({ usuario }) {
  const avisar = useToast()
  const [icono, setIcono] = useState(usuario.icono || '')
  const actual = leerIcono(icono)
  async function elegir(pelaje, accesorio) {
    const nuevo = pelaje ? `${pelaje}:${accesorio}` : ''
    const anterior = icono
    setIcono(nuevo)
    try { await guardarIcono(nuevo); actualizarSesion({ icono: nuevo }); avisar(nuevo ? 'Ícono actualizado' : 'Volviste a tus iniciales') }
    catch (e) { setIcono(anterior); avisar('No se pudo guardar el ícono', mensaje(e), 'error') }
  }
  const accesorio = actual?.accesorio || 'lentes', pelaje = actual?.pelaje || 'naranja'
  return <section className="nx-card nx-tu-icono">
    <div className="nx-tu-icono__cabecera">
      {actual ? <GatoAvatar {...actual} size={88} /> : <Avatar nombre={usuario.usuario} size={88} />}
      <div className="nx-section-title"><h2 className="nx-h3">Tu ícono</h2>
        <p className="nx-body-sm nx-muted">Elige el gato que te acompaña mientras estudias: su pelaje y su accesorio.</p></div>
    </div>
    <fieldset className="nx-tu-icono__grupo"><legend className="nx-field__label">Pelaje</legend>
      <div className="nx-tu-icono__opciones">{PELAJES.map(([clave, nombre]) => <label key={clave} className="nx-tu-icono__opcion">
        <input type="radio" name="pelaje" value={clave} checked={actual?.pelaje === clave} onChange={() => elegir(clave, accesorio)} />
        <GatoAvatar pelaje={clave} accesorio={accesorio} size={52} /><span className="nx-caption">{nombre}</span></label>)}</div>
    </fieldset>
    <fieldset className="nx-tu-icono__grupo"><legend className="nx-field__label">Accesorio</legend>
      <div className="nx-tu-icono__opciones">{ACCESORIOS.map(([clave, nombre]) => <label key={clave} className="nx-tu-icono__opcion">
        <input type="radio" name="accesorio" value={clave} checked={actual?.accesorio === clave} onChange={() => elegir(pelaje, clave)} />
        <GatoAvatar pelaje={pelaje} accesorio={clave} size={52} /><span className="nx-caption">{nombre}</span></label>)}</div>
    </fieldset>
    {actual && <Button variant="text" size="sm" style={{ alignSelf: 'flex-start' }} onClick={() => elegir(null)}>Usar mis iniciales</Button>}
  </section>
}

// C-13 · Perfil, adaptado a los requisitos: el cliente solo consulta sus datos de acceso.
// No puede editar su perfil ni cambiar su contraseña; eso lo gestiona el administrador.
export default function Perfil({ usuario }) {
  const [tema, elegirTema] = useTema()
  const { datos: estudio } = useDatos(async () => {
    const [docs, progreso] = await Promise.all([miBiblioteca(), miProgreso()])
    if ((progreso.icono || '') !== (usuario.icono || '')) actualizarSesion({ icono: progreso.icono || '' })
    return [['Racha', progreso.racha === 1 ? '1 día' : `${progreso.racha} días`], ['Días estudiados', progreso.dias_total],
      ['Documentos leídos', progreso.terminados], ['Documentos abiertos', docs.filter(d => d.abierto_en).length],
      ['Anotaciones', docs.reduce((n, d) => n + (d.anotaciones || 0), 0)]]
  })
  return <main className="nx-page" style={{ maxWidth: 640 + 240 }}>
    <div className="nx-page__title"><h1 className="nx-h1">Perfil</h1><p className="nx-body nx-muted">Tus datos de acceso a JHApuntes.</p></div>
    <TuIcono usuario={usuario} />
    <section className="nx-card">
      <h2 className="nx-h3">Datos de la cuenta</h2>
      <div className="nx-kv"><span className="nx-caption nx-muted">Correo o usuario de acceso</span><span className="nx-body">{usuario.usuario}</span></div>
      <div className="nx-kv" style={{ gap: 6 }}><span className="nx-caption nx-muted">Estado de la cuenta</span><StatusTag estado="habilitada" /></div>
      <p className="nx-hero__note nx-caption nx-muted"><Icon name="info" size={16} />Para cambiar tus datos o tu contraseña, pídeselo al administrador de tu cuenta.</p>
    </section>
    {estudio && <section className="nx-card">
      <h2 className="nx-h3">Tu estudio</h2>
      <dl className="nx-stats nx-stats--tarjeta">{estudio.map(([texto, valor]) => <div key={texto}><dt className="nx-caption nx-muted">{texto}</dt><dd className="nx-h3">{valor}</dd></div>)}</dl>
    </section>}
    <section className="nx-card">
      <h2 className="nx-h3">Apariencia</h2>
      <p className="nx-body-sm nx-muted">Elige cómo se ve JHApuntes en este navegador. «Según la hora» usa la hora de Perú: claro de 06:00 a 19:59 y oscuro de 20:00 a 05:59.</p>
      <div className="nx-option-group" role="radiogroup" aria-label="Tema">
        {TEMAS.map(([valor, texto, icono]) => <label key={valor} className={'nx-option-card' + (tema === valor ? ' nx-option-card--checked' : '')}>
          <input type="radio" name="tema" value={valor} checked={tema === valor} onChange={() => elegirTema(valor)} />
          <span className="nx-option-card__dot" aria-hidden="true" />
          <span className="nx-label-strong nx-option-card__text"><Icon name={icono} size={16} />{texto}</span>
        </label>)}
      </div>
    </section>
    <section className="nx-card">
      <h2 className="nx-h3">Sesión</h2>
      <p className="nx-body-sm nx-muted">Cierra la sesión si usas un equipo compartido.</p>
      <Button variant="secondary" icon="log-out" style={{ alignSelf: 'flex-start' }} onClick={() => cerrarSesion()}>Cerrar sesión</Button>
    </section>
  </main>
}

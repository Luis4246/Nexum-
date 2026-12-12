import { useState } from 'react'
import { mensaje } from '../../api'
import Bienvenida from '../../components/Bienvenida'
import ElegirEquipo from '../../components/ElegirEquipo'
import { Button } from '../../components/Button'
import Icon from '../../components/Icon'
import { useToast } from '../../components/Toast'
import useDatos from '../../hooks/useDatos'
import { avisosActivos } from '../../services/biblioteca'
import { NUEVAS_POR_DIA, guardarPreferencias } from '../../services/preferencias'
import { cerrarSesion } from '../../services/sesion'
import { plural } from '../../utils/formato'
import { PERFILES, equipoGuardado } from '../../utils/equipo'
import { TEMAS, useTema } from '../../utils/tema'

// Sección «Tu equipo»: con qué equipo estudia en este navegador. A diferencia del resto de la Configuración, se guarda
// en el equipo y no en la cuenta (la misma persona puede usar la laptop en casa y la tablet en clase).
function TuEquipo() {
  const [clave, setClave] = useState(equipoGuardado)
  const [abierto, setAbierto] = useState(false)
  const perfil = PERFILES[clave]
  return <section className="nx-card">
    <div className="nx-section-title"><h2 className="nx-h3">Tu equipo</h2>
      <p className="nx-body-sm nx-muted">Deja el visor listo para el equipo desde el que estudias ahora. Se guarda solo en este equipo.</p></div>
    <div className="nx-tu-equipo">
      <span className="nx-feature__icon"><Icon name={perfil?.icono || 'monitor'} size={24} /></span>
      <span className="nx-body">{perfil ? perfil.nombre : 'Sin elegir en este equipo'}</span>
      <Button variant="secondary" size="sm" onClick={() => setAbierto(true)}>{perfil ? 'Cambiar' : 'Elegir'}</Button>
    </div>
    {abierto && <ElegirEquipo onClose={nuevo => { setAbierto(false); if (nuevo) setClave(nuevo) }} />}
  </section>
}

// Configuración del estudiante. Todo se guarda en su cuenta (PATCH /preferencias/), así que lo acompaña en
// cualquier dispositivo; el servidor revisa cada valor.
export default function Configuracion({ usuario }) {
  const avisar = useToast()
  const [tema] = useTema()
  const [guia, setGuia] = useState(false)
  const prefs = usuario.preferencias || {}
  const { datos: activos } = useDatos(() => avisosActivos().catch(() => []))
  const ocultos = (activos || []).filter(a => (prefs.avisos_ocultos || []).includes(a.id)).length
  const nuevas = NUEVAS_POR_DIA.includes(prefs.repaso_nuevas) ? prefs.repaso_nuevas : 15

  async function guardar(cambios, listo) {
    try { await guardarPreferencias(cambios); if (listo) avisar(listo) }
    catch (e) { avisar('No se pudo guardar el cambio', mensaje(e), 'error') }
  }

  return <main className="nx-page" style={{ maxWidth: 640 + 240 }}>
    <div className="nx-page__title"><h1 className="nx-h1">Configuración</h1></div>

    <section className="nx-card">
      <h2 className="nx-h3">Apariencia</h2>
      <fieldset className="nx-option-group nx-temas">
        <legend className="nx-sr-only">Tema</legend>
        {TEMAS.map(([v, texto, icono]) => <label key={v} className={'nx-option-card' + (tema === v ? ' nx-option-card--checked' : '')}>
          <input type="radio" name="tema" value={v} checked={tema === v} onChange={() => guardar({ tema: v })} />
          <span className="nx-option-card__dot" aria-hidden="true" />
          <span className="nx-label-strong nx-option-card__text"><Icon name={icono} size={16} />{v === 'sistema' ? 'Como el sistema' : texto}</span>
        </label>)}
      </fieldset>
    </section>

    <TuEquipo />

    <section className="nx-card">
      <h2 className="nx-h3">Mascota</h2>
      <label className="nx-toggle nx-ajuste-fila">
        <span className="nx-ajuste-fila__texto"><span className="nx-label-strong">Animaciones del gato</span>
          <span className="nx-caption nx-muted">Si las apagas, el gato queda quieto en el saludo.</span></span>
        <input type="checkbox" role="switch" checked={prefs.animaciones !== false} onChange={e => guardar({ animaciones: e.target.checked })} />
        <span className="nx-toggle__track" aria-hidden="true" />
      </label>
    </section>

    <section className="nx-card">
      <div className="nx-section-title"><h2 className="nx-h3">Repaso diario</h2>
        <p className="nx-body-sm nx-muted">Las tarjetas que ya te toca repasar se muestran igual.</p></div>
      <fieldset className="nx-segmento nx-segmento--fila">
        <legend className="nx-label-strong">Tarjetas nuevas por día</legend>
        <div className="nx-segmento__opciones">
          {NUEVAS_POR_DIA.map(n => <label key={n} className="nx-segmento__opcion">
            <input type="radio" name="repaso-nuevas" value={n} checked={nuevas === n} onChange={() => guardar({ repaso_nuevas: n })} />{n}
          </label>)}
        </div>
      </fieldset>
    </section>

    <section className="nx-card">
      <div className="nx-section-title"><h2 className="nx-h3">Avisos</h2>
        <p className="nx-body-sm nx-muted">{activos === null ? 'Revisando tus avisos…' : ocultos
          ? `Ocultaste ${plural(ocultos, 'aviso', 'avisos')} del administrador.` : 'No tienes avisos ocultos.'}</p></div>
      {ocultos > 0 && <Button variant="secondary" icon="eye" style={{ alignSelf: 'flex-start' }}
        onClick={() => guardar({ avisos_ocultos: [] }, 'Los avisos volverán a aparecer en tu biblioteca')}>Volver a mostrar los avisos</Button>}
    </section>

    <section className="nx-card">
      <h2 className="nx-h3">Ayuda</h2>
      <Button variant="secondary" icon="book-open" style={{ alignSelf: 'flex-start' }} onClick={() => setGuia(true)}>Ver la guía de bienvenida</Button>
    </section>

    <section className="nx-card">
      <h2 className="nx-h3">Sesión</h2>
      <Button variant="secondary" icon="log-out" style={{ alignSelf: 'flex-start' }} onClick={() => cerrarSesion()}>Cerrar sesión</Button>
    </section>
    {guia && <Bienvenida onClose={() => setGuia(false)} />}
  </main>
}

import { useMemo, useState } from 'react'
import { Button } from '../../components/Button'
import { EmptyState, InlineAlert, Spinner } from '../../components/Feedback'
import { SearchField } from '../../components/Field'
import Icon from '../../components/Icon'
import Bienvenida, { bienvenidaVista } from '../../components/Bienvenida'
import ElegirEquipo from '../../components/ElegirEquipo'
import { preguntarEquipo } from '../../utils/equipo'
import Saludo from '../../components/Saludo'
import { DocumentCard, FolderTabs } from '../../components/Library'
import useDatos from '../../hooks/useDatos'
import { navigate } from '../../router'
import { avisosActivos, miBiblioteca, miProgreso } from '../../services/biblioteca'
import { guardarPreferencias } from '../../services/preferencias'
import { useToast } from '../../components/Toast'
import { mensaje } from '../../api'
import { fecha, plural, relativo } from '../../utils/formato'

// Avance de lectura de un documento (0 a 1), o null si nunca se abrió.
const avance = d => d.terminado_en ? 1 : d.abierto_en ? Math.max(d.ultima_pagina || 1, 1) / d.paginas : null

// C-11 · Biblioteca del estudiante. Solo trae los documentos asignados a su cuenta (lo valida el backend).
// Las carpetas usan las mismas pestañas de A-10 y muestran solo las que tienen documentos del estudiante.
// Agrega, sin mover lo del diseño: avisos del administrador, racha de estudio, «Continuar leyendo» y el
// avance de cada documento en su tarjeta. Abre con el saludo según la hora de Perú y el gato lector.
export default function Biblioteca({ usuario }) {
  const avisar = useToast()
  const { datos, error } = useDatos(async () => {
    // La racha y los avisos son complementarios: si fallan, la biblioteca se muestra igual.
    const [documentos, progreso, avisos] = await Promise.all([miBiblioteca(), miProgreso().catch(() => null), avisosActivos().catch(() => [])])
    return { documentos, progreso, avisos }
  })
  const [carpeta, setCarpeta] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [bienvenida, setBienvenida] = useState(() => !sessionStorage.getItem('nx-bienvenida'))
  const [pasos, setPasos] = useState(() => !bienvenidaVista())
  const [equipo, setEquipo] = useState(preguntarEquipo)
  const docs = datos?.documentos
  const carpetas = useMemo(() => {
    const mapa = new Map()
    for (const d of docs || []) if (d.carpeta) mapa.set(d.carpeta.id, { ...d.carpeta, cantidad: (mapa.get(d.carpeta.id)?.cantidad || 0) + 1 })
    return [...mapa.values()].sort((a, b) => a.id - b.id)
  }, [docs])
  if (!datos) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />
  const visibles = docs.filter(d => (carpeta === null || d.carpeta?.id === carpeta) && d.titulo.toLowerCase().includes(busqueda.toLowerCase()))
    .sort((a, b) => (b.asignado_en || '').localeCompare(a.asignado_en || ''))
  const continuar = docs.filter(d => d.abierto_en && !d.terminado_en).sort((a, b) => b.abierto_en.localeCompare(a.abierto_en)).slice(0, 4)
  // Los avisos que el estudiante oculta se guardan en su cuenta: tampoco los ve en otros dispositivos.
  const cerrados = usuario.preferencias?.avisos_ocultos || []
  const avisos = datos.avisos.filter(a => !cerrados.includes(a.id))
  const racha = datos.progreso?.racha || 0
  const cerrarBienvenida = () => { sessionStorage.setItem('nx-bienvenida', '1'); setBienvenida(false) }
  const cerrarAviso = id => guardarPreferencias({ avisos_ocultos: [...cerrados.filter(n => n !== id), id].slice(-50) })
    .catch(e => avisar('No se pudo ocultar el aviso', mensaje(e), 'error'))

  const abrir = (d, pagina) => navigate('/biblioteca/' + d.id + (pagina > 1 ? '?pagina=' + pagina : ''))
  const tarjeta = (d, enCurso) => <DocumentCard key={d.id} nombre={d.titulo} miniatura={d.miniatura} progreso={avance(d)}
    etiqueta={d.terminado_en && <span className="nx-tag nx-tag--habilitada">Leído</span>}
    meta={enCurso ? `Página ${d.ultima_pagina || 1} de ${d.paginas} · ${relativo(d.abierto_en)}`
      : [d.asignado_en && 'Asignado el ' + fecha(d.asignado_en), plural(d.paginas, 'página', 'páginas')].filter(Boolean).join(' · ')}
    onOpen={() => abrir(d, enCurso ? d.ultima_pagina : 1)} />

  return <main className="nx-page">
    <Saludo>
      {continuar[0] ? <div className="nx-saludo__lectura">
        <span className="nx-saludo__lectura-icono" aria-hidden="true"><Icon name="file-text" size={20} /></span>
        <div className="nx-saludo__lectura-texto">
          <p className="nx-saludo__lectura-rotulo">Donde quedaste</p>
          <p className="nx-saludo__lectura-titulo" title={continuar[0].titulo}>{continuar[0].titulo}</p>
          <div className="nx-saludo__lectura-avance">
            <span className="nx-saludo__barra" aria-hidden="true"><span style={{ width: `${Math.round(avance(continuar[0]) * 100)}%` }} /></span>
            <span>Página {continuar[0].ultima_pagina || 1} de {continuar[0].paginas}</span>
          </div>
        </div>
      </div>
        : <p className="nx-body nx-muted">{docs.length ? `Tienes ${plural(docs.length, 'documento disponible', 'documentos disponibles')} para revisar y anotar.` : 'Todavía no tienes documentos asignados.'}</p>}
      {racha > 0 && <p className="nx-streak">
        <span className="nx-streak__chip"><Icon name="flame" size={15} />{racha > 1 ? `${racha} días seguidos estudiando` : datos.progreso.hoy ? 'Estudiaste hoy' : 'Estudiaste ayer'}</span>
        {!datos.progreso.hoy && <span className="nx-muted">Estudia hoy para no cortar la racha</span>}</p>}
    </Saludo>
    {bienvenida && <div className="nx-auth__row nx-alert nx-alert--success" role="status">
      <span className="nx-body-sm">Tu cuenta está activa. Ya puedes abrir, revisar y anotar los documentos que te asignó tu administrador.</span>
      <Button variant="text" size="sm" onClick={cerrarBienvenida}>Entendido</Button></div>}
    {avisos.map(a => <InlineAlert key={a.id} type={a.tipo === 'importante' ? 'warning' : 'info'} icon={a.tipo === 'importante' ? 'triangle-alert' : 'info'}
      action={<Button variant="text" size="sm" onClick={() => cerrarAviso(a.id)}>Entendido</Button>}>{a.texto}</InlineAlert>)}
    {continuar.length > 0 && !busqueda && carpeta === null && <section className="nx-stack">
      <h2 className="nx-h3">Continuar leyendo</h2>
      <div className="nx-grid-cards">{continuar.map(d => tarjeta(d, true))}</div>
    </section>}
    <div className="nx-auth__row nx-biblioteca__cabecera"><h2 className="nx-h2">Mis documentos</h2>
      {docs.length > 0 && <div className="nx-biblioteca__buscar"><SearchField label="Buscar por nombre" placeholder="Buscar por nombre" value={busqueda} onChange={e => setBusqueda(e.target.value)} /></div>}</div>
    {carpetas.length > 0 && <FolderTabs carpetas={carpetas} actual={carpeta} onChange={setCarpeta} total={docs.length} />}
    {visibles.length ? <>
      <p className="nx-caption nx-muted">{plural(visibles.length, 'documento', 'documentos')} · ordenados por fecha de asignación</p>
      <div className="nx-grid-cards">{visibles.map(d => tarjeta(d, false))}</div></>
      : <div className="nx-card">{busqueda ? <EmptyState icon="search" title={`No encontramos «${busqueda}»`}
        action={<Button variant="secondary" onClick={() => setBusqueda('')}>Limpiar búsqueda</Button>}>Revisa la ortografía o prueba con otra palabra del nombre del documento.</EmptyState>
        : <EmptyState title="Sin documentos asignados">Cuando tu administrador te asigne documentos, aparecerán aquí.</EmptyState>}</div>}
    {pasos && <Bienvenida onClose={() => setPasos(false)} />}
    {/* Después de la bienvenida (la primera vez), nunca las dos ventanas a la vez. */}
    {!pasos && equipo && <ElegirEquipo onClose={() => setEquipo(false)} />}
  </main>
}

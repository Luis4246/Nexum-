import { Button } from '../components/Button'
import { InlineAlert, Spinner } from '../components/Feedback'
import { Modal } from '../components/Overlay'
import useDatos from '../hooks/useDatos'
import { navigate } from '../router'
import { mapaDocumento } from '../services/documentos'
import { plural } from '../utils/formato'

// «Qué resaltan»: dónde anotan los estudiantes en la versión vigente, las frases más resaltadas y cuánto avanzaron.
// Solo cifras agregadas: no muestra quién anotó qué.
export default function MapaDocumento({ documento, onClose }) {
  const { datos, error } = useDatos(() => mapaDocumento(documento.id), [documento.id])
  const ver = pagina => { onClose(); navigate(`/admin/documentos/${documento.id}${pagina > 1 ? '?pagina=' + pagina : ''}`) }
  const maximo = Math.max(1, ...(datos?.paginas || []).map(p => p.anotaciones))
  const lectura = datos?.lectura
  return <Modal size="lg" title={'Qué resaltan · ' + documento.titulo} onClose={onClose}
    footerInfo={datos && `Versión ${datos.documento.version} · ${plural(datos.total_anotaciones, 'anotación', 'anotaciones')} en total`}
    footer={<><Button variant="text" onClick={onClose}>Cerrar</Button><Button icon="eye" onClick={() => ver(1)}>Abrir vista previa</Button></>}>
    {!datos ? error ? <InlineAlert type="error">{error}</InlineAlert> : <Spinner /> : <>
      <dl className="nx-stats nx-stats--tarjeta">{[['Asignado a', plural(lectura.asignados, 'estudiante', 'estudiantes')],
        ['Lo abrieron', lectura.abrieron], ['Lo terminaron', lectura.terminaron], ['Avance promedio', Math.round(lectura.avance_promedio * 100) + ' %']]
        .map(([texto, valor]) => <div key={texto}><dt className="nx-caption nx-muted">{texto}</dt><dd className="nx-h3">{valor}</dd></div>)}</dl>
      <section className="nx-stack" style={{ gap: 8 }}>
        <h3 className="nx-label-strong">Anotaciones por página</h3>
        {datos.total_anotaciones ? <ol className="nx-mapa">{datos.paginas.map(p => <li key={p.pagina}>
          <button type="button" className="nx-mapa__fila" onClick={() => ver(p.pagina)} aria-label={`Página ${p.pagina}: ${plural(p.anotaciones, 'anotación', 'anotaciones')} de ${plural(p.estudiantes, 'estudiante', 'estudiantes')}${p.marcadores ? ', ' + plural(p.marcadores, 'marcador', 'marcadores') : ''}. Abrir en la vista previa`}>
            <span className="nx-caption nx-muted nx-mapa__pagina">Pág. {p.pagina}</span>
            <span className="nx-mapa__barra"><i style={{ width: (p.anotaciones / maximo * 100) + '%' }} /></span>
            <span className="nx-caption nx-mapa__cifra">{p.anotaciones ? `${p.anotaciones} · ${plural(p.estudiantes, 'estudiante', 'estudiantes')}` : '—'}{p.marcadores ? ` · ${plural(p.marcadores, 'marcador', 'marcadores')}` : ''}</span>
          </button></li>)}</ol>
          : <p className="nx-body-sm nx-muted">Todavía nadie anotó esta versión. Cuando los estudiantes resalten o marquen páginas, aquí verás dónde se concentran.</p>}
      </section>
      {datos.frases.length > 0 && <section className="nx-stack" style={{ gap: 8 }}>
        <h3 className="nx-label-strong">Frases más resaltadas</h3>
        <ol className="nx-frases">{datos.frases.map(f => <li key={f.texto}><span className="nx-body-sm">«{f.texto}»</span>
          <span className="nx-caption nx-muted">{plural(f.estudiantes, 'estudiante', 'estudiantes')}</span></li>)}</ol>
      </section>}
    </>}
  </Modal>
}

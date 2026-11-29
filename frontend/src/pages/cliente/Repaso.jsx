import { useEffect, useState } from 'react'
import { mensaje } from '../../api'
import { Button } from '../../components/Button'
import { EmptyState, InlineAlert, Spinner } from '../../components/Feedback'
import Icon from '../../components/Icon'
import useDatos from '../../hooks/useDatos'
import { navigate } from '../../router'
import { calificarTarjeta, leerRepaso } from '../../services/biblioteca'
import { fecha, plural } from '../../utils/formato'

// Calificación que recibe el servidor: 0 «Otra vez», 1 «Difícil», 2 «Bien», 3 «Fácil» (teclas 1 a 4).
const CALIFICACIONES = [['otra', 'Otra vez', 'La vuelves a ver hoy'], ['dificil', 'Difícil', 'Vuelve pronto'],
  ['bien', 'Bien', 'Vuelve en unos días'], ['facil', 'Fácil', 'Vuelve más adelante']]
const COMUNES = new Set(['porque', 'sobre', 'entre', 'desde', 'hasta', 'donde', 'cuando', 'también', 'durante', 'según', 'están',
  'estos', 'estas', 'aquel', 'cuales', 'todos', 'todas', 'puede', 'pueden', 'siendo', 'tiene', 'tienen', 'hacia', 'otros', 'otras',
  'mismo', 'misma', 'cuyo', 'mediante', 'aunque', 'además', 'siempre', 'parte', 'forma', 'manera', 'través', 'dentro'])

// Elige lo que se oculta en la tarjeta: la cifra más larga o, si no hay, la palabra más larga que no sea de relleno.
export function ocultarClave(texto) {
  const candidatos = [...texto.matchAll(/\d[\d.,]*(?:\s?%)?/g)].filter(m => m[0].replace(/\D/g, '').length >= 1)
  let elegido = candidatos.sort((a, b) => b[0].length - a[0].length)[0]
  if (!elegido) elegido = [...texto.matchAll(/\p{L}{5,}/gu)].filter(m => !COMUNES.has(m[0].toLowerCase()))
    .sort((a, b) => b[0].length - a[0].length)[0]
  if (!elegido) return null
  const fin = elegido.index + elegido[0].length
  return { antes: texto.slice(0, elegido.index), clave: elegido[0], despues: texto.slice(fin) }
}

// Repaso espaciado: tarjetas creadas a partir de los resaltados y subrayados de 15 caracteres o más.
export default function Repaso() {
  const { datos, error, recargar } = useDatos(leerRepaso)
  const [cola, setCola] = useState(null)
  const [revelada, setRevelada] = useState(false)
  const [hechas, setHechas] = useState(0)          // tarjetas terminadas (las «Otra vez» vuelven a la cola)
  const [ocupado, setOcupado] = useState(false)
  const [falla, setFalla] = useState('')
  useEffect(() => { if (datos && cola === null) setCola(datos.tarjetas) }, [datos])
  const tarjeta = cola?.[0]

  async function calificar(valor) {
    if (!tarjeta || ocupado) return
    setOcupado(true); setFalla('')
    try {
      await calificarTarjeta(tarjeta.id, valor)
      if (valor !== 0) setHechas(n => n + 1)
      // «Otra vez» la deja al final de la sesión de hoy.
      setCola(c => valor === 0 ? [...c.slice(1), c[0]] : c.slice(1))
      setRevelada(false)
      if (cola.length === 1 && valor !== 0) recargar()   // al terminar se pide la fecha del próximo repaso
    } catch (e) { setFalla(mensaje(e)) }
    setOcupado(false)
  }

  useEffect(() => {
    const tecla = e => {
      if (!tarjeta || e.target.closest('input, textarea, select, [role="dialog"]') || e.ctrlKey || e.metaKey || e.altKey) return
      if (!revelada && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setRevelada(true) }
      else if (revelada && ['1', '2', '3', '4'].includes(e.key)) calificar(Number(e.key) - 1)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  if (!datos || cola === null) return error ? <div className="nx-page"><InlineAlert type="error">{error}</InlineAlert></div> : <Spinner />
  const total = datos.tarjetas.length
  const encabezado = <div className="nx-page__top"><div className="nx-page__title"><h1 className="nx-h1">Repaso</h1>
    <p className="nx-body nx-muted">Recuerda la palabra o cifra que falta y califica qué tan fácil fue. Lo difícil vuelve antes.</p></div></div>

  if (!tarjeta) return <main className="nx-page">{encabezado}<div className="nx-card">
    {hechas > 0 ? <EmptyState icon="circle-check" title="¡Repaso de hoy terminado!" action={<Button onClick={() => navigate('/biblioteca')}>Volver a mis documentos</Button>}>
      Repasaste {plural(hechas, 'tarjeta', 'tarjetas')}.{datos.proxima ? ` Tu próximo repaso es el ${fecha(datos.proxima)}.` : ''}</EmptyState>
      : datos.total ? <EmptyState icon="circle-check" title="Estás al día" action={<Button variant="secondary" onClick={() => navigate('/resaltados')}>Ver mis resaltados</Button>}>
        No tienes tarjetas pendientes{datos.proxima ? `; el próximo repaso es el ${fecha(datos.proxima)}` : ''}. Cada frase nueva que resaltes se suma al repaso.</EmptyState>
      : <EmptyState icon="highlighter" title="Aún no tienes tarjetas" action={<Button onClick={() => navigate('/biblioteca')}>Ir a mis documentos</Button>}>
        Resalta o subraya frases de al menos 15 caracteres en tus documentos y aparecerán aquí como tarjetas de repaso.</EmptyState>}
  </div></main>

  const partes = ocultarClave(tarjeta.texto)
  return <main className="nx-page nx-repaso">
    {encabezado}
    <div className="nx-repaso__avance">
      <span className="nx-caption nx-muted">Tarjeta {hechas + 1} de {total}{tarjeta.nueva ? ' · nueva' : ''}</span>
      <span className="nx-repaso__barra" role="progressbar" aria-label="Avance del repaso" aria-valuemin={0} aria-valuemax={total} aria-valuenow={hechas}>
        <i style={{ width: (hechas / total * 100) + '%' }} /></span>
    </div>
    <section className="nx-card nx-tarjeta" aria-live="polite">
      <span className="nx-tarjeta__marca" style={{ background: tarjeta.color }} aria-hidden="true" />
      <p className="nx-tarjeta__texto">{partes ? <>{partes.antes}
        <span className={'nx-clave' + (revelada ? ' nx-clave--visible' : '')}>{revelada ? partes.clave : <span aria-label="palabra oculta">{'_'.repeat(Math.min(14, Math.max(4, partes.clave.length)))}</span>}</span>
        {partes.despues}</> : tarjeta.texto}</p>
      <a className="nx-caption nx-tarjeta__fuente" href={`#/biblioteca/${tarjeta.documento.id}${tarjeta.pagina > 1 ? '?pagina=' + tarjeta.pagina : ''}`}>
        <Icon name="file-text" size={14} />{tarjeta.documento.titulo} · página {tarjeta.pagina}</a>
    </section>
    {falla && <InlineAlert type="error">{falla}</InlineAlert>}
    {!revelada ? <div className="nx-repaso__acciones"><Button onClick={() => setRevelada(true)}>Mostrar respuesta</Button>
      <span className="nx-caption nx-muted">Espacio o Enter</span></div>
      : <div className="nx-repaso__calificar" role="group" aria-label="¿Qué tan fácil fue recordarla?">
        {CALIFICACIONES.map(([clase, texto, ayuda], i) => <button key={clase} type="button" className={'nx-calificar nx-calificar--' + clase}
          disabled={ocupado} onClick={() => calificar(i)}><strong>{texto}</strong><span>{ayuda} · {i + 1}</span></button>)}
      </div>}
  </main>
}

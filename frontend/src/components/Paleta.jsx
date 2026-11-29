import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Icon from './Icon'
import { Overlay } from './Overlay'
import { navigate } from '../router'
import { listarCuentas } from '../services/cuentas'
import { listarDocumentos } from '../services/documentos'
import { nombreCuenta } from '../utils/formato'
import { TEMAS, elegirTema } from '../utils/tema'
import { normalizar } from '../visor/geometria'

const MAXIMO = 6

// Paleta de comandos del administrador (Ctrl+K): busca estudiantes, documentos y acciones.
// Se usa con el teclado: flechas para moverse, Enter para abrir y Esc para cerrar.
export default function Paleta({ onClose, onCrearCuenta }) {
  const [consulta, setConsulta] = useState('')
  const [datos, setDatos] = useState({ cuentas: [], documentos: [], cargando: true })
  const [activo, setActivo] = useState(0)
  const lista = useRef(null)
  const id = useId()
  useEffect(() => {
    let vigente = true
    Promise.all([listarCuentas(), listarDocumentos()])
      .then(([cuentas, documentos]) => { if (vigente) setDatos({ cuentas, documentos, cargando: false }) })
      .catch(() => { if (vigente) setDatos(d => ({ ...d, cargando: false })) })
    return () => { vigente = false }
  }, [])

  const ir = ruta => () => { onClose(); navigate(ruta) }
  const acciones = [
    ['Crear cuenta', 'user-plus', () => onCrearCuenta()],
    ['Subir documentos', 'upload', ir('/admin/documentos?subir=1')],
    ['Ver cuentas pendientes', 'user-check', ir('/admin/estudiantes?filtro=pendiente')],
    ['Ir a Inicio', 'house', ir('/admin')],
    ['Ir a Documentos', 'file-text', ir('/admin/documentos')],
    ['Ir a Estudiantes', 'users', ir('/admin/estudiantes')],
    ['Ir a Configuración', 'settings', ir('/admin/configuracion')],
    ...TEMAS.map(([valor, texto, icono]) => [valor === 'sistema' ? 'Usar el tema del sistema' : 'Cambiar a tema ' + texto.toLowerCase(), icono, () => { elegirTema(valor); onClose() }]),
  ]
  const resultados = useMemo(() => {
    const q = normalizar(consulta).t.trim()
    const coincide = texto => !q || normalizar(texto).t.includes(q)
    const grupos = [
      ['Acciones', acciones.filter(([texto]) => coincide(texto)).slice(0, q ? MAXIMO : 4)
        .map(([texto, icono, accion]) => ({ clave: 'a' + texto, texto, icono, accion }))],
      ['Estudiantes', datos.cuentas.filter(c => q && coincide(`${nombreCuenta(c)} ${c.correo} ${c.codigo}`)).slice(0, MAXIMO)
        .map(c => ({ clave: 'c' + c.id, texto: nombreCuenta(c), detalle: c.correo || c.codigo, icono: 'user', accion: ir('/admin/estudiantes/' + c.id) }))],
      ['Documentos', datos.documentos.filter(d => q && coincide(d.titulo)).slice(0, MAXIMO)
        .map(d => ({ clave: 'd' + d.id, texto: d.titulo, detalle: `Vista previa · ${d.paginas} páginas`, icono: 'file-text', accion: ir('/admin/documentos/' + d.id) }))],
    ].filter(([, items]) => items.length)
    return grupos
  }, [consulta, datos])
  const planos = resultados.flatMap(([, items]) => items)
  useEffect(() => { setActivo(0) }, [consulta])
  useEffect(() => { lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [activo])

  function tecla(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActivo(a => Math.min(planos.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo(a => Math.max(0, a - 1)) }
    else if (e.key === 'Home' && e.ctrlKey) { e.preventDefault(); setActivo(0) }
    else if (e.key === 'End' && e.ctrlKey) { e.preventDefault(); setActivo(planos.length - 1) }
    else if (e.key === 'Enter' && planos[activo]) { e.preventDefault(); planos[activo].accion() }
  }

  let indice = -1
  return <Overlay onClose={onClose} labelledBy={id + 't'}>
    <div className="nx-paleta">
      <h2 id={id + 't'} className="nx-sr-only">Buscar estudiantes, documentos y acciones</h2>
      <div className="nx-paleta__campo">
        <Icon name="search" size={20} />
        <input autoFocus value={consulta} onChange={e => setConsulta(e.target.value)} onKeyDown={tecla}
          placeholder="Busca un estudiante, un documento o una acción" aria-label="Buscar estudiantes, documentos y acciones"
          role="combobox" aria-expanded="true" aria-controls={id + 'l'} aria-autocomplete="list"
          aria-activedescendant={planos[activo] ? id + planos[activo].clave : undefined} />
        <kbd>Esc</kbd>
      </div>
      <div className="nx-paleta__lista" id={id + 'l'} role="listbox" ref={lista} aria-label="Resultados">
        {resultados.map(([grupo, items]) => <div key={grupo} role="group" aria-label={grupo}>
          <div className="nx-paleta__grupo nx-caption nx-muted" aria-hidden="true">{grupo}</div>
          {items.map(item => { indice++; const i = indice
            return <div key={item.clave} id={id + item.clave} role="option" aria-selected={i === activo} className="nx-paleta__opcion"
              onMouseMove={() => setActivo(i)} onClick={item.accion}>
              <Icon name={item.icono} size={18} />
              <span className="nx-paleta__texto"><span className="nx-label nx-ellipsis">{item.texto}</span>
                {item.detalle && <span className="nx-caption nx-muted nx-ellipsis">{item.detalle}</span>}</span>
              {i === activo && <Icon name="corner-down-left" size={16} />}
            </div> })}
        </div>)}
        {!planos.length && <p className="nx-body-sm nx-muted nx-paleta__vacio">{datos.cargando ? 'Cargando…' : `Nada coincide con «${consulta}».`}</p>}
      </div>
    </div>
  </Overlay>
}

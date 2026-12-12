import { useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../api'
import { guardarAnotaciones } from '../services/biblioteca'

const ESPERA = 1200                                   // ms sin cambios antes de guardar
const REINTENTOS = [3000, 6000, 15000, 30000, 60000]   // espera entre reintentos si falla la red

// Estado de las anotaciones de la versión abierta, con guardado automático por lotes
// (POST destacados/lote/, la misma operación que usaba el botón «Guardar»), deshacer/rehacer y reintento.
//
// - guardadas: confirmadas por el servidor; nuevas: creadas y aún no guardadas (con id temporal);
//   borradas: ids guardados que hay que eliminar.
// - Mientras viaja un guardado el estudiante puede seguir anotando o deshaciendo: al volver la respuesta,
//   lo que se deshizo en ese intervalo se corrige en el guardado siguiente, sin perder ni duplicar nada.
export default function useAnotaciones() {
  const [st, setSt] = useState({ guardadas: [], nuevas: [], borradas: [] })
  const [hist, setHist] = useState({ atras: [], adelante: [] })
  const [estado, setEstado] = useState('guardado')   // guardado | pendiente | guardando | error
  const [falla, setFalla] = useState('')
  const r = useRef({ st, hist, temporal: 0, ids: new Map(), enCurso: null, temporizador: 0, intento: 0, generacion: 0, doc: null })

  const acciones = useMemo(() => {
    const ref = r.current
    const cambiar = fn => { ref.st = fn(ref.st); setSt(ref.st) }
    const historia = fn => { ref.hist = fn(ref.hist); setHist(ref.hist) }
    const idDe = a => a.id ?? ref.ids.get(a.temp)
    const copiaNueva = ({ id, temp, ...datos }) => ({ ...datos, temp: 't' + (++ref.temporal) })
    const sucio = () => ref.st.nuevas.length > 0 || ref.st.borradas.length > 0

    function quitar(s, a) {
      if (a.temp && s.nuevas.some(x => x.temp === a.temp)) return { ...s, nuevas: s.nuevas.filter(x => x.temp !== a.temp) }
      const id = idDe(a)
      if (id != null && s.guardadas.some(x => x.id === id) && !s.borradas.includes(id)) return { ...s, borradas: [...s.borradas, id] }
      return s
    }
    // Vuelve a poner una anotación quitada. Si ya se había eliminado en el servidor, se crea una copia.
    function poner(s, a) {
      const id = idDe(a)
      if (id != null && s.borradas.includes(id)) return [{ ...s, borradas: s.borradas.filter(x => x !== id) }, a]
      if ((id != null && s.guardadas.some(x => x.id === id)) || (a.temp && s.nuevas.some(x => x.temp === a.temp))) return [s, a]
      const copia = copiaNueva(a)
      return [{ ...s, nuevas: [...s.nuevas, copia] }, copia]
    }

    function programar(espera = ESPERA) {
      if (!ref.doc?.editable) return
      clearTimeout(ref.temporizador)
      setEstado(e => e === 'guardando' ? e : 'pendiente')
      ref.temporizador = setTimeout(guardar, espera)
    }

    async function guardar() {
      clearTimeout(ref.temporizador)
      while (ref.enCurso) await ref.enCurso.catch(() => {})
      const doc = ref.doc
      if (!doc?.editable) return true
      if (!sucio()) { setEstado('guardado'); setFalla(''); return true }
      const generacion = ref.generacion
      const enviadas = ref.st.nuevas, eliminadas = ref.st.borradas
      setEstado('guardando')
      ref.enCurso = guardarAnotaciones(doc.id, doc.version, enviadas.map(({ temp, ...resto }) => resto), eliminadas)
      try {
        const respuesta = await ref.enCurso
        if (generacion !== ref.generacion) return true
        enviadas.forEach((a, i) => ref.ids.set(a.temp, respuesta.creadas[i]))
        cambiar(actual => {
          const temps = new Set(enviadas.map(a => a.temp))
          const nuevas = actual.nuevas.filter(a => !temps.has(a.temp))
          const borradas = actual.borradas.filter(x => !eliminadas.includes(x))
          // Lo que se deshizo mientras viajaba el guardado: lo creado se elimina y lo eliminado se vuelve a crear.
          for (const a of enviadas) if (!actual.nuevas.some(x => x.temp === a.temp)) borradas.push(ref.ids.get(a.temp))
          for (const id of eliminadas) if (!actual.borradas.includes(id)) {
            const previa = actual.guardadas.find(x => x.id === id)
            if (previa) nuevas.push(copiaNueva(previa))
          }
          return { guardadas: respuesta.anotaciones, nuevas, borradas }
        })
        ref.intento = 0; setFalla('')
        if (sucio()) programar(0); else setEstado('guardado')
        return true
      } catch (e) {
        if (generacion !== ref.generacion) return false
        const estadoHttp = e.response?.status
        setEstado('error')
        if (estadoHttp >= 400 && estadoHttp < 500) {
          // El servidor rechazó el cambio (por ejemplo, el documento tiene una versión nueva): reintentar no lo arregla.
          setFalla(mensaje(e))
        } else {
          setFalla('Sin conexión con el servidor. Tus anotaciones siguen aquí y se guardarán al reconectar.')
          ref.temporizador = setTimeout(guardar, REINTENTOS[Math.min(ref.intento++, REINTENTOS.length - 1)])
        }
        return false
      } finally {
        ref.enCurso = null
      }
    }

    // Aplica una acción del historial hacia atrás (deshacer) o hacia adelante (rehacer). Devuelve la acción con las
    // anotaciones que quedaron en uso (si una ya se había eliminado en el servidor, se vuelve a crear como copia).
    function aplicar(accion, atras) {
      // «origen(k)»: id guardado de la anotación que sale en este mismo paso y cuyo Repaso hereda la k-ésima.
      const reponer = (lista, origen = () => undefined) => {
        const usadas = []
        cambiar(s => { let n = s; lista.forEach((a, k) => { const h = origen(k); const [m, u] = poner(n, h == null ? a : { ...a, hereda: h }); n = m; usadas.push(u) }); return n })
        return usadas
      }
      const sacar = lista => cambiar(s => lista.reduce(quitar, s))
      if (accion.tipo === 'cambiar') {
        const pares = accion.pares || []
        if (atras) {
          sacar(accion.nuevas)
          return { ...accion, quitadas: reponer(accion.quitadas, i => { const p = pares.find(([a]) => a === i); return p && idDe(accion.nuevas[p[1]]) }) }
        }
        sacar(accion.quitadas)
        return { ...accion, nuevas: reponer(accion.nuevas, j => { const p = pares.find(([, b]) => b === j); return p && idDe(accion.quitadas[p[0]]) }) }
      }
      const crea = (accion.tipo === 'crear') !== atras
      if (crea) return { ...accion, a: reponer([accion.a])[0] }
      sacar([accion.a]); return accion
    }

    return {
      guardar, sucio,
      reiniciar(doc, lista) {
        clearTimeout(ref.temporizador)
        ref.generacion++; ref.doc = doc; ref.ids = new Map(); ref.intento = 0
        cambiar(() => ({ guardadas: lista, nuevas: [], borradas: [] }))
        historia(() => ({ atras: [], adelante: [] }))
        setEstado('guardado'); setFalla('')
      },
      crear(datos) {
        const a = { ...datos, temp: 't' + (++ref.temporal) }
        cambiar(s => ({ ...s, nuevas: [...s.nuevas, a] }))
        historia(h => ({ atras: [...h.atras, { tipo: 'crear', a }], adelante: [] }))
        programar()
      },
      borrar(a) {
        const antes = ref.st
        cambiar(s => quitar(s, a))
        if (ref.st === antes) return
        historia(h => ({ atras: [...h.atras, { tipo: 'borrar', a }], adelante: [] }))
        programar()
      },
      // Varias anotaciones quitadas y otras creadas en un solo paso (borrador por partes): se deshace de una vez.
      reemplazar(quitadas, datosNuevas) {
        if (!quitadas.length && !datosNuevas.length) return
        const nuevas = datosNuevas.map(d => ({ ...d, temp: 't' + (++ref.temporal) }))
        // Qué pedazo salió de qué original, para que al deshacer o rehacer el Repaso pase de uno a otro.
        const pares = nuevas.flatMap((n, j) => { const i = quitadas.findIndex(q => q.id != null && q.id === n.hereda); return i < 0 ? [] : [[i, j]] })
        cambiar(s => { let n = s; for (const a of quitadas) n = quitar(n, a); return { ...n, nuevas: [...n.nuevas, ...nuevas] } })
        historia(h => ({ atras: [...h.atras, { tipo: 'cambiar', quitadas, nuevas, pares }], adelante: [] }))
        programar()
      },
      deshacer() {
        const accion = ref.hist.atras.at(-1)
        if (!accion) return
        const usada = aplicar(accion, true)
        historia(h => ({ atras: h.atras.slice(0, -1), adelante: [...h.adelante, usada] }))
        programar()
      },
      rehacer() {
        const accion = ref.hist.adelante.at(-1)
        if (!accion) return
        const usada = aplicar(accion, false)
        historia(h => ({ atras: [...h.atras, usada], adelante: h.adelante.slice(0, -1) }))
        programar()
      },
      reintentar: () => { r.current.intento = 0; return guardar() },
    }
  }, [])

  // Al recuperar la conexión o al dejar la pestaña en segundo plano, se intenta guardar enseguida.
  useEffect(() => {
    const ahora = () => { if (acciones.sucio()) acciones.guardar() }
    const oculta = () => { if (document.visibilityState === 'hidden') ahora() }
    window.addEventListener('online', ahora)
    document.addEventListener('visibilitychange', oculta)
    return () => { window.removeEventListener('online', ahora); document.removeEventListener('visibilitychange', oculta); ahora() }
  }, [acciones])

  const visibles = useMemo(() => [...st.guardadas.filter(a => !st.borradas.includes(a.id)), ...st.nuevas], [st])
  const sucio = st.nuevas.length > 0 || st.borradas.length > 0
  return { ...acciones, visibles, estado, falla, sucio, pendiente: sucio || estado === 'guardando',
    puedeDeshacer: hist.atras.length > 0, puedeRehacer: hist.adelante.length > 0 }
}

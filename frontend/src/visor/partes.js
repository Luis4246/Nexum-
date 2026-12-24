// Abre un PDF pidiendo solo las partes que hacen falta, en vez de esperar el archivo completo.
// La primera parte trae el tamaño total (Content-Range); pdf.js pide las siguientes a medida que las necesita.
import { getDocument, PDFDataRangeTransport } from 'pdfjs-dist/legacy/build/pdf.mjs'

const PRIMERA = 256 * 1024   // alcanza para abrir documentos pequeños de una vez
const PARTE = 64 * 1024      // pdf.js junta las partes seguidas en una sola petición
const BLOQUE = 1024 * 1024   // para la búsqueda, que necesita el documento completo
const INTENTOS = 3
const espera = ms => new Promise(r => setTimeout(r, ms))
const recursos = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/pdfjs/'
const OPCIONES = { isEvalSupported: false, cMapUrl: recursos + 'cmaps/', cMapPacked: true,
  standardFontDataUrl: recursos + 'standard_fonts/', wasmUrl: recursos + 'wasm/', iccUrl: recursos + 'iccs/' }

// Un permiso negado o un documento que ya no está no se arregla insistiendo; un corte de red, sí.
const definitivo = e => [401, 403, 404, 416].includes(e.response?.status)

class Transporte extends PDFDataRangeTransport {
  constructor(total, primera, traer, alFallar) {
    super(total, primera)
    Object.assign(this, { total, traer, alFallar, cerrado: false, bloques: new Map() })
  }

  // Trae el documento completo en bloques grandes, de a dos, y los deja a mano para lo que pida pdf.js.
  // Pedirlo hoja por hoja, como hace la búsqueda, tardaría más del doble.
  async completar(alAvanzar) {
    const cantidad = Math.ceil(this.total / BLOQUE)
    let siguiente = 0, listos = 0
    const trabajar = async () => {
      while (siguiente < cantidad && !this.cerrado) {
        const i = siguiente++
        const inicio = i * BLOQUE, bloque = this.reunir(inicio, Math.min(this.total, inicio + BLOQUE))
        bloque.catch(() => {})
        this.bloques.set(i, bloque)
        await bloque
        alAvanzar(Math.floor(++listos / cantidad * 100))
      }
    }
    await Promise.all([trabajar(), trabajar()])
  }

  liberar() { this.bloques.clear() }

  // El servidor puede entregar menos de lo pedido: se completa antes de usarlo.
  async reunir(inicio, fin) {
    const datos = new Uint8Array(fin - inicio)
    for (let n = 0; n < datos.length && !this.cerrado;) {
      const parte = await this.traer(inicio + n, fin)
      datos.set(parte.datos, n)
      n += parte.datos.length
    }
    return datos
  }

  async obtener(inicio, fin) {
    const primero = Math.floor(inicio / BLOQUE), ultimo = Math.floor((fin - 1) / BLOQUE)
    const indices = Array.from({ length: ultimo - primero + 1 }, (_, i) => primero + i)
    if (!indices.every(i => this.bloques.has(i))) return this.reunir(inicio, fin)
    const datos = new Uint8Array(fin - inicio)
    for (const i of indices) {
      const bloque = await this.bloques.get(i), base = i * BLOQUE
      const desde = Math.max(inicio, base), hasta = Math.min(fin, base + bloque.length)
      datos.set(bloque.subarray(desde - base, hasta - base), desde - inicio)
    }
    return datos
  }

  async requestDataRange(inicio, fin) {
    try {
      const datos = await this.obtener(inicio, fin)
      if (!this.cerrado) this.onDataRange(inicio, datos)
    } catch (e) { if (!this.cerrado) this.alFallar(e) }
  }

  abort() { this.cerrado = true }
}

// pedir(inicio, fin, alAvanzar) → { datos, total, completo }, con «fin» excluido.
// Devuelve { promesa, cerrar }. alAvanzar recibe de 0 a 100: cuánto llegó de lo que se necesita para abrir.
// Con el documento abierto, un corte de red se reintenta hasta que vuelva: alCortar(true) avisa y alCortar(false) lo retira.
export function abrirPorPartes(pedir, { alAvanzar, alFallar, alCortar }) {
  let tarea, transporte, cerrado = false, abierto = false
  let necesario = 0, recibido = 0, mostrado = 0, cortadas = 0
  const avisar = () => {
    if (abierto || cerrado || !necesario) return
    // Si pdf.js pide más partes para abrir, el total necesario crece; el porcentaje mostrado nunca retrocede.
    mostrado = Math.max(mostrado, Math.min(99, Math.floor(recibido / necesario * 100)))
    alAvanzar(mostrado)
  }

  async function traer(inicio, fin) {
    const base = recibido
    let cortada = false
    necesario += fin - inicio
    for (let intento = 1; ; intento++) {
      let parcial = 0
      try {
        const parte = await pedir(inicio, fin, (n, total) => {
          if (total > fin - inicio) necesario = Math.max(necesario, total)   // llegó el archivo completo
          recibido += n - parcial; parcial = n; avisar()
        })
        recibido += parte.datos.length - parcial
        avisar()
        if (cortada && --cortadas === 0) alCortar(false)
        return parte
      } catch (e) {
        recibido = Math.max(base, recibido - parcial)
        if (cerrado || definitivo(e) || (!abierto && intento >= INTENTOS)) {
          if (cortada && --cortadas === 0) alCortar(false)
          throw e
        }
        if (intento === INTENTOS) { cortada = true; if (++cortadas === 1) alCortar(true) }
        await espera(Math.min(4000, 600 * intento))
      }
    }
  }

  async function abrir() {
    const primera = await traer(0, PRIMERA)
    if (cerrado) return null
    if (primera.completo || primera.datos.length >= primera.total) tarea = getDocument({ data: primera.datos, ...OPCIONES })
    else {
      let rechazar
      const caida = new Promise((_, no) => { rechazar = no })
      caida.catch(() => {})
      transporte = new Transporte(primera.total, primera.datos, traer, e => abierto ? alFallar(e) : rechazar(e))
      // Sin descarga automática del resto: solo viaja lo que se lee.
      tarea = getDocument({ range: transporte, rangeChunkSize: PARTE, disableAutoFetch: true, disableStream: true, ...OPCIONES })
      const pdf = await Promise.race([tarea.promise, caida])
      abierto = true
      // La búsqueda avisa cuando necesita el documento completo (useBusqueda).
      pdf.completar = n => transporte.completar(n)
      pdf.liberar = () => transporte.liberar()
      return pdf
    }
    const pdf = await tarea.promise
    abierto = true
    return pdf
  }

  return { promesa: abrir(), cerrar() { cerrado = true; if (transporte) transporte.cerrado = true; tarea?.destroy() } }
}

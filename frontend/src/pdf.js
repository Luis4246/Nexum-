// pdf.js en un solo lugar: abrir PDF con la configuración del proyecto y generar miniaturas.
// Se carga bajo demanda (import dinámico) para no sumar su peso a la primera carga de la aplicación.
// Se usa la versión «legacy», que incluye las funciones de JavaScript que faltan en navegadores más antiguos.
// Lo que la versión «legacy» no cubre (recorrer flujos de datos en Safari) lo agrega utils/flujos.js.
import './utils/flujos'
let modulo

async function pdfjs() {
  if (!modulo) {
    const [lib, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ])
    lib.GlobalWorkerOptions.workerSrc = worker.default
    modulo = lib
  }
  return modulo
}

export async function abrirPdf(datos) {
  const { getDocument } = await pdfjs()
  const recursos = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/pdfjs/'
  return getDocument({ data: new Uint8Array(datos), isEvalSupported: false, cMapUrl: recursos + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: recursos + 'standard_fonts/', wasmUrl: recursos + 'wasm/', iccUrl: recursos + 'iccs/' }).promise
}

const ANCHO_MINIATURA = 240
const LIMITE = 150_000  // el mismo máximo que acepta el backend

// Portada (primera página) como data URL. WebP si el navegador lo soporta; si no, JPEG.
export async function miniaturaDePdf(datos) {
  const pdf = await abrirPdf(datos)
  let lienzo
  try {
    const pagina = await pdf.getPage(1)
    const base = pagina.getViewport({ scale: 1 })
    const vista = pagina.getViewport({ scale: ANCHO_MINIATURA / base.width })
    lienzo = document.createElement('canvas')
    lienzo.width = Math.round(vista.width); lienzo.height = Math.round(vista.height)
    await pagina.render({ canvas: lienzo, viewport: vista }).promise
    for (const [tipo, calidad] of [['image/webp', 0.8], ['image/jpeg', 0.75], ['image/jpeg', 0.5]]) {
      const url = lienzo.toDataURL(tipo, calidad)
      if (url.startsWith('data:' + tipo) && url.length <= LIMITE) return url
    }
    return null
  } finally {
    if (lienzo) { lienzo.width = 0; lienzo.height = 0 }  // suelta la memoria del lienzo (iPhone y iPad)
    pdf.destroy()
  }
}

// Para un archivo elegido en el navegador. Si falla, el documento se sube igual sin portada.
export async function miniaturaDeArchivo(archivo) {
  try { return await miniaturaDePdf(await archivo.arrayBuffer()) } catch { return null }
}

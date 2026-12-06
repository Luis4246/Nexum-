// Safari (iPhone, iPad y Mac) todavía no permite recorrer un ReadableStream con `for await`. pdf.js 5 lo usa al
// leer el texto de cada página (getTextContent): sin esto, en Safari falla con «undefined is not a function
// (near '...i of e...')» y la página queda sin capa de texto (no se puede seleccionar, resaltar por palabras ni
// buscar). Se agrega solo si falta, siguiendo la especificación: https://streams.spec.whatwg.org/#rs-asynciterator
if (typeof ReadableStream !== 'undefined' && !ReadableStream.prototype[Symbol.asyncIterator]) {
  ReadableStream.prototype.values ??= function values({ preventCancel = false } = {}) {
    const lector = this.getReader()
    return {
      async next() {
        try {
          const paso = await lector.read()
          if (paso.done) lector.releaseLock()
          return paso
        } catch (error) { lector.releaseLock(); throw error }
      },
      async return(valor) {
        if (!preventCancel) { const cancelar = lector.cancel(valor); lector.releaseLock(); await cancelar }
        else lector.releaseLock()
        return { done: true, value: valor }
      },
      [Symbol.asyncIterator]() { return this },
    }
  }
  ReadableStream.prototype[Symbol.asyncIterator] = ReadableStream.prototype.values
}

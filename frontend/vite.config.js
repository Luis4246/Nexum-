import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Navegadores mínimos que se soportan. El límite lo pone pdf.js (versión «legacy»), que necesita
// bloques estáticos de clase: Chrome/Edge/Opera 94, Firefox 93 y Safari 16.4 (macOS, iPhone y iPad).
// esbuild adapta la sintaxis de JavaScript y CSS de la aplicación a estas versiones al compilar.
const NAVEGADORES = ['chrome94', 'edge94', 'firefox93', 'safari16.4', 'ios16.4']

export default defineConfig({
  // JSX automático: los componentes no necesitan importar React.
  esbuild: { jsx: 'automatic' },
  build: { target: NAVEGADORES, cssTarget: NAVEGADORES },
  optimizeDeps: { esbuildOptions: { target: NAVEGADORES } },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  plugins: [{
    name: 'recursos-de-pdfjs',
    writeBundle({ dir }) {
      for (const carpeta of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
        cpSync(resolve('node_modules/pdfjs-dist', carpeta), resolve(dir, 'pdfjs', carpeta), { recursive: true })
      }
    },
  }],
})

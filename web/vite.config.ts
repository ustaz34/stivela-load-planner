// The program alone: what loadplan-server carries inside, and what stands below program/ on
// the site (vite.site.config.ts).
import { defineConfig, type Plugin } from 'vite'
import { NAME, SLUG } from './src/brand'
import { offline } from './tools/offline'

const name = (): Plugin => ({ name: 'name', transformIndexHtml: { order: 'pre', handler: html => html.replaceAll('%NAME%', NAME) } })

// Relative paths, so the build runs from any folder: a domain root, a sub-path or a file host.
export default defineConfig({
  base: './',
  plugins: [name(), offline({ name: NAME, about: 'TIR, konteyner ve kamyon için üç boyutlu yükleme planı ve yük güvenliği hesabı.', extension: `.${SLUG}` })],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  // Bundled beforehand, Rapier's JavaScript half would exist twice, once without its wasm.
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
})

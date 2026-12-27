// The scripts and styles of the public site. tools/site.mjs runs this twice, once for the
// browser and once to write the pages, and puts both together in dist-site/.
import { existsSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'

const pages = readdirSync(new URL('./src/site/pages', import.meta.url))
const style = (folder: string) => `src/site/pages/${folder}/style.css`

export default defineConfig(({ isSsrBuild }) => ({
  base: './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  // One file with everything in it, so that Node needs to look for nothing.
  ssr: { noExternal: true },
  build: isSsrBuild
    ? { outDir: '../target/site-pages', emptyOutDir: true, copyPublicDir: false, target: 'node22', minify: false }
    : {
        outDir: 'dist-site', manifest: 'manifest-site.json', target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500,
        rolldownOptions: {
          input: { home: 'src/site/main.tsx', sub: 'src/site/sub.ts', ...Object.fromEntries(pages.filter(p => existsSync(new URL(style(p), import.meta.url))).map(p => [`page-${p}`, style(p)])) },
        },
      },
}))

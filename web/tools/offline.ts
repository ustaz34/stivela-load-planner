// The program without internet: a service worker that keeps every file of a version, and the
// manifest with which a browser installs it like any other program. Left out of the build for
// pages inside other pages (--mode page), where neither is allowed.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { createHash } from 'node:crypto'
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import type { Plugin } from 'vite'

/** Fetched when first needed: the physics engine is as large as everything else together. */
const LATER = /rapier/
const ICONS = [['icon-192.png', '192x192', 'any'], ['icon-512.png', '512x512', 'any'], ['icon-mask.png', '512x512', 'maskable'], ['icon.svg', 'any', 'any']] as const

export function offline({ name, about, extension }: { name: string; about: string; extension: string }): Plugin {
  let still = '', on = true
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) { still = c.publicDir; on = c.mode !== 'page' },
    transformIndexHtml: { handler: () => (on ? [{ tag: 'link', attrs: { rel: 'manifest', href: './manifest.json' }, injectTo: 'head' }] : []) },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        if (!on) return
        const manifest = JSON.stringify({
          name, short_name: name, description: about, lang: 'tr', dir: 'ltr', id: './', start_url: './', scope: './', display: 'standalone',
          background_color: '#ffffff', theme_color: '#1f3fc8', categories: ['business', 'productivity'],
          icons: ICONS.map(([src, sizes, purpose]) => ({ src, sizes, purpose, type: src.endsWith('.svg') ? 'image/svg+xml' : 'image/png' })),
          file_handlers: [{ action: './', accept: { 'application/json': [extension] } }],
        })
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: manifest })
        const files = Object.keys(bundle).filter(f => !f.endsWith('.map')), extra = readdirSync(still, { recursive: true }).filter((f: string) => statSync(`${still}/${f}`).isFile())
        const hash = createHash('sha256').update(manifest)
        for (const f of files.toSorted()) { const b = bundle[f]; hash.update(f).update(b.type === 'chunk' ? b.code : b.source) }
        for (const f of extra.toSorted()) hash.update(f).update(readFileSync(`${still}/${f}`))
        const all = ['manifest.json', ...files, ...extra], put = (list: string[]) => JSON.stringify(list.toSorted())
        const code = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
          .replace("'%FILES%'", () => put(all.filter(f => !LATER.test(f)))).replace("'%LATER%'", () => put(all.filter(f => LATER.test(f))))
        // The worker's own rules are part of the version too.
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: code.replace('%VERSION%', hash.update(code).digest('hex').slice(0, 12)) })
      },
    },
  }
}

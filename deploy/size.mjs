#!/usr/bin/env node
// Weighs what a browser fetches before the first plan is on the screen, packed with gzip, and
// fails above the budget. The rest of the engine ("tools") comes right after that plan, so it
// is weighed as well. Parts that load when they are opened do not count.
//   node deploy/size.mjs [folder of the program] [folder of the site]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/** kB, about a quarter above what was needed in December 2026; the type grows only on purpose.
 *  Building pallets takes the whole search along into the tools (72 kB). That is dear, but it
 *  arrives after the first plan; in the engine it would delay that plan for everybody.
 *  The engine grew from 188 to 312 kB when repair, stacks built on the spot and partial support
 *  came in. They save vehicles (docs/gelistirme/MOTOR.md); compiling for size gains 5 to 9 %. */
const BUDGET = { page: 300, engine: 350, type: 130, tools: 520 }

/** kB for one page of the site besides the opening page. */
const SHEET = 90

const dist = process.argv[2] ?? fileURLToPath(new URL('../web/dist', import.meta.url))
const read = f => readFileSync(join(dist, f), 'utf8')
const names = readdirSync(join(dist, 'assets')).filter(f => !/\.(br|gz)$/.test(f)).map(f => `assets/${f}`)
const page = ['index.html', ...[...read('index.html').matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.(?:js|css))"/g)].map(m => m[1])]
/** Files of a kind that one of the others names. The rest belongs to panels and dialogs. */
const named = (kind, by) => { const text = by.map(read).join(); return names.filter(f => kind.test(f) && text.includes(f.slice(7))) }
const withEngine = kind => { const workers = named(kind, page); return [...workers, ...named(/\.wasm$/, workers)] }
const groups = {
  page,
  engine: withEngine(/\/worker-.*\.js$/),
  tools: withEngine(/\/tools-worker-.*\.js$/),
  type: names.filter(f => /-latin(-ext)?-.*\.woff2$/.test(f)),
}

let over = false
for (const [group, files] of Object.entries(groups)) {
  if (!files.length) throw new Error(`Nothing found for "${group}". Has the build changed its names?`)
  const size = files.reduce((sum, f) => { const data = readFileSync(join(dist, f)); return sum + (f.endsWith('.woff2') ? data : gzipSync(data, { level: 9 })).length }, 0) / 1000
  const wrong = size > BUDGET[group]
  over ||= wrong
  console.log(`${group.padEnd(7)}${size.toFixed(0).padStart(5)} kB of ${BUDGET[group]}  ${files.length} files${wrong ? '  TOO LARGE' : ''}`)
}
// A calculator of the site is often the first thing somebody sees of the program, on a phone
// and on the way: what its text needs, without the type and without the engine.
const site = process.argv[3] ?? fileURLToPath(new URL('../web/dist-site', import.meta.url))
if (existsSync(join(site, 'index.html'))) {
  const sheets = readdirSync(site, { recursive: true }).filter(f => /(^|\/)index\.html$/.test(f) && !/^(program|assets)\//.test(f))
  const weighed = sheets.map(f => {
    const html = readFileSync(join(site, f), 'utf8'), own = [...html.matchAll(/<(?:script|link)[^>]*(?:src|href)="[^"]*?(assets\/[^"]+\.(?:js|css))"/g)].map(m => m[1])
    return [f, [html, ...own.map(a => readFileSync(join(site, a)))].reduce((sum, data) => sum + gzipSync(data, { level: 9 }).length, 0) / 1000]
  }).filter(([f]) => !/^(\w\w\/)?index\.html$/.test(f)).toSorted((a, b) => b[1] - a[1])
  if (weighed.length) {
    const [name, size] = weighed[0], wrong = size > SHEET
    over ||= wrong
    console.log(`site   ${size.toFixed(0).padStart(5)} kB of ${SHEET}  the heaviest of ${weighed.length} pages: ${name}${wrong ? '  TOO LARGE' : ''}`)
  }
}
if (over) console.error('Load new parts when they are opened (web/src/ui/registry.ts), or raise the budget in deploy/size.mjs with a reason.')
process.exitCode = over ? 1 : 0

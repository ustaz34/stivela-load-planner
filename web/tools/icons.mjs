// Draws the icons in public/ from the mark in src/ui/logo.tsx, so that both always match.
//   node tools/icons.mjs        needs Playwright with Chromium
import { createRequire } from 'module'
import { readFileSync, writeFileSync } from 'fs'
import { fileURLToPath } from 'url'

const here = p => fileURLToPath(new URL(p, import.meta.url))
let pw
try { pw = createRequire(process.cwd() + '/')('playwright') } catch { /* said below */ }
if (!pw) { console.error('Playwright not found'); process.exit(1) }

const source = readFileSync(here('../src/ui/logo.tsx'), 'utf8')
const letter = source.match(/LETTER = '([^']+)'/)[1]
const cartons = [...source.matchAll(/\{ x: ([\d.]+), y: ([\d.]+), from/g)].map(m => [m[1], m[2]])
const [, w, h] = source.match(/CARTON = \{ w: ([\d.]+), h: ([\d.]+)/)
if (cartons.length !== 2) throw new Error('The mark in logo.tsx is written differently now')

/** The mark in white on the blue of the stage; `room` is the share of the height it takes. */
const icon = (room, round) => {
  const k = (64 * room) / 44
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64"${round ? ` rx="${round}"` : ''} fill="#1f3fc8"/>`
    + `<g transform="translate(${(32 - 14 * k).toFixed(2)} ${(32 - 22 * k).toFixed(2)}) scale(${k.toFixed(4)})"><path d="${letter}" fill="#fff"/>`
    + `${cartons.map(([x, y]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#e2ad6d"/>`).join('')}</g></svg>\n`
}

writeFileSync(here('../public/icon.svg'), icon(0.72, 7))
const b = await pw.chromium.launch()
const picture = async (name, size, svg) => {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${svg}`)
  await p.screenshot({ path: here(`../public/${name}`), omitBackground: true })
  await p.close()
}
await picture('icon-180.png', 180, icon(0.62, 0))
await picture('icon-192.png', 192, icon(0.72, 7))
await picture('icon-512.png', 512, icon(0.72, 7))
// Phones cut the corners off this one: the mark stays inside the middle four fifths.
await picture('icon-mask.png', 512, icon(0.52, 0))
await b.close()

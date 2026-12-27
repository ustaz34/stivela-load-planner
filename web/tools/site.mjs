#!/usr/bin/env node
// Builds the public site into dist-site/: the opening page in three languages, the
// calculators and, below program/, the program itself.
//   npm run site                  program and site, ready for the internet (packs them too)
//   node tools/site.mjs           the site alone, around the program built last, not packed
//   node tools/site.mjs --files   links name every index.html, for hosts that do not look for it
//                       --out …   into another folder than dist-site
// VITE_SITE=https://… gives the address for search engines, VITE_APP=https://… another address of the program (src/site/config.ts).
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const web = fileURLToPath(new URL('..', import.meta.url)), asFiles = process.argv.includes('--files')
const to = process.argv.indexOf('--out'), folder = to > 0 ? process.argv[to + 1] : 'dist-site', out = join(web, folder)
process.chdir(web)
const elsewhere = Boolean(process.env.VITE_APP)
if (!elsewhere && !existsSync('dist/index.html')) {
  console.error('dist/ is missing. Build the program first: npm run site')
  process.exit(1)
}

// Two builds at once: neither reads what the other writes.
const quiet = { configFile: 'vite.site.config.ts', logLevel: 'warn' }
await Promise.all([build({ ...quiet, build: { outDir: folder } }), build({ ...quiet, build: { ssr: 'src/site/render.tsx' } })])
const { pages, samples, ADDRESS, NAME } = await import(pathToFileURL(join(web, '../target/site-pages/render.js')).href)
// Without "https://" the links for search engines and the 404 page of a folder come out wrong.
if (ADDRESS && !/^https?:\/\/[^/\s?#]+(\/[^\s?#]*)?$/.test(ADDRESS)) {
  console.error(`VITE_SITE tam bir adres olmalı, örneğin https://alanadiniz.com ya da https://alanadiniz.com/plan. Yazılan: ${ADDRESS}`)
  process.exit(1)
}

const manifest = JSON.parse(readFileSync(join(out, 'manifest-site.json'), 'utf8'))
rmSync(join(out, 'manifest-site.json'))
/** A script with everything it needs from the start. */
function needs(entry, seen = new Set()) {
  if (seen.has(entry)) return { js: [], css: [] }
  seen.add(entry)
  const { file, css = [], imports = [] } = manifest[entry], rest = imports.map(i => needs(i, seen))
  return { js: [file, ...rest.flatMap(r => r.js)], css: [...rest.flatMap(r => r.css), ...css] }
}
const first = readFileSync('src/site/first.js'), firstName = `assets/first-${createHash('sha256').update(first).digest('hex').slice(0, 8)}.js`
writeFileSync(join(out, firstName), first)
const fonts = readdirSync(join(out, 'assets')).filter(f => /^sofia-sans-latin(-ext)?-wght-normal-.*\.woff2$/.test(f)).map(f => `assets/${f}`)

const safe = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const address = path => `${ADDRESS}/${path ? `${path}/` : ''}`
const LOCALES = { tr: 'tr_TR', en: 'en_GB', de: 'de_DE' }
/** The picture for chats, drawn by tools/preview.mjs. */
const picture = lang => `preview${lang === 'tr' ? '' : `-${lang}`}.png`

function html(p) {
  const up = p.up
  const main = needs(p.folder ? 'src/site/sub.ts' : 'src/site/main.tsx')
  const style = `src/site/pages/${p.folder}/style.css`, island = `src/site/pages/${p.folder}/island.tsx`
  const part = p.body.includes('data-island=') ? needs(island) : { js: [], css: [] }
  // The island's own style comes after that of all pages, that of the page last.
  const css = [...new Set([...main.css, ...part.css, ...(p.folder && manifest[style] ? [manifest[style].file] : [])])]
  const ahead = [...new Set([...main.js.slice(1), ...part.js])].filter(f => !main.js.slice(0, 1).includes(f))
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `<title>${safe(p.title)}</title>`,
    `<meta name="description" content="${safe(p.about)}">`,
    p.hidden && '<meta name="robots" content="noindex">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="theme-color" content="#1f3fc8">',
    `<link rel="icon" href="${up}icon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${up}icon-180.png">`,
    `<script src="${up}${firstName}"></script>`,
    ...fonts.map(f => `<link rel="preload" href="${up}${f}" as="font" type="font/woff2" crossorigin>`),
    ...css.map(f => `<link rel="stylesheet" href="${up}${f}">`),
    ...ahead.map(f => `<link rel="modulepreload" href="${up}${f}">`),
    `<script type="module" src="${up}${main.js[0]}"></script>`,
    `<meta property="og:title" content="${safe(p.title)}">`,
    `<meta property="og:description" content="${safe(p.about)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${safe(NAME)}">`,
    `<meta property="og:locale" content="${LOCALES[p.lang]}">`,
    ...(ADDRESS ? [
      // The page for a wrong address is shown at that address and has none of its own.
      ...(p.path === '404' ? [] : [
        `<link rel="canonical" href="${address(p.path)}">`,
        ...(Object.keys(p.langs).length > 1 ? [...Object.entries(p.langs), ['x-default', p.langs.tr]].map(([l, path]) => `<link rel="alternate" hreflang="${l}" href="${address(path)}">`) : []),
        `<meta property="og:url" content="${address(p.path)}">`,
      ]),
      `<meta property="og:image" content="${ADDRESS}/${picture(p.lang)}">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta name="twitter:card" content="summary_large_image">',
    ] : []),
    ...p.facts.map(f => `<script type="application/ld+json">${JSON.stringify(f).replace(/</g, '\\u003c')}</script>`),
  ].filter(Boolean)
  return `<!doctype html>\n<html lang="${p.lang}" data-up="${up}"${asFiles ? ' data-file="index.html"' : ''}>\n<head>\n${head.join('\n')}\n</head>\n<body>\n${p.body}\n</body>\n</html>\n`
}

// The security policy forbids style attributes in a file; sizes that need one come with the script.
const all = pages(asFiles ? 'index.html' : '').map(p => ({ ...p, body: p.body.replace(/ style="[^"]*"/g, '') }))
const twice = all.find((p, i) => all.findIndex(q => q.path === p.path) !== i)
if (twice) throw new Error(`Two pages stand at /${twice.path}/`)
for (const p of all) {
  const file = join(out, p.path === '404' ? '404.html' : `${p.path}/index.html`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html(p))
}

// The sample report, made by the program as it is now (sample.ts).
for (const [name, pdf] of await samples()) writeFileSync(join(out, name), pdf)
for (const lang of Object.keys(LOCALES)) cpSync(`src/site/preview/${picture(lang)}`, join(out, picture(lang)))
cpSync('src/site/film', join(out, 'film'), { recursive: true })
if (!elsewhere) {
  cpSync('dist', join(out, 'program'), { recursive: true, filter: f => !/\.(br|gz)$/.test(f) })
}
if (ADDRESS) {
  const open = all.filter(p => !p.hidden)
  const others = p => (Object.keys(p.langs).length > 1 ? Object.entries(p.langs).map(([l, path]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${address(path)}"/>`).join('') : '')
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${open.map(p => `<url><loc>${address(p.path)}</loc>${others(p)}</url>`).join('\n')}\n</urlset>\n`)
}
writeFileSync(join(out, 'robots.txt'), `User-agent: *\nDisallow:\n${ADDRESS ? `\nSitemap: ${ADDRESS}/sitemap.xml\n` : ''}`)
console.log(`${folder}: ${all.length} pages${ADDRESS ? ` for ${ADDRESS}` : ', without an address (VITE_SITE)'}`)

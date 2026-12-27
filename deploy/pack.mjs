#!/usr/bin/env node
// Makes the built folders ready for any web server: packed copies for servers that send them,
// headers for Cloudflare and settings for Apache. "npm run site" (in web/) ends with this.
//   node deploy/pack.mjs             web/dist (the program) and web/dist-site (the public site)
//   node deploy/pack.mjs <folder>    this one
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const here = path => fileURLToPath(new URL(path, import.meta.url))
const built = process.argv[2] ? [process.argv[2]] : ['../web/dist', '../web/dist-site'].map(here).filter(d => existsSync(join(d, 'index.html')))
if (!built.length || !existsSync(join(built[0], 'index.html'))) {
  console.error(`${built[0] ?? 'web/dist'} içinde index.html yok. Önce siteyi derleyin: docs/kurulum/README.md, "Derlemek".`)
  process.exit(1)
}

const SETTINGS = ['cloudflare/_headers', 'cloudflare/.assetsignore', 'apache/.htaccess']
/** Some hosts list what stands in a folder without an opening page. "Options -Indexes" would end
 *  that, but a host that does not allow "Options" in .htaccess then answers everything with an
 *  error. So those folders get a page that says nothing and goes on. */
const onward = to => `<!doctype html>\n<meta charset="utf-8">\n<meta name="robots" content="noindex">\n<meta http-equiv="refresh" content="0; url=${to}">\n<title></title>\n`

/** The settings, fitted to where the folder will stand. */
function settle(dist) {
  for (const extra of SETTINGS) copyFileSync(here(extra), join(dist, basename(extra)))
  // The site's page for missing addresses knows the folder it stands in (VITE_SITE).
  const missing = join(dist, '404.html'), up = existsSync(missing) && /<html[^>]* data-up="(\/[^"]*)"/.exec(readFileSync(missing, 'utf8'))?.[1]
  const access = join(dist, '.htaccess')
  if (up) writeFileSync(access, readFileSync(access, 'utf8').replace(/^ErrorDocument 404 .*$/m, `ErrorDocument 404 ${up}404.html`))
  for (const [folder, to] of [['assets', '../'], ['program/assets', '../../']]) {
    if (existsSync(join(dist, folder))) writeFileSync(join(dist, folder, 'index.html'), onward(to))
  }
  // Those of the root hold below program/ too; a second copy there could only disagree.
  for (const extra of SETTINGS) rmSync(join(dist, 'program', basename(extra)), { force: true })
}

const kb = n => `${Math.round(n / 1000).toLocaleString('tr')} kB`
for (const dist of built) {
  settle(dist)
  const files = readdirSync(dist, { recursive: true }).map(f => join(dist, f)).filter(f => /\.(html|js|css|wasm|json|svg|ttf|txt|xml)$/.test(f) && statSync(f).isFile())
  let plain = 0, packed = 0
  for (const file of files) {
    const data = readFileSync(file)
    const br = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } })
    // A copy that is hardly smaller is not worth its place.
    const small = br.length < data.length * 0.9
    if (small) { writeFileSync(`${file}.br`, br); writeFileSync(`${file}.gz`, gzipSync(data, { level: 9 })) }
    plain += data.length
    packed += small ? br.length : data.length
  }
  console.log(`${relative(process.cwd(), dist) || dist} yayına hazır: ${files.length} metin ve program dosyası, ${kb(plain)}, sıkışık ${kb(packed)}`)
}

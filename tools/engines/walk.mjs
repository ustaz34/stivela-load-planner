// The finished site and program in Safari's engine and in Firefox: what differs there breaks
// without a word in the tests, which run in Chromium. Before a new version goes out:
//
//   cd web && npm run site && cd ..
//   apt-get install webkit2gtk-driver xvfb          # once; Firefox from mozilla.org
//   node tools/engines/walk.mjs webkit
//   node tools/engines/walk.mjs firefox /path/to/firefox/firefox
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '../../deploy/serve.mjs'
import { drive, wait } from './drive.mjs'

const [kind, program] = process.argv.slice(2), MADE = fileURLToPath(new URL('../../web/dist-site', import.meta.url))
if (!drive[kind] || (kind === 'firefox' && !program)) { console.error('node tools/engines/walk.mjs webkit | firefox /path/to/firefox'); process.exit(2) }
if (!existsSync(MADE)) { console.error('Build the site first: cd web && npm run site'); process.exit(2) }

/** In front of every page: notes what goes wrong, and keeps the files the page hands out. */
const NOTES = `(() => {
  const wrong = window.__wrong = [], files = window.__files = [], blobs = new Map()
  addEventListener('error', e => wrong.push(e.message || 'missing: ' + (e.target.src || e.target.href)), true)
  addEventListener('unhandledrejection', e => wrong.push('promise: ' + e.reason))
  addEventListener('securitypolicyviolation', e => wrong.push('policy: ' + e.violatedDirective + ' ' + e.blockedURI))
  const make = URL.createObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click
  URL.createObjectURL = b => { const u = make(b); blobs.set(u, b); return u }
  HTMLAnchorElement.prototype.click = function () { const b = this.download && blobs.get(this.href); if (!b) return click.call(this); b.slice(0, 5).text().then(head => files.push({ name: this.download, size: b.size, head })) }
})()`
const folder = mkdtempSync(join(tmpdir(), 'site-')), PORT = 4970, BASE = `http://127.0.0.1:${PORT}`
cpSync(MADE, folder, { recursive: true })
const inner = serve(folder).listen(PORT + 1, '127.0.0.1')
const outer = http.createServer((q, a) => {
  if (q.url === '/notes.js') return a.writeHead(200, { 'content-type': 'text/javascript' }).end(NOTES)
  q.pipe(http.request({ port: PORT + 1, path: q.url, method: q.method, headers: { ...q.headers, 'accept-encoding': 'identity' } }, i => {
    const page = /text\/html/.test(i.headers['content-type'] ?? ''), { 'content-length': _, etag: __, ...headers } = i.headers
    if (!page) { a.writeHead(i.statusCode, i.headers); return i.pipe(a) }
    i.setEncoding('utf8').toArray().then(t => a.writeHead(i.statusCode, headers).end(t.join('').replace('<head>', '<head><script src="/notes.js"></script>')))
  }))
}).listen(PORT, '127.0.0.1')

const w = await drive[kind]({ port: 4990, display: ':99', program })
let faults = 0
const check = (what, right, more = '') => { if (!right) faults++; console.log(`${right ? '✓' : '✗'} ${what}${right || !more ? '' : `: ${typeof more === 'string' ? more : JSON.stringify(more)}`}`) }
/** Waits until the page says yes, at most `s` seconds. */
const until = async (f, s = 30, ...args) => { for (let t = 0; t < s * 4; t++) { if (await w.run(f, ...args)) return true; await wait(250) } return false }
const press = async (name, within = 'body') => check(`«${name}» is there`, await until((name, within) => {
  const b = [...document.querySelectorAll(`${within} :is(button, a, [role=tab])`)].filter(e => e.offsetParent).find(e => [e.getAttribute('aria-label'), e.textContent].some(t => t?.trim() === name))
  if (!b || b.disabled) return false
  b.click()
  return true
}, 20, name, within))
const ready = () => until(() => document.documentElement.dataset.ready === 'yes', 15)
const clean = async what => { const wrong = await w.run(() => window.__wrong?.splice(0) ?? []); check(`${what} without errors`, !wrong.length, wrong) }
const notice = () => w.run(() => [...document.querySelectorAll('.toast')].some(t => /Yeni sürüm/.test(t.textContent)))
const planned = () => until(() => /\d/.test(document.querySelector('#panel')?.textContent ?? '') && !/aranıyor/.test(document.body.textContent), 60)

try {
  console.log(w.name)
  const pages = ['', 'en/', 'de/', ...readdirSync(folder, { withFileTypes: true }).filter(d => d.isDirectory() && !['en', 'de', 'program', 'assets'].includes(d.name) && existsSync(join(folder, d.name, 'index.html'))).map(d => `${d.name}/`)]
  for (const [width, height] of [[390, 800], [1360, 850]]) {
    await w.go(`${BASE}/`); await w.size(width, height)
    const bad = []
    for (const p of pages) {
      await w.go(`${BASE}/${p}`)
      await ready(); await wait(500)
      const seen = await w.run(() => ({ wrong: window.__wrong, wide: document.documentElement.scrollWidth - innerWidth, ready: document.documentElement.dataset.ready }))
      if (seen.wrong.length || seen.wide > 0 || seen.ready !== 'yes') bad.push([p || '/', seen])
    }
    check(`${pages.length} pages at ${await w.run(() => innerWidth)} px without errors, none wider than the window`, !bad.length, bad)
  }

  await w.go(`${BASE}/program/`)
  check('the program plans its sample', await planned())
  check('and says that it is one', await until(() => !!document.querySelector('.tour-card'), 10))
  await press('Örneğe bakayım', '.tour-card')
  await wait(3000)
  check('a first visit hears nothing of a newer version', !(await notice()))
  await clean('the first visit')

  // A list goes to the clipboard through a field of its own.
  await w.go(`${BASE}/`); await ready()
  await w.run(t => { const e = document.body.insertBefore(document.createElement('textarea'), document.body.firstChild); e.value = t; e.focus(); e.select() }, 'Ürün\tEbat\tAdet\tAğırlık (kg)\nHavlu\t60x40x40\t120\t14\nSeramik\t120x80x140\t14\t620')
  await w.press('ctrl+c')
  await w.go(`${BASE}/program/`); await planned()
  await w.run(() => document.activeElement?.blur())
  await w.press('ctrl+v')
  check('a list pasted with the keys is read', await until(() => /134/.test(document.querySelector('[role=dialog]')?.textContent ?? ''), 10))
  await press('Listeyi al', '[role=dialog]')
  check('and planned', (await until(() => /134/.test(document.querySelector('#panel')?.textContent ?? ''), 30)) && (await planned()))
  for (const tab of ['Denge', 'Bağlama', 'Koli', 'Fren', 'Özet']) { await press(tab, '[role=tablist]'); await wait(1200) }
  await clean('the tabs')

  await press('Rapor al')
  await until(() => /Sayfa 1/.test(document.querySelector('[role=dialog]')?.textContent ?? ''), 40)
  await press('PDF indir', '[role=dialog]')
  await until(() => window.__files.length, 30)
  const [pdf] = await w.run(() => window.__files)
  check('the report is a PDF', pdf?.head === '%PDF-', pdf)
  await press('Kapat', '[role=dialog]'); await wait(700)
  await press('Paylaş')
  await until(() => document.querySelector('[role=dialog] input[readonly]')?.value, 20)
  const link = await w.run(() => document.querySelector('[role=dialog] input[readonly]').value)
  await clean('report and link')
  await w.go('about:blank'); await w.go(link)
  await press('Yüklemeye başla', '.dock')
  check('the loader sees the first block', await until(() => /Blok 1/.test(document.querySelector('.dock')?.textContent ?? ''), 10))
  await clean('the loading page')

  const worker = join(folder, 'program/sw.js'), code = readFileSync(worker, 'utf8')
  writeFileSync(worker, code.replace(/const VERSION = '[^']+'/, "const VERSION = 'newer'"))
  await w.go(`${BASE}/program/?later`)
  let told = false
  for (let t = 0; t < 40 && !told; t++) { await wait(500); told = await notice() }
  check('a later visit is told of a newer version', told)
  await w.run(() => { window.__before = true })
  await press('Yenile', '.toast')
  check('and gets it after a reload', await until(() => !window.__before, 15))

  await planned()
  inner.closeAllConnections(); outer.closeAllConnections(); inner.close(); outer.close()
  await w.go(`${BASE}/program/`).catch(() => {})
  check('without internet the program plans', await planned())
} catch (e) { check('the walk came to its end', false, String(e)) } finally {
  await w.end()
  inner.close(); outer.close()
  rmSync(folder, { recursive: true, force: true })
}
console.log(faults ? `${faults} faults` : 'all right')
process.exit(faults ? 1 : 0)

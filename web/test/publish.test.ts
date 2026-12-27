// Publishing the site: what deploy/pack.mjs leaves in a folder, and what an Apache makes of it
// where this machine has one.
// @ts-nocheck: the types here are those of a browser, not of Node.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Each of these starts programs of its own, which takes its time on a busy machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const deploy = fileURLToPath(new URL('../../deploy/', import.meta.url))
const at = mkdtempSync(join(tmpdir(), 'publish-'))
afterAll(() => rmSync(at, { recursive: true, force: true }))

/** A few small files that stand for the built site. `up` is what the 404 page says of its folder. */
function site(folder: string, address: string, up = '/') {
  const put = (file: string, text: string) => { mkdirSync(dirname(join(folder, file)), { recursive: true }); writeFileSync(join(folder, file), text) }
  const page = (mark: string, script: string) => `<!doctype html>\n<html lang="tr">\n<head><script src="${script}first-1a.js"></script><script type="module" src="${script}assets/a-1.js"></script></head>\n<body><div ${mark}></div></body></html>\n`
  put('index.html', page('id="site"', './'))
  put('konteynere-kac-koli-sigar/index.html', page('data-island="x"', '../'))
  put('404.html', `<!doctype html>\n<html lang="tr" data-up="${up}">\n<head><link rel="stylesheet" href="${up}assets/a-1.css"></head><body><h1>Bu adreste sayfa yok</h1></body></html>\n`)
  put('program/index.html', '<!doctype html><script src="./start.js"></script><script type="module" src="./assets/b-1.js"></script><div id="app"></div>')
  put('program/start.js', '')
  put('program/sw.js', 'const FILES = ["assets/b-1.js","assets/engine-1.wasm"]')
  put('program/assets/b-1.js', `export const b = '${'b'.repeat(3000)}'`)
  put('program/assets/engine-1.wasm', '\0asm')
  put('assets/a-1.js', 'export {}')
  put('assets/a-1.css', 'body { margin: 0 }')
  put('first-1a.js', '')
  put('robots.txt', 'User-agent: *\n')
  put('sitemap.xml', `<urlset><url><loc>${address}</loc></url></urlset>`)
  return folder
}
const pack = (folder: string) => expect(spawnSync(process.execPath, [join(deploy, 'pack.mjs'), folder], { encoding: 'utf8' }).status).toBe(0)

describe('the packed folder', () => {
  it('writes the folder of the site into ErrorDocument, and leaves it alone at the root', () => {
    for (const [up, line] of [['/plan/', 'ErrorDocument 404 /plan/404.html'], ['/a/b/', 'ErrorDocument 404 /a/b/404.html'], ['/', 'ErrorDocument 404 /404.html']]) {
      const folder = site(mkdtempSync(join(at, 'up-')), 'https://x.example/', up)
      pack(folder)
      expect(readFileSync(join(folder, '.htaccess'), 'utf8').match(/^ErrorDocument.*$/gm)).toEqual([line])
    }
  })

  it('gives the folders without an opening page one that leads home, and keeps one copy of the settings', () => {
    const folder = site(mkdtempSync(join(at, 'bare-')), 'https://x.example/')
    writeFileSync(join(folder, 'program/.htaccess'), 'old')
    pack(folder)
    const leads = (file: string) => /http-equiv="refresh" content="0; url=([^"]*)"/.exec(readFileSync(join(folder, file), 'utf8'))![1]
    // From /assets/ and from /program/assets/ to the root of the site.
    expect([leads('assets/index.html'), leads('program/assets/index.html')]).toEqual(['../', '../../'])
    expect(existsSync(join(folder, 'program/.htaccess'))).toBe(false)
    // "Options" makes a host that forbids it answer everything with an error.
    expect(readFileSync(join(folder, '.htaccess'), 'utf8')).not.toMatch(/^\s*Options\b/m)
  })

  it('is what "npm run site" ends with', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    expect(scripts.site).toMatch(/node tools\/site\.mjs && node \.\.\/deploy\/pack\.mjs$/)
  })
})

const APACHE = '/usr/sbin/apache2'
const freePort = () => new Promise<number>(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })

describe.skipIf(!existsSync(APACHE))('the site in a folder of an Apache', () => {
  const root = join(at, 'apache/htdocs'), folder = join(root, 'plan'), conf = join(at, 'apache/httpd.conf')
  let origin = ''
  const apache = (what: string) => spawnSync(APACHE, ['-f', conf, '-k', what], { encoding: 'utf8' })
  beforeAll(async () => {
    const port = await freePort(), run = join(at, 'apache')
    origin = `http://127.0.0.1:${port}`
    pack(site(folder, `${origin}/plan/`, '/plan/'))
    const modules = ['mpm_event', 'authz_core', 'dir', 'mime', 'headers', 'rewrite', 'deflate', 'filter', 'autoindex']
    writeFileSync(conf, [
      'ServerRoot /etc/apache2', 'ServerName localhost', `Listen 127.0.0.1:${port}`, `PidFile ${run}/pid`, `DefaultRuntimeDir ${run}`, `ErrorLog ${run}/error.log`, `Mutex file:${run} default`,
      ...modules.map(m => `LoadModule ${m}_module /usr/lib/apache2/modules/mod_${m}.so`),
      'TypesConfig /etc/mime.types', `DocumentRoot ${root}`, `<Directory ${root}>`, ' AllowOverride All', ' Options Indexes FollowSymLinks', ' Require all granted', '</Directory>', 'DirectoryIndex index.html', '',
    ].join('\n'))
    // Its workers may run as another user, who has to reach the files.
    spawnSync('chmod', ['-R', 'a+rX', at])
    expect(apache('start').status).toBe(0)
    for (let i = 0; i < 50 && !(await fetch(origin).catch(() => null)); i++) await new Promise(r => setTimeout(r, 100))
  })
  afterAll(() => { apache('stop') })

  it('sends the site packed, kept for long and with its security policy', async () => {
    const page = await fetch(`${origin}/plan/`), code = await fetch(`${origin}/plan/program/assets/b-1.js`), wasm = await fetch(`${origin}/plan/program/assets/engine-1.wasm`)
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect([code.headers.get('content-encoding'), code.headers.get('cache-control')]).toEqual([expect.stringMatching(/br|gzip/), expect.stringContaining('immutable')])
    expect(wasm.headers.get('content-type')).toBe('application/wasm')
  })

  it('shows the folder’s own page for a missing address, and lists no folder', async () => {
    const lost = await fetch(`${origin}/plan/bu/yok/`)
    expect([lost.status, /data-up="\/plan\/"/.test(await lost.text())]).toEqual([404, true])
    for (const path of ['assets/', 'program/assets/', 'assets', 'program/assets']) {
      const answer = await fetch(`${origin}/plan/${path}`)
      expect([answer.status, await answer.text()], path).toEqual([200, expect.not.stringMatching(/Index of|a-1\.js|b-1\.js/)])
    }
  })
})

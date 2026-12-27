// WebKit and Firefox by their own remote controls, with the same few calls for both. Playwright
// brings browsers of its own making for these two; this takes the ones people have.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const MINI = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'
export const wait = ms => new Promise(r => setTimeout(r, ms))
const CTRL = '\uE009'

/** A screen that nobody sees, and the surroundings of a browser on it. */
function room(display) {
  const env = { ...process.env, DISPLAY: display, LIBGL_ALWAYS_SOFTWARE: '1', WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', NO_AT_BRIDGE: '1', MOZ_CRASHREPORTER_DISABLE: '1', LANG: 'C.UTF-8', LANGUAGE: 'tr' }
  for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']) delete env[k]
  return { env, screen: spawn('Xvfb', [display, '-screen', '0', '1920x1400x24', '+extension', 'GLX'], { stdio: 'ignore' }) }
}

/** `run(f, ...args)` calls a function in the page; it may be async and has to give plain data. */
async function webkit({ port, display }) {
  const { env, screen } = room(display)
  await wait(1200)
  const driver = spawn('WebKitWebDriver', [`--port=${port}`], { env, stdio: 'ignore' })
  await wait(800)
  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(90_000) })
      .catch(e => { throw new Error(`no answer to ${path} ${JSON.stringify(body?.url ?? body ?? '').slice(0, 200)}: ${e.message}`) })
    const { value } = await r.json()
    if (value?.error) throw new Error(`${path}: ${value.message || value.error}`)
    return value
  }
  const made = await call('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: MINI, args: ['--automation'] } } } })
  const at = `/session/${made.sessionId}`, post = (path, body = {}) => call('POST', at + path, body)
  await post('/timeouts', { script: 120_000, pageLoad: 60_000 })
  const run = async (f, ...args) => {
    const r = await post('/execute/async', { script: `const done = arguments[arguments.length - 1]; Promise.resolve((${f})(...[...arguments].slice(0, -1))).then(v => done({ v }), e => done({ e: String(e) }))`, args })
    if (r.e) throw new Error(r.e)
    return r.v ?? null
  }
  return {
    name: `WebKitGTK ${made.capabilities.browserVersion}`, run,
    go: url => post('/url', { url }),
    raw: path => call('GET', `${at}/${path}`),
    // The window has a bar and a least width of its own.
    size: async (width, height) => { await post('/window/rect', { width, height }); const w = await run(() => innerWidth); if (w !== width) await post('/window/rect', { width: width - (w - width), height }) },
    press: (...keys) => post('/actions', { actions: [{ type: 'key', id: 'k', actions: strokes(keys) }] }),
    end: async () => { await call('DELETE', at).catch(() => {}); driver.kill(); screen.kill() },
  }
}

async function firefox({ port, display, program }) {
  const { env, screen } = room(display), home = mkdtempSync(join(tmpdir(), 'engines-'))
  const quiet = { 'webgl.force-enabled': true, 'intl.accept_languages': 'tr-TR,tr', 'network.proxy.type': 0, 'datareporting.policy.dataSubmissionEnabled': false, 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'app.update.enabled': false, 'app.normandy.enabled': false, 'network.captive-portal-service.enabled': false, 'network.connectivity-service.enabled': false, 'services.settings.server': 'data:,' }
  writeFileSync(join(home, 'user.js'), Object.entries(quiet).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'))
  const its = spawn(program, ['--no-remote', '--profile', home, `--remote-debugging-port=${port}`, 'about:blank'], { env: { ...env, HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] })
  await new Promise((ok, no) => { its.stderr.on('data', b => { if (/BiDi listening/.test(b)) ok() }); its.on('exit', () => no(new Error('Firefox ended'))); setTimeout(no, 40_000, new Error('Firefox did not start')) })
  const line = new WebSocket(`ws://127.0.0.1:${port}/session`), open = new Map()
  await new Promise((ok, no) => { line.onopen = ok; line.onerror = () => no(new Error('no line to Firefox')) })
  line.onmessage = m => { const j = JSON.parse(m.data), w = open.get(j.id); open.delete(j.id); if (w) j.type === 'error' ? w.no(new Error(`${j.error}: ${j.message}`)) : w.ok(j.result) }
  let id = 0
  const call = (method, params = {}) => new Promise((ok, no) => { open.set(++id, { ok, no }); line.send(JSON.stringify({ id, method, params })) })
  const { capabilities } = await call('session.new', { capabilities: {} }), { contexts: [{ context }] } = await call('browsingContext.getTree')
  return {
    name: `Firefox ${capabilities.browserVersion}`,
    run: async (f, ...args) => {
      const r = await call('script.callFunction', { functionDeclaration: `async t => JSON.stringify((await (${f})(...JSON.parse(t))) ?? null)`, arguments: [{ type: 'string', value: JSON.stringify(args) }], awaitPromise: true, target: { context } })
      if (r.type === 'exception') throw new Error(r.exceptionDetails.text)
      return JSON.parse(r.result.value)
    },
    go: url => call('browsingContext.navigate', { context, url, wait: 'complete' }),
    size: (width, height) => call('browsingContext.setViewport', { context, viewport: { width, height } }),
    press: (...keys) => call('input.performActions', { context, actions: [{ type: 'key', id: 'k', actions: strokes(keys) }] }),
    end: async () => { await call('browser.close').catch(() => {}); line.close(); await wait(500); its.kill(); screen.kill(); rmSync(home, { recursive: true, force: true }) },
  }
}

/** 'ctrl+c' and single keys, as presses and releases. */
const strokes = keys => keys.flatMap(k => {
  const list = k.split('+').map(x => (x === 'ctrl' ? CTRL : x))
  return [...list.map(value => ({ type: 'keyDown', value })), ...list.toReversed().map(value => ({ type: 'keyUp', value }))]
})

export const drive = { webkit, firefox }

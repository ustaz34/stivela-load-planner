// Pictures of a running page for a quick look.
//   node dev/shot.mjs 'http://127.0.0.1:5199/dev/part.html?panel=summary' out.png [--w 430] [--h 900] [--dpr 1]
//        [--no3d] [--dark] [--lang tr-TR] [--touch] [--gl] [--wait 500] [--full] [--eval 'js expression'] [--click 'css selector']...
// --gl draws WebGL in software: needed for the 3D view, much slower. --no3d switches WebGL off,
// so that the whole program (?part=app) shows its flat drawing and is ready in a few seconds.
import { createRequire } from 'module'
let pw
try { pw = createRequire(process.cwd() + '/')('playwright') } catch { /* said below */ }
if (!pw) { console.error('Playwright not found'); process.exit(1) }
const [url, out, ...rest] = process.argv.slice(2)
const o = { w: 430, h: 900, dpr: 1, lang: 'tr-TR', wait: 500, click: [] }
for (let i = 0; i < rest.length; i++) {
  const k = rest[i].replace(/^--/, '')
  if (['dark', 'touch', 'gl', 'no3d', 'full'].includes(k)) o[k] = true
  else if (k === 'click') o.click.push(rest[++i])
  else o[k] = rest[++i]
}
const b = await pw.chromium.launch({ args: o.gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : o.no3d ? ['--disable-gpu', '--disable-3d-apis'] : ['--disable-gpu'] })
const c = await b.newContext({ viewport: { width: +o.w, height: +o.h }, deviceScaleFactor: +o.dpr, locale: o.lang, colorScheme: o.dark ? 'dark' : 'light', hasTouch: !!o.touch, isMobile: !!o.touch })
const p = await c.newPage()
p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) console.log(m.type(), m.text().slice(0, 600)) })
p.on('pageerror', e => console.log('pageerror', String(e.stack || e).slice(0, 900)))
await p.goto(url)
await p.waitForFunction(() => document.documentElement.dataset.ready || document.title === 'ready', null, { timeout: 60000 })
if (o.eval) console.log(JSON.stringify(await p.evaluate(o.eval)))
for (const s of o.click) { await p.locator(s).first().click({ timeout: 5000 }); await p.waitForTimeout(150) }
await p.waitForTimeout(+o.wait)
await p.screenshot({ path: out, fullPage: !!o.full, timeout: 60000 })
await b.close()

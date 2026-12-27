#!/usr/bin/env node
// Draws the pictures that appear when somebody sends an address of the site in a chat:
// src/site/preview/preview.png and one for each other language, 1200 × 630. They are the
// opening page itself: its name, its heading and the loaded trailer of its 3D view.
//   node tools/site.mjs && node tools/preview.mjs     needs Playwright with Chromium
// Run again after the heading, the mark or the 3D view has changed; site.mjs copies them.
import { createRequire } from 'module'
import { writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { crc32, deflateSync } from 'zlib'
import { serve } from '../../deploy/serve.mjs'

const here = p => fileURLToPath(new URL(p, import.meta.url))
let pw
try { pw = createRequire(process.cwd() + '/')('playwright') } catch { /* said below */ }
if (!pw) { console.error('Playwright not found'); process.exit(1) }

/** The picture with 256 colours: a third of the size, and nobody sees it in a chat. The
 *  colours are found by cutting the box of the widest spread in halves (median cut). */
function indexed(rgba, width, height) {
  const count = new Map()
  for (let i = 0; i < rgba.length; i += 4) { const c = rgba[i] << 16 | rgba[i + 1] << 8 | rgba[i + 2]; count.set(c, (count.get(c) ?? 0) + 1) }
  const part = (c, k) => c >> (16 - 8 * k) & 255
  const spread = box => [0, 1, 2].map(k => { let lo = 255, hi = 0; for (const [c] of box) { lo = Math.min(lo, part(c, k)); hi = Math.max(hi, part(c, k)) } return [hi - lo, k] }).sort((a, b) => b[0] - a[0])[0]
  const sized = box => ({ box, wide: spread(box), pixels: box.reduce((n, e) => n + e[1], 0) })
  const boxes = [sized([...count])]
  while (boxes.length < 256) {
    const worst = boxes.filter(b => b.box.length > 1).sort((a, b) => b.wide[0] * Math.sqrt(b.pixels) - a.wide[0] * Math.sqrt(a.pixels))[0]
    if (!worst) break
    worst.box.sort((a, b) => part(a[0], worst.wide[1]) - part(b[0], worst.wide[1]))
    let at = 0, seen = 0
    while (at < worst.box.length - 1 && seen < worst.pixels / 2) seen += worst.box[at++][1]
    boxes.splice(boxes.indexOf(worst), 1, sized(worst.box.slice(0, at)), sized(worst.box.slice(at)))
  }
  const palette = boxes.map(b => [0, 1, 2].map(k => Math.round(b.box.reduce((n, [c, m]) => n + part(c, k) * m, 0) / b.pixels)))
  const of = new Map(boxes.flatMap((b, i) => b.box.map(([c]) => [c, i])))
  // Each line begins with the number of its filter, none.
  const lines = Buffer.alloc((width + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; lines[y * (width + 1) + 1 + x] = of.get(rgba[i] << 16 | rgba[i + 1] << 8 | rgba[i + 2]) }
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 3, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', deflateSync(lines, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** The pixels of a screenshot, read by the browser that took it. */
const pixels = (page, png) => page.evaluate(async data => {
  const img = new Image()
  img.src = `data:image/png;base64,${data}`
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d')
  g.drawImage(img, 0, 0)
  return { width: img.width, height: img.height, data: btoa(Array.from(g.getImageData(0, 0, c.width, c.height).data, v => String.fromCharCode(v)).join('')) }
}, png.toString('base64'))

const server = serve(here('../dist-site'))
await new Promise(done => server.listen(0, '127.0.0.1', done))
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  for (const [lang, path, file] of [['tr', '', 'preview.png'], ['en', 'en/', 'preview-en.png'], ['de', 'de/', 'preview-de.png']]) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, locale: lang, colorScheme: 'light', reducedMotion: 'reduce' })
    await page.goto(`http://127.0.0.1:${server.address().port}/${path}`)
    await page.locator('.hero-live').getByText('%').waitFor({ timeout: 180_000 })
    // Name and heading alone; everything that asks to be pressed goes. The policy of the site
    // refuses a style element, not a style set by a script.
    await page.evaluate(() => {
      const text = document.querySelector('.hero-text'), mark = document.querySelector('.top-mark .logo').cloneNode(true), title = text.querySelector('h1')
      text.replaceChildren(mark, title)
      for (const e of document.querySelectorAll('.top, .elsewhere')) e.style.display = 'none'
      document.querySelector('.story-stage').style.cssText = 'top:0;height:100svh'
      document.querySelector('.chapter.hero').style.cssText = 'min-height:100svh;margin-top:-100svh;padding:0 48px'
      mark.style.cssText = 'display:flex;margin-bottom:28px;color:#fff'
      mark.querySelector('.logo-word').style.fontSize = '68px'
      for (const s of mark.querySelectorAll('svg')) { s.setAttribute('width', 76); s.setAttribute('height', 76) }
      title.style.fontSize = '50px'
      text.style.width = '460px'
      dispatchEvent(new Event('resize'))
    })
    // The camera finds its place for the new size.
    await page.waitForTimeout(6000)
    const out = here(`../src/site/preview/${file}`)
    const shot = await page.screenshot({ timeout: 120_000 })
    // A page of its own: the policy of the site lets no script read a data address.
    const bare = await browser.newPage()
    const { width, height, data } = await pixels(bare, shot)
    await bare.close()
    const small = indexed(Buffer.from(data, 'base64'), width, height)
    writeFileSync(out, small)
    console.log(file, `${(small.length / 1000).toFixed(0)} kB`)
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}

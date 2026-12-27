#!/usr/bin/env node
// Makes the film that shows what the program does, from the program itself:
//
//   node tools/film/film.mjs [--publish] [--cover] [--langs tr,en,de] [--still 3,8,14] [--from 28 --to 40] [--jobs 2] [--site https://…] [--out folder]
//
// 1920 × 1080, 30 pictures a second, H.264, with music and noises that sound.mjs works out. Without
// --still it writes one film for every language, and the 3D view, the same in all of them, is
// drawn once. --still writes only the pictures of those seconds, to judge the design without
// waiting; --from and --to draw a part, without sound.
// --publish puts what has been drawn where site and README take it from: two sizes, a picture
// before the start, and a short loop. --cover draws the pictures for the head of the README and for
// links in chats.
// Needs web/node_modules, the built site (npm run site in web/, for the phone and the report), the
// Chromium of Playwright, ffmpeg and pdftoppm. The 3D view is drawn in software: count on a quarter of an hour.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { serve } from '../../deploy/serve.mjs'
import { score } from './sound.mjs'

const root = path => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const { chromium } = createRequire(root('web/package.json'))('playwright')
const GPU = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const LOCALE = { tr: 'tr-TR', en: 'en-GB', de: 'de-DE' }
/** Where the menu and its entry for the loading dock are found. */
const DOCK = { tr: ['Menü', 'Depo modu'], en: ['Menu', 'Loading dock'], de: ['Menü', 'Verladeansicht'] }
const REPORT = { tr: 'ornek-rapor.pdf', en: 'en/sample-report.pdf', de: 'de/beispielbericht.pdf' }

const open = async folder => {
  const server = serve(folder)
  await new Promise(ready => server.listen(0, '127.0.0.1', ready))
  return { at: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}

/** The page that draws, built once for a run into `folder`. */
async function build(folder) {
  const { build } = await import(pathToFileURL(root('web/node_modules/vite/dist/node/index.js')).href)
  await build({
    configFile: false, root: root('tools/film/page'), base: './', publicDir: false, logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    worker: { format: 'es' },
    build: { outDir: folder, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 3000 },
  })
}

/** Pictures of the real thing: the loading dock on a phone, and two pages of the sample report.
 *  Kept in target/, so that a second run does not take them again. */
async function papers(langs, folder) {
  mkdirSync(folder, { recursive: true })
  const site = root('web/dist-site'), missing = langs.filter(l => !existsSync(join(folder, `dock-${l}-5.png`)) || !existsSync(join(folder, `report-${l}-2.png`)))
  if (!missing.length) return
  if (!existsSync(join(site, 'program/index.html'))) throw new Error('web/dist-site is missing: cd web && npm run site')
  const server = await open(site), browser = await chromium.launch({ args: GPU })
  try {
    for (const l of missing) {
      execFileSync('pdftoppm', ['-r', '110', '-f', '1', '-l', '2', '-png', join(site, REPORT[l]), join(folder, `report-${l}`)])
      const context = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: LOCALE[l] })
      // The welcome of a first visit would stand in front of the menu.
      await context.addInitScript(() => localStorage.setItem('loadplan.tour', '"seen"'))
      const page = await context.newPage()
      await page.goto(`${server.at}program/`)
      await page.waitForFunction(() => document.documentElement.dataset.ready)
      // The search goes on for some seconds after the first plan.
      await page.waitForTimeout(12_000)
      await page.getByRole('button', { name: DOCK[l][0] }).click()
      await page.locator('.menu-list').getByRole('button', { name: DOCK[l][1] }).click()
      await page.locator('.dock-hands .main').waitFor()
      for (let n = 1; n <= 5; n++) {
        await page.locator('.dock-hands .main').click()
        // In software the 3D view may take its time; until then its place is one flat colour.
        const file = join(folder, `dock-${l}-${n}.png`)
        // Two equal pictures: it is there, and the camera has come to rest.
        let size = 0, last = -1
        for (let i = 0; i < 24 && (size < 250_000 || size !== last); i++) { await page.waitForTimeout(1500); last = size; size = (await page.screenshot({ path: file })).length }
        if (size < 250_000) { rmSync(file); throw new Error(`the 3D view of ${file} did not come`) }
      }
      await context.close()
    }
  } finally { await browser.close(); server.close() }
}
/** A browser with the drawing page in it. */
async function studio(at, langs, site) {
  const browser = await chromium.launch({ args: GPU })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), faults = []
  page.on('pageerror', e => faults.push(e.message))
  page.on('console', m => { if (m.type() === 'error') faults.push(m.text()) })
  await page.goto(`${at}?${new URLSearchParams({ langs: langs.join(), site })}`)
  await page.waitForFunction(() => window.film)
  const info = await page.evaluate(async () => { const { frame, cover, ...rest } = await window.film; return rest }).catch(e => { throw new Error([e.message, ...faults].join('\n')) })
  return { page, info, faults, close: () => browser.close() }
}
const bytes = url => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')

function ffmpeg(args, piped = false) {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [piped ? 'pipe' : 'ignore', 'inherit', 'inherit'] })
  const end = once(p, 'close').then(([code]) => { if (code) throw new Error(`ffmpeg ended with ${code}`) })
  end.catch(() => {})
  return { p, end }
}
/** Pictures come as JPEG, full range BT.601; players expect limited range BT.709. */
const COLOUR = ['-vf', 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=limited,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']

/** Pictures `from` to `to`, one file for every language, nearly without loss. */
async function part(s, langs, from, to, files, tick) {
  const out = langs.map((_, i) => ffmpeg(['-f', 'image2pipe', '-framerate', String(s.info.fps), '-c:v', 'mjpeg', '-i', '-', ...COLOUR, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-threads', '1', files[i]], true))
  try {
    for (let i = from; i < to; i++) {
      const pictures = await s.page.evaluate(async i => (await window.film).frame(i), i)
      for (const [n, { p, end }] of out.entries()) if (!p.stdin.write(bytes(pictures[n]))) await Promise.race([once(p.stdin, 'drain'), end])
      tick()
    }
    for (const { p } of out) p.stdin.end()
    await Promise.all(out.map(o => o.end))
  } catch (fault) { for (const { p } of out) p.kill('SIGKILL'); throw fault }
}

async function film(at, langs, site, to, jobs, range) {
  const work = mkdtempSync(join(tmpdir(), 'film-')), began = Date.now(), studios = []
  try {
    for (let j = 0; j < jobs; j++) studios.push(await studio(at, langs, site))
    const { frames, fps, cues } = studios[0].info, first = range ? Math.round(range[0] * fps) : 0, last = range ? Math.round(range[1] * fps) : frames
    // Small portions, taken by whoever is free: a second of 3D costs many times one of paper.
    const size = 45, portions = []
    for (let i = first; i < last; i += size) portions.push([i, Math.min(last, i + size)])
    const name = (l, i) => join(work, `${l}-${String(i).padStart(3, '0')}.mp4`)
    let count = 0, told = 0, next = 0
    const tick = () => { if (++count * 20 >= (told + 1) * (last - first)) console.log(`${++told * 5} % after ${Math.round((Date.now() - began) / 1000)} s`) }
    await Promise.all(studios.map(async s => { while (next < portions.length) { const i = next++; await part(s, langs, ...portions[i], langs.map(l => name(l, i)), tick) } }))
    const faults = studios.flatMap(s => s.faults)
    if (faults.length) throw new Error(faults.join('\n'))
    const wav = join(work, 'sound.wav')
    if (!range) writeFileSync(wav, score(cues, frames / fps))
    for (const l of langs) {
      const list = join(work, `${l}.txt`), file = join(to, `film-${l}.mp4`)
      writeFileSync(list, portions.map((_, i) => `file '${name(l, i)}'`).join('\n'))
      await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, ...(range ? [] : ['-i', wav, '-c:a', 'aac', '-b:a', '160k']), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-g', '120', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', file]).end
      console.log(`${file}: ${(statSync(file).size / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - began) / 1000)} s`)
    }
  } finally {
    await Promise.all(studios.map(s => s.close()))
    rmSync(work, { recursive: true, force: true })
  }
}

async function stills(at, langs, site, to, seconds) {
  const s = await studio(at, langs, site)
  try {
    console.log(JSON.stringify(s.info))
    for (const t of seconds) for (const [n, url] of (await s.page.evaluate(async t => { const f = await window.film; return f.frame(Math.round(t * f.fps), 'image/jpeg', 0.9) }, t)).entries()) {
      const file = join(to, `${langs[n]}-${String(t).padStart(4, '0')}.jpg`)
      writeFileSync(file, bytes(url))
      console.log(file)
    }
    if (s.faults.length) throw new Error(s.faults.join('\n'))
  } finally { await s.close() }
}

/** The files of the site, and the loop of the README: how the trailer fills up. */
async function publish(l, from) {
  const film = join(from, `film-${l}.mp4`), site = root('web/src/site/film'), loop = root(`docs/resimler/yukleme-${l}.webp`)
  if (!existsSync(film)) throw new Error(`${film} has not been drawn yet`)
  mkdirSync(site, { recursive: true })
  await ffmpeg(['-i', film, '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-profile:v', 'high', '-g', '120', '-c:a', 'copy', '-movflags', '+faststart', join(site, `${l}.mp4`)]).end
  await ffmpeg(['-i', film, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-profile:v', 'high', '-g', '120', '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', join(site, `${l}-720.mp4`)]).end
  await ffmpeg(['-ss', String(POSTER), '-i', film, '-frames:v', '1', '-vf', 'scale=1600:-2:flags=lanczos', '-q:v', '5', join(site, `${l}.jpg`)]).end
  if (l === 'de') return
  for (const [name, at] of [['dingil', 27], ['fren', 38.5], ['depo', 45.5]]) await ffmpeg(['-ss', String(at), '-i', film, '-frames:v', '1', '-vf', 'scale=1200:-2:flags=lanczos', '-q:v', '4', root(`docs/resimler/${name}-${l}.jpg`)]).end
  await ffmpeg(['-ss', '8', '-t', '14', '-i', film, '-vf', 'fps=10,scale=800:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '58', '-compression_level', '6', '-loop', '0', '-an', loop]).end
}
async function covers(at, langs, site) {
  const s = await studio(at, langs, site)
  try {
    for (const l of langs) for (const [name, share] of [[`kapak-${l}`, 0.36], [`paylasim-${l}`, 0.5]])
      writeFileSync(root(`docs/resimler/${name}.jpg`), bytes(await s.page.evaluate(async ([l, share]) => (await window.film).cover(l, share), [l, share])))
  } finally { await s.close() }
}
/** The second whose picture stands there before the film starts. */
const POSTER = 17.4

const { values: o } = parseArgs({ options: {
  publish: { type: 'boolean' }, cover: { type: 'boolean' },
  langs: { type: 'string', default: 'tr,en,de' }, still: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, jobs: { type: 'string', default: '2' },
  site: { type: 'string', default: process.env.VITE_SITE ?? '' }, out: { type: 'string', default: root('target/film') } } })
const langs = o.langs.split(','), to = resolve(o.out), page = mkdtempSync(join(tmpdir(), 'film-page-')), kept = root('target/film/papers')
mkdirSync(to, { recursive: true })
let server
try {
  if (o.publish) { await Promise.all(langs.map(l => publish(l, to))); process.exit() }
  await papers(langs, kept)
  await build(page)
  cpSync(kept, join(page, 'papers'), { recursive: true })
  server = await open(page)
  if (o.cover) await covers(server.at, langs, o.site)
  else if (o.still) await stills(server.at, langs, o.site, to, o.still.split(',').map(Number))
  else await film(server.at, langs, o.site, to, Number(o.jobs), o.from !== undefined ? [Number(o.from), Number(o.to)] : null)
} finally {
  server?.close()
  rmSync(page, { recursive: true, force: true })
}

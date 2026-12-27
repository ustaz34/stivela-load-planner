// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Job } from '../src/report/compose'
import type { Fonts } from '../src/report/font'
import type { Canvas } from '../src/report/foreign'
import type { Ask, Tell } from '../src/report/worker'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { compose, PARTS } = await import('../src/report/compose')
const { Desk } = await import('../src/report/desk')
const { Strangers } = await import('../src/report/foreign')
const { openFonts } = await import('../src/report/font')
const { Press } = await import('../src/report/press')
const { Printer } = await import('../src/report/client')
const { layoutOf } = await import('../src/scene/layout')

const file = (path: string | URL) => new Uint8Array(readFileSync(new URL(path, import.meta.url)))
const fixture = JSON.parse(readFileSync(new URL('../dev/fixture.json', import.meta.url), 'utf8'))
let fonts: Fonts
beforeAll(async () => { fonts = await openFonts(async f => file(`../src/report/fonts/${f}.ttf`)) })

function job(change: Partial<Job> = {}): Job {
  const { name, items, stops, fleet, rules, papers } = structuredClone(fixture.doc)
  return {
    load: { name, items, stops, fleet, rules }, plan: structuredClone(fixture.plan), papers: { ...papers, no: 'SVK-1' }, name, legal: 'TR+EU', lang: 'tr', parts: Object.fromEntries(PARTS.map(p => [p, true])) as Job['parts'],
    landscape: false, company: '', logo: null, shot: null, outlines: fleet.map((f: { vehicle: Parameters<typeof layoutOf>[0] }) => layoutOf(f.vehicle)), securing: null, version: '1.0.0', engine: '', at: 0, ...change,
  }
}

/** A canvas that draws nothing: letters are 50 units wide of 100, and every third dot is set. */
const calls: string[] = []
function sheet(w: number, h: number): Canvas {
  const pen = new Proxy({ measureText: (s: string) => ({ width: 50 * [...s].length }), getImageData: () => ({ data: Uint8ClampedArray.from({ length: 4 * w * h }, (_, i) => (i % 12 === 3 ? 255 : 0)) }) } as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? ((...a: unknown[]) => { calls.push(`${k} ${a.filter(v => typeof v !== 'object').join(' ')}`.trim()) }), set: () => true,
  })
  return { width: w, height: h, getContext: () => pen } as unknown as Canvas
}

describe('words in letters the fonts do not have', () => {
  it('become a picture that knows what it says', () => {
    const s = new Strangers(sheet), p = new Press(fonts, s)
    p.open(false, true)
    p.text(50, 50, 'Depo 上海', { face: 'sans', size: 10 })
    p.text(50, 70, 'Depo Şanghay, Москва', { face: 'sans', size: 10 })
    p.text(50, 90, 'Depo 上海', { face: 'sans', size: 10 })
    const [a, b, c] = p.page.ops
    expect(a).toMatchObject({ k: 'picture', text: 'Depo 上海', x: 50 })
    expect(b).toMatchObject({ k: 'text', s: 'Depo Şanghay, Москва' })
    expect(c).toMatchObject({ k: 'picture', id: (a as { id: string }).id })
    expect(s.pictures.size).toBe(1)
  })
  it('are packed eight dots to a byte and keep to their measure', () => {
    const s = new Strangers(sheet), r = s.picture('مرحبا', 'sans', 9, '#1f3fc8'), p = s.pictures.get(r.id)!
    expect(s.width('مرحبا', 'sans', 9)).toBeCloseTo(5 * 0.5 * 9)
    expect(r.w).toBeCloseTo(23.5, 0)
    expect(p.color).toBe('#1f3fc8')
    expect(p.bits).toHaveLength(Math.ceil(p.w / 8) * p.h)
    const dot = (x: number, y: number) => (p.bits![y * Math.ceil(p.w / 8) + (x >> 3)] >> (7 - (x & 7))) & 1
    for (const [x, y] of [[0, 0], [1, 0], [3, 0], [5, 2], [p.w - 1, p.h - 1]]) expect(dot(x, y)).toBe((y * p.w + x) % 3 ? 0 : 1)
  })
  it('wrap and shorten like all others, and reach the report', () => {
    const s = new Strangers(sheet), j = job({ name: '上海市浦东新区'.repeat(20) })
    const r = compose(j, fonts, s)
    const set = r.pages[0].ops.filter(o => o.k === 'picture')
    expect(set.length).toBeGreaterThan(0)
    for (const o of set) { expect(r.pictures.has(o.id)).toBe(true); expect(o.x + o.w).toBeLessThan(r.pages[0].w - 26) }
  })
})

describe('desk', () => {
  beforeEach(() => {
    calls.length = 0
    vi.stubGlobal('fetch', async (u: URL) => ({ ok: true, arrayBuffer: async () => file(u).buffer }))
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} })
    vi.stubGlobal('ImageData', class { data: Uint8ClampedArray; constructor(w: number, h: number) { this.data = new Uint8ClampedArray(4 * w * h) } })
    vi.stubGlobal('createImageBitmap', async () => ({}))
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 }) })
  it('paints any page and writes the file from the same report', async () => {
    const d = new Desk(sheet), logo = { w: 2, h: 1, pixels: new Uint8Array(8) }
    await d.set(job({ logo, shot: { picture: { w: 4, h: 2, jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) }, vehicle: 0 }, papers: { ...fixture.doc.papers, no: 'SVK-7', sender: 'Αθήνα' } }))
    const first = await d.page(0, 500)
    expect(first).toMatchObject({ page: 0, w: 595.2755905511812 })
    expect(first.canvas.width).toBe(500)
    expect(first.canvas.height).toBe(Math.round((500 * 297) / 210))
    // Logo, still of the 3D view and the Greek line.
    expect(calls.filter(c => c.startsWith('drawImage'))).toHaveLength(3)
    expect((await d.page(99, 300)).page).toBe(first.pages - 1)
    const { pdf, title } = d.pdf()
    expect(title).toMatch(/^Yükleme planı SVK-7: /)
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.7')).toBe(true)
    expect(text).toContain(`/Count ${first.pages} /Kids`)
  })
})

describe('the way to the worker', () => {
  const asked: Ask[] = []
  let made: { onmessage: (e: { data: Tell }) => void; onerror: (e: { message: string }) => void; ended: boolean }[] = []
  beforeEach(() => {
    asked.length = 0
    made = []
    vi.stubGlobal('OffscreenCanvas', class {})
    vi.stubGlobal('Worker', class { ended = false; onmessage = () => {}; onerror = () => {}; constructor() { made.push(this as never) } postMessage(a: Ask) { asked.push(a) } terminate() { this.ended = true } })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 }) })
  const tick = () => new Promise(r => setTimeout(r, 0))
  const seen = (id: number, page = 0): Tell => ({ id, seen: { image: {} as ImageBitmap, page, pages: 3, w: 1, h: 1 } })

  it('asks only for the newest of many jobs', async () => {
    const p = new Printer(), [a, b, c, d] = [job(), job(), job(), job()]
    const first = p.preview(a, 0, 100)
    await tick()
    const rest = [b, c, d].map(j => p.preview(j, 1, 100))
    await tick()
    expect(asked).toHaveLength(1)
    made[0].onmessage({ data: seen(asked[0].id) })
    expect(await first).toMatchObject({ page: 0 })
    expect(await rest[0]).toBeNull()
    expect(await rest[1]).toBeNull()
    await tick()
    expect(asked).toHaveLength(2)
    expect(asked[1].job).toBe(d)
    made[0].onmessage({ data: seen(asked[1].id, 1) })
    expect(await rest[2]).toMatchObject({ page: 1 })
  })
  it('sends a job once and again after a mistake', async () => {
    const p = new Printer(), j = job()
    const ask = async (answer: (id: number) => Tell) => { const r = p.preview(j, 0, 100).then(v => v?.page, () => 'failed'); await tick(); made[0].onmessage({ data: answer(asked[asked.length - 1].id) }); return r }
    expect(await ask(seen)).toBe(0)
    expect(await ask(id => ({ id, error: 'broken' }))).toBe('failed')
    expect(await ask(seen)).toBe(0)
    expect(asked.map(a => !!a.job)).toEqual([true, false, true])
  })
  it('starts a new worker when one breaks down', async () => {
    const p = new Printer(), r = p.pdf(job())
    await tick()
    made[0].onerror({ message: 'gone' })
    await expect(r).rejects.toThrow('gone')
    const again = p.pdf(job())
    await tick()
    expect(made).toHaveLength(2)
    made[1].onmessage({ data: { id: asked[1].id, pdf: new Uint8Array(3), title: 'Plan' } })
    expect(await again).toMatchObject({ title: 'Plan' })
  })
  it('lets a file come through when the window is closed', async () => {
    const p = new Printer(), r = p.pdf(job())
    await tick()
    p.close()
    await tick()
    expect(made[0].ended).toBe(false)
    made[0].onmessage({ data: { id: asked[0].id, pdf: new Uint8Array(3), title: 'Plan' } })
    expect((await r).pdf).toHaveLength(3)
    await tick()
    expect(made[0].ended).toBe(true)
  })
})

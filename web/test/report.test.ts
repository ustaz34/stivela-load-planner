// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Group, Item } from '../src/model'
import type { Job } from '../src/report/compose'
import type { Fonts } from '../src/report/font'
import type { Op, Page } from '../src/report/sheet'
import { BUILT, PALLET } from './pallet-fixtures'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { compose, PARTS } = await import('../src/report/compose')
const { legsOf } = await import('../src/ui/balance/statics')
const { openFonts } = await import('../src/report/font')
const { Press } = await import('../src/report/press')
const { lever } = await import('../src/report/lever')
const { along, lookOf, spots, tidy, view } = await import('../src/report/drawing')
const { layoutOf } = await import('../src/scene/layout')
const { lang } = await import('../src/i18n')
const { read } = await import('../src/format')

let fonts: Fonts
beforeAll(async () => { fonts = await openFonts(async f => new Uint8Array(readFileSync(new URL(`../src/report/fonts/${f}.ttf`, import.meta.url)))) })

const fixture = JSON.parse(readFileSync(new URL('../dev/fixture.json', import.meta.url), 'utf8'))
const PAPERS = { no: '', order: '', date: '', sender: '', receiver: '', loadingPlace: '', deliveryPlace: '', carrier: '', driver: '', plate: '', trailerPlate: '', seal: '', preparedBy: '', note: '' }

function job(change: Partial<Job> = {}): Job {
  const { name, items, stops, fleet, rules } = structuredClone(fixture.doc)
  const load = { name, items, stops, fleet, rules }
  const j: Job = {
    load, plan: structuredClone(fixture.plan), papers: { ...PAPERS, no: 'SVK-1' }, name, legal: 'TR+EU', lang: 'tr', parts: Object.fromEntries(PARTS.map(p => [p, true])) as Job['parts'],
    landscape: false, company: 'Örnek A.Ş.', logo: null, shot: null, outlines: [], securing: null, version: '1.0.0', engine: '0.1.0', at: Date.UTC(2026, 11, 23, 10), ...change,
  }
  return { trip: calm(j.load, j.plan), ...j, outlines: j.load.fleet.map(f => layoutOf(f.vehicle)) }
}

/** What the engine says of a shipment in which nothing is wrong after any stop. */
const calm = (load: Job['load'], plan: Job['plan']): Job['trip'] => plan.vehicles.map(v => ({ lines: [], stats: legsOf(load, v.groups).slice(1).map(() => CALM) }))
const CALM = { issues: [], axles: [], weight: 0, cog: [0, 1240, 0] } as unknown as NonNullable<NonNullable<Job['trip']>[number]>['stats'][number]

/** 300 kinds of goods in eight vehicles, some with very long names. */
function huge(change: Partial<Job> = {}) {
  const j = job(change)
  const items = Array.from({ length: 300 }, (_, i) => ({ ...j.load.items[i % 6], id: `i${i}`, name: i % 5 ? `Kalem ${i}` : `Kalem ${i} `.repeat(12), stop: i % 4, topLoad: i % 3 ? null : 80, floorOnly: i % 4 === 0 }))
  const vehicles = Array.from({ length: 8 }, (_, v) => {
    const c = structuredClone(j.plan.vehicles[v % 2])
    c.groups.forEach((g, k) => { g.item = (g.item + 6 * v * k) % 300 })
    return c
  })
  return { ...j, load: { ...j.load, items, stops: ['A', 'B', 'C', 'D'].map(name => ({ name })) }, plan: { vehicles, left: [] } }
}

const words = (p: Page) => p.ops.flatMap(o => (o.k === 'text' ? [o.s] : []))
const all = (pages: Page[]) => pages.flatMap(words)

/** Text and boxes that reach beyond the margins of the page. */
function outside(page: Page) {
  const right = page.w - 28.34, left = 39.68, width = (o: Extract<Op, { k: 'text' }>) => (fonts[o.face].shape(o.s).width * o.size) / 1000
  return page.ops.filter(o => {
    if (o.k === 'text') return !o.turn && (o.x < left - 0.6 || o.x + width(o) > right + 0.6 || o.y > page.h - 18 || o.y < 28)
    if (o.k === 'rect' || o.k === 'picture') return o.x < left - 0.6 || o.x + o.w > right + 0.6 || o.y + o.h > page.h - 28 || o.y < 27
    return false
  })
}

describe('setting text', () => {
  const type = { face: 'narrow', size: 9 } as const
  it('never makes a line wider than its box', () => {
    const p = new Press(fonts)
    const text = 'Çok uzun ve kesilmesi gereken bir ürün adı 1234567890/ABCDEFGHIJKLMNOPQRSTUVWXYZ-0987654321 sonu'
    for (const w of [20, 37, 64, 120, 400]) {
      const [s, t] = p.fit(text, type, w)
      expect(p.measure(s, t)).toBeLessThanOrEqual(w)
      for (const l of p.wrap(text, type, w)) expect(p.measure(l, type)).toBeLessThanOrEqual(w)
      expect(p.wrap(text, type, w, 2).length).toBeLessThanOrEqual(2)
    }
    expect(p.wrap(text, type, 64).join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''))
  })
  it('keeps a number with its unit', () => {
    const p = new Press(fonts)
    for (let w = 40; w < 120; w += 3) for (const l of p.wrap('üstüne en çok 120 kg konur', type, w)) expect(l).not.toMatch(/^kg|120$/)
  })
})

describe('report', () => {
  it.each(['tr', 'en', 'de'] as const)('in %s stays inside its margins', l => {
    for (const j of [job({ lang: l }), job({ lang: l, landscape: true }), job({ lang: l, papers: Object.fromEntries(Object.keys(PAPERS).map(k => [k, 'Uzun metin '.repeat(40)])) as unknown as Job['papers'], company: 'Şirket adı '.repeat(12), name: 'Ad '.repeat(60) })]) {
      const { pages } = compose(j, fonts)
      pages.forEach((p, i) => expect(outside(p), `page ${i + 1}`).toEqual([]))
    }
  })
  it('leaves the language of the program alone', () => {
    compose(job({ lang: 'de' }), fonts)
    expect(lang.value).toBe('tr')
  })
  it('numbers its pages', () => {
    const { pages, marks } = compose(job(), fonts)
    pages.forEach((p, i) => expect(words(p)).toContain(`Sayfa ${i + 1} / ${pages.length}`))
    expect(pages.slice(1).every(p => words(p).includes('Sevkiyat no SVK-1'))).toBe(true)
    // The bookmarks and the vehicle list lead to the pages where the vehicles start.
    expect(marks.map(m => m.title)).toEqual(['Yükleme planı', 'Araç 1: Tenteli TIR 13,60 m', 'Araç 2: Tenteli TIR 13,60 m'])
    for (const [i, m] of marks.slice(1).entries()) expect(words(pages[m.page])).toContain(`Araç ${i + 1} / 2`)
    expect(words(pages[0])).toEqual(expect.arrayContaining(marks.slice(1).map(m => String(m.page + 1))))
  })
  it.each(['tr', 'en', 'de'] as const)('shows in %s how every pallet is stacked, and only when there are such pallets', l => {
    const title = { tr: 'Paletlerin dizilişi', en: 'How the pallets are built', de: 'Aufbau der Paletten' }[l]
    expect(all(compose(job({ lang: l }), fonts).pages)).not.toContain(title)
    const j = job({ lang: l })
    j.load.items = j.load.items.map((i, k) => (k < 5 ? { ...structuredClone(PALLET), id: i.id, name: `${PALLET.name} `.repeat(k + 1).trim(), built: { ...structuredClone(BUILT), pallet: { ...BUILT.pallet, name: 'Uzun adlı palet '.repeat(k + 1).trim() } } } : i))
    const { pages } = compose(j, fonts), text = all(pages)
    pages.forEach((p, i) => expect(outside(p), `page ${i + 1}`).toEqual([]))
    expect(text).toContain(title)
    expect(text.filter(t => /^8 × Kot pantolon/.test(t))).toHaveLength(5)
  })
  it('names every block of every vehicle', () => {
    const { pages, marks } = compose(job(), fonts)
    fixture.plan.vehicles.forEach((v: { groups: unknown[] }, i: number) => {
      const text = pages.slice(marks[i + 1].page, marks[i + 2]?.page).flatMap(words)
      v.groups.forEach((_, g) => expect(text).toContain(String(g + 1)))
    })
  })
  it('holds 300 kinds of goods and eight vehicles', () => {
    const { pages, marks } = compose(huge(), fonts)
    pages.forEach((p, i) => expect(outside(p), `page ${i + 1}`).toEqual([]))
    const list = pages.slice(0, marks[1].page), text = list.flatMap(words)
    for (let i = 0; i < 300; i++) if (i % 5) expect(text).toContain(`Kalem ${i}`)
    expect(text.filter(s => s === 'Koli')).toHaveLength(300)
    // The head of the list comes again on every page it reaches.
    for (const p of list.slice(1)) expect(words(p)).toEqual(expect.arrayContaining(['Yük listesi (devam)', 'Adet', 'Yüklenen']))
    expect(marks).toHaveLength(9)
  })
  it('says plainly what stays behind and what is wrong', () => {
    const j = job()
    j.plan.left = [{ item: 1, qty: 40, reason: 'noRoom' }]
    j.plan.vehicles[1].stats.issues = [{ code: 'support', severity: 'warning', groups: [2, 5], value: 0.6, limit: 0.75 }]
    const { pages, marks } = compose(j, fonts)
    expect(words(pages[0])).toEqual(expect.arrayContaining(['40 parça Havlu: araçlarda yer kalmadı', '40 parça yüklenemedi', `1 bulgu, ayrıntı: sayfa ${marks[2].page + 1}`]))
    expect(all(pages.slice(marks[2].page)).some(s => s.includes('%60') && s.includes('(blok 3, 6)'))).toBe(true)
  })
  it('never says "nothing found" on page one while goods stay behind', () => {
    const j = job()
    expect(words(compose(j, fonts).pages[0])).toContain('Sorun bulunmadı')
    j.plan.left = [{ item: 1, qty: 1200, reason: 'noRoom' }, { item: 0, qty: 3, reason: 'tooBig' }]
    const text = words(compose(j, fonts).pages[0])
    expect(text).not.toContain('Sorun bulunmadı')
    expect(text).toEqual(expect.arrayContaining(['1.203 parça yüklenemedi', 'Yüklenenlerde sorun bulunmadı']))
  })
  it('shows no zero for goods whose weight nobody gave', () => {
    const j = job()
    for (const i of j.load.items) i.weight = 0
    for (const v of j.plan.vehicles) v.stats.weight = 0
    const text = all(compose(j, fonts).pages)
    expect(text).toContain('ağırlık eksik')
    expect(text.filter(s => /(^|\D)0 kg/.test(s))).toEqual([])
    // Neither in a cell of its own: every zero left is a position on a drawing or a count.
    const goods = compose({ ...j, parts: Object.fromEntries(PARTS.map(p => [p, p === 'goods'])) as Job['parts'] }, fonts).pages
    expect(all(goods).filter(s => s === '0')).toEqual([])
  })

  it('puts the calculation note below the goods rather than on a sheet of its own', () => {
    const j = job()
    const at = (p: Partial<Job['parts']>) => { const { pages } = compose({ ...j, parts: { ...j.parts, ...p } }, fonts); return [pages.findIndex(q => words(q).includes('Hesap notu')) + 1, pages.length] }
    for (const p of [{}, { goods: false }, { list: false, signatures: false }, { goods: false, order: false }]) {
      const [page, pages] = at(p)
      expect([1, pages]).toContain(page)
      const last = compose({ ...j, parts: { ...j.parts, ...p } }, fonts).pages[pages - 1]
      if (words(last).includes('Hesap notu') && pages > 1) expect(words(last)).toEqual(expect.arrayContaining([expect.stringMatching(/Araç|Yükleme sırası|Kontrol listesi|Dingil/)]))
    }
  })
  it('shows the findings on page one even when their part is left out', () => {
    const j = job()
    j.parts.checks = false
    j.plan.vehicles[0].stats.issues = [{ code: 'weight', severity: 'error', groups: [], value: 3, limit: 2 }]
    expect(words(compose(j, fonts).pages[0])).toContain('1 bulgu')
  })
  it('names one side for the centre of gravity, in its box and among the findings', () => {
    const j = job(), W = j.load.fleet[j.plan.vehicles[0].fleet].vehicle.inner[1]
    const said = (off: number) => {
      const s = j.plan.vehicles[0].stats
      s.cog[1] = W / 2 + off
      s.issues = [{ code: 'sideBalance', severity: 'warning', groups: [], value: Math.abs(off), limit: 124 }]
      return all(compose(j, fonts).pages).join(' ').match(/(?<=ortadan 44\scm )(solda|sağda)/g)
    }
    expect([said(-440), said(440)]).toEqual([['solda', 'solda'], ['sağda', 'sağda']])
  })
  it('does not promise the rules of the planner for blocks that were placed by hand', () => {
    const made = job(), hand = { ...made, load: { ...made.load, loaded: [{ fleet: 0, groups: made.plan.vehicles[0].groups }] } }
    for (const [l, by, rule] of [['tr', 'Yerleşim elle düzenlendi', /en az %75/], ['en', 'made by hand', /At least 75/], ['de', 'von Hand erstellt', /Mindestens 75/]] as const) {
      const said = (j: Job) => all(compose({ ...j, lang: l }, fonts).pages).join(' ')
      expect(said(hand)).toContain(by)
      expect(said(hand)).not.toMatch(rule)
      expect(said(made)).toMatch(rule)
      expect(said(made)).not.toContain(by)
    }
  })
  it('counts one as one', () => {
    const made = job(), one = { ...made, load: { ...made.load, items: made.load.items.slice(0, 1) }, plan: { vehicles: [{ ...made.plan.vehicles[0], groups: [{ ...made.plan.vehicles[0].groups[0], item: 0 }] }], left: [{ item: 0, qty: 1, reason: 'tooBig' as const }] } }
    const said = (lang: 'en' | 'de') => all(compose({ ...one, lang }, fonts).pages).join(' ')
    expect(said('en')).not.toMatch(/(?<![\d.,])1 (items|pieces|blocks)/)
    expect(said('de')).not.toMatch(/(?<![\d.,])1 (Positionen|Blöcke)/)
  })
  it('leaves out what is not wanted', () => {
    const j = job()
    for (const p of PARTS) j.parts[p] = false
    const text = all(compose(j, fonts).pages)
    for (const s of ['Yük listesi', 'Yerleşim', 'Boş araç (kg)', 'Yükleme sırası', 'Kontrol listesi', 'Yükleyen']) expect(text).not.toContain(s)
    // The note about the calculation cannot be left out.
    expect(text).toContain('Hesap notu')
  })
  it('says at the foot of every page what made it, and nothing across the page', () => {
    for (const page of compose(job(), fonts).pages) {
      expect(words(page).filter(s => s === 'Stivela 1.0.0 ile hazırlandı')).toHaveLength(1)
      expect(page.ops.filter(o => o.k === 'text' && o.turn === 35)).toEqual([])
    }
  })
  it('works without goods, vehicles, axles, names or stops', () => {
    const j = job({ name: '', company: '' })
    j.plan.vehicles.length = 1
    j.load.stops = []
    j.load.items.forEach(i => { i.name = ''; i.stop = 0 })
    j.load.fleet[0].vehicle.axles = { type: 'none' }
    j.plan.vehicles[0].stats.axles = []
    const { pages } = compose({ ...j, outlines: [] }, fonts)
    expect(all(pages)).toEqual(expect.arrayContaining(['Adsız sevkiyat', 'Adsız kalem']))
    pages.forEach(p => expect(outside(p)).toEqual([]))
    expect(compose({ ...j, plan: { vehicles: [], left: [] }, load: { ...j.load, items: [], fleet: [] } }, fonts).pages.length).toBeGreaterThan(0)
  })
})

describe('axle loads', () => {
  it('come with a sum that gives the same result on a calculator', () => {
    for (const v of fixture.plan.vehicles) for (const a of v.stats.axles) {
      const line = lever(fixture.doc.fleet[v.fleet].vehicle, a, v.stats.weight, v.stats.cog[0])
      expect(line).not.toBeNull()
      const sum = line!.replace(/[\d.,]+/g, n => String(read(n, /^\d{1,3}(\.\d{3})+$/.test(n)))).replace(/×/g, '*').replace(/−/g, '-')
      expect(sum).toMatch(/^[\d.+\-*/() ]+$/)
      // Levers are printed to the millimetre.
      expect(Math.abs(Function(`return ${sum}`)() - a.load)).toBeLessThan(3)
    }
  })
  it('get no sum that would not fit the number', () => {
    const v = fixture.plan.vehicles[0], a = v.stats.axles[0]
    expect(lever(fixture.doc.fleet[0].vehicle, { ...a, load: a.load + 5 }, v.stats.weight, v.stats.cog[0])).toBeNull()
  })
})

describe('drawings', () => {
  it('put a number where nothing covers its block', () => {
    const r = { group: 0, item: 0, nx: 1, ny: 1 }
    const [under, over, gone] = spots([{ ...r, x: 0, y: 0, w: 100, h: 50 }, { ...r, x: 0, y: 0, w: 70, h: 50 }, { ...r, x: 10, y: 10, w: 5, h: 5 }].slice(0, 2).concat({ ...r, x: 200, y: 0, w: 10, h: 10 }))
    expect(under).toEqual({ x: 70, y: 0, w: 30, h: 50 })
    expect(over).toEqual({ x: 0, y: 0, w: 70, h: 50 })
    expect(gone).toEqual({ x: 200, y: 0, w: 10, h: 10 })
    expect(spots([{ ...r, x: 10, y: 10, w: 5, h: 5 }, { ...r, x: 0, y: 0, w: 50, h: 50 }])[0]).toBeNull()
  })
  it('keep names and numbers out from under the centre of gravity', () => {
    const { fleet } = fixture.doc, vehicle = fleet[0].vehicle
    for (const unit of [[600, 400, 400], [900, 800, 300], [2400, 2400, 1000], [1200, 1240, 700]] as [number, number, number][]) for (const at of [0.5, 0.2, 0.8]) {
      const press = new Press(fonts)
      press.open(false, true)
      const groups = [{ item: 0, pos: [0, 0, 0] as [number, number, number], unit, n: [2, 1, 1] as [number, number, number] }]
      const cog: [number, number, number] = [unit[0] * 2 * at, unit[1] * 0.5, unit[2] * 0.5]
      for (const which of ['side', 'top', 'rear'] as const) {
        const from = press.page.ops.length
        view(press, which, { vehicle, groups, look: i => lookOf(i, 0), name: () => 'Nevresim takımı', cog }, 60, 100, 0.03)
        const ops = press.page.ops.slice(from)
        // The label is the white box right in front of its number.
        const number = ops.findIndex(o => o.k === 'text' && o.s === '1'), box = ops[number - 1] as Extract<Op, { k: 'rect' }>
        const [mx, my] = [60 + (which === 'rear' ? cog[1] : cog[0]) * 0.03, 100 + (which === 'top' ? vehicle.inner[1] - cog[1] : vehicle.inner[2] - cog[2]) * 0.03]
        const block = Math.min(...(which === 'side' ? [unit[0] * 2, unit[2]] : which === 'top' ? [unit[0] * 2, unit[1]] : [unit[1], unit[2]])) * 0.03
        const covers = box.x < mx + 4 && box.x + box.w > mx - 4 && box.y < my + 4 && box.y + box.h > my - 4
        // A small block has no other place for its number.
        if (block > 30) expect(covers, `${unit} ${which} ${at}`).toBe(false)
      }
    }
  })
  it('show drums as discs to whoever looks along their axis, standing or lying', () => {
    const { vehicle } = fixture.doc.fleet[0], drum: Item = { ...fixture.doc.items[0], kind: 'drum', size: [500, 500, 1200] }
    const discs = (unit: Group['unit'], item = drum) => (['side', 'top', 'rear'] as const).map(which => {
      const press = new Press(fonts), groups: Group[] = [{ item: 0, pos: [0, 0, 0], unit, n: [4, 2, 1] }]
      press.open(false, true)
      view(press, which, { vehicle, groups, look: i => lookOf(i, 0), name: () => '', cog: null, discs: g => along(item, g, 10) }, 60, 100, 0.03)
      return press.page.ops.reduce((n, o) => n + (o.k === 'path' ? o.d.filter(v => v === 'C').length / 4 : 0), 0)
    })
    expect(discs([510, 510, 1200])).toEqual([0, 8, 0])
    expect(discs([1210, 510, 500])).toEqual([0, 0, 2])
    expect(discs([510, 1210, 500])).toEqual([4, 0, 0])
    expect(discs([510, 510, 1200], { ...drum, kind: 'carton' })).toEqual([0, 0, 0])
  })
  it('use round scales that still fit', () => {
    for (const k of [0.003, 0.0311, 0.04, 0.3]) {
      const s = tidy(k)
      expect(s.ratio % 5).toBe(0)
      expect(s.k).toBeLessThanOrEqual(k + 1e-9)
    }
  })
})

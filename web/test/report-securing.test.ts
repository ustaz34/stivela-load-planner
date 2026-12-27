// @ts-expect-error: the types here are those of a browser, not of Node.
import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Issue } from '../src/model'
import type { Job } from '../src/report/compose'
import type { Fonts } from '../src/report/font'
import type { Secured, State } from '../src/report/securing'
import type { Page } from '../src/report/sheet'
import samples from './lashing.json'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { compose, PARTS } = await import('../src/report/compose')
const { legsOf } = await import('../src/ui/balance/statics')
const { openFonts } = await import('../src/report/font')
const { conditions, holds, optionsOf, readSecured, remarks, wallName } = await import('../src/report/securing')
const { layoutOf } = await import('../src/scene/layout')
const { lang } = await import('../src/i18n')

let fonts: Fonts
beforeAll(async () => { fonts = await openFonts(async f => new Uint8Array(readFileSync(new URL(`../src/report/fonts/${f}.ttf`, import.meta.url)))) })
const fixture = JSON.parse(readFileSync(new URL('../dev/fixture.json', import.meta.url), 'utf8'))

/** Two straps hold 6 kN of the 14 kN; the wall takes the 8 kN that are left. */
const state = (o: Partial<State> = {}): State => ({
  after: 0, count: 2, by: 'front', bearable: true, tension: 230,
  straps: [4735, 2135].map(x => ({ x, path: [[-1, 0], [0, 2600], [2400, 2600], [2481, 0]] })),
  sections: [{ count: 2, mu: 0.3, profile: 0 }], checks: [{ dir: 'front', by: 'wall', wall: 8, members: [{ section: 0, need: 14, grip: 3 }] }], loops: [], notes: [], ...o,
})
const answer = (states: State[] = [state()], o: Partial<Secured> = {}): Secured =>
  ({ rules: 'en', legs: ['road'], walls: { id: 'xl', front: 0.5, side: 0.4, rear: 0.3 }, testLoad: 24500, ft: 250, half: 800, pairs: 16, states, ...o })
/** What the engine says when straps have no hold: hundreds, and still not enough. */
const hopeless = () => state({ count: 400, sections: [{ count: 400, mu: 0.02, profile: 0 }], straps: Array.from({ length: 400 }, () => state().straps[0]), checks: [{ dir: 'front', by: 'wall', wall: 0, members: [{ section: 0, need: 140, grip: 0.05 }] }], notes: [{ code: 'points', value: 16, sections: [] }, { code: 'soft', value: 0, sections: [] }] })

function job(answers: (Secured | null)[], o: Partial<Job> = {}, choices: Record<string, string | number | boolean> = { stf: 250 }): Job {
  const { name, items, stops, fleet, rules } = structuredClone(fixture.doc), { plan } = structuredClone(fixture)
  plan.vehicles.length = answers.length
  // Nothing wrong after any stop.
  const trip = plan.vehicles.map((v: Job['plan']['vehicles'][number]) => ({ lines: [], stats: legsOf({ items, stops }, v.groups).slice(1).map(() => ({ issues: [], axles: [], weight: 0, cog: [0, 1240, 0] })) }))
  return {
    trip,
    load: { name, items, stops, fleet, rules }, plan, papers: Object.fromEntries('no order date sender receiver loadingPlace deliveryPlace carrier driver plate trailerPlate seal preparedBy note'.split(' ').map(k => [k, ''])) as unknown as Job['papers'],
    name, legal: 'TR+EU', lang: 'tr', parts: Object.fromEntries(PARTS.map(p => [p, true])) as Job['parts'], landscape: false, company: '', logo: null, shot: null, outlines: fleet.map((f: { vehicle: Parameters<typeof layoutOf>[0] }) => layoutOf(f.vehicle)),
    securing: { choices, answers }, version: '1.0.0', engine: '0.1.0', at: Date.UTC(2026, 11, 23, 10), ...o,
  }
}
const words = (p: Page) => p.ops.flatMap(o => (o.k === 'text' ? [o.s] : []))
const all = (pages: Page[]) => pages.flatMap(words).join('\n')

describe('choices for the engine', () => {
  it('leaves a shipment that says nothing about it to the engine, as the tab does', () => expect(optionsOf({})).toEqual({}))
  it('leaves out what is empty and splits the legs of the journey', () => expect(optionsOf({ stf: 300, walls: '', legs: 'road, seaB' })).toEqual({ stf: 300, legs: ['road', 'seaB'] }))
  it('refuses a name the engine would pass over in silence', () => expect(optionsOf({ stf: 300, strapForce: 1 })).toBeNull())
})

describe('the answer of the engine', () => {
  it('is taken when it is complete', () => expect(readSecured(answer())).not.toBeNull())
  it('is refused when something is missing or makes no sense', () => {
    const wrong: unknown[] = [null, undefined, 5, 'x', [], {}, answer([]), answer([state({ count: NaN })]), answer([state({ count: 3 })]), answer([state({ sections: [] })]), answer(undefined, { rules: 'xx' as 'en' }), answer(undefined, { legs: [] }),
      answer([state({ checks: [{ dir: 'front', by: 'wall', wall: 8, members: [{ section: 3, need: 1, grip: 1 }] }] })]), answer([state({ notes: undefined })]), answer([state({ straps: [{ x: 1, path: [[0, null as unknown as number]] }] })])]
    for (const v of wrong) expect(readSecured(v)).toBeNull()
  })
  const pkg = new URL('../src/engine/pkg/loadplan.js', import.meta.url)
  it('of the engine that is built here can be printed', async ctx => {
    const wasm = existsSync(pkg) ? await import(/* @vite-ignore */ pkg.href) : null
    if (typeof wasm?.securing !== 'function') return ctx.skip()
    wasm.initSync({ module: readFileSync(new URL('../src/engine/pkg/loadplan_bg.wasm', import.meta.url)) })
    for (const v of fixture.plan.vehicles) expect(readSecured(JSON.parse(wasm.securing(JSON.stringify(fixture.doc), JSON.stringify(v), '{}')))).not.toBeNull()
  })
})

describe('whether straps hold', () => {
  it('adds up what they and the wall take', () => {
    expect(holds(state())).toBe(true)
    expect(holds(state({ checks: [{ dir: 'front', by: 'wall', wall: 7.9, members: [{ section: 0, need: 14, grip: 3 }] }] }))).toBe(false)
  })
  it('lets goods behind the wall hold back what pushes them, the farthest first', () => {
    const pair = (a: number, b: number) => state({ sections: [{ count: 0, mu: 0.3, profile: 0 }, { count: 0, mu: 0.3, profile: 0 }], checks: [{ dir: 'front', by: 'wall', wall: 8, members: [{ section: 0, need: a, grip: 3 }, { section: 1, need: b, grip: 3 }] }] })
    expect(holds(pair(-5, 12))).toBe(true)
    expect(holds(pair(12, -5))).toBe(false)
  })
  it('does not trust a number where top-over lashing is the wrong method', () => {
    expect(holds(state({ notes: [{ code: 'flat', value: 12, sections: [] }] }))).toBe(false)
    expect(holds(state({ bearable: false }))).toBe(false)
    expect(holds(hopeless())).toBe(false)
  })
})

describe('remarks and conditions', () => {
  it('says everything once, the gravest first, with units', () => {
    const list = remarks(answer([state({ notes: [{ code: 'soft', value: 0, sections: [] }, { code: 'hollow', value: 194, sections: [] }] }), state({ after: 1, notes: [{ code: 'hollow', value: 230, sections: [] }, { code: 'flat', value: 20, sections: [] }] })]))
    expect(list.map(r => r.tone)).toEqual(['error', 'warning', 'note'])
    expect(list[1].text).toContain('23 cm')
  })
  it('says nothing about straps next to a load they cannot hold', () => {
    expect(remarks(answer([hopeless()])).map(r => r.text)).toEqual(['Üstten geçen kayışlar, sayıları ne olursa olsun bu yükü tutmuyor: başka bir yöntem gerekir.'])
  })
  it('points to the program for a remark it does not know', () => expect(remarks(answer([state({ notes: [{ code: 'new', value: 1, sections: [] }] })]))[0].text).toContain('Yük bağlama'))
  it('names the certificate of every body class, and none where there is none', () => {
    const name = (id: string, choices = {}) => { const s = answer(undefined, { walls: { id, front: 0.4, side: 0, rear: 0 } }); return [wallName(s, choices), conditions(s, { clean: false, ...choices })[0]] }
    expect(name('van')).toEqual(['DIN 75410-3', 'aracın DIN 75410-3 belgesi var'])
    expect(name('boxL', { old: true })[0]).toBe('EN 12642:2006 L')
    expect(name('container')).toEqual(['ISO 1496', 'yük ön duvara plandaki gibi dayalı'])
    expect(name('own')).toEqual(['girilen değer', 'duvarların bu dayanımı belgeli'])
    expect(name('later')[0]).toBe('–')
  })
  it('names what the numbers rest on', () => {
    expect(conditions(answer(), { stf: 250 })).toEqual(['aracın EN 12642 XL belgesi var', 'yük ön duvara plandaki gibi dayalı', 'zemin süpürülmüş', 'her bağlama noktasına tek kayış takılı'])
    expect(conditions({ ...answer(), frame: true, point: 2000 }, { stf: 250 }).at(-1)).toBe('bağlama noktası olarak delikli yan çerçeve var (delik başına en çok 2.000 daN, her yanda metrede en çok 3 kayış)')
    const s = answer([state({ checks: [], sections: [{ count: 2, mu: 0.6, profile: 800 }], loops: [{ n: 2, lc: 1234.2 }] })], { walls: { id: 'none', front: 0, side: 0, rear: 0 } })
    expect(conditions(s, { clean: false, mats: 'all', bar: 1500 })).toEqual(['malların altında ve katların arasında kaydırmaz mat', 'yükün arkasında 1.500 daN tutan dayama, ağ ya da yük barı', 'yükün önünden dolanıp arkaya gerilen 2 kayış (LC en az 1.235 daN)', 'kayışların altında en az 80 cm uzunluğunda kenar profili', 'her bağlama noktasına tek kayış takılı'])
  })
})

describe('the securing part on paper', () => {
  it('tells number, tension, places and basis in every language', () => {
    for (const [l, ...say] of [['tr', 'Yük bağlama', 'Yola çıkarken', '2,14; 4,74', 'öne kayma'], ['en', 'Securing', 'On departure', '2.14; 4.74', 'sliding forward'], ['de', 'Ladungssicherung', 'Bei Abfahrt', '2,14; 4,74', 'Rutschen nach vorn']] as const) {
      const text = all(compose(job([answer()], { lang: l }), fonts).pages)
      for (const s of [...say, '250', 'EN 12642 XL']) expect(text).toContain(s)
      expect(text).toContain('EN 12195-1:2010')
    }
    expect(lang.value).toBe('tr')
  })
  it('puts the straps into the side and the top view, in their place', () => {
    const count = (securing: Job['securing']) => compose(job([answer()], { securing }), fonts).pages.flatMap(p => p.ops).filter(o => o.k === 'rect' && o.width === 0.35 && o.h > 20).length
    expect(count(job([answer()]).securing)).toBe(4)
    expect(count(null)).toBe(0)
  })
  it('never prints a number of straps that would not hold, and says so on page one', () => {
    const { pages } = compose(job([answer([hopeless()])]), fonts), text = all(pages)
    expect(text).not.toMatch(/\b400\b/)
    expect(text).toContain('Üstten bağlama yetmiyor, başka bir yöntem gerekir.')
    const page = pages.findIndex(p => words(p).includes('Yük bağlama')) + 1
    expect(words(pages[0])).toContain('Kayış tek başına yetmez')
    expect(words(pages[0])).toContain(`ayrıntı: sayfa ${page}`)
    expect(words(pages[0])).not.toContain('Sorun bulunmadı')
  })
  it('warns on page one even when the part itself is left out', () => {
    const { pages } = compose(job([answer([hopeless()])], { parts: { ...job([null]).parts, lashing: false } }), fonts)
    expect(words(pages[0])).toContain('Kayış tek başına yetmez')
    expect(all(pages)).not.toContain('Kayış dayanımı')
  })
  it('puts a real error before the straps, so that the red sign does not seem to speak of them', () => {
    const first = (issues: Issue[]) => {
      const j = job([answer([hopeless()]), answer([hopeless()])])
      j.plan.vehicles[0].stats.issues = issues
      return compose(j, fonts).pages[0]
    }
    // The result stands in the largest letters of its cell.
    const calm = first([]), over = first([{ code: 'axle', severity: 'error', groups: [], axle: 'drive', value: 12400, limit: 11500 }]), head = (p: Page) => p.ops.flatMap(o => (o.k === 'text' && o.size === 11 && o.face === 'narrow-bold' ? [o.s] : []))
    expect([head(calm), head(over)]).toEqual([['Kayış tek başına yetmez'], ['1 bulgu']])
    expect(words(over).some(s => s.startsWith('Kayış tek başına yetmez, ayrıntı: sayfa'))).toBe(true)
    // In the table of the vehicles only the one without an error speaks of its straps.
    expect(words(over).filter(s => s === '1 bulgu')).toHaveLength(2)
  })
  it('has room for what it says about each of several vehicles', () => {
    for (const [lang, whole] of [['tr', 'Kayış tek başına yetmez'], ['en', 'Straps alone are not enough'], ['de', 'Gurte allein reichen nicht']] as const) {
      const text = words(compose(job([answer([hopeless()]), answer([hopeless()])], { lang }), fonts).pages[0]).join(' ')
      // Once at the top and once for each vehicle, on two lines there, and nothing cut off.
      expect(text.split(whole)).toHaveLength(4)
    }
  })
  it('calculates without a choice it does not know, and says so', () => {
    const j = job([answer([hopeless()])])
    expect(all(compose(j, fonts).pages)).not.toContain('Dosyayla gelen')
    j.securing!.odd = true
    expect(all(compose(j, fonts).pages).replace(/\s+/g, ' ')).toContain('Dosyayla gelen bazı bağlama seçimleri geçersiz, hesaba katılmadı.')
  })
  it('says right behind what does not hold what would', () => {
    const j = job([samples.find(s => s.name === 'cartons')!.answer as unknown as Secured]), said = () => all(compose(j, fonts).pages).replace(/\s+/g, ' ')
    expect(said()).toMatch(/Mallar gereken sayıda kayışın baskısını taşımıyor\. .{0,160}Kapı tarafındaki mallar için [\d.]+ daN tutan ahşap dayama/)
    const way = { steps: [{ id: 'mats' as const, value: 0 }, { id: 'xl' as const, value: 0 }], most: 4 }
    j.securing!.found = [{ trip: way, legs: [way] }]
    expect(said()).toContain('Kaydırmaz mat ve EN 12642 XL belgeli gövde birlikte: 4 kayış yeter.')
  })
  it('stays away without an answer', () => {
    for (const j of [job([null]), job([answer()], { securing: null })]) expect(all(compose(j, fonts).pages)).not.toContain('Yük bağlama')
  })
  it('stands on one page with its conditions, and long trips run on below a new head', () => {
    for (const v of [answer(), answer([state(), state({ after: 1 }), state({ after: 2, notes: [{ code: 'hollow', value: 200, sections: [] }] })])]) {
      const { pages } = compose(job([v]), fonts)
      expect(pages.filter(p => words(p).some(s => s.startsWith('Yük bağlama')))).toHaveLength(1)
    }
    const j = job([answer(Array.from({ length: 60 }, (_, i) => state({ after: i })))])
    j.load.stops = Array.from({ length: 60 }, (_, i) => ({ name: `Durak ${i}` }))
    const { pages } = compose(j, fonts)
    expect(all(pages)).toContain('Yük bağlama (devam)')
    for (const p of pages) for (const o of p.ops) if (o.k === 'text' && !o.turn) expect(o.y).toBeLessThan(p.h - 18)
  })
  it('runs on under a new head where the single goods that need lashings of their own fill more than a page', () => {
    const van = structuredClone(samples.find(s => s.name === 'van')!.answer) as unknown as Secured
    const [t] = van.states as unknown as { cross: { kg: number; lc: number; lashings: number }[] }[]
    van.pairs = 0
    for (const n of [3, 90]) {
      t.cross = Array.from({ length: n }, (_, i) => ({ kg: 1000 + 37 * i, lc: 9000 + 100 * i, lashings: 4 }))
      const told = compose(job([van]), fonts).pages.filter(p => words(p).some(s => s.startsWith('Tek başına duran')))
      expect(told).toHaveLength(n > 60 ? 3 : 1)
      for (const p of told) {
        expect(words(p).some(s => s.startsWith('Yük bağlama'))).toBe(true)
        for (const o of p.ops) if (o.k === 'text' && !o.turn) expect(o.y).toBeLessThan(p.h - 18)
      }
    }
  })
  it('needs no extra sheet for the note at the end when tighter setting finds the room', () => {
    // The part with the straps pushes the note a few points over the edge of the last page.
    const { pages } = compose(job([answer([hopeless(), { ...hopeless(), after: 1 }])], { lang: 'de' }), fonts)
    expect(words(pages.at(-1)!)).toContain('Ladungssicherung')
    expect(words(pages.at(-1)!)).toContain('Hinweise zur Berechnung')
  })
})

describe('what paper must never leave out', () => {
  const PLENTY = () => state({ count: 2 })
  it('counts no straps and no axle loads for goods without a weight, and says so first', () => {
    const j = job([answer()])
    j.load.items[0].weight = 0
    const { pages } = compose(j, fonts), first = words(pages[0]), text = all(pages)
    const name = j.load.items[0].name
    expect(first).toContain(`Ağırlık eksik: ${name}`)
    expect(first).not.toContain('Sorun bulunmadı')
    expect(text).toContain('Kayış sayısı hesaplanamadı')
    expect(text).toContain('Dingil yükleri ve ağırlık merkezi hesaplanamadı')
    expect(text).not.toContain('araçta en az')
  })
  it('says that the front wall is counted and what the number is without it', () => {
    const wall = () => state({ front: { force: 50 } })
    const open = answer([state({ count: 5, straps: [1, 2, 3, 4, 5].map(x => ({ x: x * 1000, path: [[0, 0]] })), sections: [{ count: 5, mu: 0.3, profile: 0 }], checks: [] })], { walls: { id: 'none', front: 0, side: 0, rear: 0 } })
    const j = job([answer([wall()])])
    j.securing!.open = [open]
    const text = all(compose(j, fonts).pages)
    expect(text.replace(/\s+/g, ' ')).toContain('Ön duvar dayanımı sayıldı: 5.000 daN (EN 12642 XL)')
    expect(text.replace(/\s+/g, ' ')).toContain('Belgesiz en az 5 kayış gerekir.')
    expect(all(compose(job([answer([PLENTY()], { walls: { id: 'none', front: 0, side: 0, rear: 0 } })]), fonts).pages)).not.toContain('Ön duvar dayanımı sayıldı')
  })
  it('refuses more straps than there are pairs of lashing points', () => {
    const { pages } = compose(job([answer(undefined, { pairs: 1 })]), fonts), text = all(pages).replace(/\s+/g, ' ')
    expect(words(pages[0])).toContain('Kayış tek başına yetmez')
    expect(text).toContain('üstten bağlanamaz')
    expect(text).not.toContain('2,14; 4,74')
  })
  it('asks nobody to sign for a load against the front wall that stands away from it', () => {
    const j = job([null])
    for (const g of j.plan.vehicles[0].groups) g.pos[0] += 850
    const text = all(compose(j, fonts).pages).replace(/\s+/g, ' ')
    expect(text).toContain('geride, plandaki yerinde')
    expect(text).not.toContain('Yük ön duvara dayalı')
  })
  it('warns after a stop that leaves the load to one side, and when it could not look', () => {
    const j = job([null])
    j.load.stops = [{ name: 'Ankara' }, { name: 'Konya' }]
    j.load.items.forEach((it, i) => { it.stop = i % 2 })
    // What is left after Ankara stands on the left, and more of it on one axle than that may carry.
    const lines = [{ by: 'drive' as const, base: 3000, perKg: 1, perMoment: 0, max: 11500 }]
    j.trip = [{ lines, stats: [{ issues: [], axles: [{ group: 'drive', x: 0, axles: 1, empty: 3000, load: 12000, max: 11500 }], cog: [3000, 600, 500], weight: 9000 } as never] }]
    const text = all(compose(j, fonts).pages).replace(/\s+/g, ' ')
    expect(text).toContain('Durak 1 sonrası (Ankara): Ağırlık merkezi ortadan 64 cm solda')
    expect(text).toContain('Kalan yükü ortaya alın.')
    expect(text).toContain('Durak 1 sonrası (Ankara): Çeker dingil sınırın 500 kg üstünde')
    j.trip = undefined
    const blind = compose(j, fonts)
    expect(all(blind.pages).replace(/\s+/g, ' ')).toContain('denetlenmedi')
    expect(words(blind.pages[0])).not.toContain('Sorun bulunmadı')
  })
  it('gives the tractor its own row and warns where little is left to its limit', () => {
    const j = job([null])
    const [type] = j.load.fleet, axles = j.plan.vehicles[0].stats.axles
    type.vehicle = { ...type.vehicle }
    const gross = axles.find(a => a.group === 'gross')!
    gross.load = gross.max - 1
    const text = all(compose(j, fonts).pages).replace(/\s+/g, ' ')
    expect(text).toContain('Toplam ağırlık: sınıra yalnız 1 kg kaldı.')
    expect(text).toContain('kantarda tartın')
  })
})

// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { count, type Group, type Plan } from '../src/model'
import * as planner from '../src/engine/pkg/planner.js'
import { lang } from '../src/i18n'
import { now } from '../src/site/calc/now'
import { address } from '../src/site/calc/open'
import { alone, FIRST, firstOf, goodsOf, handed, layers, ldmOf, loadOf, read, reach, sum, tooBig, TRAILER, WIDE, type Lay, type Question, type Row } from '../src/site/pages/ldm-hesaplama/count'
import sheets from '../src/site/pages/ldm-hesaplama/page'
import { cutStacks, lines } from '../src/site/pages/ldm-hesaplama/tell'
import { underLaw } from '../src/data/legal'
import { OPEN, unpack } from '../src/io/link'
import type { VehiclePlan } from '../src/model'
import { addressAll } from '../src/site/calc/open-all'
import { addressOf, sentIn } from '../src/site/calc/share'
import { landed } from './site-kit'

const row = (part: Partial<Row> = {}): Row => ({ length: 1200, width: 800, height: 1500, weight: 300, qty: 6, stack: 1, ...part })
const pieces = (lay: Lay) => lay.trailers.map(t => t.groups.reduce((n, g) => n + count(g), 0))

lang.value = 'tr'

describe('the formula', () => {
  it('is length times width over 2.4 m, shared by those on top of each other', () => {
    expect(ldmOf(row({ qty: 1 }))).toBeCloseTo(0.4)
    expect(ldmOf(row({ qty: 10, height: 1300, stack: 2 }))).toBeCloseTo(2)
    expect(ldmOf(WIDE)).toBeCloseTo((6 * 1.3 * 1.3) / 2.4)
  })
  it('is charged by the largest of weight, metres and volume', () => {
    const a = sum(FIRST)
    expect(a).toMatchObject({ weight: 1800, basis: 'ldm' })
    expect(a.chargeable).toBeCloseTo(2.4 * 1750)
    expect(a.volume).toBeCloseTo(6 * 1.2 * 0.8 * 1.5)
    expect(sum({ rows: [row({ weight: 900 })], perLdm: 1750, perM3: 333 }).basis).toBe('weight')
    expect(sum({ rows: [row({ length: 1000, width: 1000, height: 2500, weight: 10, stack: 2 })], perLdm: 1750, perM3: 500 }).basis).toBe('volume')
    expect(sum({ rows: [row({ height: null })], perLdm: 1750, perM3: 333 })).toMatchObject({ partial: true, volume: 0 })
  })
})

describe('a stack that the trailer cannot take', () => {
  it('is not billed: only the layers that fit in 2,60 m count', () => {
    // 6 × 1,2 × 0,8 ÷ 2,4 = 2,40 ldm on the floor, whatever was asked for.
    for (const stack of [1, 2, 3]) expect(ldmOf(row({ stack })), `${stack}`).toBeCloseTo(2.4, 9)
    const two = sum({ ...FIRST, rows: [row({ stack: 3 })] })
    expect(two).toMatchObject({ basis: 'ldm' })
    expect(two.chargeable).toBeCloseTo(4200, 6)
    // Two of 130 cm are 260 cm and fit; one millimetre more does not.
    expect(layers(row({ height: 1300, stack: 2 }))).toBe(2)
    expect(layers(row({ height: 1301, stack: 2 }))).toBe(1)
    expect(layers(row({ height: 800, stack: 5 }))).toBe(3)
    // Without a height there is nothing to hold the stack against.
    expect(layers(row({ height: null, stack: 4 }))).toBe(4)
  })
  it('is divided by no more layers than the engine builds', async () => {
    for (const height of [500, 650, 866, 870, 1300, 1310, 1500, 2600]) {
      const r = row({ height, stack: 4, qty: 12 }), [trailer] = (await alone(r, now)).trailers
      expect(layers(r), `${height} mm`).toBe(Math.max(...trailer.groups.map(g => Math.round(g.pos[2] / g.unit[2]) + g.n[2])))
    }
  })
  it('is said in one sentence with its numbers', () => {
    expect(cutStacks([row({ stack: 2 })])).toBe('2 kat × 150 cm = 300 cm, tenteli dorsenin 260 cm’lik yük yüksekliğini aştığı için LDM 1 kat üzerinden hesaplandı.')
    expect(cutStacks([row(), row({ height: 1000, stack: 3 })])).toMatch(/^2\. yük: 3 kat × 100 cm = 300 cm,.* 2 kat üzerinden/)
    expect(cutStacks([row({ stack: 2 }), row({ height: 1000, stack: 3 })])).toContain('1. yük 2 yerine 1 kat, 2. yük 3 yerine 2 kat')
    // Nothing to say where the stack fits, and a piece higher than the trailer has its own message.
    expect(cutStacks([row({ height: 1300, stack: 2 }), row({ height: 2700, stack: 2 })])).toBeNull()
  })
})

describe('the length the goods really take', () => {
  const length = async (r: Row) => (await alone(r, now)).trailers.map(t => t.length)

  it('is found to the millimetre, counted by hand', async () => {
    // Two crosswise beside each other, five rows of 80 cm.
    expect(await length(row({ qty: 10 }))).toEqual([4000])
    // Five spots on the floor: three along (1.2 m) and two crosswise (0.8 m).
    expect(await length(row({ qty: 10, height: 1300, stack: 2 }))).toEqual([2000])
    // 130 cm: never two beside each other in 248 cm.
    expect(await length(WIDE)).toEqual([6 * 1300])
  })
  it('keeps exactly the pieces asked for, in one trailer or several', async () => {
    for (const r of [row(), row({ qty: 7 }), row({ qty: 40 }), row({ qty: 23, stack: 3, height: null }), row({ qty: 100 })]) {
      const lay = await alone(r, now)
      expect(pieces(lay).reduce((a, b) => a + b), `${r.qty}`).toBe(r.qty)
      for (const t of lay.trailers) expect(t.length).toBe(reach(t.groups))
    }
    expect((await alone(row({ qty: 40 }), now)).trailers).toHaveLength(2)
  })
  it('takes the pieces from the front and from the floor up', () => {
    const block: Group = { item: 0, pos: [0, 0, 0], unit: [1000, 1000, 1000], n: [2, 1, 2] }
    expect(firstOf([block], 3).map(g => [g.pos[0], g.pos[2]])).toEqual([[0, 0], [0, 1000], [1000, 0]])
  })
  it('refuses what never goes in', () => {
    expect(tooBig(row({ height: 2700 }))).toBe('height')
    expect(tooBig(row({ length: 2600, width: 2600 }))).toBe('floor')
    expect(tooBig(row({ length: 2000, width: 3000 }))).toBeNull()
  })
  it('opens in the program as it is shown', async () => {
    for (const r of [row(), row({ qty: 40, height: 1200, stack: 2 }), WIDE, row({ height: null, weight: 0, stack: 4, qty: 17 })]) {
      const lay = await alone(r, now), first = lay.trailers[0]
      const there = await landed(address({ name: 'x', vehicle: TRAILER, groups: first.groups, goods: [{ ...goodsOf(r), name: 'Yük', weight: r.weight }] }))
      expect(there.errors.filter(e => e !== 'axle'), JSON.stringify(r)).toEqual([])
      expect(there.pieces).toBe(pieces(lay)[0])
    }
  })
})

describe('a result that is sent', () => {
  const HERE = 'https://ornek.test/ldm-hesaplama/'
  const q: Question = { rows: [row({ stack: 2 }), row({ length: 1000, width: 1000, height: null, weight: 0, qty: 3 })], perLdm: 1850, perM3: 333 }
  const hashOf = (q: unknown) => addressOf(q, HERE).slice(HERE.length)

  it('opens the same calculation from its link', () => {
    expect(sentIn(hashOf(q), read)).toEqual(q)
    expect(sentIn(hashOf({ ...q, rows: [{ ...q.rows[0], html: '<b>' }], more: 1 }), read)).toEqual({ ...q, rows: [q.rows[0]] })
  })
  it('refuses what no field would take', () => {
    const one = q.rows[0], wrong: unknown[] = [
      null, 7, [], {}, { ...q, rows: [] }, { ...q, rows: 'x' }, { ...q, rows: [null] }, { ...q, rows: Array(9).fill(one) }, { ...q, rows: Array(5000).fill(one) },
      { ...q, perLdm: -1 }, { ...q, perM3: 1e9 }, ...[{ length: 0 }, { length: 1e9 }, { length: 1200.5 }, { height: 1500.5 }, { width: '800' }, { height: -5 }, { height: undefined }, { weight: null }, { qty: 0 }, { qty: 2.5 }, { qty: 401 }, { stack: 0 }, { stack: 11 }].map(part => ({ ...q, rows: [{ ...one, ...part }] })),
    ]
    for (const bad of wrong) expect(sentIn(hashOf(bad), read), JSON.stringify(bad)?.slice(0, 80)).toBeNull()
  })
  it('says pieces, weights, both lengths, the billed weight and the divisors', async () => {
    const lay = await alone(row(), now)
    const text = lines({ ...FIRST, rows: [row()] }, lay).join('\n')
    for (const part of ['6 parça 120 × 80 × 150 cm, tanesi 300 kg', '2,40 ldm', 'Dorsede kapladığı boy: 2,40 m.', '4.200 kg', '1 ldm = 1.750 kg', '1 m³ = 333 kg']) expect(text).toContain(part)
  })
  it('calls a weight missing that was not typed', async () => {
    const lay = await alone(row(), now), said = (...rows: Row[]) => lines({ ...FIRST, rows }, lay).at(-1)!
    expect(said(row({ weight: 0 }))).toMatch(/^Ücrete esas ağırlık, en az: 4\.200 kg \(.*gerçek ağırlık yazılmadı\)\.$/)
    expect(said(row(), row({ weight: 0 }))).toContain('gerçek ağırlık en az 1.800 kg')
  })
  it('says when the weight needs more trailers than the length', async () => {
    // 26 × 1.000 kg = 26 t, over the 24,75 t of the curtainsider; 2 × 24,75 t take it.
    const heavy = row({ weight: 1000, qty: 26 }), lay = await alone(heavy, now)
    expect(lines({ ...FIRST, rows: [heavy] }, lay)).toContain('Toplam ağırlık tenteli dorsenin 24,75 t sınırını aşıyor: yer yetse de en az 2 araç gerekir.')
    expect(lines(FIRST, await alone(row(), now)).join('\n')).not.toContain('sınırını aşıyor')
  })
  it('takes every trailer into the program, with no stack the trailer cannot take', async () => {
    const asked = { ...FIRST, rows: [row({ qty: 40, stack: 2 })] }, lay = await alone(asked.rows[0], now)
    const { load, plan } = handed(asked, lay), address = addressAll(load, plan)
    const there = unpack(address.slice(address.indexOf(OPEN) + OPEN.length))
    expect(there.load.items.map(i => [i.qty, i.weight, i.kind])).toEqual([[40, 300, 'pallet']])
    expect(there.plan.vehicles).toHaveLength(2)
    for (const mine of there.plan.vehicles) {
      expect(mine.groups.every(g => g.pos[2] === 0 && g.n[2] === 1)).toBe(true)
      const fleet = there.load.fleet.map(f => ({ ...f, vehicle: underLaw(f.vehicle, there.legal) }))
      const { stats } = await now<VehiclePlan>('arrange', { ...there.load, fleet }, mine)
      expect(stats.issues.filter(i => i.severity === 'error' && i.code !== 'axle')).toEqual([])
    }
  })
})

describe('several kinds of goods', () => {
  beforeAll(() => { planner.initSync({ module: readFileSync('src/engine/pkg/planner_bg.wasm') }) })
  const search = (rows: Row[]): Plan => {
    const p = new planner.LoadPlanner(JSON.stringify(loadOf({ ...FIRST, rows })), 0), from = Date.now()
    while (Date.now() - from < 1500 && p.step(40)[1] !== 2);
    return JSON.parse(p.plan()!)
  }

  it('need no more than one after the other and no less than their floor', () => {
    const rows = [WIDE, row({ qty: 30, height: null, stack: 2 })]
    const plan = search(rows)
    expect(plan.left).toEqual([])
    expect(plan.vehicles).toHaveLength(1)
    const length = plan.vehicles[0].stats.length
    expect(length).toBeLessThanOrEqual(6 * 1300 + 8 * 800)
    expect(length).toBeGreaterThanOrEqual((6 * 1300 * 1300 + 15 * 1200 * 800) / 2480)
  }, 10_000)
})

describe('the page', () => {
  it('states what the formula and the engine say', () => {
    lang.value = 'tr'
    const asked = Object.fromEntries(sheets.tr.asked!)
    expect(asked['LDM nasıl hesaplanır?']).toContain('2,40 ldm')
    expect(asked['1 euro palet kaç LDM eder?']).toContain('0,40 ldm')
    expect(asked['TIR kaç LDM yük alır?']).toContain('13,20 ldm')
  })
})

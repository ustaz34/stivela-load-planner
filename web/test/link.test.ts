import { deflateSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import mixedFile from '../dev/dock.json'
import twoFile from '../dev/fixture.json'
import { capacity } from '../src/io/qr'
import { dictionary, figures, hash, LinkError, onlyVehicle, pack, unpack, type Parcel } from '../src/io/link'
import type { Plan } from '../src/model'
import { revive, type GoodsLoad } from '../src/state/doc'
import { BUILT, PALLET } from './pallet-fixtures'

/** A recorded plan of the engine, as the program holds it. */
function parcel(file: { doc: unknown; plan: unknown }): Parcel {
  const doc = revive(file.doc)!, plan = file.plan as Plan
  const load: GoodsLoad = { name: doc.name, items: doc.items, stops: doc.stops, fleet: doc.fleet, rules: doc.rules }
  return { load, plan, nos: plan.vehicles.map((_, i) => i + 1), papers: doc.papers, legal: doc.legal, securing: {}, lang: 'tr' }
}
const mixed = parcel(mixedFile), two = parcel(twoFile)
const withoutIds = (l: GoodsLoad) => ({ ...l, items: l.items.map(i => ({ ...i, id: '' })), fleet: l.fleet.map(f => ({ ...f, cost: 0 })) })
const groups = (p: Parcel) => p.plan.vehicles.map(v => v.groups)
const fault = (text: string) => { try { unpack(text) } catch (e) { return e instanceof LinkError ? e.fault : e } }
const wrap = (b: Uint8Array) => '1' + btoa(Array.from(b, x => String.fromCharCode(x)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') + 'z'

describe('a packed plan', () => {
  it.each([['mixed goods', mixed], ['two vehicles', two]])('comes back whole: %s', (_, p) => {
    const back = unpack(pack(p))
    expect(groups(back)).toEqual(groups(p))
    expect(withoutIds(back.load)).toEqual(withoutIds(p.load))
    expect(back.papers).toEqual(p.papers)
    expect([back.legal, back.lang, back.nos, back.plan.left]).toEqual([p.legal, p.lang, p.nos, p.plan.left])
  })
  it('leaves the cost of the trip at home', () => {
    expect(mixed.load.fleet[0].cost).toBeGreaterThan(0)
    expect(unpack(pack(mixed)).load.fleet[0].cost).toBe(0)
  })
  it('has the figures of the engine', () => {
    for (const p of [mixed, two]) for (const v of unpack(pack(p)).plan.vehicles.map((v, i) => [v.stats, p.plan.vehicles[i].stats] as const)) {
      const [mine, engine] = v
      expect(mine.pieces).toBe(engine.pieces)
      expect(mine.length).toBe(engine.length)
      for (const k of ['volume', 'fill', 'weight', 'weightFill'] as const) expect(mine[k]).toBeCloseTo(engine[k], 6)
      mine.cog.forEach((c, a) => expect(c).toBeCloseTo(engine.cog[a], 6))
    }
  })
  it('stays small: 46 blocks, 11 kinds of goods and papers fit a readable code', () => {
    const n = pack(mixed).length
    expect(mixed.plan.vehicles[0].groups).toHaveLength(46)
    expect(n).toBeLessThan(1100)
    expect(n).toBeLessThan(JSON.stringify(mixed).length / 6)
    expect(n + 'https://loadplan.example.com/#y='.length).toBeLessThan(capacity(25, 'L'))
    // Goods and papers alone take most of it: a block costs about five bytes.
    const bare = pack({ ...mixed, plan: { vehicles: [{ ...mixed.plan.vehicles[0], groups: [] }], left: [] } }).length
    expect((n - bare) / 46).toBeLessThan(8)
  })
  it('carries what this version has never heard of', () => {
    const vehicle = { ...mixed.load.fleet[0].vehicle, axles: { type: 'semi', kingpin: 1600.5, group: 9300, wheelbase: 3800, fifth: -0.25, tareSteer: 1 / 3, tareDrive: 4300, tareGroup: 4900, maxSteer: 8000, maxDrive: 1e9, maxGroup: 24000, maxGross: 40000 } } as const
    const back = unpack(pack({ ...mixed, load: { ...mixed.load, fleet: [{ vehicle, count: 3, cost: 0 }] }, securing: { stf: 500, belt: 'LC 2500', mats: true } }))
    expect(back.load.fleet[0]).toEqual({ vehicle, count: 3, cost: 0 })
    expect(back.securing).toEqual({ stf: 500, belt: 'LC 2500', mats: true })
  })
  it('carries what stands on a pallet, at a small price', () => {
    const load = { ...mixed.load, items: mixed.load.items.map((i, k) => (k ? i : { ...PALLET, id: i.id })) }, sent = pack({ ...mixed, load })
    expect(unpack(sent).load.items[0].built).toEqual(BUILT)
    expect(sent.length - pack(mixed).length).toBeLessThan(420)
  })
  it('keeps blocks that follow no rule', () => {
    const groups = [
      { item: 0, pos: [137, 41, 0], unit: [607, 411, 350], n: [2, 3, 1] },
      { item: 1, pos: [1351, 1280, 0], unit: [600, 400, 400], n: [1, 3, 6] },
      { item: 0, pos: [137, 41, 350], unit: [600, 400, 350], n: [1, 1, 1] },
    ] as Plan['vehicles'][0]['groups']
    const p = { ...mixed, plan: { vehicles: [{ ...mixed.plan.vehicles[0], groups }], left: [{ item: 4, qty: 3, reason: 'tooBig' as const }] } }
    const back = unpack(pack(p))
    expect(back.plan.vehicles[0].groups).toEqual(groups)
    expect(back.plan.left).toEqual([{ item: 4, qty: 3, reason: 'tooBig' }])
  })
  it('drops what is left out of a row that is none', () => {
    const left = [{ item: 'length', qty: 5, reason: 'noRoom' }, { item: -1, qty: 5, reason: 'noRoom' }, { item: 99, qty: 5, reason: 'noRoom' }] as unknown as Plan['left']
    expect(unpack(pack({ ...mixed, plan: { ...mixed.plan, left } })).plan.left).toEqual([])
  })
  it('knows the room around the cartons', () => {
    const rules = { ...mixed.load.rules, gap: 12 }
    const g = { item: 1, pos: [0, 0, 0], unit: [612, 412, 400], n: [2, 6, 3] } as Plan['vehicles'][0]['groups'][0]
    const back = unpack(pack({ ...mixed, load: { ...mixed.load, rules }, plan: { vehicles: [{ ...mixed.plan.vehicles[0], groups: [g] }], left: [] } }))
    expect(back.plan.vehicles[0].groups).toEqual([g])
    expect(back.plan.vehicles[0].stats.length).toBe(1212)
  })
})

describe('one vehicle of a plan', () => {
  it('takes its own goods only and keeps its number', () => {
    const second = onlyVehicle(two, 1)
    expect(second.nos).toEqual([2])
    expect(second.load.items.map(i => i.name)).toEqual(['Bornoz', 'Havlu', 'Perde'])
    expect(second.load.items.reduce((s, i) => s + i.qty, 0)).toBe(two.plan.vehicles[1].stats.pieces)
    expect(second.plan.vehicles[0].groups.map(g => second.load.items[g.item].name)).toEqual(two.plan.vehicles[1].groups.map(g => two.load.items[g.item].name))
    expect(unpack(pack(second)).nos).toEqual([2])
  })
  it('is the same whether it comes from the whole plan or from its own link', () => {
    const direct = pack(onlyVehicle(two, 1))
    expect(pack(onlyVehicle(unpack(pack(two)), 1))).toBe(direct)
    expect(pack(onlyVehicle(unpack(direct), 0))).toBe(direct)
  })
})

describe('links from outside', () => {
  const good = pack(mixed)
  it('survive what mail programs hang on', () => {
    for (const tail of ['', '.', ')', '&fbclid=x', '\n']) expect(unpack(good + tail).load.name).toBe(mixed.load.name)
  })
  it('tell a newer format from a broken link', () => {
    expect(fault('2' + good.slice(1))).toBe('newer')
    for (const bad of ['', '1', '1z', 'z', 'hello', '1AAAAz', good.slice(0, -1), good.slice(0, 200), good.slice(0, 200) + 'z', '%31' + good.slice(1), '1' + 'A'.repeat(300_000) + 'z']) expect(fault(bad)).toBe('broken')
  })
  it('never let a changed letter through', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    let s = 7
    const next = (n: number) => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) % n
    for (let i = 0; i < 600; i++) {
      const at = 1 + next(good.length - 2), c = letters[next(64)]
      if (good[at] === c) continue
      expect(fault(good.slice(0, at) + c + good.slice(at + 1))).toBe('broken')
    }
  })
  it('do not freeze the page on garbage', () => {
    // Twenty megabytes of zeros in twenty kilobytes.
    const bomb = deflateSync(new Uint8Array(20 << 20))
    const start = spent()
    let s = 3
    const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 24
    for (let i = 0; i < 300; i++) expect(fault(wrap(Uint8Array.from({ length: 200 }, next)))).toBe('broken')
    expect(bomb.length).toBeLessThan(140_000)
    expect(fault(wrap(bomb))).toBe('broken')
    expect(fault(wrap(new Uint8Array([0, 0, ...bomb])))).toBe('broken')
    expect(spent() - start).toBeLessThan(2000)
  })
  it('refuse sums that hide a table without columns or a million rows', () => {
    // 225 table, shape 0 has no fields; 229 splits a column into nothing.
    expect(fault(crafted([225, 0, 100, ...new Array(200).fill(0)]))).toBe('broken')
    expect(fault(crafted([225, 2, 100, 229, 0, ...new Array(200).fill(0)]))).toBe('broken')
    expect(fault(crafted([223, 255, 255, 255, 127]))).toBe('broken')
    // Lists in lists in lists.
    expect(fault(crafted(new Array(3000).fill(223).flatMap(x => [x, 1])))).toBe('broken')
  })
  it('refuse blocks outside the vehicle and empty goods', () => {
    const v = mixed.plan.vehicles[0]
    const one = (g: object) => fault(pack({ ...mixed, plan: { vehicles: [{ ...v, groups: [{ ...v.groups[0], ...g }] }], left: [] } }))
    expect(one({})).toBeUndefined()
    expect(one({ pos: [40000, 0, 0] })).toBe('broken')
    expect(one({ pos: [-5000, 0, 0] })).toBe('broken')
    expect(one({ n: [1, 1, 0] })).toBe('broken')
    expect(one({ n: [100000, 100000, 100000] })).toBe('broken')
    const flat = { ...mixed.load, items: mixed.load.items.map(i => ({ ...i, size: [600, 0, 400] as [number, number, number] })) }
    expect(fault(pack({ ...mixed, load: flat }))).toBe('broken')
  })
})

/** Milliseconds of work done by this process. A clock would also count what else the machine does. */
function spent() {
  const { user, system } = (globalThis as unknown as { process: { cpuUsage: () => { user: number; system: number } } }).process.cpuUsage()
  return (user + system) / 1000
}

/** Wraps chosen bytes into a link with a correct check sum. */
function crafted(list: number[]) {
  const b = Uint8Array.from(list), h = hash(b)
  return wrap(Uint8Array.from([((h >>> 8) ^ (h >>> 24)) & 255, (h ^ (h >>> 16)) & 255, ...deflateSync(b, { dictionary: dictionary() })]))
}

it('knows weight and length without the engine', () => {
  const v = two.plan.vehicles[1]
  expect(figures(two.load, two.load.fleet[0].vehicle, v.groups)).toMatchObject({ pieces: v.stats.pieces, length: v.stats.length })
})

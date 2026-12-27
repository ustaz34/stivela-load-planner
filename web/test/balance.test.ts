// @ts-expect-error: the types here are those of a browser, not of Node.
import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { AxleGroup, Axles, Group, Vehicle } from '../src/model'
import { grounded, type By, type Limits, type Line } from '../src/ui/balance/statics'

beforeAll(() => {
  vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
})

type Semi = Extract<Axles, { type: 'semi' }>
type Rigid = Extract<Axles, { type: 'rigid' }>
/** The curtainsider of the library under both laws: 18 t tractor leaves 10,961 kg for the pin. */
const SEMI: Semi = {
  type: 'semi', kingpin: 1668, group: 9298, wheelbase: 3800, fifth: 770, tareSteer: 5322, tareDrive: 3497, tareGroup: 4830, tareKingpin: 1780,
  maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 10961, maxGross: 40000, leastDrive: 0.25,
}
const TRUCK: Rigid = { type: 'rigid', front: -440, rear: 5410, tareFront: 4055, tareRear: 3147, maxFront: 7500, maxRear: 11500, maxGross: 18000, leastDrive: 0.25 }

/** Weights on the ground from the lever rule alone, without the lines under test. */
function weigh(a: Semi | Rigid, w: number, x: number): Partial<Record<By, number>> {
  if (a.type === 'rigid') {
    const rear = (w * (x - a.front)) / (a.rear - a.front)
    return { front: a.tareFront + w - rear, rear: a.tareRear + rear, gross: a.tareFront + a.tareRear + w }
  }
  const pin = (w * (a.group - x)) / (a.group - a.kingpin), steer = (pin * a.fifth) / a.wheelbase
  return { steer: a.tareSteer + steer, drive: a.tareDrive + pin - steer, trailer: a.tareGroup + w - pin, kingpin: (a.tareKingpin ?? 0) + pin, gross: a.tareSteer + a.tareDrive + a.tareGroup + w }
}
const MAX: Partial<Record<By, string>> = { steer: 'maxSteer', drive: 'maxDrive', trailer: 'maxGroup', kingpin: 'maxKingpin', front: 'maxFront', rear: 'maxRear', gross: 'maxGross' }

/** What the engine function `bounds` answers, in the form the panel keeps; the engine's own
 *  tests are in crates/loadplan-wasm. */
function linesOf(a: Semi | Rigid, payload: number, box?: number): Line[] {
  const k = 1000, empty = weigh(a, 0, 0), wall = weigh(a, k, 0), behind = weigh(a, k, k)
  const out: Line[] = (Object.keys(empty) as By[]).map(by => ({ by, base: empty[by]!, perKg: (wall[by]! - empty[by]!) / k, perMoment: (behind[by]! - wall[by]!) / k / k, max: (a as any)[MAX[by]!] }))
  const d = out.find(l => l.by === 'drive' || l.by === 'rear')!, share = a.leastDrive ?? 0
  if (share) out.push({ by: 'leastDrive', base: d.max + share * empty.gross! - d.base, perKg: share - d.perKg, perMoment: -d.perMoment, max: d.max })
  if (box) out.push({ by: 'forward', base: 1000, perKg: 0.45, perMoment: -1 / box, max: 1000 }, { by: 'back', base: 1000, perKg: -0.55, perMoment: 1 / box, max: 1000 })
  out.push({ by: 'payload', base: 0, perKg: 1, perMoment: 0, max: payload })
  return grounded(out)
}
const semi = (strict = true): Limits => ({ lines: linesOf(SEMI, 24750), strict })
const truck: Limits = { lines: linesOf(TRUCK, 10798), strict: true }
const load = (weight: number, x: number, length = 13000) => ({ weight, cog: [x, 1240, 900] as [number, number, number], length })

describe('load distribution curve', async () => {
  const { curve, most, binding, best } = await import('../src/ui/balance/statics')

  it('touches a limit everywhere and passes none', () => {
    for (const [m, a, length] of [[semi(false), SEMI, 13610], [truck, TRUCK, 7280]] as const)
      for (let x = 0; x <= length; x += 70) {
        const { kg, by } = most(binding(m), x), on = weigh(a, kg, x)
        for (const k of Object.keys(on) as By[]) {
          expect(on[k]).toBeLessThanOrEqual((a as any)[MAX[k]!] + 1e-3)
          if (k !== 'kingpin') expect(on[k]).toBeGreaterThanOrEqual(-1e-3)
        }
        if (by.startsWith('lift-')) expect(on[by.slice(5) as By]).toBeCloseTo(0, 3)
        else if (by !== 'payload' && by !== 'leastDrive') expect(on[by]).toBeCloseTo((a as any)[MAX[by]!], 3)
      }
  })
  it('changes hands where two limits meet', () => {
    const c = curve(binding(semi(false)), 13610)
    expect(c.map(p => p.by)).toEqual(['kingpin', 'payload', 'trailer', 'lift-drive'])
    // 9,181 kg may rest on the pin: W (9298 - x) / 7630 = 9181. The axles take 19,170 kg more.
    expect(c[0].to).toBeCloseTo(9298 - (9181 * 7630) / 24750, 6)
    expect(c[1].to).toBeCloseTo(1668 + (19170 * 7630) / 24750, 6)
    // The driven axle, 3,497 kg empty, takes 1 - 770 / 3800 of what the pin is lifted by.
    const lift = 3497 / (1 - 770 / 3800)
    expect(c[2].to).toBeCloseTo((19170 * 9298 - lift * 1668) / (19170 - lift), 6)
    expect([c[0].from, c[1].from, c[2].from, c[3].from, c[3].to]).toEqual([0, c[0].to, c[1].to, c[2].to, 13610])
    // The papers give this truck just the payload its 18 t leave; the total weight is named.
    expect(curve(binding(truck), 7280).map(p => p.by)).toEqual(['front', 'gross', 'rear'])
  })
  it('drops where the driven axle gets less than a quarter', () => {
    const c = curve(binding(semi()), 13610)
    expect(c.map(p => p.by)).toEqual(['kingpin', 'payload', 'leastDrive'])
    const on = weigh(SEMI, 24750, c[1].to)
    expect(on.drive! / on.gross!).toBeCloseTo(0.25, 9)
  })
  it('allows nothing where even the empty vehicle misses the share', () => {
    // A chassis with a 20 foot box: 3,682 of 14,839 kg on the driven axle are 24.8 %.
    const a: Semi = { ...SEMI, kingpin: -2866, group: 5216, tareSteer: 5369, tareDrive: 3682, tareGroup: 5788, tareKingpin: 2012 }
    const lines = binding({ lines: linesOf(a, 25161, 5898), strict: true })
    const c = curve(lines, 5898)
    expect(c[c.length - 1].by).toBe('leastDrive')
    expect(c[c.length - 1].from).toBeCloseTo(5216 - (0.25 / (1 - 770 / 3800)) * 8082, 6)
    expect(most(lines, 4000)).toEqual({ kg: 0, by: 'leastDrive' })
    expect(best(lines, 5898).kg).toBeCloseTo(25161, 3)
  })
  it('knows the most a vehicle carries', () => {
    const b = best(binding(semi(false)), 13610)
    expect(b.kg).toBeCloseTo(24750, 6)
    expect([b.from, b.to].map(Math.round)).toEqual([6468, 7578])
    // With the axles far back nothing holds the full payload.
    const far = linesOf({ ...SEMI, maxGroup: 15000 }, 24750).filter(l => l.by !== 'leastDrive'), p = best(far, 13610)
    expect(p.kg).toBeCloseTo(9181 + 10170, 3)
    expect(p.to - p.from).toBeLessThan(1)
  })
})

describe('zone for the centre of gravity', async () => {
  const { zone, binding } = await import('../src/ui/balance/statics')
  it('names what ends it on either side', () => {
    const z = zone(binding(semi(false)), 24000, 13610)!
    expect(z).toMatchObject({ fromBy: 'kingpin', toBy: 'trailer' })
    expect(z.from).toBeCloseTo(9298 - (9181 * 7630) / 24000, 6)
    expect(zone(binding(semi()), 24000, 13610)!.toBy).toBe('leastDrive')
  })
  it('is the whole length for a light load and empty for a heavy one', () => {
    expect(zone(binding(semi(false)), 5000, 13610)).toEqual({ from: 0, to: 13610, fromBy: null, toBy: null })
    expect(zone(binding(semi()), 24751, 13610)).toBeNull()
  })
})

describe('findings', async () => {
  const { findings } = await import('../src/ui/balance/statics')
  it('is content with an even load', () => expect(findings(semi(), load(24000, 6805))).toEqual([]))
  it('is content with an empty vehicle', () => expect(findings({ lines: linesOf({ ...SEMI, tareDrive: 3000 }, 24750), strict: true }, load(0, 0))).toEqual([]))
  it('finds the trap of the second stop', () => {
    // Half of the even load, the rear half, is unloaded: 12 t with their centre at 3.4 m.
    const f = findings(semi(), load(12000, 3402))
    expect(f.map(x => x.by)).toEqual(['kingpin'])
    const on = weigh(SEMI, 12000, 3402)
    expect(f[0].over).toBeCloseTo(on.kingpin! - 10961, 6)
    // The tractor then weighs just as much more than 18 t.
    expect(on.steer! + on.drive! - 18000).toBeCloseTo(f[0].over, 6)
  })
  it('weighs the least share by the law that asks for it', () => {
    const late = load(20000, 8200)
    expect(findings(semi(true), late)).toMatchObject([{ by: 'leastDrive', firm: true }])
    expect(findings(semi(false), late)).toMatchObject([{ by: 'leastDrive', firm: false }])
    const on = weigh(SEMI, 20000, 8200)
    expect(findings(semi(), late)[0].over).toBeCloseTo(0.25 * on.gross! - on.drive!, 6)
  })
  it('measures a container in millimetres from its zone and says it once', () => {
    const m: Limits = { lines: linesOf({ ...SEMI, leastDrive: 0 }, 24750, 12000), strict: true }
    expect(findings(m, load(9000, 5300))).toEqual([{ by: 'forward', over: expect.closeTo(100, 6), firm: false }])
    expect(findings(m, load(9000, 6650))).toEqual([{ by: 'back', over: expect.closeTo(50, 6), firm: false }])
    expect(findings(m, load(9000, 6590))).toEqual([])
  })
  it('sees an axle that leaves the road, and does not speak of its share as well', () => {
    const on = weigh(SEMI, 14000, 12000)
    expect(on.drive).toBeLessThan(0)
    for (const strict of [true, false]) expect(findings(semi(strict), load(14000, 12000))).toEqual([{ by: 'lift-drive', over: expect.closeTo(-on.drive!, 6), firm: true }])
  })
  it('advises a fifth of the weight on the wheels that steer', () => {
    const on = weigh(TRUCK, 6000, 7000)
    expect(on.front! / on.gross!).toBeCloseTo(0.1836, 4)
    expect(findings(truck, load(6000, 7000))).toEqual([{ by: 'leastSteer', over: expect.closeTo(0.2 * on.gross! - on.front!, 6), firm: false }])
    // The tractor of a semi-trailer counts by itself, not with the trailer it pulls.
    const light: Semi = { ...SEMI, tareSteer: 2300, fifth: 100, leastDrive: 0 }, sat = weigh(light, 24000, 6805)
    expect(findings({ lines: linesOf(light, 24750), strict: true }, load(24000, 6805))).toEqual([{ by: 'leastSteer', over: expect.closeTo(0.2 * (sat.steer! + sat.drive!) - sat.steer!, 6), firm: false }])
  })
  it('says nothing about too little weight on an axle while the empty weight is unknown', () => {
    const bare: Semi = { ...SEMI, tareSteer: 0, tareDrive: 0, tareGroup: 0, tareKingpin: 0, leastDrive: 0 }
    expect(findings({ lines: linesOf(bare, 24750), strict: true }, load(9000, 12000))).toEqual([])
  })
  it('takes a container twice as far off as the code allows for a mistake', () => {
    const m: Limits = { lines: linesOf({ ...SEMI, leastDrive: 0 }, 24750, 12000), strict: true }
    expect(findings(m, load(9000, 7190))).toMatchObject([{ by: 'back', firm: false }])
    expect(findings(m, load(9000, 7210))).toEqual([{ by: 'back', over: expect.closeTo(610, 6), firm: true }])
  })
  it('does not count the total weight twice', () => {
    const m: Limits = { lines: linesOf(SEMI, 26351), strict: true }
    expect(findings(m, load(27000, 6700)).filter(f => f.by === 'gross' || f.by === 'payload')).toMatchObject([{ by: 'gross' }])
  })
})

describe('advice', async () => {
  const { advise, findings, followed, binding, best, shift, picked, stacks } = await import('../src/ui/balance/statics')
  const hold: Pick<Vehicle, 'inner' | 'blocked'> = { inner: [13610, 2480, 2600], blocked: [] }
  it('has nothing to say about a good load', () => expect(advise(semi(), load(24000, 6805), hold, 0)).toBeNull())
  it('slides the load where there is room', () => {
    expect(advise(semi(), load(20000, 5600, 11000), hold, 0)).toEqual({ do: 'slide', by: 200 })
    // 5,600 -> 5,795.4 mm is enough; at 13.5 m there is no room left to slide.
    expect(advise(semi(), load(20000, 5600, 13500), hold, 0)).toMatchObject({ do: 'move', by: 6000, by2: 3000 })
    expect(advise(semi(), load(20000, 7200, 13500), hold, 400)).toMatchObject({ do: 'slide', by: expect.any(Number) })
    // Wheel arches and the like may be in the way.
    expect(advise(semi(), load(20000, 5600, 11000), { ...hold, blocked: [[5000, 0, 0, 900, 200, 300]] }, 0)).toMatchObject({ do: 'move' })
  })
  /** Pieces across the whole width: [from, length, kg]. */
  const units = (...of: [number, number, number][]) => of.map(([x, dx, kg]) => ({ x, y: 0, dx, dy: 2480, kg }))
  /** Weight and place of the centre of such pieces. */
  const sum = (u: ReturnType<typeof units>) => { const w = u.reduce((n, p) => n + p.kg, 0); return load(w, u.reduce((n, p) => n + p.kg * (p.x + p.dx / 2), 0) / w, Math.max(...u.map(p => p.x + p.dx))) }
  const ask = (u: ReturnType<typeof units>) => advise(semi(), sum(u), hold, Math.min(...u.map(p => p.x)), semi(), u)
  const legal = (u: ReturnType<typeof units>) => findings(semi(), sum(u)).filter(f => f.firm)
  it('names a whole piece when no part of the load weighs what would have to move', () => {
    const u = units([0, 4000, 15000], [9000, 4000, 6000])
    // Without the pieces the answer is a weight that neither of them has.
    expect(advise(semi(), sum(u), hold, 0)).toMatchObject({ do: 'move', kg: expect.any(Number) })
    const a = ask(u)!
    expect(a).toMatchObject({ do: 'piece' })
    if (a.do !== 'piece') return
    const moved = u.map((p, i) => (i === a.piece ? { ...p, x: p.x + a.by } : p))
    expect(legal(moved)).toEqual([])
    expect(moved[0].x + moved[0].dx).toBeLessThanOrEqual(moved[1].x)
    // A centimetre less and a limit is missed.
    expect(legal(u.map((p, i) => (i === a.piece ? { ...p, x: p.x + a.by - 10 * Math.sign(a.by) } : p)))).not.toEqual([])
  })
  it('lets two pieces change places when none can be slid', () => {
    // Three pieces from wall to doors: the heaviest and the light one behind it change places.
    const u = units([0, 4000, 10000], [4000, 4000, 4000], [8000, 5610, 6000])
    expect(legal(u)).not.toEqual([])
    expect(ask(u)).toEqual({ do: 'swap', a: 0, b: 1 })
    expect(legal(units([4000, 4000, 10000], [0, 4000, 4000], [8000, 5610, 6000]))).toEqual([])
  })
  it('gives the whole order where neither one piece nor two are enough', () => {
    for (const [u, pieces, from] of [
      [units([0, 4000, 1750], [4000, 5500, 750], [9500, 2000, 7750], [11500, 1750, 8250]), [0, 3, 2, 1], 0],
      // The row begins a little behind the wall.
      [units([0, 3000, 4000], [3000, 4500, 4750], [7500, 4500, 11000]), [0, 2, 1], 180],
    ] as const) {
      expect(legal(u)).not.toEqual([])
      const a = ask(u)!
      expect(a).toEqual({ do: 'order', pieces, from })
      const after = followed(u, a)! as ReturnType<typeof units>
      expect(legal(after)).toEqual([])
      expect([...after].sort((p, q) => p.x - q.x).every((p, i, all) => (i ? all[i - 1].x + all[i - 1].dx === p.x : p.x === from))).toBe(true)
    }
  })
  it('puts nothing in the way of goods that leave the vehicle first', () => {
    const u = units([0, 4000, 10000], [4000, 4000, 4000], [8000, 5610, 6000]), at = (...stops: number[]) => u.map((p, i) => ({ ...p, stop: stops[i] }))
    expect(ask(at(2, 1, 0))).not.toMatchObject({ do: 'swap', a: 0, b: 1 })
    // The other way round it stands in the way as it is.
    expect(ask(at(1, 2, 0))).toEqual({ do: 'swap', a: 0, b: 1 })
  })
  it('says that no order helps only where every one was tried', () => {
    const u = units([0, 5500, 7750], [5500, 2500, 9750], [8000, 5500, 1750])
    expect(ask(u)).toEqual({ do: 'stuck', sure: true })
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]])
      for (let from = 0; from <= 110; from += 5) expect(legal(followed(u, { do: 'order', pieces: [a, b, c], from })! as typeof u), `${a}${b}${c} ${from}`).not.toEqual([])
    // Side by side there are more ways than orders.
    const n = advise(semi(), sum(u), hold, 0, semi(), u.map(p => ({ ...p, dy: 1100 })))!
    expect(n.do === 'stuck' && n.sure).toBeFalsy()
    // An order may have been left out for the sake of what is unloaded first.
    const m = advise(semi(), sum(u), hold, 0, semi(), u.map((p, i) => ({ ...p, stop: i })))!
    expect(m.do === 'stuck' && m.sure).toBeFalsy()
  })
  it('says so when no place will do', () => {
    // One piece as long as the trailer is, and heavy at the front.
    const u = units([0, 13610, 20000])
    expect(advise(semi(), load(20000, 5600, 13610), hold, 0, semi(), u)).toEqual({ do: 'stuck' })
  })
  it('asks for a weight that whole pieces make up, for loads of many pieces', () => {
    const u = units(...Array.from({ length: 27 }, (_, i): [number, number, number] => [i * 500, 500, 750]))
    expect(picked(u, 4900, 5390)).toBe(5250)
    expect(picked(units([0, 1, 15000], [1, 1, 6000]), 4900, 5390)).toBe(0)
    // 700 kg by 6 m would do, and no set of pieces of 750 kg weighs from there to a tenth more.
    const a = advise(semi(), load(20250, 5600, 13500), hold, 0, semi(), u)!
    expect(a).toMatchObject({ do: 'move', kg: 1500, by: 6000 })
    expect(findings(semi(), load(20250, 5600 + (1500 * 6000) / 20250)).filter(f => f.firm)).toEqual([])
  })
  it('counts pieces that stand on one another as one', () => {
    const goods = [{ weight: 100 }, { weight: 40 }]
    const groups = [{ item: 0, pos: [0, 0, 0] as [number, number, number], unit: [1200, 800, 500] as [number, number, number], n: [2, 1, 2] as [number, number, number] }, { item: 1, pos: [600, 0, 1000] as [number, number, number], unit: [1200, 800, 300] as [number, number, number], n: [1, 1, 1] as [number, number, number] }]
    expect(stacks(groups, goods)).toEqual([{ x: 0, y: 0, dx: 2400, dy: 800, kg: 440, item: 0 }])
  })
  it('takes off what no arrangement can carry', () => {
    const a = advise(semi(), load(26000, 6700), hold, 0)
    expect(a).toMatchObject({ do: 'less', kg: 1250, most: expect.closeTo(24750, 3) })
  })
  it('is enough when followed, wherever the load lies', () => {
    const seen = new Set<string>()
    for (const m of [semi(true), semi(false)])
      for (let w = 2000; w < 29000; w += 1300)
        for (let x = 900; x < 12800; x += 205) {
          // Every other load fills the hold from wall to doors, the rest lies around its centre.
          const full = x % 410 !== 80, s = load(w, x, full ? 13610 : Math.min(13610, x * 2)), front = full ? 0 : Math.max(0, x * 2 - 13610)
          const before = findings(m, s).filter(f => f.firm), a = advise(m, s, hold, front)
          if (!before.length) continue
          expect(a).not.toBeNull()
          seen.add(a!.do)
          const after = a!.do === 'less' ? load(w - a!.kg, (best(binding(m), 13610).from + best(binding(m), 13610).to) / 2)
            : a!.do === 'slide' ? load(w, x + a!.by) : a!.do === 'move' ? load(w, x + (a!.kg * a!.by) / w) : s
          expect(findings(m, after).filter(f => f.firm && f.over > 2), `${w} kg at ${x}: ${JSON.stringify(a)}`).toEqual([])
          if (a!.do === 'move') expect(findings(m, load(w, x + (a!.kg2 * a!.by2) / w)).filter(f => f.firm && f.over > 2)).toEqual([])
        }
    expect([...seen].sort()).toEqual(['less', 'move', 'slide'])
  })
  it('finds the place from which the load is legal at every stop', () => {
    // 24 t at departure, 12 t in the front half after the stop. The pin takes 9,181 kg, so the
    // rest has to lie 9298 - 9181 * 7630 / 12000 = 3,460.4 mm behind the wall, not 3,300.
    const legs = [load(24000, 6600, 13200), load(12000, 3300, 6600)]
    expect(findings(semi(), legs[0])).toEqual([])
    expect(shift(semi(), legs, hold, 0)).toBe(170)
    expect(shift(semi(), [load(24000, 6600, 13500), legs[1]], hold, 0)).toBeNull()
    expect(shift(semi(), legs, { ...hold, blocked: [[5000, 0, 0, 900, 200, 300]] }, 0)).toBeNull()
  })
  it('finds it whenever trying every place finds one', () => {
    let found = 0, none = 0
    for (const m of [semi(true), semi(false)])
      for (let w = 9000; w <= 24000; w += 3000)
        for (let x = 5200; x < 8400; x += 230)
          for (const part of [0.3, 0.5, 0.8]) {
            const front = 300, legs = [load(w, x, 13100), load(w * part, x * (0.45 + part / 2), 9000)]
            const bad = (d: number, soft = false) => legs.some(l => findings(m, load(l.weight, l.cog[0] + d)).some(f => soft || f.firm))
            if (!bad(0)) continue
            const by = shift(m, legs, hold, front), all = Array.from({ length: 82 }, (_, i) => i * 10 - 300)
            if (by === null) { none++; expect(all.filter(d => !bad(d)), `${w} ${x} ${part}`).toEqual([]) } else {
              found++
              expect(bad(by), `${w} ${x} ${part}: ${by}`).toBe(false)
              expect(by >= -front && by <= 13610 - 13100).toBe(true)
              // Nothing nearer than its last centimetre does it, unless good practice asked for more.
              if (!bad(by, true)) expect(all.some(d => Math.abs(d) < Math.abs(by) - 10 && !bad(d, true))).toBe(false)
            }
          }
    expect(found).toBeGreaterThan(20)
    expect(none).toBeGreaterThan(20)
  })
})

describe('some weight to spare', async () => {
  const { advise, loosen, roomy, shift, SPARE } = await import('../src/ui/balance/statics')
  const hold: Pick<Vehicle, 'inner' | 'blocked'> = { inner: [13610, 2480, 2600], blocked: [] }
  const rows = [['steer', 8000], ['drive', 11500], ['trailer', 24000], ['tractor', 18000], ['gross', 40000]].map(([by, max]) => ({ by, max })) as Parameters<typeof roomy>[1]
  const m = semi(), easy = roomy(m, rows)
  /** Least share of its limit that is left on an axle, from the lever rule. */
  const left = (w: number, x: number) => { const a = weigh(SEMI, w, x); return Math.min(1 - a.steer! / 8000, 1 - a.drive! / 11500, 1 - (a.steer! + a.drive!) / 18000, 1 - a.trailer! / 24000) }

  it('is aimed for where there is room for it', () => {
    // The tractor with 360 kg to spare leaves 8,821 kg for the pin: 9298 - 8821 * 7630 / 20000 = 5,932.8 mm.
    expect(advise(m, load(20000, 5600, 11000), hold, 0, easy)).toEqual({ do: 'slide', by: 340 })
    expect([left(20000, 5930) < SPARE, left(20000, 5940) > SPARE]).toEqual([true, true])
    // 25 cm of room are enough for the limits alone.
    expect(advise(m, load(20000, 5600, 13360), hold, 0, easy)).toEqual({ do: 'slide', by: 200 })
    // Without any room goods change places: 20,000 * 332.8 / 6,000 = 1,109 kg over six metres.
    const a = advise(m, load(20000, 5600, 13500), hold, 0, easy)
    expect(a).toEqual({ do: 'move', kg: 1200, by: 6000, kg2: 2300, by2: 3000 })
    for (const moment of [1200 * 6000, 2300 * 3000]) expect(left(20000, 5600 + moment / 20000)).toBeGreaterThan(SPARE)
    // What weighs too much for any place is not told to lose more than it has to.
    expect(advise(m, load(26000, 6700), hold, 0, easy)).toEqual(advise(m, load(26000, 6700), hold, 0))
    // The rest after the stop: 9298 - 8821 * 7630 / 12000 = 3,689.3 mm.
    expect(shift(m, [load(20000, 6200, 12400), load(12000, 3300, 6600)], hold, 0, easy)).toBe(390)
    // There the whole load would leave too little on the driven axle: 8,321 kg of 33,649.
    expect(shift(m, [load(20000, 6600, 13200), load(12000, 3300, 6600)], hold, 0, easy)).toBe(170)
  })
  it('is offered to a load that keeps to its limits by a hair', () => {
    // 9,169 kg on the pin leave 12 kg on the tractor.
    expect(18000 * left(20000, 5800)).toBeCloseTo(11.93, 2)
    expect(loosen(easy, [load(20000, 5800, 11000)], hold, 800)).toBe(140)
    // Not at the price of the hold that the front wall gives.
    expect(loosen(easy, [load(20000, 5800, 11000)], hold, 0)).toBeNull()
    // Too far back for the trailer: 9298 - 5310 * 7630 / 24000 = 7,609.9 mm. The way to the front
    // wall is always welcome.
    const free = roomy({ lines: linesOf({ ...SEMI, leastDrive: 0 }, 24750), strict: true }, rows)
    expect(loosen(free, [load(24000, 7700, 13000)], hold, 300)).toBe(-100)
    expect(loosen(free, [load(24000, 7700, 13000)], hold, 60)).toBeNull()
    expect(loosen(easy, [load(20000, 6500, 11000)], hold, 800)).toBeNull()
  })
  it('is found whenever trying every place finds some', () => {
    let found = 0, none = 0
    for (let w = 12000; w <= 24000; w += 1500) for (let x = 5000; x < 8200; x += 190) for (const part of [0.4, 0.7, 1]) {
      const front = 300, y = x * (0.5 + part / 2), tight = (d: number) => left(w, x + d) < SPARE || left(w * part, y + d) < SPARE
      const by = loosen(easy, [load(w, x, 13100), load(w * part, y, 9000)], hold, front)
      const soft = (d: number) => [[w, x], [w * part, y]].some(([w, x]) => { const a = weigh(SEMI, w, x + d); return a.drive! < 0.25 * a.gross! || a.steer! < 0.2 * (a.steer! + a.drive!) })
      if (by !== null) { found++; expect(tight(by) || soft(by), `${w} ${x} ${part}: ${by}`).toBe(false); continue }
      none++
      if (tight(0)) for (let d = -300; d <= 510; d += 10) expect(tight(d) || soft(d), `${w} ${x} ${part}: ${d}`).toBe(true)
    }
    expect(found).toBeGreaterThan(20)
    expect(none).toBeGreaterThan(20)
  })
})

/** The independent checker of the engine looks at the same loads. What the summary beside the
 *  panel says comes from there, so the two must never disagree. */
describe('the checker of the engine', async () => {
  const { grounded, findings, lean } = await import('../src/ui/balance/statics')
  const { LIBRARY } = await import('../src/data/vehicles')
  const { legalLimits, underLaw } = await import('../src/data/legal')
  const file = (name: string) => new URL('../src/engine/pkg/' + name, import.meta.url)

  it('finds the same, whatever the vehicle, the law and the place of the load', async ctx => {
    if (!existsSync(file('loadplan.js'))) return ctx.skip()
    const wasm = await import(/* @vite-ignore */ file('loadplan.js').href)
    wasm.initSync({ module: readFileSync(file('loadplan_bg.wasm')) })
    const seen: Record<string, number> = {}
    for (const { vehicle } of LIBRARY.filter(e => e.vehicle.kind !== 'van'))
      for (const law of ['TR', 'EU'] as const) {
        const own = { ...vehicle, name: '' }, v = underLaw(own, law), [L, W] = v.inner
        const m: Limits = { lines: grounded(JSON.parse(wasm.bounds(JSON.stringify(v)))), strict: !!legalLimits(own, law).drive?.firm }
        for (const part of [0.15, 0.4, 0.75, 1, 1.06])
          for (let x = 500; x <= L - 500; x += 370) {
            const weight = Math.round(v.payload * part), size = [600, W - 400, 500], pos = [x - 300, Math.floor(x / 370) % 5 ? 200 : 0, 0]
            const goods = { name: '', stops: [{ name: '' }], rules: { gap: 0, keepOrder: false, useAxles: false }, fleet: [{ vehicle: v, count: null, cost: 0 }], items: [{ id: 'a', name: '', size, weight, qty: 1, turn: 'fixed', topLoad: null, floorOnly: false, stop: 0, kind: 'crate', color: 0 }] }
            const { stats } = JSON.parse(wasm.arrange(JSON.stringify(goods), JSON.stringify({ fleet: 0, groups: [{ item: 0, pos, unit: size, n: [1, 1, 1] }], stats: { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] } })))
            expect(stats.cog[0]).toBeCloseTo(x, 6)
            // Within a few kilograms of a limit the two may round differently.
            if (m.lines.some(l => !['forward', 'back'].includes(l.by) && Math.abs(l.base + l.perKg * weight + l.perMoment * weight * x - l.max) < 5)) continue
            const mine = findings(m, stats).map(f => (f.by === 'payload' ? 'weight error' : f.by === 'forward' || f.by === 'back' ? `lengthBalance ${f.firm ? 'error' : 'warning'}`
              : f.by.startsWith('lift-') ? `axleLight error ${f.by.slice(5)}` : f.by === 'leastDrive' ? `axleLight warning ${v.axles.type === 'semi' ? 'drive' : 'rear'}`
              : f.by === 'leastSteer' ? `axleLight warning ${v.axles.type === 'semi' ? 'steer' : 'front'}` : `axle error ${f.by}`))
            if (lean(v, stats).lopsided) mine.push('sideBalance warning')
            const theirs = stats.issues.map((i: any) => [i.code, i.severity, i.axle].filter(Boolean).join(' '))
            // The payload is left out where the total weight says the same. For a tractor the
            // checker weighs the steering axle against the trailer as well; that only ever adds
            // to a driven axle that is too light already.
            const told = theirs.filter((t: string) => !(t === 'weight error' && !mine.includes(t) && theirs.includes('axle error gross')) && !(t === 'axleLight warning steer' && theirs.some((o: string) => /^axleLight.*drive$/.test(o))))
            expect(mine.sort(), `${v.id} ${law} ${weight} kg at ${x}`).toEqual(told.sort())
            for (const t of told) seen[t] = (seen[t] ?? 0) + 1
          }
      }
    // Every kind of finding was among them.
    for (const k of ['axle error drive', 'axle error trailer', 'axle error kingpin', 'axle error rear', 'axle error gross', 'axleLight error drive', 'axleLight warning drive', 'axleLight warning front', 'lengthBalance error', 'lengthBalance warning', 'sideBalance warning', 'weight error']) expect(seen[k], k).toBeGreaterThan(0)
  }, 60_000)
})

/** During the loading film the marks are worked out here, block by block. */
describe('what is aboard so far', async () => {
  const { aboard, grounded } = await import('../src/ui/balance/statics')
  const { LIBRARY } = await import('../src/data/vehicles')
  const { underLaw } = await import('../src/data/legal')
  const file = (name: string) => new URL('../src/engine/pkg/' + name, import.meta.url)

  it('has the figures of the engine after every block', async ctx => {
    if (!existsSync(file('loadplan.js'))) return ctx.skip()
    const wasm = await import(/* @vite-ignore */ file('loadplan.js').href)
    wasm.initSync({ module: readFileSync(file('loadplan_bg.wasm')) })
    const items = [[600, 400, 400, 12.5], [1200, 800, 1450, 640], [800, 600, 300, 0]].map(([x, y, z, weight], i) => ({ id: String(i), name: '', size: [x, y, z], weight, qty: 999, turn: 'fixed', topLoad: null, floorOnly: false, stop: 0, kind: 'crate', color: 0 }))
    const gap = 14, groups = Array.from({ length: 11 }, (_, i): Group => { const [x, y, z] = items[(i + 2) % 3].size; return { item: (i + 2) % 3, pos: [i * 300, (i * 137) % 900, i % 2 ? 0 : 500], unit: [x + gap, y + gap, z], n: [1 + (i % 2), 1 + (i % 3), 1] } })
    for (const type of ['semi', 'rigid']) {
      const vehicle = underLaw({ ...LIBRARY.find(e => e.vehicle.axles.type === type)!.vehicle, name: '' }, 'TR+EU'), lines = grounded(JSON.parse(wasm.bounds(JSON.stringify(vehicle))))
      const goods = JSON.stringify({ name: '', stops: [], rules: { gap, keepOrder: false, useAxles: false }, fleet: [{ vehicle, count: null, cost: 0 }], items })
      const figures = (of: Group[]) => JSON.parse(wasm.figures(goods, JSON.stringify({ fleet: 0, groups: of, stats: { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] } })))
      const whole = figures(groups)
      for (let n = 0; n <= groups.length; n++) {
        const mine = aboard(groups.slice(0, n), items, gap, whole.axles, lines), its = figures(groups.slice(0, n))
        expect(mine.weight).toBeCloseTo(its.weight, 6)
        // Goods without a weight have no centre of gravity.
        if (its.weight) mine.cog.forEach((v, k) => expect(v).toBeCloseTo(its.cog[k], 6))
        expect(mine.axles.map(a => a.group)).toEqual(its.axles.map((a: any) => a.group))
        mine.axles.forEach((a, k) => expect(a.load, `${type}, ${n} blocks, ${a.group}`).toBeCloseTo(its.axles[k].load, 4))
      }
    }
  })

  it('has no axles where the data describe no vehicle, so that nobody gives an all-clear for them', async ctx => {
    if (!existsSync(file('loadplan.js'))) return ctx.skip()
    const wasm = await import(/* @vite-ignore */ file('loadplan.js').href)
    wasm.initSync({ module: readFileSync(file('loadplan_bg.wasm')) })
    const box = { id: 'v', name: '', kind: 'semi', inner: [13610, 2480, 2600], payload: 24750 }, items = [{ id: 'a', name: '', size: [1200, 800, 1000], weight: 900, qty: 1, turn: 'fixed', topLoad: null, floorOnly: false, stop: 0, kind: 'crate', color: 0 }]
    for (const axles of [{ ...SEMI, group: SEMI.kingpin }, { ...SEMI, wheelbase: 0 }, { ...TRUCK, rear: TRUCK.front }, { ...TRUCK, rear: -9000 }]) {
      const vehicle = { ...box, axles }, goods = { name: '', stops: [], rules: { gap: 0, keepOrder: false, useAxles: true }, fleet: [{ vehicle, count: null, cost: 0 }], items }
      const s = JSON.parse(wasm.figures(JSON.stringify(goods), JSON.stringify({ fleet: 0, groups: [{ item: 0, pos: [0, 0, 0], unit: [1200, 800, 1000], n: [1, 1, 1] }], stats: { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] } })))
      expect(s.axles).toEqual([])
      expect(JSON.parse(wasm.bounds(JSON.stringify(vehicle))).map((l: Line) => l.by)).toEqual(['payload'])
    }
  })
})

/** "Slide the whole load 1.20 m": done with the blocks themselves and shown to the checker. */
describe('advice followed to the letter', async () => {
  const { advise, findings, grounded, loosen, roomy, rowsOf, shift, SPARE, zone } = await import('../src/ui/balance/statics')
  const { legsOf } = await import('../src/ui/balance/trip')
  const { LIBRARY } = await import('../src/data/vehicles')
  const { legalLimits, underLaw } = await import('../src/data/legal')
  const file = (name: string) => new URL('../src/engine/pkg/' + name, import.meta.url)

  it('leaves nothing for the checker to say about axles', async ctx => {
    if (!existsSync(file('loadplan.js'))) return ctx.skip()
    const wasm = await import(/* @vite-ignore */ file('loadplan.js').href)
    wasm.initSync({ module: readFileSync(file('loadplan_bg.wasm')) })
    let seed = 7
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const none = { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] }
    const seen = { slide: 0, spare: 0, shift: 0, less: 0, loosen: 0 }
    for (const { vehicle } of LIBRARY.filter(e => e.vehicle.axles.type !== 'none'))
      for (const law of ['TR', 'EU', 'TR+EU'] as const) {
        const own = { ...vehicle, name: '' }, v = underLaw(own, law), [L, W, H] = v.inner
        const m: Limits = { lines: grounded(JSON.parse(wasm.bounds(JSON.stringify(v)))), strict: !!legalLimits(own, law).drive?.firm }
        for (let round = 0; round < 6; round++) {
          // Two stops, two blocks across the whole width, one behind the other.
          const long = 600 + random(Math.round(L * 0.3)), size = [long, W, Math.min(H, 1200)], start = random(Math.max(1, L - 2 * long))
          const goods = { name: '', stops: [{ name: '' }, { name: '' }], rules: { gap: 0, keepOrder: false, useAxles: false }, fleet: [{ vehicle: v, count: null, cost: 0 }],
            items: [1, 0].map(stop => ({ id: String(stop), name: '', size, weight: Math.round(v.payload * (0.15 + random(45) / 100)), qty: 1, turn: 'fixed', topLoad: null, floorOnly: false, stop, kind: 'crate', color: 0 })) }
          const groups = [0, 1].map((item): Group => ({ item, pos: [start + item * long, 0, 0], unit: size as Group['unit'], n: [1, 1, 1] }))
          const check = (of: Group[]) => JSON.parse(wasm.arrange(JSON.stringify(goods), JSON.stringify({ fleet: 0, groups: of, stats: none }))).stats
          const moved = (of: Group[], by: number) => of.map(g => ({ ...g, pos: [g.pos[0] + by, g.pos[1], g.pos[2]] as Group['pos'] }))
          const wrong = (s: any) => s.issues.filter((i: any) => ['axle', 'axleLight', 'lengthBalance', 'outside', 'blocked'].includes(i.code) && !(i.code === 'axleLight' && i.axle === 'steer')).map((i: any) => i.code + ' ' + i.severity)
          const whole = check(groups), rows = rowsOf(own, whole, legalLimits(own, law)), easy = roomy(m, rows), advice = advise(m, whole, v, start, easy)
          /** Whether every axle has some weight to spare, as the engine weighs it. */
          const roomyNow = (s: any) => rowsOf(own, s, legalLimits(own, law)).filter(r => r.by !== 'gross').every(r => 1 - r.load / r.max > SPARE - 1e-6)
          if (advice?.do === 'slide') {
            // Good practice is asked for only as far as the limits of the road leave room for it.
            const good = zone(m.lines, whole.weight, L), both = !!good && good.to - good.from >= 20
            expect(wrong(check(moved(groups, advice.by))).filter((i: string) => both || i.endsWith('error')), `${v.id} ${law} ${advice.by} mm`).toEqual([])
            seen.slide++
            const z = zone(easy.lines, whole.weight, L)
            if (z && z.to - z.from >= 20 && roomyNow(check(moved(groups, advice.by)))) seen.spare++
          }
          if (advice?.do === 'less') {
            // What is left goes into one block, there where the most can be carried.
            const at = Math.round((advice.from + advice.to) / 2), half = Math.min(500, at, L - at), rest = { ...goods.items[0], size: [2 * half, W, 1000], weight: whole.weight - advice.kg }
            const { stats } = JSON.parse(wasm.arrange(JSON.stringify({ ...goods, items: [rest] }), JSON.stringify({ fleet: 0, groups: [{ item: 0, pos: [at - half, 0, 0], unit: rest.size, n: [1, 1, 1] }], stats: none })))
            expect(rest.weight).toBeLessThanOrEqual(advice.most)
            expect(wrong(stats).filter((i: string) => i.endsWith('error')), `${v.id} ${law} ${advice.kg} kg less`).toEqual([])
            seen.less++
          }
          const legs = legsOf(goods as any, groups).map(l => l.groups), by = findings(m, whole).some(f => f.firm) || !findings(m, check(legs[1])).some(f => f.firm) ? null : shift(m, legs.map(check), v, start, easy)
          if (by !== null) {
            for (const l of legs) expect(wrong(check(moved(l, by))).filter((i: string) => i.endsWith('error')), `${v.id} ${law} ${by} mm for the trip`).toEqual([])
            seen.shift++
          }
          // Just enough leaves nothing to spare. A little more does.
          const hair = advise(m, whole, v, start), at = hair?.do === 'slide' ? hair.by : 0
          const all = legs.map(l => check(moved(l, at))), more = all.some(s => findings(m, s).length) ? null : loosen(easy, all, v, start + at)
          if (more !== null) {
            for (const l of legs) { const s = check(moved(l, at + more)); expect([wrong(s), roomyNow(s)], `${v.id} ${law} ${at} and ${more} mm`).toEqual([[], true]) }
            seen.loosen++
          }
        }
      }
    expect(seen.slide).toBeGreaterThan(20)
    expect(seen.shift).toBeGreaterThan(5)
    expect(seen.less).toBeGreaterThan(5)
    expect(seen.spare).toBeGreaterThan(20)
    expect(seen.loosen, JSON.stringify(seen)).toBeGreaterThan(5)
  })
})

describe('trip', async () => {
  const { legsOf } = await import('../src/ui/balance/trip')
  const items = [0, 1, 1, 2].map(stop => ({ stop })) as any
  const g = (item: number, x = 0): Group => ({ item, pos: [x, 0, 0], unit: [1, 1, 1], n: [1, 1, 1] })
  const stops = ['A', 'B', 'C'].map(name => ({ name }))
  it('drops the goods of one stop after the other', () => {
    const groups = [g(3), g(1), g(2), g(0)], legs = legsOf({ items, stops }, groups)
    expect(legs.map(l => [l.stop, l.groups.length, l.first])).toEqual([[null, 4, null], [0, 3, 3], [1, 1, 1]])
  })
  it('skips stops where this vehicle does not unload, and the empty vehicle at the end', () => {
    expect(legsOf({ items, stops }, [g(3), g(0)]).map(l => l.stop)).toEqual([null, 0])
    expect(legsOf({ items, stops }, [g(0)]).map(l => l.stop)).toEqual([null])
    expect(legsOf({ items, stops: [] }, [g(0)]).map(l => l.stop)).toEqual([null])
    expect(legsOf({ items, stops }, []).map(l => l.stop)).toEqual([null])
  })
  it('names a stop the way somebody named it, and never at any length', async () => {
    const { nameOf } = await import('../src/ui/balance/trip')
    const load = { stops: ['Köln', ' ', '3. durak', 'Stopp 4', 'stop 5', 'Durak Lojistik', 'x'.repeat(80), '👍'.repeat(60)].map(name => ({ name })) } as any
    const names = load.stops.map((_: unknown, i: number) => nameOf({ load }, i))
    expect(names.slice(0, 6)).toEqual(['Köln', '', '', '', '', 'Durak Lojistik'])
    expect(names[6]).toBe('x'.repeat(40) + '…')
    // No sign is cut in half.
    expect(names[7]).toBe('👍'.repeat(40) + '…')
    expect(nameOf({ load }, 99)).toBe('')
  })
  it('knows when the goods left are not those loaded first', () => {
    expect(legsOf({ items, stops }, [g(0), g(3)])[1]).toMatchObject({ stop: 0, first: null })
  })
  it('slides every block of the vehicle in view, and undo brings them back', async () => {
    vi.stubGlobal('window', globalThis)
    vi.useFakeTimers()
    const { slideLoad } = await import('../src/ui/balance/trip')
    const { canUndo, doc, undo } = await import('../src/state/doc')
    const { planned } = await import('../src/state/plan')
    const goods = { items: [{ id: 'a' }, { id: 'b' }], fleet: [{ vehicle: { id: 'lorry' } }] } as any
    const vehicles = [[g(0, 800), g(1, 1600)], [g(1, 300)]].map(groups => ({ fleet: 0, groups, stats: {} })) as any[]
    planned.value = { load: goods, plan: { vehicles, left: [] } }
    // A picture that waits to be replaced by a better plan must not bring its places back.
    slideLoad({ load: goods, plan: { ...vehicles[0] }, type: {} as any, index: 0 }, 270)
    expect([doc.value.loaded, canUndo.value]).toEqual([[], false])
    // Two quick clicks are one slide and one step back.
    for (const _ of [1, 2]) slideLoad({ load: goods, plan: vehicles[0], type: {} as any, index: 0 }, -270)
    const places = () => doc.value.loaded.map(v => [v.vehicle, ...v.groups.map(g => [g.item, ...g.pos])])
    expect(places()).toEqual([['lorry', ['a', 530, 0, 0], ['b', 1330, 0, 0]], ['lorry', ['b', 300, 0, 0]]])
    undo()
    expect(places()).toEqual([])
    planned.value = null
    vi.useRealTimers()
  })
})

describe('rows', async () => {
  const { bare, rowsOf, driveShare, lean } = await import('../src/ui/balance/statics')
  const { legalLimits, underLaw } = await import('../src/data/legal')
  const vehicle = (axles: Partial<Semi> = {}): Vehicle => ({
    id: 'v', name: '', kind: 'semi', inner: [13610, 2480, 2600], door: null, payload: 24750, tare: 6610, blocked: [], body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 },
    axles: { ...SEMI, maxKingpin: 12000, leastDrive: undefined, groupAxles: 3, driveAxles: 1, ...axles },
  })
  const loads = (v: Vehicle, w: number, x: number) => {
    const a = v.axles as Semi, on = weigh(a, w, x), empty = weigh(a, 0, 0), n: Record<string, number> = { steer: 1, drive: 1, trailer: 3, kingpin: 0, gross: 5 }
    return { axles: (Object.keys(n) as AxleGroup[]).map(group => ({ group, x: 0, axles: n[group], empty: empty[group]!, load: on[group]!, max: (a as any)[MAX[group]!] })) }
  }

  it('go from front to back and show the tractor where its law holds the pin down', () => {
    const own = vehicle(), v = underLaw(own, 'TR+EU'), rows = rowsOf(v, loads(v, 24000, 6600), legalLimits(own, 'TR+EU'))
    expect(rows.map(r => r.by)).toEqual(['steer', 'drive', 'tractor', 'trailer', 'gross'])
    const [steer, drive, tractor] = rows
    expect(tractor.load).toBeCloseTo(steer.load + drive.load, 6)
    expect([tractor.empty, tractor.max]).toEqual([5322 + 3497, 18000])
  })
  it('keep the pin where the papers ask for less', () => {
    const own = vehicle({ maxKingpin: 9000 }), v = underLaw(own, 'TR+EU')
    const pin = rowsOf(v, loads(v, 12000, 6600), legalLimits(own, 'TR+EU'))[2]
    expect([pin.by, pin.max]).toEqual(['kingpin', 9000])
  })
  it('give the share of the driven axle', () => {
    const v = vehicle(), s = driveShare(loads(v, 24000, 6939))!, on = weigh(v.axles as Semi, 24000, 6939)
    expect(s.value).toBeCloseTo(on.drive! / on.gross!, 9)
    expect(driveShare({ axles: [] })).toBeNull()
  })
  it('tell when the empty weight of an axle is missing', () => {
    expect(bare(loads(vehicle(), 24000, 6600))).toBe(false)
    expect(bare(loads(vehicle({ tareDrive: 0 }), 24000, 6600))).toBe(true)
    // What the trailer rests on the pin when it is empty may be left open.
    expect(bare(loads(vehicle({ tareKingpin: 0 }), 24000, 6600))).toBe(false)
    expect(bare({ axles: [] })).toBe(false)
  })
  it('tell a load that leans or stands high', () => {
    const v = vehicle(), at = (y: number, z: number) => lean(v, { cog: [6800, y, z] })
    expect(at(1240 - 124, 1300)).toEqual({ aside: -124, lopsided: false, high: false })
    expect(at(1240 + 125, 1301)).toEqual({ aside: 125, lopsided: true, high: true })
  })
})

describe('words', async () => {
  const { lang } = await import('../src/i18n')
  const { called, far, listed, low, tie, way, words } = await import('../src/ui/balance/words')

  it('keep numbers and units together and names in order', () => {
    lang.value = 'tr'
    expect(tie('24.750 kg yük 6,38 m ile, 5 % en 3 kalem')).toBe('24.750\u00a0kg yük 6,38\u00a0m ile, 5\u00a0% en 3 kalem')
    expect(low('İki dingil')).toBe('iki dingil')
    expect([called('trailer', 3), called('trailer', 1), called('trailer', 3, true), called('tractor')]).toEqual(['Dorse dingilleri', 'Dorse dingili', 'Şasi dingilleri', 'Çekici toplamı'])
    lang.value = 'de'
    expect([low(called('drive')), called('trailer', 2)]).toEqual(['Antriebsachse', 'Aufliegerachsen'])
    lang.value = 'tr'
  })
  it('name distances and stops the way they are read', () => {
    lang.value = 'tr'
    expect([far(170), far(994), far(1810), far(4380)]).toEqual(['17 cm', '99 cm', '1,81 m', '4,38 m'])
    expect([way(340), way(1810), way(342), way(1813)]).toEqual(['34 cm', '1,81 m', '34,2 cm', '181,3 cm'])
    expect([[3], [2, 3], [3, 4, 5], [2, 4, 5, 6, 7, 9]].map(listed)).toEqual(['3.', '2. ve 3.', '3.–5.', '2., 4.–7. ve 9.'])
    lang.value = 'en'
    expect(words().alsoLater(listed([2, 3, 5]), true)).toBe('Not within the limits after stops 2, 3 and 5 either.')
    lang.value = 'de'
    expect(words().alsoLater(listed([3, 4, 5, 6]), true)).toBe('Auch nach Stopp 3–6 nicht in Ordnung.')
    lang.value = 'tr'
    expect([words().share('Çeker dingiller'), words().share('Arka dingil')]).toEqual(['Çeker dingillerin payı', 'Arka dingilin payı'])
  })
  it('make a whole sentence of everything in every language', () => {
    const all = (v: unknown, path: string): [string, string][] =>
      typeof v === 'string' ? [[path, v]] : typeof v === 'function' ? [true, false].flatMap(k => all(v(...Array.from({ length: v.length }, (_, i) => (path.endsWith('legal') && !i ? 'TR+EU' : k ? '7' : '8'))), path)) : Object.entries(v as object).flatMap(([k, x]) => all(x, `${path}.${k}`))
    for (const l of ['tr', 'en', 'de'] as const) {
      lang.value = l
      const texts = all(words(), l)
      expect(texts.length).toBeGreaterThan(120)
      for (const [path, t] of texts) expect(t, path).not.toMatch(/undefined|NaN|null|\s{2}|!/)
    }
    lang.value = 'tr'
  })
})

describe('advice to move the load up to the front wall', () => {
  it('is checked against the limits it would have to keep', async () => {
    const { worsens } = await import('../src/ui/balance/statics')
    // The front axle may carry 1,000 kg; every mm towards it adds to what rests on it.
    const m = { strict: true, lines: [{ by: 'steer' as const, base: 1000, perKg: 0.5, perMoment: -0.0001, max: 1000 }] }
    const s = { weight: 10_000, cog: [6000, 1200, 500] as [number, number, number] }
    expect(worsens(m, s, -500)).toBe(false)
    expect(worsens(m, s, -2000)).toBe(true)
  })
  it('knows the goods whose weight is missing, also inside a pallet', async () => {
    const { unweighed } = await import('../src/ui/balance/statics')
    const items = [{ name: 'a', weight: 0 }, { name: 'b', weight: 25, built: { pallet: { name: 'EUR', size: [1200, 800, 144] as [number, number, number], weight: 25 }, deck: [0, 0] as [number, number], groups: [], goods: [{ weight: 0 }] as never } }, { name: 'c', weight: 0 }, { name: 'd', weight: 5 }]
    expect(unweighed(items, [{ item: 0 }, { item: 1 }, { item: 3 }])).toEqual(['a', 'b'])
  })
})

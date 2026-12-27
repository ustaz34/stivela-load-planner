import { describe, expect, it } from 'vitest'
import { OPEN, unpack } from '../src/io/link'
import type { Securing } from '../src/ui/lashing/answer'
import { read } from '../src/ui/lashing/choices'
import { underLaw } from '../src/data/legal'
import { now } from '../src/site/calc/now'
import { address } from '../src/site/calc/open'
import { addressOf, sentIn } from '../src/site/calc/share'
import { answer, chosen, FIRST, place, read as sent, straps, secured, type Question } from '../src/site/pages/spanzet-hesaplama/load'
import { byHand, COLUMNS, COMMON, table, usual } from '../src/site/pages/spanzet-hesaplama/page'
import { vehicle } from '../src/site/calc/fleet'
import { landed } from './site-kit'

const ask = (part: Partial<Question> = {}) => answer({ ...FIRST, ...part }, now)

/** EN 12195-1 for one piece that stands free and cannot tip, written from the equations:
 *  braking 0.8 g with fs 1.25, curve and start 0.5 g with fs 1.1, one strap per 4 t, two on
 *  goods that stand free. More than the pairs of lashing points, or flatter than 30°: null. */
function byFormula(q: Question, mu: number, pairs: number, frame = false): number | null {
  // Rings stand 13,610 / 16 mm apart; a strap may slant half of that before or behind the load.
  // A side frame takes three straps a metre, whole ones, and a short load three in any case.
  const near = frame ? Math.max(3, Math.floor((3 * q.size[0]) / 1000)) : Math.min(pairs, Math.floor(q.size[0] / (13610 / 16)) + 2)
  const [, width] = vehicle(q.vehicle).inner, [, w, h] = q.size
  const a = Math.atan2(h, (width - w) / 2 + 1)
  if (a < (30 * Math.PI) / 180) return null
  const n = (c: number, fs: number) => Math.ceil((q.weight * 9.81 * Math.max(0, c - mu)) / 10 / ((2 * mu * Math.sin(a) * Math.min(q.stf, q.lc / 2)) / fs) - 1e-9)
  const count = Math.max(n(0.8, 1.25), n(0.5, 1.1), Math.ceil(q.weight / 4000), 2)
  return count > near ? null : count
}

describe('the example worked by hand on the page', () => {
  it('ends at the number of the calculator', async () => {
    const a = await ask()
    expect(byHand.front.straps).toBe(6)
    expect(a.count).toBe(Math.max(byHand.front.straps, byHand.side.straps, byHand.least))
    expect(a.each[0]).toBe(byHand.front.straps)
    expect(a.each[1]).toBe(byHand.side.straps)
    expect(a.alpha).toBeCloseTo(byHand.alpha, 0)
    expect(a.straps).toHaveLength(6)
    expect(a.by).toBe('front')
  })
})

describe('the calculator', () => {
  it('gives the count of the equations for loads that cannot tip', async () => {
    let numbers = 0, refused = 0
    for (const weight of [300, 1500, 5000, 9000, 16000])
      for (const h of [300, 1000, 1500])
        for (const [under, mu] of [['sawn', 0.45], ['planed', 0.3], ['plastic', 0.2]] as const)
          for (const stf of [250, 500]) {
            const q: Question = { ...FIRST, weight, size: [2400, 2000, h], under, stf, lc: 2500 }
            const want = byFormula(q, mu, 16), got = (await answer(q, now)).count
            expect(got, JSON.stringify(q)).toBe(want)
            want === null ? refused++ : numbers++
          }
    expect(numbers).toBeGreaterThan(20)
    expect(refused).toBeGreaterThan(10)
  })
  it('counts tipping of a slender piece (Eq. 14 to 17 for one row)', async () => {
    const a = await ask({ size: [1200, 800, 2400] })
    const alpha = Math.atan2(2400, (2480 - 800) / 2 + 1), sin = Math.sin(alpha), m = 3
    const tip = (c: number, slender: number, transfer: number, ft: number) => Math.ceil((m * 9.81 * (c * slender - 1)) / (transfer * ft * sin))
    // Forwards 0.8 g over the length; sideways 0.5 g with STF and 0.6 g with half of LC.
    const all = [tip(0.8, 2400 / 1200, 2 / 1.25, 2.5), tip(0.5, 3, 2 / 1.1, 2.5), tip(0.6, 3, 2 / 1.1, 8)]
    expect(a.each[3]).toBe(Math.max(...all))
    // 1.2 m of load have three pairs of points beside them at most.
    expect(a).toMatchObject({ count: null, near: { have: 3 } })
    expect(a.near!.need).toBeGreaterThanOrEqual(a.each[3])
  })
  it('counts the front wall only for goods that reach three quarters of its height', async () => {
    const wall = await ask({ front: true })
    // 0.4 of the payload, at most 50 kN (EN 12642 code L), for the width in contact.
    expect(wall.wallForce).toBe(Math.round(5000 * (2000 / (2480 - 150))))
    expect(wall).toMatchObject({ wall: 'holds', count: 1, atWall: 6, wallLeast: Math.max((2600 * 3) / 4, 1600) })
    const low = await ask({ front: true, size: [3600, 2000, 1500] })
    expect(low.wall).toBe('low')
    expect(low.count).toBe((await ask({ size: [3600, 2000, 1500] })).count)
  })
  it('knows what mats and a dirty floor do', async () => {
    expect(await ask()).toMatchObject({ withMats: 3, atWall: 1, mu: 0.45 })
    expect(await ask({ mats: true })).toMatchObject({ count: 3, withMats: 6, mu: 0.6 })
    expect((await ask({ dirty: true })).mu).toBe(0.2)
    expect((await ask({ dirty: true })).count).toBeNull()
  })
  it('gives no number where fewer lashing points lie beside the load than straps go over it', async () => {
    // 8 t on 2.4 m ask for 16 straps, the vehicle has 16 pairs, four lie beside the load.
    const a = await ask({ weight: 8000, size: [2400, 2000, 1500] })
    expect(a).toMatchObject({ count: null, straps: [], near: { need: 16, have: 4 }, pairs: 16 })
  })
  it('gives no number where straps over the top do not hold', async () => {
    const heavy = await ask({ weight: 20000 })
    expect(heavy).toMatchObject({ count: null, straps: [] })
    // Diagonal lashings this heavy need more than a lashing point holds: the page says so.
    expect(heavy.cross!.lc).toBeGreaterThan(heavy.point)
    expect(heavy.point).toBe(2000)
    const flat = await ask({ size: [1200, 800, 300] })
    expect(flat).toMatchObject({ count: null, flat: true })
  })
  it('refuses what does not fit the vehicle', async () => {
    expect((await ask({ weight: 30000 })).refuse).toContain('ağır')
    expect((await ask({ size: [13300, 2000, 2000] })).refuse).toContain('boyu')
    expect((await ask({ size: [3000, 2500, 2000] })).refuse).toContain('genişliği')
    expect((await ask({ size: [3000, 2000, 2650] })).refuse).toContain('yüksekliği')
    expect((await ask({ size: [3000, 2000, 2650], vehicle: 'semi-mega-136' })).refuse).toBe('')
  })
})

describe('the table of common loads', () => {
  it('follows the equations, with the rings and with a side frame', async () => {
    let frames = 0
    for (const [i, weight] of COMMON.entries()) for (const [k, column] of COLUMNS.entries()) {
      const q = usual(weight, column.part), mu = q.mats ? 0.6 : q.under === 'plastic' ? 0.2 : 0.45
      const rings = byFormula(q, mu, 16), framed = byFormula(q, mu, 18, true)
      expect(straps(await secured(q, now)), `${weight} ${column.head}`).toBe(rings)
      // A cell marks the number that only a side frame has the points for.
      expect(table[i].cells[k], `${weight} ${column.head}`).toEqual(rings !== null ? { count: rings, frame: false } : { count: framed, frame: true })
      if (rings === null && framed !== null) frames++
    }
    expect(frames).toBeGreaterThan(2)
  })
})

describe('a side frame', () => {
  it('takes the straps that the rings beside a load have no room for', async () => {
    // 5 t on 3.6 m: ten straps; six pairs of rings lie beside it, eleven holes may be used.
    const q = { ...FIRST, weight: 5000, size: [3600, 2000, 2000] as [number, number, number] }
    expect(await ask(q)).toMatchObject({ count: null, near: { need: 10, have: 6 }, withFrame: 10, frame: false })
    expect(await ask({ ...q, frame: true })).toMatchObject({ count: 10, frame: true, withFrame: null, point: 2000 })
    expect(chosen(FIRST)).not.toHaveProperty('frame')
    expect(chosen({ ...FIRST, frame: true })).toMatchObject({ frame: true })
  })
})

describe('a question out of a link', () => {
  const q: Question = { ...FIRST, weight: 4200, size: [2400, 1100, 1300], vehicle: 'rigid-3ax-26t', floor: 'steel', under: 'plastic', mats: true, frame: true, stf: 500, lc: 2500 }
  const through = (raw: unknown) => sentIn(addressOf(raw, 'https://x/spanzet-hesaplama/').replace(/^[^#]*/, ''), sent)
  it('opens the same calculation', async () => {
    expect(through(q)).toEqual(q)
    expect((await answer(through(q)!, now)).count).toBe((await answer(q, now)).count)
  })
  it('takes nothing the fields would not', () => {
    for (const bad of [
      { weight: 49 }, { weight: '4200' }, { weight: 1e12 }, { size: [2400, 1100] }, { size: [2400, 1100, 9999] }, { size: 'x' }, { vehicle: 'van-sprinter-uzun-rwd' },
      { vehicle: '__proto__' }, { floor: 'ice' }, { under: 'oil' }, { mats: 'yes' }, { frame: 1 }, { stf: 5000 }, { lc: 0 }, { front: null },
    ]) expect(through({ ...q, ...bad }), JSON.stringify(bad)).toBeNull()
    expect(through(null)).toBeNull()
    // Inside a box or a refrigerated body no strap reaches a frame outside its walls: such a link
    // opens with the rings.
    for (const vehicle of ['semi-kutu-1362', 'semi-frigo-1331'] as const) expect(through({ ...q, vehicle, frame: true })!.frame).toBe(false)
    expect(through({ ...q, vehicle: 'semi-mega-136', frame: true })!.frame).toBe(true)
    // Whatever else is in the object stays behind.
    expect(through({ ...q, extra: 'x' })).not.toHaveProperty('extra')
  })
})

describe('the load handed to the program', () => {
  it('gives the same number there, computed from the address as the program reads it', async () => {
    for (const part of [{}, { front: true }, { mats: true }, { dirty: true, weight: 500 }, { under: 'plastic', floor: 'steel', weight: 300 }, { vehicle: 'rigid-2ax-18t', weight: 2000 }, { frame: true, weight: 5000 }] as Partial<Question>[]) {
      const q = { ...FIRST, ...part }
      const link = address({ name: 'x', vehicle: q.vehicle, groups: [place(q)], goods: [{ name: 'Yük', size: q.size, weight: q.weight, kind: 'crate' }], securing: chosen(q) })
      const there = await landed(link)
      expect(there.goods[0]).toMatchObject({ size: q.size, weight: q.weight, qty: 1, kind: 'crate' })
      const { load, plan, legal, securing } = unpack(link.slice(link.indexOf(OPEN) + OPEN.length))
      const fleet = load.fleet.map(f => ({ ...f, vehicle: underLaw(f.vehicle, legal) }))
      const s = await now<Securing>('securing', { ...load, fleet }, plan.vehicles[0], read(securing))
      const mine = await answer(q, now)
      expect(mine.count, JSON.stringify(part)).not.toBeNull()
      expect(s.states[0].count, JSON.stringify(part)).toBe(mine.count)
    }
  })
})

// The vehicles of the library under the rules the program starts with. A load spread evenly over
// the whole floor must break no limit at any weight up to the payload that the site prints.
import { describe, expect, it } from 'vitest'
import { underLaw } from '../src/data/legal'
import { LEGAL, RULES } from '../src/data/rules'
import { fromLibrary, LIBRARY } from '../src/data/vehicles'
import type { Item, Load, Vehicle, VehiclePlan } from '../src/model'
import { now } from '../src/site/calc/now'
import { planNow } from '../src/site/calc/plan-now'
import { say } from '../src/ui/issues'
import { base, evaluate } from '../src/site/pages/dingil-agirligi-hesaplama/axle'

const lawful = (id: string) => underLaw(fromLibrary(LIBRARY.find(e => e.vehicle.id === id)!, 'tr'), LEGAL)

/** What the engine finds with `kg` on a floor of its own, as long and as wide as the vehicle
 *  lets through its door, in the middle. */
function spread(v: Vehicle, kg: number): string[] {
  const width = Math.min(v.inner[1], v.door?.[0] ?? v.inner[1])
  const item: Item = { id: 'a', name: 'a', size: [v.inner[0], width, 100], weight: kg, qty: 1, turn: 'upright', topLoad: null, floorOnly: false, stop: 0, kind: 'carton' }
  const empty = { weight: 0, weightFill: 0, pieces: 0, volume: 0, fill: 0, cog: [0, 0, 0], length: 0, axles: [], issues: [] }
  const { stats } = now('arrange', { items: [item], stops: [], fleet: [{ vehicle: v }] },
    { fleet: 0, groups: [{ item: 0, pos: [0, (v.inner[1] - width) / 2, 0], unit: item.size, n: [1, 1, 1] }], stats: empty }) as VehiclePlan
  return stats.issues.map(i => `${i.code} ${i.axle ?? ''}`.trim())
}

/** Where an even load does break a limit: the first weight at which it does, to 100 kg, which
 *  limit, and why that is the vehicle's own doing. */
const EXCEPT: Record<string, { from: number; issues: string[]; because: string }> = {
  'cnt-20rf': { from: 15_700, issues: ['axleLight drive'], because: 'the cooling unit takes the front half metre of the box, so the goods sit further back than in a dry box' },
  'rigid-2ax-16t': { from: 10_100, issues: ['axle rear'], because: 'the rear axle of this chassis takes 10.5 t, 21 kg less than a full even load puts on it' },
  'rigid-3ax-26t': { from: 14_800, issues: ['axle front'], because: 'the body ends well before the two rear axles, so a full even load leans on the front axle' },
  'rigid-3ax-26t-uzun': { from: 14_600, issues: ['axle front'], because: 'the same, with the longer body' },
  'rigid-4ax-32t-daf': { from: 20_600, issues: ['axle rear'], because: 'the rear group takes 24 t, 34 kg less than a full even load puts on it' },
}

const withAxles = LIBRARY.map(e => e.vehicle.id).filter(id => lawful(id).axles.type !== 'none')

describe('an evenly spread load', () => {
  it.each(withAxles)('%s breaks nothing up to its payload, or what is named here', id => {
    const v = lawful(id), most = Math.floor(v.payload), known = EXCEPT[id]
    const weights = [1, 12, 100, ...Array.from({ length: Math.floor(most / 100) }, (_, i) => 100 * (i + 1)), most]
    const found = weights.map(kg => ({ kg, issues: spread(v, kg) })).filter(x => x.issues.length)
    if (!known) return expect(found).toEqual([])
    // The limit is missed from the named weight up, not before, and nothing else is.
    expect(found[0]?.kg).toBeGreaterThanOrEqual(Math.min(known.from, most))
    expect(found[0]?.kg).toBeLessThan(known.from + 100)
    expect(new Set(found.flatMap(x => x.issues))).toEqual(new Set(known.issues))
    expect(found.at(-1)!.kg).toBe(most)
  })
  it('names no vehicle that is not in the library', () => expect(Object.keys(EXCEPT).filter(id => !withAxles.includes(id))).toEqual([]))
})

/** The load tables of the two chassis under the containers, as their data sheets print them: the
 *  weight of box and goods, and what then rests on the kingpin, empty chassis included. */
describe('the container chassis of the library', () => {
  const rows = [
    // Krone Box Liner eLTU6, 03/2020: 20' in the middle, 30,000 kg gross container.
    { id: 'cnt-20dc', box: 30_000, pin: 10_985 },
    // Krone Box Liner eLT3 (40' and 45'), 11/2018.
    { id: 'cnt-40dc', box: 33_600, pin: 11_960 },
    { id: 'cnt-45hc', box: 35_150, pin: 12_460 },
  ]
  it.each(rows)('$id with a box of $box kg puts $pin kg on the kingpin', ({ id, box, pin }) => {
    const a = fromLibrary(LIBRARY.find(e => e.vehicle.id === id)!, 'tr')
    const x = a.axles as Extract<Vehicle['axles'], { type: 'semi' }>
    // The empty box is part of the tare on the kingpin already; its load is centred like the box.
    const share = (x.group - a.inner[0] / 2) / (x.group - x.kingpin)
    expect(Math.abs((x.tareKingpin ?? 0) + share * (box - a.tare) - pin)).toBeLessThan(40)
  })
})

/** A rig as a visitor may type it in: a 20' box at the very end of the chassis. Empty it has
 *  3,682 of 14,839 kg on the driven axle, 24.8 %, and every load over the box takes away from it. */
const REAR = () => underLaw({ ...fromLibrary(LIBRARY.find(e => e.vehicle.id === 'cnt-20dc')!, 'tr'), axles: {
  type: 'semi', kingpin: -2866, group: 5216, wheelbase: 3800, fifth: 770, tareSteer: 5369, tareDrive: 3682, tareGroup: 5788, tareKingpin: 2012,
  maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 14000, maxGross: 40000, groupAxles: 3, driveAxles: 1, groupSpacing: 1310,
} }, LEGAL)

describe('a vehicle that misses the quarter on its driven axle when empty', () => {
  const load = (v: Vehicle, qty: number, weight: number) => ({
    name: '', stops: [], rules: { ...RULES }, fleet: [{ vehicle: v, count: null, cost: 1 }],
    items: [{ id: 'a', name: 'a', size: [600, 400, 400], weight, qty, turn: 'upright', topLoad: null, floorOnly: false, stop: 0, kind: 'carton' }],
  }) as Load

  it.each([[1, 1], [1, 12], [5, 0.4], [10, 12]])('takes %i carton(s) of %f kg and finds no fault', (qty, kg) => {
    const p = planNow(load(REAR(), qty, kg))
    expect(p.left).toEqual([])
    expect(p.vehicles[0].stats.issues.filter(i => i.code === 'axleLight')).toEqual([])
  })
  it('still says when a full load takes the share further down, and says what the empty one has', () => {
    const v = REAR(), p = planNow(load(v, 265, 12)), s = p.vehicles[0].stats
    const light = s.issues.find(i => i.code === 'axleLight')!
    expect(light.limit).toBeCloseTo((3682 / 14839 - 0.001) * (14839 + s.weight), 0)
    expect(say(light, v, s)).toContain('(the empty vehicle already has only 24.8%)')
  })
})

/** What the axle page does with such a rig: the empty weights typed into a chassis of the
 *  library that lets them miss the quarter. Where the load is moved does not matter. */
describe('the axle page with empty weights that miss the quarter', () => {
  const setup = { vehicle: 'cnt-20dc', own: { tare: [5369, 3682, 5788] } }
  it.each([1, 100, 12_000, 24_000])('says so, refuses nothing light and never asks to take off nothing, at %i kg', async kg => {
    const a = evaluate(await base(setup, now), [{ weight: kg, length: 5898, at: 0, spread: true }])
    expect(a.short).toBe(true)
    if (kg <= 100) expect(a.missed.filter(f => f.firm)).toEqual([])
    if (a.advice?.do === 'less') expect(a.advice.kg).toBeGreaterThan(0)
  })
  it('is silent about it for a vehicle that keeps the quarter empty', async () => {
    const a = evaluate(await base({ vehicle: 'cnt-20dc', own: {} }, now), [{ weight: 1, length: 5898, at: 0, spread: true }])
    expect([a.short, a.missed]).toEqual([false, []])
  })
})

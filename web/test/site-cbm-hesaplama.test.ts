import { describe, expect, it } from 'vitest'
import { lang } from '../src/i18n'
import { underLaw } from '../src/data/legal'
import { OPEN, unpack } from '../src/io/link'
import { count, type Vec3, type VehiclePlan } from '../src/model'
import { vehicle } from '../src/site/calc/fleet'
import { now } from '../src/site/calc/now'
import { addressAll } from '../src/site/calc/open-all'
import { planNow } from '../src/site/calc/plan-now'
import { charged, FIRST, loadOf, read, sums, tooMuch, VEHICLES, volumeOf, type Question, type Row } from '../src/site/pages/cbm-hesaplama/count'
import { tableOf } from '../src/site/pages/cbm-hesaplama/paste'
import { lines } from '../src/site/pages/cbm-hesaplama/tell'
import { addressOf, carries, sentIn } from '../src/site/calc/share'
import { weighed } from '../src/site/calc/weighed'

const row = (size: Vec3, qty: number, weight: number): Row => ({ size, qty, weight })

lang.value = 'tr'

describe('the sums', () => {
  it('are those of the example counted by hand', () => {
    // 260 × 0,096 m³ + 30 × 0,24 m³
    expect(sums(FIRST.rows)).toEqual({ pieces: 290, volume: expect.closeTo(24.96 + 7.2, 6), weight: 3120 + 750 })
    const c = charged(FIRST.rows, 333)
    expect(c.sea).toBeCloseTo(32.16, 6)
    expect(c.road).toBeCloseTo(32.16 * 333, 3)
    // By air 96 000 cm³ are 16 kg and 240 000 cm³ are 40 kg; a parcel service makes 19,2 and 48.
    expect(c.air).toBe(260 * 16 + 30 * 40)
    expect(c.courier).toBeCloseTo(260 * 19.2 + 30 * 48, 6)
  })
  it('take the scales where the goods are heavy', () => {
    const c = charged([row([400, 300, 200], 10, 40)], 333)
    expect(c).toMatchObject({ sea: 0.4, road: 400, air: 400, courier: 400 })
    expect(charged([row([400, 300, 200], 10, 40)], 1000).road).toBe(400)
  })
  it('round air cargo up to the half kilogram and weigh parcels one by one', () => {
    // 35 × 25 × 15 cm = 13 125 cm³ = 2,1875 kg by air
    expect(charged([row([350, 250, 150], 1, 1)], 333).air).toBe(2.5)
    // A heavy small parcel does not make up for a light large one.
    expect(charged([row([100, 100, 100], 1, 10), row([500, 400, 300], 1, 1)], 333).courier).toBeCloseTo(10 + 12, 9)
  })
  it('leave out rows that are not filled in', () => {
    expect(sums([row([600, 400, 400], 0, 5), row([600, 0, 400], 3, 5)])).toEqual({ pieces: 0, volume: 0, weight: 0 })
    expect(charged([], 333)).toEqual({ sea: 0, road: 0, air: 0, courier: 0 })
  })
  it('know when a list is for the program', () => {
    expect(tooMuch([row([100, 100, 100], 5000, 1)])).toBe(false)
    expect(tooMuch([row([100, 100, 100], 5001, 1)])).toBe(true)
    expect(tooMuch(Array(41).fill(row([100, 100, 100], 1, 1)))).toBe(true)
  })
})

describe('a result that is sent', () => {
  const HERE = 'https://ornek.test/cbm-hesaplama/'
  const q: Question = { rows: [row([600, 400, 400], 260, 12), row([800, 600, 500], 30, 25), row([0, 0, 0], 0, 0)], turn: 'any', road: 250 }
  const hashOf = (q: unknown) => addressOf(q, HERE).slice(HERE.length)

  it('opens the same calculation from its link, empty rows too', () => {
    expect(sentIn(hashOf(q), read)).toEqual(q)
    expect(sentIn(hashOf({ ...q, html: '<b>', rows: [{ ...q.rows[0], x: 1 }] }), read)).toEqual({ ...q, rows: [q.rows[0]] })
  })
  it('refuses what no field would take', () => {
    const one = q.rows[0], wrong: unknown[] = [
      null, 5, [], {}, { ...q, rows: [] }, { ...q, rows: {} }, { ...q, rows: [null] }, { ...q, rows: Array(41).fill(one) }, { ...q, rows: Array(3000).fill(one) },
      { ...q, turn: 'yan' }, { ...q, road: 0 }, { ...q, road: 1e9 },
      ...[{ size: [600, 400] }, { size: [600, 400, 3001] }, { size: [5, 400, 400] }, { size: [600.5, 400, 400] }, { size: ['600', 400, 400] }, { size: 'abc' }, { qty: -1 }, { qty: 1.5 }, { qty: 100_001 }, { weight: null }, { weight: 20_001 }].map(part => ({ ...q, rows: [{ ...one, ...part }] })),
    ]
    for (const bad of wrong) expect(sentIn(hashOf(bad), read), JSON.stringify(bad)?.slice(0, 80)).toBeNull()
  })
  it('says the totals, what they are charged as and what each vehicle takes', () => {
    const asked = { ...FIRST }, plans = VEHICLES.map(id => planNow(loadOf(asked, id, () => 'x')))
    const text = lines(asked, plans).join('\n')
    for (const part of ['32,16 m³, 290 parça, 3.870 kg', '260 adet 60 × 40 × 40 cm, tanesi 12 kg', 'karayolu 10.709 kg (1 m³ = 333 kg)', 'havayolu 5.360 kg', '20’ konteyner: 2 araç.', '40’ konteyner: 1 araç.', 'Tenteli TIR 13,6 m: 1 araç.']) expect(text).toContain(part)
    // Without plans, as for a list that is too long for the page.
    expect(lines(asked, []).join('\n')).not.toContain('araç')
    expect(lines({ ...asked, rows: Array(12).fill(asked.rows[0]) }, []).join('\n')).toContain('12 çeşit mal.')
  })
  it('never sends a weight that was not typed: it says that it is missing, or that the sum is the least', () => {
    const [a, b] = FIRST.rows, bare = (r: typeof a) => ({ ...r, weight: 0 })
    const none = lines({ ...FIRST, rows: [bare(a), bare(b)] }, []).join('\n')
    expect(none).toContain('290 parça, ağırlık yazılmadı.')
    expect(none).toContain('Ücrete esas, en az: karayolu')
    expect(none).not.toMatch(/(?<!\d)0 kg/)
    const some = lines({ ...FIRST, rows: [a, bare(b)] }, []).join('\n')
    expect(some).toContain('290 parça, en az 3.120 kg.')
    expect(some).toContain('30 adet 80 × 60 × 50 cm, ağırlığı yazılmadı.')
    // Vehicles that were counted without that weight may be too few.
    const planned = (rows: Row[]) => lines({ ...FIRST, rows }, [planNow(loadOf({ ...FIRST, rows }, VEHICLES[0], () => 'x'))]).at(-1)
    expect(planned([a, bare(b)])).toMatch(/^Ağırlığı yazılmayan mal .* daha çok araç gerekebilir\.$/)
    expect(planned([a, b])).toMatch(/: \d+ araç\.$/)
    expect([weighed([]), weighed([a, b]), weighed([a, bare(b)]), weighed([bare(a)])]).toEqual(['all', 'all', 'some', 'none'])
  })
  it('travels without its link where the address would not be taken back', () => {
    const long = { ...q, note: 'x'.repeat(9000) }
    expect(carries(addressOf(long, HERE))).toBe(false)
    expect(sentIn(hashOf(long), r => r)).toBeNull()
    // The longest list the fields allow still fits.
    expect(carries(addressOf({ ...q, rows: Array(40).fill(row([12000, 3000, 3000], 100_000, 19999.99)) }, HERE))).toBe(true)
  })
})

describe('a pasted table', () => {
  const wanted = [row([600, 400, 400], 200, 12), row([400, 300, 300], 150, 6)]
  it('gives the same rows with and without headings', () => {
    expect(tableOf('60\t40\t40\t200\t12\n40\t30\t30\t150\t6')).toEqual({ rows: wanted, divided: false })
    expect(tableOf('Boy\tEn\tYükseklik\tAdet\tKg\n60\t40\t40\t200\t12\n40\t30\t30\t150\t6')).toEqual({ rows: wanted, divided: false })
  })
  it('takes the weight of one from the weight of a line, and says so where the heading leaves it open', () => {
    expect(tableOf('Ürün\tÖlçü (cm)\tAdet\tBrüt kg\nA\t60x40x40\t200\t2400')).toEqual({ rows: [wanted[0]], divided: true })
    expect(tableOf('Ürün\tÖlçü (cm)\tAdet\tToplam brüt kg\nA\t60x40x40\t200\t2400')).toEqual({ rows: [wanted[0]], divided: false })
  })
})

describe('the question whether it fits', () => {
  it('is answered by the planner: volume alone would say one 20’ container, it takes two', () => {
    expect(sums(FIRST.rows).volume).toBeLessThan(volumeOf('cnt-20dc'))
    expect(planNow(loadOf(FIRST, 'cnt-20dc', () => 'x')).vehicles).toHaveLength(2)
  })
  it('places every piece and hands the whole plan to the program without a fault', async () => {
    for (const id of VEHICLES) {
      const load = loadOf(FIRST, id, () => 'Koli'), plan = planNow(load)
      const address = addressAll(load, plan)
      const there = unpack(address.slice(address.indexOf(OPEN) + OPEN.length))
      expect(there.load.items.map(i => [i.size, i.qty, i.weight])).toEqual(FIRST.rows.map(r => [r.size, r.qty, r.weight]))
      expect(there.plan.vehicles).toHaveLength(plan.vehicles.length)
      let pieces = 0
      for (const mine of there.plan.vehicles) {
        const fleet = there.load.fleet.map(f => ({ ...f, vehicle: underLaw(f.vehicle, there.legal) }))
        const { stats } = await now<VehiclePlan>('arrange', { ...there.load, fleet }, mine)
        expect(stats.issues.filter(i => i.severity === 'error'), id).toEqual([])
        expect(fleet[0].vehicle.payload).toBe(vehicle(id).payload)
        pieces += mine.groups.reduce((n, g) => n + count(g), 0)
      }
      expect(pieces + plan.left.reduce((n, l) => n + l.qty, 0), id).toBe(290)
    }
  })
})

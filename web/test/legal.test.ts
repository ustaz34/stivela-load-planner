import { beforeAll, describe, expect, it, vi } from 'vitest'
import text from '../../research/mevzuat.json?raw'
import type { Axles, Vehicle } from '../src/model'
import type { Legal } from '../src/state/doc'

beforeAll(() => {
  vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
})

type Semi = Extract<Axles, { type: 'semi' }>
type Rigid = Extract<Axles, { type: 'rigid' }>

const SEMI: Semi = {
  type: 'semi', kingpin: 1668, group: 9298, wheelbase: 3800, fifth: 770, tareSteer: 5322, tareDrive: 3497, tareGroup: 4830, tareKingpin: 1780,
  maxSteer: 12000, maxDrive: 30000, maxGroup: 40000, maxKingpin: 40000, maxGross: 60000, groupAxles: 3, driveAxles: 1,
}
const RIGID: Rigid = { type: 'rigid', front: -570, rear: 4583, tareFront: 5173, tareRear: 4879, maxFront: 30000, maxRear: 40000, maxGross: 60000, frontAxles: 1, rearAxles: 1 }
const vehicle = (axles: Axles, more: Partial<Vehicle> = {}): Vehicle => ({
  id: 'v', name: '', kind: axles.type === 'rigid' ? 'rigid' : 'semi', inner: [13610, 2480, 2600], door: null, payload: 50000, tare: 6610, blocked: [], axles, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 }, ...more,
})
const semi = (a: Partial<Semi> = {}, more: Partial<Vehicle> = {}) => vehicle({ ...SEMI, ...a }, more)
const rigid = (a: Partial<Rigid> = {}, more: Partial<Vehicle> = {}) => vehicle({ ...RIGID, ...a }, more)
const box = (feet: number) => ({ kind: 'container' as const, inner: [{ 20: 5898, 40: 12025, 45: 13556 }[feet]!, 2348, 2385] as [number, number, number] })

interface Found { id: string; article: string; limit_kg: number; axle_count: number; vehicle_side: string; driven: boolean | null; is_default: boolean; spacing_min_m: number | null; spacing_max_m: number | null; spacing_min_inclusive: boolean | null; spacing_max_inclusive: boolean | null; motor_axles: number | null; trailer_axles: number | number[] | null; axles_total: number | null; axles_total_min: number | null }
const research = JSON.parse(text) as Record<'TR' | 'EU', { axle_limits: Found[]; gross_limits: Found[]; other_requirements: { id: string; article: string; value: number }[] }>

/** "KTY 128/1-d/1" as the research file writes it. */
const article = (at: string) => {
  const [where, ...place] = at.split(' ')
  return { KTY: 'KTY m.', AITM: 'AİTM Ek I, ', EU: '96/53/EC Annex I, ' }[where] + place.join(' ')
}
const plain = (s: string) => s.replace(/ ve /g, ', ').replace(/ \(.*:.*\)$/, '')

describe('numbers against the research file', async () => {
  const { AXLE_ROWS, GROSS_ROWS, PER_METRE, LEAST_DRIVE } = await import('../src/data/legal')
  /** Trailers pulled by a drawbar are not among the vehicles of the program. */
  const OTHER = ['TR-GR-T3', 'EU-GR-T2', 'EU-GR-T3', 'EU-GR-RT4', 'EU-GR-RT5', 'EU-GR-RT6']

  for (const law of ['TR', 'EU'] as const) {
    it(`${law}: every row of the text is here, and no other`, () => {
      const there = [...research[law].axle_limits, ...research[law].gross_limits].map(r => r.id).filter(id => !OTHER.includes(id))
      expect([...AXLE_ROWS[law], ...GROSS_ROWS[law]].map(r => r.id).sort()).toEqual(there.sort())
    })
    it.each(AXLE_ROWS[law].map(r => [r.id, r] as const))('%s', (id, r) => {
      const f = research[law].axle_limits.find(x => x.id === id)!
      expect([r.kg, r.n, article(r.at), !r.needs]).toEqual([f.limit_kg, f.axle_count, plain(f.article), f.is_default])
      expect(r.on).toBe({ any: 'any', motor_vehicle: 'motor', trailer_semitrailer: 'trailer' }[f.vehicle_side])
      if (f.axle_count === 1) return expect(r.driven).toBe(f.driven)
      expect(r.from ?? 0).toBe(f.spacing_min_m! * 1000 + (f.spacing_min_inclusive ? 0 : 1))
      expect(r.to ?? null).toBe(f.spacing_max_m === null ? null : f.spacing_max_m * 1000 - (f.spacing_max_inclusive ? 0 : 1))
    })
    it.each(GROSS_ROWS[law].map(r => [r.id, r] as const))('%s', (id, r) => {
      const f = research[law].gross_limits.find(x => x.id === id)!
      expect([r.kg, article(r.at)]).toEqual([f.limit_kg, plain(f.article)])
      if (f.motor_axles !== null) expect(r.motor).toEqual([f.motor_axles])
      if (f.trailer_axles !== null) expect(r.trailer).toEqual([f.trailer_axles].flat())
      if (f.axles_total && !f.motor_axles) expect(r.motor ? r.motor : [r.least, r.most].filter((n, i, all) => all.indexOf(n) === i)).toEqual([f.axles_total])
      if (!f.is_default) expect(r.needs ?? r.box ?? r.from).toBeTruthy()
    })
    it(`${law}: other requirements`, () => {
      for (const r of [PER_METRE[law], LEAST_DRIVE[law]]) {
        const f = research[law].other_requirements.find(x => x.id === r.id)!
        expect(article(r.at)).toBe(f.article)
        expect('share' in r ? r.share : r.kg / 1000).toBe(f.value)
      }
    })
  }
})

describe('axle limits', async () => {
  const { legalLimits } = await import('../src/data/legal')
  const kg = (v: Vehicle, legal: Legal, g: 'steer' | 'drive' | 'trailer' | 'front' | 'rear' | 'gross') => legalLimits(v, legal).groups[g]!.kg

  it('single axles', () => {
    for (const legal of ['TR', 'EU', 'TR+EU'] as const) {
      expect(kg(semi(), legal, 'steer')).toBe(10000)
      expect(kg(semi(), legal, 'drive')).toBe(11500)
      expect(kg(semi({ groupAxles: 1 }), legal, 'trailer')).toBe(10000)
      expect(kg(rigid(), legal, 'front')).toBe(10000)
      expect(kg(rigid(), legal, 'rear')).toBe(11500)
    }
  })
  it.each([
    [999, 11500], [1000, 16000], [1299, 16000], [1300, 18000], [1799, 18000], [1800, null],
  ])('two axles of a motor vehicle %i mm apart: %s', (d, limit) => {
    for (const legal of ['TR', 'EU'] as const) {
      expect(kg(semi({ driveAxles: 2, driveSpacing: d }), legal, 'drive')).toBe(limit)
      expect(kg(rigid({ rearAxles: 2, rearSpacing: d }), legal, 'rear')).toBe(limit)
      expect(kg(rigid({ frontAxles: 2, frontSpacing: d }), legal, 'front')).toBe(limit)
    }
  })
  it('19 t for two driven axles only with twin tyres and air suspension, and only from 1.3 to 1.8 m', () => {
    for (const legal of ['TR', 'EU'] as const) {
      expect(kg(semi({ driveAxles: 2, eased: true }), legal, 'drive')).toBe(19000)
      expect(kg(semi({ driveAxles: 2, driveSpacing: 1299, eased: true }), legal, 'drive')).toBe(16000)
      expect(legalLimits(semi({ driveAxles: 2 }), legal).groups.drive!.needs).toEqual(['eased'])
      expect(legalLimits(semi(), legal).groups.drive!.needs).toEqual([])
    }
  })
  it.each([
    [999, 11000], [1000, 16000], [1299, 16000], [1300, 18000], [1799, 18000], [1800, 20000], [3000, 20000],
  ])('two trailer axles %i mm apart: %i', (d, limit) => {
    for (const legal of ['TR', 'EU'] as const) expect(kg(semi({ groupAxles: 2, groupSpacing: d }), legal, 'trailer')).toBe(limit)
  })
  it.each([[1200, 21000], [1300, 21000], [1301, 24000], [1400, 24000], [1401, null]])('three trailer axles %i mm apart: %s', (d, limit) => {
    for (const legal of ['TR', 'EU', 'TR+EU'] as const) expect(kg(semi({ groupSpacing: d }), legal, 'trailer')).toBe(limit)
  })
  it('three axles of a truck: a number in Türkiye, none in the directive', () => {
    const v = rigid({ rearAxles: 3, rearSpacing: 1400 })
    expect(kg(v, 'TR', 'rear')).toBe(24000)
    expect(kg(rigid({ rearAxles: 3, rearSpacing: 1300 }), 'TR', 'rear')).toBe(21000)
    expect(kg(v, 'EU', 'rear')).toBeNull()
    expect(legalLimits(v, 'TR+EU').groups.rear).toMatchObject({ kg: 24000, silent: ['EU'], rules: [{ law: 'TR', id: 'TR-AX-3-B' }] })
  })
  it('names the field with the distance only where a number depends on it', () => {
    const l = legalLimits(semi(), 'TR').groups
    expect([l.steer!.spacing, l.drive!.spacing, l.trailer!.spacing]).toEqual([undefined, undefined, 'groupSpacing'])
    expect(legalLimits(semi(), 'TR').groups.trailer).toEqual(legalLimits(semi({ groupSpacing: 1310 }), 'TR').groups.trailer)
  })
})

describe('gross weight', async () => {
  const { legalLimits } = await import('../src/data/legal')
  const gross = (v: Vehicle, legal: Legal) => legalLimits(v, legal).groups.gross!
  it.each<[string, Partial<Semi>, number | null, number | null]>([
    ['2+1', { groupAxles: 1 }, 28000, null],
    ['2+2, 1.2 m', { groupAxles: 2, groupSpacing: 1200 }, 36000, null],
    ['2+2, 1.3 m', { groupAxles: 2, groupSpacing: 1300 }, 36000, 36000],
    ['2+2, 1.8 m', { groupAxles: 2, groupSpacing: 1800 }, 38000, 36000],
    ['2+2, 1.9 m', { groupAxles: 2, groupSpacing: 1900 }, 38000, 36000],
    ['2+2, 1.8 m, eased', { groupAxles: 2, groupSpacing: 1800, eased: true }, 38000, 36000],
    ['2+2, 1.9 m, eased', { groupAxles: 2, groupSpacing: 1900, eased: true }, 38000, 38000],
    ['3+1', { driveAxles: 2, groupAxles: 1 }, 36000, null],
    ['2+3', {}, 40000, 40000],
    ['3+2', { driveAxles: 2, groupAxles: 2 }, 40000, 40000],
    ['3+3', { driveAxles: 2 }, 40000, 40000],
    ['2+4', { groupAxles: 4 }, 40000, null],
  ])('tractor and trailer %s', (_, a, tr, eu) => {
    expect([gross(semi(a), 'TR').kg, gross(semi(a), 'EU').kg]).toEqual([tr, eu])
    expect(gross(semi(a), 'TR+EU').kg).toBe(Math.min(tr ?? 1e9, eu ?? 1e9))
  })
  it('44 t in Türkiye: three-axle tractor and 40 foot container, nothing else', () => {
    const three = { driveAxles: 2 }
    expect(gross(semi(three, box(40)), 'TR')).toMatchObject({ kg: 44000, rules: [{ id: 'TR-GR-ISO40' }] })
    expect(gross(semi({ ...three, groupAxles: 2 }, box(40)), 'TR').kg).toBe(44000)
    expect(gross(semi(three, box(20)), 'TR').kg).toBe(40000)
    expect(gross(semi(three, box(45)), 'TR').kg).toBe(40000)
    expect(gross(semi({}, box(40)), 'TR').kg).toBe(40000)
    expect(gross(semi(three), 'TR').kg).toBe(40000)
    expect(gross(semi(three, box(40)), 'TR+EU').kg).toBe(40000)
  })
  it('42 and 44 t in the EU: containers on the road leg of a rail or sea transport', () => {
    expect(gross(semi({}, box(45)), 'EU')).toMatchObject({ kg: 40000, needs: ['intermodal'] })
    expect(gross(semi({ intermodal: true }, box(45)), 'EU').kg).toBe(42000)
    expect(gross(semi({ intermodal: true, driveAxles: 2 }, box(20)), 'EU').kg).toBe(44000)
    expect(gross(semi({ intermodal: true, driveAxles: 2, groupAxles: 2 }, box(20)), 'EU').kg).toBe(44000)
    expect(gross(semi({ intermodal: true }), 'EU')).toMatchObject({ kg: 40000, needs: [] })
    expect(gross(semi({ intermodal: true }, box(45)), 'TR').kg).toBe(40000)
  })
  it.each<[string, Partial<Rigid>, number | null, number | null]>([
    ['two axles', {}, 18000, 18000],
    ['three axles', { rearAxles: 2 }, 25000, 25000],
    ['three axles, eased', { rearAxles: 2, eased: true }, 26000, 26000],
    ['four axles, long, eased', { frontAxles: 2, rearAxles: 2, rear: 6233, eased: true }, 32000, 32000],
    ['five axles', { frontAxles: 2, rearAxles: 3 }, null, null],
  ])('truck with %s', (_, a, tr, eu) => expect([gross(rigid(a), 'TR').kg, gross(rigid(a), 'EU').kg]).toEqual([tr, eu]))
  it('four axles: five tonnes for every metre from the first to the last', () => {
    // 455 - 2050 / 2 to 5000 + 1400 / 2: 6.27 m.
    const short = { frontAxles: 2, rearAxles: 2, front: 455, rear: 5000, frontSpacing: 2050, rearSpacing: 1400 }
    expect(gross(rigid(short), 'TR')).toMatchObject({ kg: 31350, rules: [{ id: 'TR-REQ-2', at: 'AITM 2.13' }] })
    expect(gross(rigid({ ...short, eased: true }), 'EU')).toMatchObject({ kg: 31350, rules: [{ id: 'EU-REQ-2' }], silent: [] })
    // Without the condition the directive has no weight of its own for four axles: 6.93 m times
    // 5 t is a ceiling over its 32 t, not a permission to weigh 34.665 kg.
    expect(gross(rigid({ ...short, rear: 5663 }), 'EU')).toMatchObject({ kg: null, rules: [], silent: ['EU'], needs: ['eased'] })
    expect(gross(rigid({ ...short, rear: 5663 }), 'TR+EU')).toMatchObject({ kg: 32000, rules: [{ law: 'TR' }], silent: ['EU'] })
    expect(gross(rigid({ ...short, rear: 5663, eased: true }), 'EU')).toMatchObject({ kg: 32000, rules: [{ id: 'EU-GR-M4' }] })
    // Shorter than 6.4 m the ceiling lies under 32 t and holds with or without the condition.
    expect(gross(rigid(short), 'EU')).toMatchObject({ kg: 31350, rules: [{ id: 'EU-REQ-2' }], silent: [] })
  })
  it('the tractor is a motor vehicle too', () => {
    const t = (a: Partial<Semi>, legal: Legal) => legalLimits(semi(a), legal).tractor!.kg
    expect(t({}, 'TR')).toBe(18000)
    expect(t({}, 'EU')).toBe(18000)
    expect(t({ driveAxles: 2 }, 'TR+EU')).toBe(25000)
    expect(t({ driveAxles: 2, eased: true }, 'TR+EU')).toBe(26000)
  })
})

describe('least share on the driven axles', async () => {
  const { legalLimits } = await import('../src/data/legal')
  it('is asked for in both texts and binds in the EU', () => {
    expect(legalLimits(semi(), 'TR').drive).toEqual({ share: 0.25, firm: false, rules: [{ law: 'TR', id: 'TR-REQ-1', at: 'AITM 13' }] })
    expect(legalLimits(rigid(), 'EU').drive).toMatchObject({ share: 0.25, firm: true })
    expect(legalLimits(semi(), 'TR+EU').drive).toMatchObject({ firm: true, rules: [{ law: 'TR' }, { law: 'EU' }] })
  })
})

describe('vehicles under the law', async () => {
  const { underLaw, asBuilt } = await import('../src/data/legal')
  it('lowers every limit and leaves the original alone', () => {
    const v = semi(), before = structuredClone(v), low = underLaw(v, 'TR+EU')
    expect(low.axles).toMatchObject({ maxSteer: 10000, maxDrive: 11500, maxGroup: 24000, maxGross: 40000, leastDrive: 0.25 })
    // 18 t less the empty tractor of 7,039 kg.
    expect((low.axles as Semi).maxKingpin).toBe(10961)
    // 40 t less 13,649 kg of empty vehicle.
    expect(low.payload).toBe(26351)
    expect(v).toEqual(before)
    expect(underLaw(rigid(), 'TR').axles).toMatchObject({ maxFront: 10000, maxRear: 11500, maxGross: 18000 })
    expect(underLaw(rigid(), 'TR').payload).toBe(18000 - 5173 - 4879)
  })
  it('keeps technical limits that are lower', () => {
    const v = semi({ maxSteer: 7500, maxDrive: 11000, maxGroup: 21000, maxKingpin: 9000, maxGross: 38000 }, { payload: 20000 })
    expect(underLaw(v, 'TR').axles).toMatchObject({ maxSteer: 7500, maxDrive: 11000, maxGroup: 21000, maxKingpin: 9000, maxGross: 38000 })
    expect(underLaw(v, 'TR').payload).toBe(20000)
  })
  it('keeps the technical limit where the text has no number', () => {
    expect(underLaw(semi({ groupSpacing: 1410, maxGroup: 27000 }), 'TR+EU').axles).toMatchObject({ maxGroup: 27000 })
  })
  it('gives the same object for the same question', () => {
    const v = semi({ groupAxles: 1 })
    expect(underLaw(v, 'TR')).toBe(underLaw(v, 'TR'))
    expect(underLaw(v, 'TR')).not.toBe(underLaw(v, 'EU'))
    // On the usual five axles both laws come to the same numbers.
    const five = semi()
    expect(underLaw(five, 'TR')).toBe(underLaw(five, 'TR+EU'))
    expect(underLaw(underLaw(v, 'EU'), 'TR')).toBe(underLaw(v, 'TR'))
    expect(asBuilt(underLaw(v, 'EU'))).toBe(v)
    expect(asBuilt(v)).toBe(v)
  })
  it('has nothing to say about vans and unknown axles', () => {
    const van = rigid({}, { kind: 'van' }), bare = vehicle({ type: 'none' }, box(40))
    expect(underLaw(van, 'TR+EU')).toBe(van)
    expect(underLaw(bare, 'TR+EU')).toBe(bare)
  })
  it('never leaves a payload or a kingpin limit below zero', () => {
    const v = underLaw(semi({ tareSteer: 20000, tareDrive: 20000, tareGroup: 20000 }), 'TR')
    expect(v.payload).toBe(1)
    expect((v.axles as Semi).maxKingpin).toBe(0)
  })
})

describe('the shipment', async () => {
  const { doc, load, revive } = await import('../src/state/doc')
  const { asBuilt } = await import('../src/data/legal')
  it('is planned with the limits of the chosen law', () => {
    const raw = { items: [], fleet: [{ vehicle: semi({ driveAxles: 2, intermodal: true }, box(40)) }], legal: 'TR' }
    doc.value = revive(raw)!
    const inTurkey = load.value.fleet[0].vehicle
    expect(inTurkey.axles).toMatchObject({ maxGross: 44000, maxDrive: 18000 })
    expect(asBuilt(inTurkey)).toBe(doc.value.fleet[0].vehicle)
    doc.value = { ...doc.value, legal: 'TR+EU' }
    expect(load.value.fleet[0].vehicle.axles).toMatchObject({ maxGross: 44000 })
    doc.value = { ...doc.value, name: 'x' }
    const again = load.value.fleet[0].vehicle
    doc.value = { ...doc.value, name: 'y' }
    expect(load.value.fleet[0].vehicle).toBe(again)
    doc.value = { ...doc.value, legal: 'TR' }
    expect(load.value.fleet[0].vehicle).toBe(inTurkey)
  })
  it('keeps the facts the law asks for, bounded', () => {
    const a = (more: object) => revive({ items: [], fleet: [{ vehicle: semi(more as Partial<Semi>) }] })!.fleet[0].vehicle.axles
    expect(a({ groupSpacing: 1810, driveSpacing: 1350, eased: true, intermodal: true })).toMatchObject({ groupSpacing: 1810, driveSpacing: 1350, eased: true, intermodal: true })
    const bad = a({ groupSpacing: -5, driveSpacing: 1.5, eased: 'yes', intermodal: 1, leastDrive: 0.9 })
    for (const k of ['groupSpacing', 'driveSpacing', 'eased', 'intermodal', 'leastDrive']) expect(bad).not.toHaveProperty(k)
  })
})

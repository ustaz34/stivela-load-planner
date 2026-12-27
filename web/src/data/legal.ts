// Weight limits of Turkish law and of Directive 96/53/EC, and what they mean for one vehicle.
// Every number carries the name of its row in research/mevzuat.json, where the wording and the
// source can be read. Lengths are whole millimetres, so "less than 1.3 m" ends at 1299.
import type { AxleGroup, Axles, Vehicle } from '../model'
import type { Legal } from '../state/doc'

/** Day on which the numbers were last compared with the texts in force. */
export const AS_OF = '2026-12-23'

export type Law = 'TR' | 'EU'
/** Facts about a vehicle or a trip that open a higher limit; fields of `Axles`. */
export type Need = 'eased' | 'intermodal'

interface Row {
  id: string
  /** Text and place in it: KTY (road traffic regulation), AITM (vehicle construction
   *  regulation, annex I) or EU (Directive 96/53/EC, annex I). */
  at: string
  kg: number
  needs?: Need
}

/** `n` axles next to each other, `from` to `to` apart, both ends included. */
interface AxleRow extends Row { on: 'motor' | 'trailer' | 'any'; n: 1 | 2 | 3; driven?: boolean; from?: number; to?: number }

/** Axles of the motor vehicle, of the semi-trailer and of both together. */
interface GrossRow extends Row { motor?: number[]; trailer?: number[]; least?: number; most?: number; from?: number; to?: number; box?: 'any' | '40' }

export const AXLE_ROWS: Record<Law, AxleRow[]> = {
  TR: [
    { id: 'TR-AX-1-ND', at: 'KTY 128/1-d/1', on: 'any', n: 1, driven: false, kg: 10000 },
    { id: 'TR-AX-1-D', at: 'KTY 128/1-d/1', on: 'any', n: 1, driven: true, kg: 11500 },
    { id: 'TR-AX-2M-A', at: 'KTY 128/1-d/1', on: 'motor', n: 2, to: 999, kg: 11500 },
    { id: 'TR-AX-2M-B', at: 'KTY 128/1-d/1', on: 'motor', n: 2, from: 1000, to: 1299, kg: 16000 },
    { id: 'TR-AX-2M-C', at: 'KTY 128/1-d/1', on: 'motor', n: 2, from: 1300, to: 1799, kg: 18000 },
    { id: 'TR-AX-2M-C19', at: 'KTY 128/1-d/1', on: 'motor', n: 2, from: 1300, to: 1799, kg: 19000, needs: 'eased' },
    { id: 'TR-AX-2T-A', at: 'KTY 128/1-d/1', on: 'trailer', n: 2, to: 999, kg: 11000 },
    { id: 'TR-AX-2T-B', at: 'KTY 128/1-d/1', on: 'trailer', n: 2, from: 1000, to: 1299, kg: 16000 },
    { id: 'TR-AX-2T-C', at: 'KTY 128/1-d/1', on: 'trailer', n: 2, from: 1300, to: 1799, kg: 18000 },
    { id: 'TR-AX-2T-D', at: 'KTY 128/1-d/1', on: 'trailer', n: 2, from: 1800, kg: 20000 },
    { id: 'TR-AX-3-A', at: 'KTY 128/1-d/1', on: 'any', n: 3, to: 1300, kg: 21000 },
    { id: 'TR-AX-3-B', at: 'KTY 128/1-d/1', on: 'any', n: 3, from: 1301, to: 1400, kg: 24000 },
  ],
  EU: [
    { id: 'EU-AX-1-ND', at: 'EU 3.1', on: 'any', n: 1, driven: false, kg: 10000 },
    { id: 'EU-AX-1-D', at: 'EU 3.4.1, 3.4.2', on: 'motor', n: 1, driven: true, kg: 11500 },
    { id: 'EU-AX-2M-A', at: 'EU 3.5.1', on: 'motor', n: 2, to: 999, kg: 11500 },
    { id: 'EU-AX-2M-B', at: 'EU 3.5.2', on: 'motor', n: 2, from: 1000, to: 1299, kg: 16000 },
    { id: 'EU-AX-2M-C', at: 'EU 3.5.3', on: 'motor', n: 2, from: 1300, to: 1799, kg: 18000 },
    { id: 'EU-AX-2M-C19', at: 'EU 3.5.3', on: 'motor', n: 2, from: 1300, to: 1799, kg: 19000, needs: 'eased' },
    { id: 'EU-AX-2T-A', at: 'EU 3.2.1', on: 'trailer', n: 2, to: 999, kg: 11000 },
    { id: 'EU-AX-2T-B', at: 'EU 3.2.2', on: 'trailer', n: 2, from: 1000, to: 1299, kg: 16000 },
    { id: 'EU-AX-2T-C', at: 'EU 3.2.3', on: 'trailer', n: 2, from: 1300, to: 1799, kg: 18000 },
    { id: 'EU-AX-2T-D', at: 'EU 3.2.4', on: 'trailer', n: 2, from: 1800, kg: 20000 },
    { id: 'EU-AX-3T-A', at: 'EU 3.3.1', on: 'trailer', n: 3, to: 1300, kg: 21000 },
    { id: 'EU-AX-3T-B', at: 'EU 3.3.2', on: 'trailer', n: 3, from: 1301, to: 1400, kg: 24000 },
  ],
}

export const GROSS_ROWS: Record<Law, GrossRow[]> = {
  TR: [
    { id: 'TR-GR-2', at: 'KTY 128/1-d/2', motor: [2], trailer: [0], kg: 18000 },
    { id: 'TR-GR-3', at: 'KTY 128/1-d/2', motor: [3], trailer: [0], kg: 25000 },
    { id: 'TR-GR-3-26', at: 'KTY 128/1-d/2', motor: [3], trailer: [0], kg: 26000, needs: 'eased' },
    { id: 'TR-GR-4', at: 'KTY 128/1-d/2', motor: [4], trailer: [0], kg: 32000 },
    { id: 'TR-GR-ART3', at: 'KTY 128/1-d/2', trailer: [1, 2, 3], least: 3, most: 3, kg: 28000 },
    { id: 'TR-GR-COMB4', at: 'KTY 128/1-d/2', trailer: [1, 2, 3], least: 4, most: 4, kg: 36000 },
    // For groups that may weigh 20 t, which are those of the row TR-AX-2T-D.
    { id: 'TR-GR-ART4-38', at: 'KTY 128/1-d/2', trailer: [2], least: 4, most: 4, from: 1800, kg: 38000 },
    { id: 'TR-GR-COMB5', at: 'KTY 128/1-d/2', trailer: [1, 2, 3, 4, 5, 6], least: 5, kg: 40000 },
    { id: 'TR-GR-ISO40', at: 'KTY 128/1-d/2', motor: [3], trailer: [2, 3], box: '40', kg: 44000 },
  ],
  EU: [
    { id: 'EU-GR-M2', at: 'EU 2.3.1', motor: [2], trailer: [0], kg: 18000 },
    { id: 'EU-GR-M3', at: 'EU 2.3.2', motor: [3], trailer: [0], kg: 25000 },
    { id: 'EU-GR-M3-26', at: 'EU 2.3.2', motor: [3], trailer: [0], kg: 26000, needs: 'eased' },
    { id: 'EU-GR-M4', at: 'EU 2.3.3', motor: [4], trailer: [0], kg: 32000, needs: 'eased' },
    { id: 'EU-GR-A4-1', at: 'EU 2.2.4.1', motor: [2], trailer: [2], from: 1300, to: 1800, kg: 36000 },
    { id: 'EU-GR-A4-2', at: 'EU 2.2.4.2', motor: [2], trailer: [2], from: 1801, kg: 36000 },
    { id: 'EU-GR-A4-38', at: 'EU 2.2.4.2', motor: [2], trailer: [2], from: 1801, kg: 38000, needs: 'eased' },
    { id: 'EU-GR-A5', at: 'EU 2.2.2(a)', motor: [2], trailer: [3], kg: 40000 },
    { id: 'EU-GR-A6', at: 'EU 2.2.2(b)', motor: [3], trailer: [2, 3], kg: 40000 },
    { id: 'EU-GR-IM42', at: 'EU 2.2.2(d)', motor: [2], trailer: [3], box: 'any', kg: 42000, needs: 'intermodal' },
    { id: 'EU-GR-IM44', at: 'EU 2.2.2(c)', motor: [3], trailer: [2, 3], box: 'any', kg: 44000, needs: 'intermodal' },
  ],
}

/** Four-axle motor vehicles: at most five tonnes for every metre between first and last axle. A
 *  ceiling on the figure for their weight, never a figure of its own that allows more. */
export const PER_METRE: Record<Law, { id: string; at: string; kg: number }> = {
  TR: { id: 'TR-REQ-2', at: 'AITM 2.13', kg: 5000 },
  EU: { id: 'EU-REQ-2', at: 'EU 4.3', kg: 5000 },
}

/** Least share of the total weight on the driven axles. The Turkish text is a rule for
 *  building vehicles without a fine of its own, the directive binds international trips. */
export const LEAST_DRIVE: Record<Law, { id: string; at: string; share: number; firm: boolean }> = {
  TR: { id: 'TR-REQ-1', at: 'AITM 13', share: 0.25, firm: false },
  EU: { id: 'EU-REQ-1', at: 'EU 4.1', share: 0.25, firm: true },
}

/** Axle spacings that count until somebody enters one: those of the vehicles in
 *  research/araclar.json. With unequal distances the smallest one counts. */
export const SPACING = { groupSpacing: 1310, driveSpacing: 1350, rearSpacing: 1350, frontSpacing: 2050 } as const
export type SpacingField = keyof typeof SPACING

export interface Rule { law: Law; id: string; at: string; kg: number }

export interface Bound {
  /** The lowest of the laws asked. null: their texts have no number for this case, only the
   *  value in the registration papers counts. */
  kg: number | null
  /** One rule for each law that has a number. */
  rules: Rule[]
  /** Laws without a number for this case. */
  silent: Law[]
  /** Field of `Axles` with the distance the number depends on. */
  spacing?: SpacingField
  /** Facts that open a higher limit here, whether they are ticked or not. */
  needs: Need[]
}

export interface Limits {
  groups: Partial<Record<AxleGroup, Bound>>
  /** The tractor, together with what rests on its fifth wheel, is a motor vehicle too. */
  tractor?: Bound
  drive?: { share: number; rules: { law: Law; id: string; at: string }[]; firm: boolean }
}

export const lawsOf = (legal: Legal) => legal.split('+') as Law[]

/** Rows that fit are exceptions of each other: the highest one that applies counts. */
function bound(legal: Legal, facts: { eased?: boolean; intermodal?: boolean }, find: (law: Law) => Row[], spacing?: SpacingField): Bound {
  const b: Bound = { kg: null, rules: [], silent: [], needs: [], spacing }
  for (const law of lawsOf(legal)) {
    let best: Row | null = null
    for (const r of find(law)) {
      if (r.needs && !b.needs.includes(r.needs)) b.needs.push(r.needs)
      if ((!r.needs || facts[r.needs]) && (!best || r.kg > best.kg)) best = r
    }
    if (best) b.rules.push({ law, id: best.id, at: best.at, kg: best.kg })
    else b.silent.push(law)
  }
  if (b.rules.length) b.kg = Math.min(...b.rules.map(r => r.kg))
  return b
}

const inside = (d: number, r: { from?: number; to?: number }) => d >= (r.from ?? 0) && d <= (r.to ?? Infinity)

/** Containers between the outside lengths of 30 and 40 foot ones are 40 foot containers. */
const box40 = (v: Vehicle) => v.kind === 'container' && v.inner[0] > 9125 && v.inner[0] < 12192

/** Limits the law sets for this vehicle. Empty for vans, whose papers alone decide, and for
 *  vehicles whose axles are not known. */
export function legalLimits(vehicle: Vehicle, legal: Legal): Limits {
  const a = vehicle.axles
  if (vehicle.kind === 'van' || a.type === 'none') return { groups: {} }
  const group = (on: 'motor' | 'trailer', n: number, driven: boolean, field?: SpacingField) => {
    const d = field ? (a as Partial<Record<SpacingField, number>>)[field] ?? SPACING[field] : 0
    const fits = (r: AxleRow) => r.n === n && (r.on === 'any' || r.on === on) && (n > 1 ? inside(d, r) : r.driven === driven)
    return bound(legal, a, law => AXLE_ROWS[law].filter(fits), n > 1 ? field : undefined)
  }
  const whole = (motor: number, trailer: number, span = Infinity) => {
    const d = a.type === 'semi' ? a.groupSpacing ?? SPACING.groupSpacing : 0
    const fits = (r: GrossRow) =>
      (!r.motor || r.motor.includes(motor)) && (r.trailer ?? [0]).includes(trailer) && motor + trailer >= (r.least ?? 0) && motor + trailer <= (r.most ?? 99) &&
      inside(d, r) && (!r.box || (r.box === '40' ? box40(vehicle) : vehicle.kind === 'container'))
    const b = bound(legal, a, law => GROSS_ROWS[law].filter(fits), trailer === 2 ? 'groupSpacing' : undefined)
    if (motor === 4 && !trailer && span < Infinity) {
      for (const law of lawsOf(legal)) {
        const r = PER_METRE[law], kg = Math.floor((r.kg * span) / 1000), own = b.rules.find(x => x.law === law)
        if (own) {
          if (kg < own.kg) Object.assign(own, { id: r.id, at: r.at, kg })
          continue
        }
        // Where the law has no tonnage for this truck (the directive: without two steering axles
        // and its suspension), the ceiling says something only when it lies under the most the law
        // gives any four-axle truck. Above that the figure is the national one.
        if (kg < Math.max(...GROSS_ROWS[law].filter(x => x.motor?.includes(4)).map(x => x.kg))) {
          b.rules.push({ law, id: r.id, at: r.at, kg })
          b.silent = b.silent.filter(x => x !== law)
        }
      }
      b.kg = b.rules.length ? Math.min(...b.rules.map(x => x.kg)) : null
    }
    return b
  }
  const rules = lawsOf(legal).map(law => ({ law, ...LEAST_DRIVE[law] }))
  const drive = { share: Math.max(...rules.map(r => r.share)), rules: rules.map(({ law, id, at }) => ({ law, id, at })), firm: rules.some(r => r.firm) }
  if (a.type === 'semi') {
    const n = a.driveAxles ?? 1, t = a.groupAxles ?? 3
    return {
      groups: { steer: group('motor', 1, false), drive: group('motor', n, true, 'driveSpacing'), trailer: group('trailer', t, false, 'groupSpacing'), gross: whole(1 + n, t) },
      tractor: whole(1 + n, 0),
      drive,
    }
  }
  const f = a.frontAxles ?? 1, r = a.rearAxles ?? 1
  const span = a.rear - a.front + ((f - 1) * (a.frontSpacing ?? SPACING.frontSpacing) + (r - 1) * (a.rearSpacing ?? SPACING.rearSpacing)) / 2
  return { groups: { front: group('motor', f, false, 'frontSpacing'), rear: group('motor', r, true, 'rearSpacing'), gross: whole(f + r, 0, span) }, drive }
}

// ------------------------------------------------------------------ the vehicle under the law

const made = new WeakMap<Vehicle, Partial<Record<Legal, Vehicle>>>()
const source = new WeakMap<Vehicle, Vehicle>()

/** The vehicle as it was described, before the law lowered its limits. */
export const asBuilt = (v: Vehicle): Vehicle => source.get(v) ?? v

/** The vehicle with every limit lowered to the smaller of technical and legal. Others tell
 *  vehicles apart by identity: asking twice gives the same object, and so do two laws that
 *  come to the same numbers. */
export function underLaw(vehicle: Vehicle, legal: Legal): Vehicle {
  const v = asBuilt(vehicle)
  let known = made.get(v)
  if (!known) made.set(v, (known = {}))
  if (!known[legal]) {
    const low = lower(v, legal), text = JSON.stringify(low)
    known[legal] = Object.values(known).find(o => JSON.stringify(o) === text) ?? low
  }
  return known[legal]
}

function lower(v: Vehicle, legal: Legal): Vehicle {
  const a = v.axles
  const { groups: g, tractor, drive } = legalLimits(v, legal)
  if (a.type === 'none' || !drive) return v
  const least = (own: number, b?: Bound) => Math.min(own, b?.kg ?? Infinity)
  const maxGross = least(a.maxGross, g.gross)
  let axles: Axles, empty: number
  if (a.type === 'semi') {
    empty = a.tareSteer + a.tareDrive + a.tareGroup
    axles = { ...a, maxSteer: least(a.maxSteer, g.steer), maxDrive: least(a.maxDrive, g.drive), maxGroup: least(a.maxGroup, g.trailer), maxGross, leastDrive: drive.share }
    // What the tractor may weigh in all leaves this much for its fifth wheel.
    const pin = Math.min(a.maxKingpin ?? Infinity, onPin(a, tractor?.kg ?? Infinity))
    if (pin < Infinity) axles.maxKingpin = pin
  } else {
    empty = a.tareFront + a.tareRear
    axles = { ...a, maxFront: least(a.maxFront, g.front), maxRear: least(a.maxRear, g.rear), maxGross, leastDrive: drive.share }
  }
  // The planner knows the total weight only as the payload.
  const out = { ...v, axles, payload: Math.max(1, Math.min(v.payload, maxGross - empty)) }
  source.set(out, v)
  return out
}

/** Load on the kingpin, the empty trailer's share included, at which the tractor weighs `kg`. */
export const onPin = (a: Extract<Axles, { type: 'semi' }>, kg: number) => Math.max(0, kg - a.tareSteer - a.tareDrive + (a.tareKingpin ?? 0))

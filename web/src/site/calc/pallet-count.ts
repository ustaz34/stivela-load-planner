// How many pallets of one kind a vehicle takes: the question, the answer and what follows
// from the engine's layout.
import { RULES } from '../../data/rules'
import { cm } from '../../format'
import type { Group, Vec3, Vehicle } from '../../model'
import type { Capacity, Carton } from '../../state/advice'
import type { Call } from './ask'
import { vehicle } from './fleet'
import { oneOf, within } from './share'

export type PalletKind = 'euro' | 'sanayi' | 'kare' | 'ozel'
/** Length and width of the usual pallets, mm. */
export const PALLETS: { kind: Exclude<PalletKind, 'ozel'>; name: string; plan: [number, number] }[] = [
  { kind: 'euro', name: '80 × 120 cm (euro palet)', plan: [1200, 800] },
  { kind: 'sanayi', name: '100 × 120 cm (sanayi paleti)', plan: [1200, 1000] },
  { kind: 'kare', name: '110 × 110 cm', plan: [1100, 1100] },
]

export interface Question {
  pallet: PalletKind
  /** Length and width of one's own pallet, mm. */
  own: [number, number]
  /** With the goods on it, mm. */
  height: number
  weight: number
  stack: boolean
  /** Room between pallets, mm. */
  gap: number
  vehicle: string
  /** The vehicles of the page. */
  ids: string[]
}

export interface Load {
  count: number
  /** The weight, not the floor, sets the count. */
  heavy: boolean
  layout: Group[]
  /** From the first pallet to the last, along the vehicle, mm. */
  length: number
  perLayer: number
  layers: number
}

export interface Answer {
  here: Load
  /** The same without any room between the pallets; absent when the count is the same. */
  bare?: Load
  all: { id: string; count: number; bare: number; heavy: boolean }[]
}

export const planOf = (q: Question): [number, number] => PALLETS.find(p => p.kind === q.pallet)?.plan ?? q.own
export const sizeOf = (q: Question): Vec3 => [...planOf(q), q.height]
export const palletOf = (q: Question): Carton => ({ size: sizeOf(q), weight: q.weight, turn: 'upright', topLoad: null, floorOnly: !q.stack, pallet: true })

/** Clear height of the opening goods are brought in through; where there is no door of its own,
 *  the height inside. Pallets that stand on one another are no higher than that, which the
 *  engine sees to. */
export const doorOf = (v: Vehicle) => Math.min(v.inner[2], v.door?.[1] ?? v.inner[2])
/** The highest pallet of which two go one on top of the other: both have to pass the door.
 *  Whole centimetres, in mm. */
export const twoHigh = (v: Vehicle) => Math.floor(doorOf(v) / 20) * 10
/** The rule in the words of every page that states it. */
export const twoHighRule = () =>
  `İki palet üst üste konacaksa ikisi birlikte kapıdan geçmelidir: paletli yükseklik 20’ ve 40’ konteynerde en çok ${cm(twoHigh(vehicle('cnt-40dc')))} cm, 40’ HC’de ${cm(twoHigh(vehicle('cnt-40hc')))} cm olabilir.`

/** A question out of an address (calc/share.tsx): what the fields would take, or null. The
 *  vehicles of the page, `ids`, are never taken from the address. */
export function read(raw: any, ids: string[]): Question | null {
  const { pallet, own, height, weight, stack, gap, vehicle: id } = raw
  const fits = Array.isArray(own) && own.length === 2 && within(own[0], 300, 3000) && within(own[1], 300, 2500)
    && within(height, 100, 3000) && within(weight, 0, 5000) && within(gap, 0, 100) && typeof stack === 'boolean'
  if (!fits || !oneOf<PalletKind>(pallet, ['euro', 'sanayi', 'kare', 'ozel']) || !oneOf(id, ids)) return null
  return { pallet, own: [Math.round(own[0]!), Math.round(own[1]!)], height: Math.round(height), weight, stack, gap: Math.round(gap), vehicle: id, ids }
}

export function loadOf({ count, limitedByWeight, layout }: Capacity, gap: number): Load {
  const floor = layout.filter(g => g.pos[2] === 0)
  const length = layout.length ? Math.max(...layout.map(g => g.pos[0] + g.n[0] * g.unit[0])) - Math.min(...layout.map(g => g.pos[0])) - gap : 0
  return {
    count, heavy: limitedByWeight, layout, length,
    perLayer: floor.reduce((n, g) => n + g.n[0] * g.n[1], 0),
    layers: Math.max(0, ...layout.map(g => Math.round(g.pos[2] / g.unit[2]) + g.n[2])),
  }
}

export const fits = async (call: Call, id: string, q: Question, gap = q.gap) =>
  loadOf(await call<Capacity>('capacity', vehicle(id), { ...RULES, gap }, palletOf(q)), gap)

export async function answer(q: Question, call: Call): Promise<Answer> {
  const all = await Promise.all(q.ids.map(async id => {
    const here = await fits(call, id, q)
    return { id, here, bare: q.gap ? await fits(call, id, q, 0) : here }
  }))
  const mine = all[Math.max(0, q.ids.indexOf(q.vehicle))]
  return {
    here: mine.here,
    bare: mine.bare.count !== mine.here.count ? mine.bare : undefined,
    all: all.map(r => ({ id: r.id, count: r.here.count, bare: r.bare.count, heavy: r.here.heavy })),
  }
}

/** Why not a single pallet gets in. */
export function refusal(q: Pick<Question, 'height' | 'weight'>, v: Vehicle) {
  const high = doorOf(v)
  if (q.height > high) return { why: 'height' as const, limit: high }
  if (q.weight > v.payload) return { why: 'weight' as const, limit: v.payload }
  return { why: 'floor' as const, limit: 0 }
}

// How many cartons go on a pallet, and what that means for a vehicle. The pallets are built by
// the same function of the engine as in the program ("Kolileri palete diz"), with the same rules.
import { RULES } from '../../../data/rules'
import type { Group, Turn, Vec3 } from '../../../model'
import type { PalletType, Palletized } from '../../../state/pallets'
import type { Capacity, Change } from '../../../state/advice'
import { count } from '../../../model'
import type { Call } from '../../calc/ask'
import { vehicle } from '../../calc/fleet'
import { oneOf, within } from '../../calc/share'

export interface Question {
  /** Outside of the full carton, mm. */
  size: Vec3; weight: number; turn: Turn
  pallet: PalletType
  /** Highest total height with the pallet, mm. */
  height: number
  /** Most weight of goods on one pallet, kg. */
  most: number
  overhang: number
}

export interface Stacked {
  /** Cartons on one pallet; 0 when not even one goes on it. */
  per: number
  /** The pallet as the engine built it. */
  build: Palletized['builds'][number] | null
  reason: 'tooBig' | 'tooHeavy' | 'noRoom' | null
}

export interface Way {
  id: string
  pallets: number
  /** The vehicle's weight limit ends it before its room does. */
  heavy: boolean
  /** Cartons without pallets in the same vehicle. */
  loose: number
  layout: Group[]
}

export interface Answer extends Stacked {
  ways: Way[]
  /** Sizes close to this one of which more go on the pallet, best first. */
  better: { size: Vec3; count: number; volume: number }[]
}

export const VEHICLES = ['semi-tente-136', 'cnt-40dc'] as const
/** The name of a pallet of one's own size. */
export const OWN_PALLET = 'Özel palet'
/** What the fields take beside the pallet types: a pallet of one's own, cm and kg. */
export const OWN_SIDES = [[20, 300], [20, 300], [1, 50]] as const
export const OWN_WEIGHT = 200
export const ownPallet = (size: Vec3, weight: number): PalletType => ({ name: OWN_PALLET, size, weight, rated: 5000, stacked: null })

/** A question out of an address (calc/share.tsx): what the fields would take, or null. A pallet
 *  of a known kind is taken from `types`, never from the address. */
export function read(raw: any, types: PalletType[]): Question | null {
  const { size, weight, turn, pallet, height, most, overhang } = raw
  const fits = Array.isArray(size) && size.length === 3 && size.every(s => within(s, 100, 3000)) && within(weight, 0, 2000)
    && within(height, 300, 3000) && within(most, 1, 5000) && within(overhang, 0, 30)
  if (!fits || !oneOf<Turn>(turn, ['upright', 'any'])) return null
  const own = pallet?.name === OWN_PALLET && Array.isArray(pallet.size) && pallet.size.length === 3
    && OWN_SIDES.every(([min, max], i) => within(pallet.size[i], min * 10, max * 10)) && within(pallet.weight, 0, OWN_WEIGHT)
  // The engine counts in whole millimetres.
  const chosen = types.find(t => t.name === pallet?.name) ?? (own ? ownPallet(pallet.size.map(Math.round) as Vec3, pallet.weight) : null)
  return chosen ? { size: size.map(Math.round) as Vec3, weight, turn, pallet: chosen, height: Math.round(height), most, overhang: Math.round(overhang) } : null
}
/** Cartons offered to the engine: far more than a pallet of sizes from 10 cm can take. */
const PLENTY = 20_000
/** The same neighbourhood as on the page about containers. */
const NEAR = { range: 30, step: 5, height: 0, volume: [-0.02, 0.05] }

export const cartonItem = (q: Question, qty: number) => ({ id: 'koli', name: 'Koli', size: q.size, weight: q.weight, qty, turn: q.turn, topLoad: null, floorOnly: false, stop: 0, kind: 'carton' as const })
export const palletOf = (q: Question): PalletType => ({ ...q.pallet, rated: Math.min(q.pallet.rated, q.most) })

export async function stacked(call: Call, q: Question): Promise<Stacked> {
  const load = { name: '', items: [cartonItem(q, PLENTY)], stops: [], fleet: [], rules: RULES }
  // The strength counts only for cartons with a known limit on top, and these have none.
  const rules = { pallet: palletOf(q), height: q.height, overhang: q.overhang, gap: 0, strength: 1, stack: null, items: [0] }
  const out = await call<Palletized>('palletize', load, rules, 2000)
  if (out.left.length) return { per: 0, build: null, reason: out.left[0].reason }
  const pieces = (b: Palletized['builds'][number]) => b.groups.reduce((n, g) => n + count(g), 0)
  // The full pallet comes first; what is left of the plenty makes a second one.
  const build = out.builds.reduce((a, b) => (pieces(b) > pieces(a) ? b : a))
  return { per: pieces(build), build, reason: null }
}

async function way(call: Call, id: string, q: Question, s: Stacked): Promise<Way> {
  const v = vehicle(id)
  const loose = await call<Capacity>('capacity', v, RULES, { size: q.size, weight: q.weight, turn: q.turn, topLoad: null, floorOnly: false })
  if (!s.build) return { id, pallets: 0, heavy: false, loose: loose.count, layout: [] }
  const on = await call<Capacity>('capacity', v, RULES, { size: s.build.size, weight: s.build.gross, turn: 'upright', topLoad: 0, floorOnly: true })
  return { id, pallets: on.count, heavy: on.limitedByWeight, loose: loose.count, layout: on.layout }
}

/** Nearby carton sizes that put more on the pallet. The engine looks for them in a room of the
 *  pallet's size; every one that is shown is then built as a pallet and counted again. */
async function nearby(call: Call, q: Question, s: Stacked): Promise<Answer['better']> {
  const p = palletOf(q), [l, w, h] = p.size
  if (!s.per || (s.per + 1) * q.weight > p.rated) return []
  const room = { id: '', name: '', kind: 'rigid', inner: [l + 2 * q.overhang, w + 2 * q.overhang, q.height - h], door: null, payload: p.rated, tare: 0, blocked: [], axles: { type: 'none' }, body: { front: 0, side: 0, rear: 0, mu: 0.3 } }
  const found = await call<Change[]>('bestChanges', room, { ...RULES, useAxles: false }, { size: q.size, weight: q.weight, turn: q.turn, topLoad: null, floorOnly: false }, NEAR, 6, 0, 1)
  const out: Answer['better'] = []
  for (const c of found) {
    if (out.length === 3) break
    const n = (await stacked(call, { ...q, size: c.size })).per
    if (n > s.per) out.push({ size: c.size, count: n, volume: c.volume })
  }
  return out.sort((a, b) => b.count - a.count)
}

export async function answer(q: Question, call: Call): Promise<Answer> {
  const s = await stacked(call, q)
  const ways = await Promise.all(VEHICLES.map(id => way(call, id, q, s)))
  return { ...s, ways, better: await nearby(call, q, s) }
}

/** Layers from the bottom up: for every level the pieces that stand there, seen from above. */
export function layers(build: NonNullable<Stacked['build']>) {
  const at = new Map<number, { x: number; y: number; w: number; d: number; h: number }[]>()
  for (const g of build.groups) for (let i = 0; i < g.n[0]; i++) for (let j = 0; j < g.n[1]; j++) for (let k = 0; k < g.n[2]; k++) {
    const z = g.pos[2] + k * g.unit[2]
    if (!at.has(z)) at.set(z, [])
    at.get(z)!.push({ x: g.pos[0] + i * g.unit[0], y: g.pos[1] + j * g.unit[1], w: g.unit[0], d: g.unit[1], h: g.unit[2] })
  }
  return [...at].sort((a, b) => a[0] - b[0]).map(([z, pieces]) => ({ z, pieces: pieces.sort((a, b) => a.x - b.x || a.y - b.y) }))
}

/** Whether some cartons stand and others lie, so that the pallet has no common layers. */
export const uneven = (build: NonNullable<Stacked['build']>) => new Set(build.groups.map(g => g.unit[2])).size > 1

/** Layers that look the same from above, drawn once: "1.–6. kat". */
export function drawn(build: NonNullable<Stacked['build']>) {
  const out: { from: number; to: number; pieces: ReturnType<typeof layers>[number]['pieces']; key: string }[] = []
  layers(build).forEach((l, i) => {
    const key = l.pieces.map(p => [p.x, p.y, p.w, p.d].join()).join(';'), last = out.at(-1)
    if (last?.key === key) last.to = i + 1
    else out.push({ from: i + 1, to: i + 1, pieces: l.pieces, key })
  })
  return out
}

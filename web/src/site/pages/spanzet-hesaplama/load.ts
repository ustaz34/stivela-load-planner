// The question of the page and everything it is answered with: one piece in a road vehicle,
// secured by straps over the top. The calculation is the program's own (`securing`).
import { num } from '../../../format'
import type { Group, Vec3 } from '../../../model'
import { beside, framed, lashable, type Cross, type Reason, type Securing, type Strap, type Tables, type Why } from '../../../ui/lashing/answer'
import type { Call } from '../../calc/ask'
import { vehicle as body } from '../../calc/fleet'
import { oneOf, within } from '../../calc/share'

/** Road vehicles over 3.5 t: EN 12195-1. Containers and vans follow other rules. */
export const VEHICLES = ['semi-tente-136', 'semi-mega-136', 'semi-kutu-1362', 'semi-frigo-1331', 'rigid-2ax-12t', 'rigid-2ax-18t', 'rigid-3ax-26t'] as const
export const FLOORS = [['plywood', 'Kontrplak ya da laminat'], ['aluminium', 'Oluklu alüminyum'], ['steel', 'Paslanmaz çelik sac']] as const
export const UNDERS = [['sawn', 'Ahşap palet, biçilmiş kereste'], ['planed', 'Rendelenmiş ahşap'], ['plastic', 'Plastik palet'], ['crate', 'Çelik kasa']] as const

export interface Question {
  weight: number
  /** Length along the vehicle, width, height, mm. */
  size: Vec3
  vehicle: string
  floor: (typeof FLOORS)[number][0]
  under: (typeof UNDERS)[number][0]
  /** Floor not swept, or ice and snow on it. */
  dirty: boolean
  mats: boolean
  /** From the label of the strap, daN. */
  stf: number
  lc: number
  /** The load stands against the front wall. */
  front: boolean
  /** The straps hook into a perforated side frame, not into the rings. */
  frame: boolean
}

export const FIRST: Question = { weight: 3000, size: [3600, 2000, 2000], vehicle: 'semi-tente-136', floor: 'plywood', under: 'sawn', dirty: false, mats: false, stf: 250, lc: 1600, front: false, frame: false }

/** Friction pair of the engine's table. */
export const pairOf = (q: Pick<Question, 'floor' | 'under'>) => {
  const floor = { plywood: 'plywood', aluminium: 'grooved_aluminium', steel: 'stainless_steel' }[q.floor]
  return `${{ sawn: 'sawn_wood', planed: 'planed_wood', plastic: 'plastic_pallet', crate: 'steel_crate' }[q.under]}__${floor}`
}

/** What the program keeps with a shipment for the same calculation. */
export const chosen = (q: Question) => ({ pair: pairOf(q), mats: q.mats ? 'floor' : 'none', clean: !q.dirty, stf: q.stf, lc: q.lc, ...(q.frame && { frame: true }) }) as const

/** What the fields take: kg, the sides in cm, STF and LC in daN. */
export const LIMITS = { weight: [50, 40_000], sides: [[20, 1360], [20, 260], [10, 300]], stf: [100, 1000], lc: [1000, 10_000] } as const

/** A question out of an address (calc/share.tsx): what the fields would take, or null. */
export function read({ weight, size, vehicle, floor, under, dirty, mats, stf, lc, front, frame }: Question): Question | null {
  const fits = within(weight, ...LIMITS.weight) && size.length === 3 && LIMITS.sides.every(([min, max], i) => within(size[i], min * 10, max * 10))
    && within(stf, ...LIMITS.stf) && within(lc, ...LIMITS.lc) && [dirty, mats, front, frame].every(x => typeof x === 'boolean')
  return fits && oneOf(vehicle, VEHICLES) && oneOf(floor, FLOORS.map(f => f[0])) && oneOf(under, UNDERS.map(u => u[0]))
    ? { weight, size: [...size], vehicle, floor, under, dirty, mats, stf, lc, front, frame: frame && framed(body(vehicle)) } : null
}

/** Room that stays free at the doors, mm, so that the rear wall is never counted unasked. */
const ROOM = 400

/** Why the calculation is not made at all, as a sentence that says what to change. */
export function refusal(q: Question): string {
  const v = body(q.vehicle), [L, W, H] = v.inner, [l, w, h] = q.size
  if (q.weight > v.payload) return `Yük bu aracın taşıyabileceğinden ağır: en çok ${num(v.payload)} kg. Ağırlığı ya da aracı değiştirin.`
  if (l > L - ROOM) return `Yükün boyu en çok ${num((L - ROOM) / 10, 1)} cm olabilir. Kasayı boydan boya dolduran yükü programda planlayın.`
  if (w > W) return `Yük bu araca enine sığmıyor: kasa genişliği ${num(W / 10, 1)} cm.`
  if (h > H) return `Yük bu araca yükseklikte sığmıyor: kasa yüksekliği ${num(H / 10, 1)} cm.`
  return ''
}

/** Where the piece stands: in the middle of the width, at the front wall or in the middle. */
export function place(q: Question): Group {
  const [L, W] = body(q.vehicle).inner, [l, w] = q.size
  return { item: 0, pos: [q.front ? 0 : Math.round((L - l) / 2), Math.round((W - w) / 2), 0], unit: q.size, n: [1, 1, 1] }
}

export async function secured(q: Question, call: Call): Promise<Securing> {
  const load = { items: [{ name: 'Yük', size: q.size, weight: q.weight, qty: 1, kind: 'crate' }], stops: [], fleet: [{ vehicle: body(q.vehicle) }] }
  return await call<Securing>('securing', load, { fleet: 0, groups: [place(q)] , stats: EMPTY }, chosen(q))
}
const EMPTY = { weight: 0, weightFill: 0, pieces: 0, volume: 0, fill: 0, cog: [0, 0, 0], length: 0, axles: [], issues: [] }

/** Straps to put on, or null where straps over the top do not do it. */
export const straps = (s: Securing) => (lashable(s.states[0], s.pairs) ? s.states[0].count : null)

export interface Answer {
  refuse: string
  /** null: straps over the top do not hold this load. */
  count: number | null
  by: Reason
  /** Straps each direction asks for by itself: braking, curve, starting, tipping. */
  each: [number, number, number, number]
  mu: number
  alpha: number
  /** What the front wall makes of the load, and the force it takes, daN. */
  wall: Why
  wallForce: number
  wallLeast: number
  /** A side wall or the rear wall carries part of the number. */
  otherWalls: boolean
  pairs: number
  /** The lashing points are those of a perforated side frame. */
  frame: boolean
  /** Fewer lashing points lie beside the load than straps have to go over it. */
  near: { need: number; have: number } | null
  /** Strength of one lashing point of this vehicle, daN. */
  point: number
  /** Straps over the top push harder than the load allows, or run too flat. */
  flat: boolean
  nearTilt: boolean
  straps: Strap[]
  group: Group | null
  /** Force to brace against towards the doors, daN, and diagonal lashings instead of straps. */
  bar: number
  cross: Cross | null
  /** The same load with one thing changed: straps, or null. */
  withMats: number | null
  atWall: number | null
  /** With the other kind of lashing points. */
  withFrame: number | null
  /** Measures of the engine's advice that lead to a number. */
  ways: { id: 'ratchet' | 'loops' | 'sweep'; most: number; value: number }[]
}

const NONE = { count: null, by: 'none', each: [0, 0, 0, 0], mu: 0, alpha: 0, wall: 'gap', wallForce: 0, wallLeast: 0, otherWalls: false, pairs: 0, frame: false, near: null, point: 0, flat: false, nearTilt: false, straps: [], group: null, bar: 0, cross: null, withMats: null, atWall: null, withFrame: null, ways: [] } satisfies Omit<Answer, 'refuse'>

export async function answer(q: Question, call: Call): Promise<Answer> {
  const refuse = refusal(q)
  if (refuse) return { ...NONE, refuse }
  const [s, other, moved, framed] = await Promise.all([q, { ...q, mats: !q.mats }, { ...q, front: !q.front }, { ...q, frame: !q.frame }].map(x => secured(x, call)))
  const t = s.states[0], n = (r: Reason) => t.counts.find(c => c[0] === r)?.[1] ?? 0, count = straps(s)
  return {
    refuse: '',
    count, by: t.by,
    each: [n('front'), n('side'), n('rear'), Math.max(n('tiltFront'), n('tiltSide'), n('tiltRear'))],
    mu: t.sections[0].mu, alpha: t.sections[0].alpha,
    wall: t.front.why, wallForce: Math.round(t.front.force * 100), wallLeast: t.front.least,
    otherWalls: t.checks.some(c => c.dir !== 'front' && c.by === 'wall' && c.wall > 0),
    pairs: s.pairs, frame: s.frame, near: count === null && t.count <= s.pairs ? beside(t) : null, point: s.point,
    flat: t.notes.some(x => x.code === 'flat'), nearTilt: t.notes.some(x => x.code === 'nearTilt'),
    straps: count === null ? [] : t.straps,
    group: place(q),
    bar: t.checks.some(c => c.dir === 'rear' && c.kind !== 'tilt' && c.by === 'none' && c.need > 0) ? t.bar : 0, cross: t.cross[0] ?? null,
    withMats: straps(other), atWall: straps(moved), withFrame: straps(framed),
    ways: s.advice.filter(a => (a.id === 'ratchet' || a.id === 'loops' || a.id === 'sweep') && a.bearable && a.fits && a.most <= s.pairs)
      .map(a => ({ id: a.id as 'ratchet', most: a.most, value: a.value })),
  }
}

/** Friction factor of a choice, from the engine's table. */
export const friction = (tables: Tables, q: Pick<Question, 'floor' | 'under'>) => tables.pairs.find(p => p.id === pairOf(q))!.mu!

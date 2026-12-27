// Loading metres of a list of goods: the haulier's formula, and the length the goods really
// take up in a curtainsider, as the engine lays them down.
import { baseOf } from '../../../data/bases'
import { RULES } from '../../../data/rules'
import { count, type Group, type Load, type Plan, type Rules, type Vehicle } from '../../../model'
import type { Capacity, Carton } from '../../../state/advice'
import { newGoods, type Goods } from '../../../state/doc'
import type { Call } from '../../calc/ask'
import { vehicle } from '../../calc/fleet'
import { within } from '../../calc/share'

export interface Row {
  /** mm; no height is as good as any that still allows the stacking. */
  length: number
  width: number
  height: number | null
  /** One piece, kg. */
  weight: number
  qty: number
  /** Pieces on top of each other, the one on the floor included. */
  stack: number
}

export interface Question { rows: Row[]; perLdm: number; perM3: number }

/** Width of the trailer that the formula divides by, mm. */
export const WIDTH = 2400
export const TRAILER = 'semi-tente-136'
export const MOST_ROWS = 8
export const MOST_PIECES = 400

export const FIRST: Question = { rows: [{ length: 1200, width: 800, height: 1500, weight: 300, qty: 6, stack: 1 }], perLdm: 1750, perM3: 333 }
/** Pieces that the formula counts far too short. */
export const WIDE: Row = { length: 1300, width: 1300, height: 1200, weight: 250, qty: 6, stack: 1 }

const whole = (v: unknown, min: number, max: number) => within(v, min, max) && Number.isInteger(v)

/** A question out of an address (calc/share.tsx): what the fields would take, or null. */
export function read({ rows, perLdm, perM3 }: Question): Question | null {
  if (!Array.isArray(rows) || !rows.length || rows.length > MOST_ROWS || !within(perLdm, 0, 3000) || !within(perM3, 0, 1000)) return null
  const taken = rows.map(({ length, width, height, weight, qty, stack }) => {
    const fits = whole(length, 50, 13600) && whole(width, 50, 3000) && (height === null || whole(height, 10, 3000))
    return fits && within(weight, 0, 25000) && whole(qty, 1, MOST_PIECES) && whole(stack, 1, 10) ? { length, width, height, weight, qty, stack } : null
  })
  return taken.every(r => r !== null) ? { rows: taken as Row[], perLdm, perM3 } : null
}

/** How many pieces really stand on each other: no more than the trailer loads in height. The
 *  engine that lays them down keeps to the same, so nothing is billed from a stack it cannot build. */
export const layers = (r: Row) => (r.height === null ? r.stack : Math.max(1, Math.min(r.stack, Math.floor(floor().inner[2] / r.height))))

/** Loading metres of one row. */
export const ldmOf = (r: Row) => (r.qty * r.length * r.width) / WIDTH / layers(r) / 1000
const volumeOf = (r: Row) => (r.height === null ? 0 : (r.qty * r.length * r.width * r.height) / 1e9)

export interface Sum {
  ldm: number
  weight: number
  /** m³ of the rows that have a height. */
  volume: number
  /** A row lacks its height, so the volume is not the whole. */
  partial: boolean
  /** What the three ways of charging come to, kg. */
  by: { weight: number; ldm: number; volume: number }
  chargeable: number
  basis: 'weight' | 'ldm' | 'volume'
}

export function sum({ rows, perLdm, perM3 }: Question): Sum {
  const total = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0)
  const ldm = total(ldmOf), weight = total(r => r.qty * r.weight), volume = total(volumeOf)
  const by = { weight, ldm: ldm * perLdm, volume: volume * perM3 }
  const basis = (Object.keys(by) as (keyof typeof by)[]).reduce((a, b) => (by[b] > by[a] ? b : a))
  return { ldm, weight, volume, partial: rows.some(r => r.height === null), by, chargeable: by[basis], basis }
}

/** The trailer with nothing but its floor and height: weight and axles are another question. */
export function floor(): Vehicle {
  return { ...vehicle(TRAILER), axles: { type: 'none' }, payload: 1e6 }
}
export const PLAIN: Rules = { ...RULES, useAxles: false }

/** A row as the engine takes it. What stands on the base of a pallet is taken for one. */
export function goodsOf(r: Row): Pick<Goods, 'size' | 'weight' | 'qty' | 'turn' | 'topLoad' | 'floorOnly' | 'kind'> {
  const high = r.height ?? Math.floor(floor().inner[2] / r.stack)
  const weight = r.weight || 1
  return { size: [r.length, r.width, high], weight, qty: r.qty, turn: 'upright', topLoad: (r.stack - 1) * weight, floorOnly: r.stack === 1, kind: baseOf(r.length, r.width) < 0 ? 'carton' : 'pallet' }
}

export function loadOf(q: Question): Load {
  const items: Goods[] = []
  for (const r of q.rows) items.push(newGoods(items, { ...goodsOf(r), name: `Yük ${items.length + 1}` }))
  return { name: 'LDM', items, stops: [], fleet: [{ vehicle: floor(), count: null, cost: 1 }], rules: PLAIN }
}

/** Why a row can never be loaded, or nothing. */
export function tooBig(r: Row): 'height' | 'floor' | null {
  const [L, W, H] = floor().inner
  if ((r.height ?? 0) > H) return 'height'
  const lies = (a: number, b: number) => a <= L && b <= W
  return lies(r.length, r.width) || lies(r.width, r.length) ? null : 'floor'
}

/** What goes to the program: every trailer of the answer, the goods with the weights as typed,
 *  and what found no place. */
export function handed(q: Question, lay: Lay): { load: Load; plan: Plan } {
  const load = loadOf(q), items = load.items.map((g, i) => ({ ...g, weight: q.rows[i].weight }))
  const placed = (i: number) => lay.trailers.flatMap(t => t.groups).reduce((n, g) => n + (g.item === i ? count(g) : 0), 0)
  return {
    load: { ...load, items, rules: { ...RULES } },
    plan: {
      // The program counts the figures again.
      vehicles: lay.trailers.map(t => ({ fleet: 0, groups: t.groups, stats: null as never })),
      left: items.flatMap((g, i) => (g.qty > placed(i) ? [{ item: i, qty: g.qty - placed(i), reason: 'noRoom' as const }] : [])),
    },
  }
}

export interface Lay {
  /** The blocks in every trailer. */
  trailers: { groups: Group[]; length: number }[]
  /** Pieces that found no place. */
  left: number
}

/** How far the blocks reach from the front wall. */
export const reach = (groups: Group[]) => Math.max(0, ...groups.map(g => g.pos[0] + g.n[0] * g.unit[0]))

/** The first `n` pieces of the blocks, counted from the front wall and from the floor up. */
export function firstOf(groups: Group[], n: number): Group[] {
  const all: Group[] = []
  for (const g of groups) {
    for (let x = 0; x < g.n[0]; x++) for (let y = 0; y < g.n[1]; y++) for (let z = 0; z < g.n[2]; z++) {
      all.push({ item: g.item, unit: g.unit, n: [1, 1, 1], pos: [g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2] + z * g.unit[2]] })
    }
  }
  return all.sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1] || a.pos[2] - b.pos[2]).slice(0, n)
}

/** One kind of goods: the shortest trailer that still takes them, to the millimetre. */
export async function alone(r: Row, call: Call): Promise<Lay> {
  const v = floor(), { qty, kind, ...facts } = goodsOf(r), carton: Carton = { ...facts, pallet: kind === 'pallet' }
  const at = (length: number) => call<Capacity>('capacity', { ...v, inner: [length, v.inner[1], v.inner[2]] }, PLAIN, carton)
  const full = await at(v.inner[0])
  if (!full.count) return { trailers: [], left: qty }
  const whole = Math.ceil(qty / full.count) - 1, rest = qty - whole * full.count
  let lo = 0, hi = v.inner[0], best = full
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1, c = await at(mid)
    if (c.count >= rest) { hi = mid; best = c } else lo = mid
  }
  const part = (groups: Group[], n: number) => { const g = firstOf(groups, n); return { groups: g, length: reach(g) } }
  return { trailers: [...Array.from({ length: whole }, () => part(full.layout, full.count)), part(best.layout, rest)], left: 0 }
}

// What a vehicle can carry where, and what to do when a limit is missed. Plain arithmetic
// on the lines the engine gives for a vehicle (crates/loadplan-wasm/src/balance.rs):
//   base + perKg * W + perMoment * W * x <= max
// with the payload W in kg and its centre of gravity x in mm behind the front wall.
import { asBuilt, onPin, type Limits as Law } from '../../data/legal'
import { count, extent, type AxleGroup, type AxleLoad, type Group, type Item, type Stats, type Vehicle } from '../../model'

const SUPPORTS = ['steer', 'front', 'drive', 'rear', 'trailer'] as const
type Support = (typeof SUPPORTS)[number]

/** What sets a limit. The name of a group: the most it may carry. `lift-…`: it stays on the
 *  road. `leastSteer` and `leastDrive`: it carries a share of the weight. `forward` and `back`
 *  end the zone for the centre of gravity in a container. */
export type By = AxleGroup | `lift-${Support}` | 'leastSteer' | 'leastDrive' | 'forward' | 'back' | 'payload'
export interface Line { by: By; base: number; perKg: number; perMoment: number; max: number }

export const at = (l: Line, w: number, x: number) => l.base + l.perKg * w + l.perMoment * w * x

/** Least share of its own weight on the steering axle of a truck or a tractor. Not a limit of
 *  the law: Luxembourg's guide to load securing, 2025, p. 22. */
export const STEERED = 0.2

/** The engine says what a group may carry. What it has to carry follows from the same lines: no
 *  axle leaves the road, and the wheels that steer need weight to do so. Without the weight of
 *  the empty vehicle there is no telling. */
export function grounded(lines: Line[]): Line[] {
  const of = (by: By) => lines.find(l => l.by === by), gross = of('gross'), front = of('steer') ?? of('front'), drive = of('drive')
  if (!gross || !front || gross.base <= 0) return lines
  const sum = (by: By, ...parts: [number, Line][]): Line => {
    const add = (k: 'base' | 'perKg' | 'perMoment') => parts.reduce((n, [f, l]) => n + f * l[k], 0)
    return { by, base: add('base'), perKg: add('perKg'), perMoment: add('perMoment'), max: 0 }
  }
  return [
    ...lines,
    ...SUPPORTS.flatMap(s => { const l = of(s); return l ? [sum(`lift-${s}`, [-1, l])] : [] }),
    drive ? sum('leastSteer', [STEERED - 1, front], [STEERED, drive]) : sum('leastSteer', [STEERED, gross], [-1, front]),
  ]
}

/** The axle group that a limit speaks of. */
export function groupOf(by: By, axles: AxleLoad[]) {
  const names: string[] = by === 'leastSteer' ? ['steer', 'front'] : by === 'leastDrive' ? ['drive', 'rear'] : [by.replace('lift-', '')]
  return axles.find(a => names.includes(a.group))
}

/** Heaviest payload with its centre of gravity at `x`, and the limit that says so. */
export function most(lines: Line[], x: number): { kg: number; by: By } {
  let kg = Infinity, by: By = 'payload'
  for (const l of lines) {
    const k = l.perKg + l.perMoment * x
    if (k < 1e-9) continue
    const w = Math.max(0, (l.max - l.base) / k)
    if (w < kg - 1e-6) { kg = w; by = l.by }
  }
  return { kg, by }
}

export interface Piece { by: By; from: number; to: number }

/** The load distribution curve from the front wall to `length`, cut where the limit changes. */
export function curve(lines: Line[], length: number): Piece[] {
  const cuts = new Set([0, length])
  const cut = (x: number) => { if (x > 0 && x < length) cuts.add(x) }
  lines.forEach((l, i) => {
    const c = l.max - l.base
    // A limit that even the empty vehicle misses forbids any payload from here on.
    if (c <= 0 && l.perMoment) cut(-l.perKg / l.perMoment)
    for (const m of lines.slice(i + 1)) {
      const d = m.max - m.base, turn = c * m.perMoment - d * l.perMoment
      if (turn) cut((d * l.perKg - c * m.perKg) / turn)
    }
  })
  const xs = [...cuts].sort((a, b) => a - b), out: Piece[] = []
  for (let i = 1; i < xs.length; i++) {
    const { by } = most(lines, (xs[i - 1] + xs[i]) / 2), last = out[out.length - 1]
    if (last?.by === by) last.to = xs[i]
    else out.push({ by, from: xs[i - 1], to: xs[i] })
  }
  return out
}

export interface Zone { from: number; to: number; fromBy: By | null; toBy: By | null }

/** Where the centre of gravity of `w` kg may lie. null when no place will do. */
export function zone(lines: Line[], w: number, length: number): Zone | null {
  const z: Zone = { from: 0, to: length, fromBy: null, toBy: null }
  for (const l of lines) {
    const slope = l.perMoment * w, room = l.max - l.base - l.perKg * w
    if (Math.abs(slope) < 1e-9) { if (room < -1e-6) return null } else if (slope > 0) {
      if (room / slope < z.to) { z.to = room / slope; z.toBy = l.by }
    } else if (room / slope > z.from) { z.from = room / slope; z.fromBy = l.by }
  }
  return z.from <= z.to + 1e-6 ? z : null
}

/** Most the vehicle carries at all, and where the centre of gravity has to be for that. */
export function best(lines: Line[], length: number): { kg: number; from: number; to: number } {
  const xs = curve(lines, length).flatMap(p => [p.from + 1e-6, p.to - 1e-6])
  const kg = Math.max(...xs.map(x => most(lines, x).kg))
  const top = xs.filter(x => most(lines, x).kg > kg - 1)
  return { kg, from: Math.min(...top), to: Math.max(...top) }
}

// ------------------------------------------------------------------ findings

export interface Finding {
  by: By
  /** Too much on an axle or missing on it, kg. For containers mm too far out. */
  over: number
  /** false: good practice or a rule without a fine, not a limit of the road. */
  firm: boolean
}

/** `strict`: the law makes the least share on the driven axles binding. */
export interface Limits { lines: Line[]; strict: boolean }

const firm = (by: By, m: Limits) => (by === 'leastDrive' ? m.strict : by !== 'leastSteer' && by !== 'forward' && by !== 'back')

/** The limits of the road, without good practice. */
export const binding = (m: Limits) => m.lines.filter(l => firm(l.by, m))

const ends = (m: Limits) => m.lines.filter(l => l.by === 'forward' || l.by === 'back')

/** The limits of the road and, in a container, the place around the middle that the code asks for. */
export const legal = (m: Limits) => [...binding(m), ...ends(m)]

/** What no arrangement may miss: the limits of the road and, in a container, twice the way from
 *  the middle that the code allows. */
export const must = (m: Limits) => [...binding(m), ...ends(m).map(l => ({ ...l, perKg: l.perKg - ALONG }))]

/** Every limit the load misses, the binding ones first. */
export function findings(m: Limits, s: Pick<Stats, 'weight' | 'cog'>): Finding[] {
  if (s.weight <= 0) return []
  const out: Finding[] = []
  for (const l of m.lines) {
    let over = at(l, s.weight, s.cog[0]) - l.max, hard = firm(l.by, m)
    if (l.by === 'forward' || l.by === 'back') {
      // The zone in a container is a matter of distance, not of weight. Twice as far out as
      // the code allows is where the checker calls the container unsafe to lift.
      const perLength = Math.abs(l.perMoment)
      over /= perLength * s.weight
      hard = (over - 0.05) * perLength > ALONG
    }
    if (over > 0.5) out.push({ by: l.by, over, firm: hard })
  }
  const has = (by: By) => out.some(f => f.by === by), gross = out.find(f => f.by === 'gross')
  return out
    // An axle that leaves the road has no share to speak of.
    .filter(f => !(f.by === 'leastSteer' && (has('lift-steer') || has('lift-front'))) && !(f.by === 'leastDrive' && (has('lift-drive') || has('lift-rear'))))
    // The payload is another word for the total weight once the law has lowered it.
    .filter(f => !(f.by === 'payload' && gross && Math.abs(f.over - gross.over) < 1))
    .sort((a, b) => Number(b.firm) - Number(a.firm))
}

/** Whether sliding the whole load by `by` mm, minus towards the front wall, breaks a limit
 *  that is kept now, or makes one worse. */
export function worsens(m: Limits, s: Pick<Stats, 'weight' | 'cog'>, by: number) {
  const now = findings(m, s)
  return findings(m, { weight: s.weight, cog: [s.cog[0] + by, s.cog[1], s.cog[2]] }).some(f => f.over > (now.find(g => g.by === f.by)?.over ?? 0) + 0.5)
}

// ------------------------------------------------------------------ what is aboard

export interface Leg {
  /** Index of the stop that was served last. null: at departure. */
  stop: number | null
  groups: Group[]
  /** Set when the goods left are those loaded first: the 3D view can show them alone. */
  first: number | null
}

/** Departure and every stop after which other goods are still in the vehicle. */
export function legsOf(load: { items: Pick<Item, 'stop'>[]; stops: unknown[] }, groups: Group[]): Leg[] {
  const legs: Leg[] = [{ stop: null, groups, first: null }]
  for (let stop = 0; stop < load.stops.length; stop++) {
    const before = legs[legs.length - 1].groups
    const rest = groups.filter(g => load.items[g.item].stop > stop)
    if (!rest.length) break
    if (rest.length === before.length) continue
    legs.push({ stop, groups: rest, first: rest.every((g, i) => g === groups[i]) ? rest.length : null })
  }
  return legs
}

/** Names of the goods aboard whose weight is not fully known, in the order of the list. A pallet
 *  that the program built weighs something even when its cartons have no weight. */
export function unweighed(items: Pick<Item, 'name' | 'weight' | 'built'>[], groups: Pick<Group, 'item'>[]): string[] {
  const aboard = new Set(groups.map(g => g.item))
  return items.filter((g, i) => aboard.has(i) && (!g.weight || g.built?.goods.some(x => !x.weight))).map(g => g.name)
}

// ------------------------------------------------------------------ advice

export type Advice =
  /** The whole load has room to slide this far, mm; plus is towards the doors. */
  | { do: 'slide'; by: number }
  /** Part of the load changes places: `kg` over `by` mm, or `kg2` over half as far. kg2 is 0
   *  where no set of whole pieces weighs that. */
  | { do: 'move'; kg: number; by: number; kg2: number; by2: number }
  /** One whole piece slides by `by` mm, plus is towards the doors. */
  | { do: 'piece'; piece: number; by: number }
  /** Two pieces change places along the vehicle. */
  | { do: 'swap'; a: number; b: number }
  /** The pieces stand one behind the other in this order, front wall first; the first begins
   *  `from` mm behind the wall. */
  | { do: 'order'; pieces: number[]; from: number }
  /** Neither one piece nor two that change places bring the load inside its limits. `sure`: nor
   *  does any order of them. */
  | { do: 'stuck'; sure?: boolean }
  /** No arrangement helps: this much has to come off. */
  | { do: 'less'; kg: number; most: number; from: number; to: number }

const roundUp = (v: number, step: number) => Math.ceil(v / step - 1e-9) * step
/** Nobody puts down a load more exactly than this, mm. */
const EXACT = 20
/** How far to go for something that lacks `need` mm to a zone `wide` mm across: whole centimetres
 *  where that ends inside, then millimetres. */
export const wayInto = (need: number, wide: number) => [10, 1].map(step => roundUp(need, step)).find(far => far <= need + wide) ?? Math.round(need)

/** Room for the whole load to slide, to the front wall and to the doors. Where boxes such as
 *  wheel arches stand in the hold, nothing is said to slide. */
const roomTo = (s: Pick<Stats, 'length'>, v: Pick<Vehicle, 'inner' | 'blocked'>, front: number) => (v.blocked.length ? [0, 0] : [front, v.inner[0] - s.length])

/** Share of a limit that should stay free, because goods rarely weigh exactly what a list says.
 *  Our own mark. */
export const SPARE = 0.02

/** The same limits, but with that share to spare on every axle whose load depends on where the
 *  goods stand. `rows` as shown to the user: the tractor may stand for the kingpin. */
export const roomy = (m: Limits, rows: Pick<Row, 'by' | 'max'>[]): Limits => ({ ...m, lines: m.lines.map(l => {
  const row = l.perMoment ? rows.find(r => r.by === l.by || (l.by === 'kingpin' && r.by === 'tractor')) : undefined
  return row ? { ...l, max: l.max - SPARE * row.max } : l
}) })

// ------------------------------------------------------------------ whole pieces

/** Something that moves in one piece: where it stands on the floor, mm, and what it weighs.
 *  `loose` goods, such as a load spread over the floor, can be moved in parts instead. */
export interface Unit { x: number; y: number; dx: number; dy: number; kg: number; loose?: boolean; /** The goods at the bottom. */ item?: number; /** Where it leaves the vehicle. */ stop?: number }

/** More than this many boxes are as good as sand: any weight can be picked from them. */
const BOXES = 500
/** The most pieces that are tried one by one and two by two. */
const TRIED = 60
/** The most pieces that are called by their names, and whose every order is tried. */
const NAMED = 6

/** The stacks of a load: pieces that stand on one another move together. null for a load of so
 *  many pieces that there is no need to count them. */
export function stacks(groups: Group[], items: (Pick<Item, 'weight'> & Partial<Pick<Item, 'stop'>>)[]): Unit[] | null {
  if (groups.reduce((n, g) => n + count(g), 0) > BOXES) return null
  let out: Unit[] = []
  for (const g of [...groups].sort((a, b) => a.pos[2] - b.pos[2])) {
    const [ux, uy] = g.unit, [nx, ny, nz] = g.n
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      let s: Unit = { x: g.pos[0] + i * ux, y: g.pos[1] + j * uy, dx: ux, dy: uy, kg: items[g.item].weight * nz, item: g.item, ...(items[g.item].stop === undefined ? {} : { stop: items[g.item].stop }) }
      // Whatever it rests on or reaches over joins it, and what that reaches over after it.
      for (;;) {
        const k = out.findIndex(o => o.x < s.x + s.dx && s.x < o.x + o.dx && o.y < s.y + s.dy && s.y < o.y + o.dy)
        if (k < 0) break
        const [o] = out.splice(k, 1), x = Math.min(o.x, s.x), y = Math.min(o.y, s.y)
        s = { ...o, x, y, dx: Math.max(o.x + o.dx, s.x + s.dx) - x, dy: Math.max(o.y + o.dy, s.y + s.dy) - y, kg: o.kg + s.kg }
      }
      out = [...out, s]
    }
  }
  return out
}

/** What some whole pieces weigh together, from `least` to `most`: the lightest such set that is
 *  found, 0 for none. Goods in parts weigh what is asked. */
export function picked(pieces: Unit[], least: number, most: number) {
  if (pieces.some(p => p.loose && p.kg >= least)) return least
  // Sums closer than this are one, so that hundreds of odd weights stay few.
  const step = Math.max(1, least / 2000), sums = new Map<number, number>([[0, 0]])
  let found = 0
  for (const p of pieces) {
    for (const s of [...sums.values()]) {
      const t = s + p.kg
      if (t >= least - 1e-6 && t <= most + 1e-6 && (!found || t < found)) found = t
      if (t < least && !sums.has(Math.floor(t / step))) sums.set(Math.floor(t / step), t)
    }
  }
  return found
}

type Room = { from: number; to: number }
const over = (a: Unit, b: Unit) => a.x < b.x + b.dx - 0.5 && b.x < a.x + a.dx - 0.5 && a.y < b.y + b.dy - 0.5 && b.y < a.y + a.dy - 0.5
/** How many pieces stand between the doors and one that leaves before them. */
const barred = (all: Unit[]) => all.reduce((n, a) => n + all.filter(b => (a.stop ?? 0) > (b.stop ?? 0) && a.x > b.x && a.y < b.y + b.dy - 0.5 && b.y < a.y + a.dy - 0.5).length, 0)

/** One piece slid, or two that change places, so that the centre of gravity comes into the zone,
 *  give or take half a millimetre but never past `end`, where a limit is broken. A piece is only
 *  put where nothing else stands, goods spread over the floor aside, and not in the way of one
 *  that leaves before it. */
function whole(pieces: Unit[], z: Room, end: Room, s: Pick<Stats, 'weight' | 'cog'>, { inner, blocked }: Pick<Vehicle, 'inner' | 'blocked'>): Advice | null {
  if (pieces.length > TRIED) return null
  const L = inner[0], w = s.weight, x = s.cog[0]
  const boxes = blocked.map(b => ({ x: b[0], y: b[1], dx: b[3], dy: b[4], kg: 0 }))
  const now = barred(pieces)
  const free = (p: Unit, others: Unit[]) => p.x >= -0.5 && p.x + p.dx <= L + 0.5 && ![...others, ...boxes].some(o => !(o as Unit).loose && over(p, o))
  const good = (moved: number) => { const at = x + moved / w; return at >= Math.max(z.from - 0.5, end.from - 0.05) && at <= Math.min(z.to + 0.5, end.to + 0.05) }
  let slid: { piece: number; by: number } | null = null
  pieces.forEach((p, i) => {
    if (p.loose || p.kg <= 0) return
    const rest = pieces.filter((_, k) => k !== i), least = ((z.from - x) * w) / p.kg, most = ((z.to - x) * w) / p.kg
    // The nearest place in the zone, or just past whatever stands there.
    const tries = [least, most, ...[...rest, ...boxes].flatMap(o => [o.x + o.dx - p.x, o.x - p.x - p.dx])]
    for (const t of tries) {
      // Rounded to whole centimetres, into the zone rather than short of it.
      for (const by of [Math.ceil(t / 10 - 1e-6) * 10, Math.floor(t / 10 + 1e-6) * 10]) {
        if (by && (!slid || Math.abs(by) < Math.abs(slid.by)) && good(p.kg * by) && free({ ...p, x: p.x + by }, rest) && barred([...rest, { ...p, x: p.x + by }]) <= now) slid = { piece: i, by }
      }
    }
  })
  if (slid) return { do: 'piece', ...(slid as { piece: number; by: number }) }
  let swap: { a: number; b: number; far: number } | null = null
  for (let a = 0; a < pieces.length; a++) for (let b = a + 1; b < pieces.length; b++) {
    const p = pieces[a], q = pieces[b], far = Math.abs(q.x - p.x)
    if (p.loose || q.loose || (swap && far >= swap.far)) continue
    const rest = pieces.filter((_, k) => k !== a && k !== b), P = { ...p, x: q.x }, Q = { ...q, x: p.x }
    if (good(p.kg * (P.x - p.x) + q.kg * (Q.x - q.x)) && !over(P, Q) && free(P, rest) && free(Q, rest) && barred([...rest, P, Q]) <= now) swap = { a, b, far }
  }
  return swap ? { do: 'swap', a: (swap as { a: number }).a, b: (swap as { b: number }).b } : null
}

/** Pieces one behind the other so that the centre of gravity comes into the zone, with as few as
 *  possible out of their turn. What is spread over the floor stays where it is. */
function ordered(pieces: Unit[], z: Room, { inner }: Pick<Vehicle, 'inner'>): Advice | null {
  const row = pieces.flatMap((p, i) => (p.loose ? [] : [i])).sort((a, b) => pieces[a].x - pieces[b].x), w = pieces.reduce((n, p) => n + p.kg, 0)
  const rest = pieces.reduce((n, p) => n + (p.loose ? p.kg * (p.x + p.dx / 2) : 0), 0), spare = inner[0] - row.reduce((n, i) => n + pieces[i].dx, 0), now = barred(pieces)
  if (row.length < 2 || row.length > NAMED || spare < -0.5) return null
  let found: { pieces: number[]; from: number; moved: number } | null = null
  const visit = (order: number[], left: number[]): void => {
    if (left.length) { for (const i of left) visit([...order, i], left.filter(k => k !== i)); return }
    let at = 0, sum = rest, mine = 0
    const placed = order.map(i => { const p = { ...pieces[i], x: at }; sum += p.kg * (at + p.dx / 2); mine += p.kg; at += p.dx; return p })
    // Slid by a millimetre, the row takes the centre of all goods with it by its share of the weight.
    const share = mine / w, least = Math.max(0, (z.from - sum / w) / share), most = Math.min(Math.max(0, spare), (z.to - sum / w) / share)
    if (!(least <= most + 0.05) || barred(placed) > now) return
    const from = least > 0 ? wayInto(least, most - least) : 0, moved = order.filter((i, k) => i !== row[k]).length
    if (!found || moved < found.moved || (moved === found.moved && from < found.from)) found = { pieces: order, from, moved }
  }
  visit([], row)
  return found && { do: 'order', pieces: (found as { pieces: number[] }).pieces, from: (found as { from: number }).from }
}
/** Whether pieces can only stand one behind the other, in any order: then `ordered` has tried all
 *  there is. */
const single = (pieces: Unit[], { inner, blocked }: Pick<Vehicle, 'inner' | 'blocked'>) =>
  !blocked.length && pieces.length <= NAMED && pieces.every((p, i) => (p.stop ?? 0) === (pieces[0].stop ?? 0) && (p.loose || pieces.every((q, k) => k === i || q.loose || p.dy + q.dy > inner[1] + 0.5)))

/** Where the pieces stand once the advice is followed. null: it names no place for them. */
export function followed(pieces: Unit[], a: Advice): Unit[] | null {
  if (a.do === 'slide') return pieces.map(p => ({ ...p, x: p.x + a.by }))
  if (a.do === 'piece') return pieces.map((p, i) => (i === a.piece ? { ...p, x: p.x + a.by } : p))
  if (a.do === 'swap') return pieces.map((p, i) => (i === a.a ? { ...p, x: pieces[a.b].x } : i === a.b ? { ...p, x: pieces[a.a].x } : p))
  if (a.do !== 'order') return null
  const at = new Map<number, number>()
  a.pieces.reduce((x, i) => { at.set(i, x); return x + pieces[i].dx }, a.from)
  return pieces.map((p, i) => ({ ...p, x: at.get(i) ?? p.x }))
}
/** Centre of gravity of pieces along the vehicle, mm. */
export const centre = (pieces: Unit[]) => pieces.reduce((n, p) => n + p.kg * (p.x + p.dx / 2), 0) / pieces.reduce((n, p) => n + p.kg, 0)

// ------------------------------------------------------------------ advice on the whole

/** What brings the load inside its limits. `front` is the free length before the load, `easy`
 *  the limits with some weight to spare: they are aimed for where there is room for it.
 *  `pieces` are what the load consists of; without them it is taken to be divisible at will. */
export function advise(m: Limits, s: Pick<Stats, 'weight' | 'cog' | 'length'>, vehicle: Pick<Vehicle, 'inner' | 'blocked'>, front: number, easy = m, pieces: Unit[] | null = null): Advice | null {
  const length = vehicle.inner[0], w = s.weight, x = s.cog[0]
  if (!findings(m, s).length) return null
  const zones = (...of: Line[][]) => of.map(l => zone(l, w, length)).filter(z => z !== null)
  // Good practice gives way when it cannot be had together with what is binding.
  const good = zones(easy.lines, m.lines).filter(z => z.to - z.from >= EXACT), all = good.length ? good : zones(must(easy), must(m))
  if (!all.length) {
    const b = best(must(m), length)
    // Where the vehicle could take this weight, or more, there is nothing to take off: saying
    // "take off 0 kg" or less would be nonsense.
    if (w - b.kg < 0.5) return { do: 'stuck' }
    return { do: 'less', kg: roundUp(w - b.kg, w - b.kg < 1000 ? 10 : 50), most: b.kg, from: b.from, to: b.to }
  }
  const away = (z: Zone) => (x < z.from ? z.from - x : x > z.to ? z.to - x : 0)
  if (all.some(z => !away(z))) return null
  /** The way of the whole load into the first of these zones that there is room for. */
  const slid = (into: Zone[]): Advice | null => {
    for (const z of into) {
      const by = away(z), need = Math.abs(by), free = roomTo(s, vehicle, front)[by > 0 ? 1 : 0]
      if (by && need <= free) return { do: 'slide', by: Math.sign(by) * Math.min(free, wayInto(need, z.to - z.from)) }
    }
    return null
  }
  const aimed = slid(all)
  if (aimed) return aimed
  // Where there is no room for good practice, the shorter way to the limits of the road is still
  // better than taking the load apart.
  const broken = findings(m, s).some(f => f.firm), road = broken ? zones(legal(easy), legal(m)) : [], edge = broken ? zones(must(easy), must(m)) : []
  const onRoad = () => slid([...road, ...edge])
  const z = all[0], by = away(z), way = Math.sign(by)
  // Half the loaded length is about the farthest that goods can change places.
  const metres = Math.max(2, Math.min(6, Math.round((s.length - front) / 2000)))
  /** Round and always up, so that following the advice is enough, but not past the zone. */
  const least = (d: number) => {
    const kg = (w * Math.abs(by)) / d, across = (w * (z.to - z.from)) / d
    return roundUp(kg, [100, 50, 10].find(step => roundUp(kg, step) - kg <= Math.min(across, kg / 10)) ?? 1)
  }
  const move = { do: 'move' as const, kg: least(metres * 1000), by: way * metres * 1000, kg2: least(metres * 500), by2: way * metres * 500 }
  if (!pieces) return onRoad() ?? move
  // A weight that is asked for must exist as whole pieces that can go so far, and be a part of the
  // load: the round figure, a tenth more at most, and otherwise what some pieces weigh that still
  // ends inside the zone.
  const exists = (round: number, d: number) => {
    const free = pieces.filter(p => p.loose || (p.x + way * d >= -0.5 && p.x + p.dx + way * d <= length + 0.5)), part = (kg: number) => (kg < w - 0.5 ? kg : 0)
    return part(picked(free, round, round * 1.1)) ? round : Math.round(part(picked(free, (w * Math.abs(by)) / d, (w * (Math.abs(by) + z.to - z.from)) / d)))
  }
  move.kg2 = exists(move.kg2, metres * 500)
  move.kg = exists(move.kg, metres * 1000)
  if (!move.kg && move.kg2) Object.assign(move, { kg: move.kg2, by: move.by2, kg2: 0 })
  const there = pieces.length > 1 && move.kg > 0
  // With a handful of pieces the name of one says more than a weight and a distance.
  if (there && pieces.length > NAMED) return onRoad() ?? move
  const end = zone(must(m), w, length) ?? z, first = <T>(of: Zone[], way: (z: Zone) => T | null) => { for (const x of of) { const a = way(x); if (a) return a } return null }
  const into = (of: Zone[]) => first(of, x => whole(pieces, x, end, s, vehicle)), row = (of: Zone[]) => (vehicle.blocked.length ? null : first(of, x => ordered(pieces, x, vehicle)))
  // Goods spread over the floor can be moved in part, the others only as they are.
  const lone = pieces.length > 1 && single(pieces, vehicle), parts = pieces.some(p => p.loose), fits = pieces.reduce((n, p) => n + (p.loose ? 0 : p.dx), 0) <= length + 0.5
  return into(all) ?? onRoad() ?? into(road) ?? into(edge) ?? row([...all, ...road, ...edge]) ?? (there && (!lone || parts) ? move : { do: 'stuck', ...(lone && fits && !parts ? { sure: true } : {}) })
}

/** The shortest way, mm, that the whole load has to slide so that no leg of the trip misses one
 *  of these limits; plus is towards the doors. null when there is none or no need for it. */
function push(lines: Line[], legs: Pick<Stats, 'weight' | 'cog' | 'length'>[], vehicle: Pick<Vehicle, 'inner' | 'blocked'>, front: number): number | null {
  const [ahead, behind] = roomTo(legs[0], vehicle, front)
  let from = -ahead, to = behind
  for (const s of legs) {
    const z = zone(lines, s.weight, vehicle.inner[0])
    from = Math.max(from, z ? z.from - s.cog[0] : Infinity)
    to = Math.min(to, z ? z.to - s.cog[0] : -Infinity)
  }
  const by = from > 0 ? roundUp(from, 10) : to < 0 ? -roundUp(-to, 10) : 0
  return by && by >= from && by <= to ? by : null
}

/** How far to slide a load that misses a limit on some leg of the trip, so that all are kept. */
export function shift(m: Limits, legs: Pick<Stats, 'weight' | 'cog' | 'length'>[], vehicle: Pick<Vehicle, 'inner' | 'blocked'>, front: number, easy = m): number | null {
  for (const lines of [easy.lines, m.lines, must(easy), must(m)]) {
    const by = push(lines, legs, vehicle, front)
    if (by) return by
  }
  return null
}

/** The front wall holds nothing that does not touch it, mm. */
const TOUCHES = 50

/** For a load that keeps to its limits but only just: how far to slide it for some weight to
 *  spare on the whole trip. A load that stands against the front wall is not taken off it for
 *  that, the wall is worth more. */
export function loosen(easy: Limits, legs: Pick<Stats, 'weight' | 'cog' | 'length'>[], vehicle: Pick<Vehicle, 'inner' | 'blocked'>, front: number): number | null {
  const by = push(easy.lines, legs, vehicle, front)
  return by && (by < 0 || front >= TOUCHES) ? by : null
}

// ------------------------------------------------------------------ figures for the eye

/** Weight, centre of gravity and axle loads with these blocks aboard. The same sums as the
 *  engine's (crates/loadplan-core/src/stats.rs), for pictures that change with every frame. */
export function aboard(groups: Group[], items: Pick<Item, 'weight'>[], gap: number, axles: AxleLoad[], lines: Line[]): Pick<Stats, 'weight' | 'cog' | 'axles'> {
  let weight = 0
  const m: [number, number, number] = [0, 0, 0]
  for (const g of groups) {
    const w = items[g.item].weight * count(g), d = extent(g)
    weight += w
    for (const k of [0, 1, 2] as const) m[k] += w * (g.pos[k] + d[k] / 2 - (k < 2 ? gap / 2 : 0))
  }
  const cog = m.map(v => (weight > 0 ? v / weight : 0)) as Stats['cog']
  return { weight, cog, axles: axles.map(a => { const l = lines.find(l => l.by === a.group); return l ? { ...a, load: at(l, weight, cog[0]) } : a }) }
}

/** What rests on one group. `tractor`: the tractor with its share of the trailer. */
export interface Row { by: AxleGroup | 'tractor'; axles: number; empty: number; load: number; max: number }

const ORDER: Row['by'][] = ['steer', 'front', 'drive', 'rear', 'kingpin', 'tractor', 'trailer', 'gross']

/** One row for each limit, from front to back. Where the law for the tractor as a whole holds
 *  the kingpin down, the tractor is shown instead of the pin. */
export function rowsOf(v: Vehicle, s: Pick<Stats, 'axles'>, law: Law): Row[] {
  const a = v.axles, own = asBuilt(v).axles, most = law.tractor?.kg
  return s.axles
    .map(({ group, axles, empty, load, max }): Row => {
      if (group !== 'kingpin' || a.type !== 'semi' || own.type !== 'semi' || !most || onPin(a, most) > (own.maxKingpin ?? Infinity)) return { by: group, axles, empty, load, max }
      const tare = a.tareSteer + a.tareDrive
      return { by: 'tractor', axles: 1 + (a.driveAxles ?? 1), empty: tare, load: tare + load - empty, max: most }
    })
    .sort((x, y) => ORDER.indexOf(x.by) - ORDER.indexOf(y.by))
}

/** Whether the empty weight on an axle is missing. What is shown there is then only its share of
 *  the load, and no limit of the law can be compared with it. */
export const bare = ({ axles }: Pick<Stats, 'axles'>) => axles.some(a => a.axles > 0 && a.empty <= 0)

/** The share of the total weight that a load has to leave on the driven axles, as the engine
 *  holds it (crates/loadplan-core/src/axle.rs, drive_share): the law's `least`, or, where the empty
 *  vehicle misses that already, a tenth of a percent below what it has empty. `short` is that case. */
export function askedShare({ axles }: Pick<Stats, 'axles'>, least: number): { share: number; empty: number; short: boolean } {
  const d = groupOf('leastDrive', axles), gross = groupOf('gross', axles)
  const empty = d && gross && gross.empty > 0 ? d.empty / gross.empty : least
  return empty < least ? { share: Math.max(0, empty - 0.001), empty, short: true } : { share: least, empty, short: false }
}

/** Share of the total weight on the driven axles. */
export function driveShare(s: Pick<Stats, 'axles'>) {
  const gross = groupOf('gross', s.axles), d = groupOf('leastDrive', s.axles)
  return gross && d ? { value: d.load / gross.load, load: d.load, gross: gross.load, by: d.group, axles: d.axles } : null
}

/** Share of a truck's or a tractor's own weight on the axle that steers. */
export function steerShare({ axles }: Pick<Stats, 'axles'>) {
  const front = groupOf('leastSteer', axles), drive = groupOf('drive', axles), gross = groupOf('gross', axles)
  return front && gross ? { value: front.load / (drive ? front.load + drive.load : gross.load), tractor: !!drive } : null
}

/** Our own suggestion for the offset to the side, as a share of the width: the CTU Code only
 *  asks for "close to the half width". */
export const ASIDE = 0.05
/** CTU Code: offset along a container as a share of its length. */
export const ALONG = 0.05

/** How far the load leans, plus is to the right, and whether good practice minds. The CTU Code
 *  wants the centre of gravity below half the height of the hold. */
export function lean({ inner: [, W, H] }: Pick<Vehicle, 'inner'>, { cog: [, y, z] }: Pick<Stats, 'cog'>) {
  const aside = y - W / 2
  return { aside, lopsided: Math.abs(aside) > ASIDE * W, high: z > H / 2 }
}

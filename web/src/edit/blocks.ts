// Moving blocks by hand: where a block comes to rest, what it lines up with, how it turns.
// Plain geometry in millimetres, without the page and without the engine.
import type { Group, Item, Vec3 } from '../model'
import { extent } from '../model'

export interface Box { a: Vec3; b: Vec3 }

export interface Room {
  size: Vec3
  /** Room kept beside every piece; it is part of a block's length and width. */
  gap: number
  blocked: Box[]
  /** Least share of a base that has to rest on something. */
  support: number
  /** Height difference that still counts as level. */
  level: number
}

export const boxOf = (g: Group): Box => {
  const e = extent(g)
  return { a: [...g.pos], b: [g.pos[0] + e[0], g.pos[1] + e[1], g.pos[2] + e[2]] }
}

export const at = (p: Vec3, e: Vec3): Box => ({ a: [...p], b: [p[0] + e[0], p[1] + e[1], p[2] + e[2]] })

export const clash = (p: Box, q: Box) => [0, 1, 2].every(k => p.a[k] < q.b[k] && q.a[k] < p.b[k])

/** Common floor area of two boxes. */
export const overlap = (p: Box, q: Box) =>
  Math.max(0, Math.min(p.b[0], q.b[0]) - Math.max(p.a[0], q.a[0])) * Math.max(0, Math.min(p.b[1], q.b[1]) - Math.max(p.a[1], q.a[1]))

/** Share of the base of `b` that rests on the floor or on level tops. */
export function support(b: Box, others: Box[], level: number): number {
  if (b.a[2] <= level) return 1
  const area = (b.b[0] - b.a[0]) * (b.b[1] - b.a[1])
  return others.reduce((s, o) => (Math.abs(o.b[2] - b.a[2]) <= level ? s + overlap(b, o) : s), 0) / area
}

/** Height at which something with this footprint comes to rest when let down from above. */
export function rest(e: Vec3, x: number, y: number, others: Box[]): number {
  const foot = at([x, y, 0], e)
  return others.reduce((z, o) => (overlap(foot, o) > 0 ? Math.max(z, o.b[2]) : z), 0)
}

export type Fault = 'outside' | 'clash' | 'blocked' | 'floating' | null

/** What is wrong with a block at its place, if anything. */
export function fault(b: Box, others: Box[], room: Room): Fault {
  if (b.a.some(v => v < 0) || b.b[0] > room.size[0] + room.gap || b.b[1] > room.size[1] + room.gap || b.b[2] > room.size[2]) return 'outside'
  if (room.blocked.some(o => clash(b, o))) return 'blocked'
  if (others.some(o => clash(b, o))) return 'clash'
  return support(b, others, room.level) + 1e-9 < room.support ? 'floating' : null
}

export interface Place { pos: Vec3; fault: Fault }

/** Nearest good place for a block of size `e` around (x, y): it lines up with walls and
 *  neighbours within `reach` and is let down onto whatever lies below. */
export function settle(e: Vec3, x: number, y: number, others: Box[], room: Room, reach = 150): Place {
  const lines = (k: 0 | 1, want: number) => {
    // A block that is larger than the hold stands against the wall and sticks out.
    const most = Math.max(0, room.size[k] + room.gap - e[k])
    const keep = Math.max(0, Math.min(most, want))
    const all = [keep, 0, most]
    for (const o of [...others, ...room.blocked]) all.push(o.b[k], o.a[k] - e[k], o.a[k], o.b[k] - e[k])
    return [...new Set(all.map(Math.round))]
      .filter(v => v >= 0 && v <= most && (Math.abs(v - want) <= reach || v === Math.round(keep)))
      .sort((p, q) => Math.abs(p - want) - Math.abs(q - want))
      .slice(0, 12)
  }
  const solid = [...others, ...room.blocked]
  let best: (Place & { score: number }) | null = null
  const xs = lines(0, x), ys = lines(1, y)
  /** Whether the block leans on a wall or a neighbour along this direction. */
  const touching = (k: 0 | 1, b: Box) => {
    if (b.a[k] === 0 || b.b[k] === room.size[k] + room.gap) return true
    const side = k === 0 ? 1 : 0
    return solid.some(o => (o.b[k] === b.a[k] || o.a[k] === b.b[k]) && o.b[2] > b.a[2] && o.a[2] < b.b[2] && o.a[side] < b.b[side] && b.a[side] < o.b[side])
  }
  for (const px of xs) for (const py of ys) {
    const b = at([px, py, rest(e, px, py, solid)], e)
    const f = fault(b, others, room)
    // Close to the hand first; places that touch something win over free ones.
    let score = Math.hypot(px - x, py - y)
    if (!touching(0, b)) score += reach * 0.6
    if (!touching(1, b)) score += reach * 0.6
    if (f === 'floating') score += reach * 6
    else if (f) score += reach * 20
    if (!best || score < best.score) best = { pos: b.a, fault: f, score }
  }
  return { pos: best!.pos, fault: best!.fault }
}

/** First good place from the front wall on, for goods that are put in without pointing.
 *  `allows` rules out places for reasons that are not a matter of geometry. */
export function nook(e: Vec3, others: Box[], room: Room, allows: (b: Box) => boolean = () => true): Vec3 | null {
  const solid = [...others, ...room.blocked]
  const lines = (k: 0 | 1) => {
    const most = room.size[k] + room.gap - e[k]
    return [...new Set([0, most, ...solid.map(o => o.b[k]), ...solid.map(o => o.a[k] - e[k])])].filter(v => v >= 0 && v <= most).sort((p, q) => p - q)
  }
  const ys = lines(1)
  for (const x of lines(0)) {
    let best: Vec3 | null = null
    for (const y of ys) {
      const z = rest(e, x, y, solid)
      if ((!best || z < best[2]) && !fault(at([x, y, z], e), others, room) && allows(at([x, y, z], e))) best = [x, y, z]
    }
    if (best) return best
  }
  return null
}

/** How far a block can slide in one direction before it touches something. */
export function push(b: Box, axis: 0 | 1, way: 1 | -1, others: Box[], room: Room): number {
  const e = [0, 1, 2].map(k => b.b[k] - b.a[k])
  let to = way > 0 ? Math.max(0, room.size[axis] + room.gap - e[axis]) : 0
  const side = axis === 0 ? 1 : 0
  for (const o of [...others, ...room.blocked]) {
    if (o.a[2] >= b.b[2] || b.a[2] >= o.b[2] || o.a[side] >= b.b[side] || b.a[side] >= o.b[side]) continue
    if (way > 0 && o.a[axis] >= b.b[axis]) to = Math.min(to, o.a[axis] - e[axis])
    if (way < 0 && o.b[axis] <= b.a[axis]) to = Math.max(to, o.b[axis])
  }
  return to
}

/** Slides a block until something is in the way, by at most `by`, and lets it down there.
 *  It never climbs onto a neighbour. */
export function slide(b: Box, axis: 0 | 1, by: number, others: Box[], room: Room): Vec3 {
  const most = push(b, axis, by > 0 ? 1 : -1, others, room)
  const to = [...b.a] as Vec3
  to[axis] = Math.round(by > 0 ? Math.min(b.a[axis] + by, most) : Math.max(b.a[axis] + by, most))
  return letDown(b, to, others, room)
}

/** The same place, but down on whatever lies below the block's present height. */
export function letDown(b: Box, to: Vec3, others: Box[], room: Room): Vec3 {
  const e = [0, 1, 2].map(k => b.b[k] - b.a[k]) as Vec3
  return [to[0], to[1], rest(e, to[0], to[1], [...others, ...room.blocked].filter(o => o.b[2] <= b.a[2] + room.level))]
}

/** Next height above or below at which the block could rest without moving sideways. */
export function lift(b: Box, way: 1 | -1, others: Box[], room: Room): number | null {
  const tall = b.b[2] - b.a[2]
  const all = [0, ...[...others, ...room.blocked].filter(o => overlap(b, o) > 0).map(o => o.b[2])]
    .filter(z => z + tall <= room.size[2] && (way > 0 ? z > b.a[2] : z < b.a[2]))
  return all.length ? (way > 0 ? Math.min(...all) : Math.max(...all)) : null
}

/** Every way the block may lie: the six turns of a box, as far as the goods allow them. */
export function turns(g: Group, item: Item, gap: number): Group[] {
  const own: Vec3 = [g.unit[0] - gap, g.unit[1] - gap, g.unit[2]]
  const orders: Vec3[] = item.turn === 'fixed' ? [[0, 1, 2]] : item.turn === 'upright' ? [[0, 1, 2], [1, 0, 2]] : [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]]
  const seen = new Set<string>()
  return orders.flatMap(o => {
    const piece = o.map(k => own[k]) as Vec3
    const n = o.map(k => g.n[k]) as Vec3
    const key = [...piece, ...n].join()
    if (seen.has(key)) return []
    seen.add(key)
    return [{ ...g, unit: [piece[0] + gap, piece[1] + gap, piece[2]] as Vec3, n }]
  })
}

/** The next way round after the present one that `fits`, or the block as it is. Pressing again
 *  and again goes through all of them. */
export function turned(g: Group, item: Item, gap: number, fits: (g: Group) => boolean = () => true): Group {
  // A fixed order, whichever way the block lies now.
  const key = (q: Group) => [q.unit[2], ...q.unit, ...q.n].map(v => String(v).padStart(7, '0')).join()
  const all = turns(g, item, gap).sort((a, b) => (key(a) < key(b) ? -1 : 1))
  const now = all.findIndex(q => key(q) === key(g))
  for (let k = 1; k <= all.length; k++) {
    const q = all[(now + k) % all.length]
    if (key(q) !== key(g) && fits(q)) return q
  }
  return g
}

/** Part of a block to take hold of, seen from one of its pieces. */
export type Grip = 'piece' | 'stack' | 'layer' | 'block'

/** Cuts a part out of a block. Whatever is taken lies on top or stands free above, so the
 *  rest of the block keeps its footing. */
export function cut(g: Group, grip: Grip, piece: Vec3): { part: Group; rest: Group[] } {
  const [nx, ny, nz] = g.n
  const [from, n]: [Vec3, Vec3] =
    grip === 'piece' ? [[piece[0], piece[1], nz - 1], [1, 1, 1]]
      : grip === 'stack' ? [[piece[0], piece[1], 0], [1, 1, nz]]
        : grip === 'layer' ? [[0, 0, nz - 1], [nx, ny, 1]]
          : [[0, 0, 0], [nx, ny, nz]]
  return carve(g, from, n)
}

/** Takes the run of pieces `from .. from + n` out of a block. */
export function carve(g: Group, from: Vec3, n: Vec3): { part: Group; rest: Group[] } {
  const piece = (f: Vec3, m: Vec3): Group => ({ item: g.item, unit: [...g.unit], n: [...m], pos: [g.pos[0] + f[0] * g.unit[0], g.pos[1] + f[1] * g.unit[1], g.pos[2] + f[2] * g.unit[2]] })
  const rest: Group[] = []
  let lo: Vec3 = [0, 0, 0], hi: Vec3 = [...g.n]
  // Cut away what lies beyond the part: below and above first, so that rows stay long.
  for (const k of [2, 0, 1] as const) {
    if (from[k] > lo[k]) { const m = hi.map((v, i) => (i === k ? from[k] - lo[k] : v - lo[i])) as Vec3; rest.push(piece(lo, m)) }
    const end = from[k] + n[k]
    if (end < hi[k]) { const f = [...lo] as Vec3; f[k] = end; const m = hi.map((v, i) => (i === k ? hi[k] - end : v - lo[i])) as Vec3; rest.push(piece(f, m)) }
    lo = [...lo] as Vec3; hi = [...hi] as Vec3
    lo[k] = from[k]; hi[k] = end
  }
  return { part: piece(from, n), rest }
}

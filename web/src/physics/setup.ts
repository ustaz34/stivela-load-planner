// What the test is told about the plan on the stage: every piece as a body with its real
// size and mass, the walls with the force at which they give way, friction and straps.
// Metres, kilograms, newtons, in hold coordinates (x front wall to doors, y left to right, z up).
import type { Group, Item, Kind, Vec3, Vehicle } from '../model'
import { count } from '../model'
import { basis } from '../scene/cargo'
import { layoutOf } from '../scene/layout'
import { G, type Move } from './drive'

/** Bodies the test works with. Above that, neighbours of a block are joined, and so they are
 *  when more than this many stand behind each other: every one of them gives way by a few
 *  millimetres, and all of it together would look like a load that slides. */
export const MOST = 2500
const ROW = 30

export type Ground = 'plywood' | 'grooved' | 'steel' | 'mat' | 'dirty' | 'oily'
export const GROUNDS: Ground[] = ['plywood', 'grooved', 'steel', 'mat', 'dirty', 'oily']

/** Friction factor between floor and goods (sources: research/kaynaklar.md): EN 12195-1:2010
 *  annex B where it knows the pair. Cartons, and drums on plywood, are not in the table: 0.3 is
 *  the most the CTU Code allows then. The last two rows are the rules for a floor that was not
 *  swept or carries ice, and for one with oil or grease. */
export const FLOOR: Record<Ground, Record<Kind, number>> = {
  plywood: { pallet: 0.45, crate: 0.45, carton: 0.3, drum: 0.3 },
  grooved: { pallet: 0.4, crate: 0.4, carton: 0.3, drum: 0.3 },
  steel: { pallet: 0.3, crate: 0.3, carton: 0.3, drum: 0.2 },
  mat: { pallet: 0.6, crate: 0.6, carton: 0.6, drum: 0.6 },
  dirty: { pallet: 0.2, crate: 0.2, carton: 0.2, drum: 0.2 },
  oily: { pallet: 0.1, crate: 0.1, carton: 0.1, drum: 0.1 },
}

export const floorOf = (o: Pick<Options, 'ground' | 'mu'>): Record<Kind, number> => (o.mu ? { pallet: o.mu, crate: o.mu, carton: o.mu, drum: o.mu } : FLOOR[o.ground])

/** Friction between two pieces is the smaller of their two figures: cardboard on cardboard
 *  0.5, sawn wood on stretch film 0.3, smooth painted steel 0.2 (same source). */
export const PIECE: Record<Kind, number> = { carton: 0.5, pallet: 0.3, crate: 0.3, drum: 0.2 }

/** Shares of the test load that the walls hold, and that load in kg. */
export interface Walls { front: number; side: number; rear: number; load: number }

export interface Options {
  move: Move
  /** g */
  acc: number
  /** km/h */
  speed: number
  ground: Ground
  /** One friction factor for all goods on the floor, when somebody chose it. */
  mu?: number | null
  /** Mats between the tiers as well. */
  layers?: boolean
  /** Walls the goods lean on because the void in front of them is filled. */
  fill?: Side[]
  straps: number
  /** Tension of a strap after tightening, daN. */
  tension: number
  /** Places of the straps in metres from the front wall, when somebody worked them out, and the
   *  edge profiles that spread them over their neighbours. */
  places?: number[] | null
  profiles?: number[] | null
  /** Strength of the walls when it is not the one of the vehicle's own record. */
  walls?: Walls | null
}

export interface Body {
  /** Centre and size along the hold axes. */
  c: Vec3
  d: Vec3
  m: number
  /** Pieces in it. */
  n: number
  kind: Kind
  /** A single drum is round about this axis. */
  round?: 0 | 1 | 2
}

export type Side = 'front' | 'left' | 'right' | 'rear'

/** A piece of a wall that can give way on its own. */
export interface Panel {
  side: Side
  /** Middle of the inner face, and half its size along the wall and in height. */
  c: Vec3
  half: [number, number]
  /** Newtons at which it gives way; Infinity stands firm. */
  force: number
  /** Filled void between the goods and the wall, metres. The face is then that of the filling. */
  fill?: number
}

export interface Setup {
  bodies: Body[]
  hold: Vec3
  /** Height of the floor above the road, and what is behind the front wall. */
  bed: number
  nose: number
  /** The body of the vehicle has a firm roof. */
  roof: boolean
  panels: Panel[]
  blocked: { c: Vec3; d: Vec3 }[]
  floor: Record<Kind, number>
  piece: Record<Kind, number>
  move: Move
  acc: number
  speed: number
  /** Places of the straps along the hold, length of the edge protectors below each of them;
   *  tension in newtons. */
  straps: number[]
  profiles: number[]
  tension: number
}

/** Where the single pieces are inside the bodies, in the order the stage has them. */
export interface Pieces {
  /** Body, and place of the piece's centre relative to the body's centre. */
  body: Int32Array
  off: Float32Array
  /** Block of the plan the piece belongs to. */
  group: Int32Array
}

const MM = 0.001
/** A piece without weight would have no inertia, kg. */
const LIGHT = 0.05
/** What a body bears from a strap for every kilogram it weighs, newtons. Under more than that
 *  the solver presses light pieces through each other. */
export const PRESS = 400
/** Width of a strap, metres, and the distance it keeps from the end of a row, mm. */
const STRAP = 0.05
const SEAM = 35

/** Size of a piece along the hold axes, metres. The gap around it stays free, as in the picture. */
function own(it: Item, unit: Vec3): { d: Vec3; up: 0 | 1 | 2 } {
  const e = basis(it.size, unit).elements
  const d = [0, 1, 2].map(r => (Math.abs(e[r]) * it.size[0] + Math.abs(e[4 + r]) * it.size[1] + Math.abs(e[8 + r]) * it.size[2]) * MM) as Vec3
  return { d, up: [0, 1, 2].findIndex(r => Math.abs(e[8 + r]) > 0.5) as 0 | 1 | 2 }
}

/** The blocks behind each other on every line along the hold that goes through the middle of
 *  a piece, each set of them once. */
function lines(groups: Group[]): number[][] {
  const out = new Map<string, number[]>()
  for (const a of groups) for (let y = 0; y < a.n[1]; y++) for (let z = 0; z < a.n[2]; z++) {
    const p = [0, a.pos[1] + (y + 0.5) * a.unit[1], a.pos[2] + (z + 0.5) * a.unit[2]]
    const on = groups.flatMap((b, i) => ([1, 2].every(x => p[x] > b.pos[x] && p[x] < b.pos[x] + b.n[x] * b.unit[x]) ? [i] : []))
    out.set(on.join(), on)
  }
  return [...out.values()]
}

/** How many neighbours in every direction become one body, so that all blocks together stay
 *  below `most`, no row is longer than `ROW` and no body has less than its `few` pieces, if
 *  there are as many. The finest blocks are joined first, along their shortest side. */
export function joining(groups: Group[], most = MOST, few: number[] = []): Vec3[] {
  const k = groups.map(() => [1, 1, 1] as Vec3), parts = (i: number) => groups[i].n.reduce((a, n, x) => a * Math.ceil(n / k[i][x]), 1)
  const thin = (i: number) => (k[i][0] < groups[i].n[0] ? k[i][0] * groups[i].unit[0] : Infinity)
  if (groups.reduce((a, g) => a + g.n[0], 0) > ROW) for (const line of lines(groups)) {
    while (line.reduce((a, i) => a + Math.ceil(groups[i].n[0] / k[i][0]), 0) > ROW) {
      const i = line.reduce((a, b) => (thin(b) < thin(a) ? b : a))
      if (thin(i) === Infinity) break
      k[i][0] = Math.min(groups[i].n[0], k[i][0] * 2)
    }
  }
  const join = (i: number) => {
    const g = groups[i]
    let best = -1
    for (const x of [0, 1, 2]) if (k[i][x] < g.n[x] && (best < 0 || k[i][x] * g.unit[x] < k[i][best] * g.unit[best])) best = x
    if (best >= 0) k[i][best] = Math.min(g.n[best], k[i][best] * 2)
    return best >= 0
  }
  few.forEach((f, i) => { while (k[i][0] * k[i][1] * k[i][2] < f && join(i)); })
  const n = groups.map((_, i) => parts(i))
  let sum = n.reduce((a, b) => a + b, 0)
  while (sum > most) {
    let i = 0
    for (let j = 1; j < n.length; j++) if (n[j] > n[i]) i = j
    if (!join(i)) break
    sum -= n[i]
    n[i] = parts(i)
    sum += n[i]
  }
  return k
}

/** `least`: what a body weighs at least, as long as there are pieces to join. */
export function bodiesOf(items: Item[], groups: Group[], most = MOST, least = 0): { bodies: Body[]; pieces: Pieces } {
  const total = groups.reduce((a, g) => a + count(g), 0)
  const pieces: Pieces = { body: new Int32Array(total), off: new Float32Array(total * 3), group: new Int32Array(total) }
  const bodies: Body[] = [], join = joining(groups, most, groups.map(g => least / Math.max(items[g.item].weight, LIGHT)))
  let first = 0
  groups.forEach((g, i) => {
    const it = items[g.item], k = join[i], { d, up } = own(it, g.unit)
    const m = Math.max(it.weight, LIGHT)
    const cells = [0, 1, 2].map(x => Math.ceil(g.n[x] / k[x]))
    const start = bodies.length
    for (let x = 0; x < cells[0]; x++) for (let z = 0; z < cells[2]; z++) for (let y = 0; y < cells[1]; y++) {
      const at = [x, y, z].map((q, a) => q * k[a]), n = at.map((q, a) => Math.min(k[a], g.n[a] - q)) as Vec3
      const size = n.map((q, a) => (q - 1) * g.unit[a] * MM + d[a]) as Vec3
      const c = at.map((q, a) => (g.pos[a] + q * g.unit[a]) * MM + size[a] / 2) as Vec3
      const all = n[0] * n[1] * n[2]
      bodies.push({ c, d: size, m: m * all, n: all, kind: it.kind, ...(it.kind === 'drum' && all === 1 ? { round: up } : {}) })
    }
    // The same order as eachPiece: x outside, then z, then y.
    let p = first
    for (let x = 0; x < g.n[0]; x++) for (let z = 0; z < g.n[2]; z++) for (let y = 0; y < g.n[1]; y++) {
      const b = start + (Math.floor(x / k[0]) * cells[2] + Math.floor(z / k[2])) * cells[1] + Math.floor(y / k[1])
      pieces.body[p] = b
      pieces.group[p] = i
      ;[x, y, z].forEach((q, a) => { pieces.off[p * 3 + a] = (g.pos[a] + q * g.unit[a]) * MM + d[a] / 2 - bodies[b].c[a] })
      p++
    }
    first = p
  })
  return { bodies, pieces }
}

/** The body each one stands on with most of its base, or -1 on the floor. */
export function standsOn(bodies: Setup['bodies']): Int32Array {
  const on = new Int32Array(bodies.length).fill(-1)
  // Tops sorted by height, so that only bodies that end just below are looked at.
  const tops = bodies.map((b, i) => ({ i, z: b.c[2] + b.d[2] / 2 })).sort((a, b) => a.z - b.z)
  bodies.forEach((b, i) => {
    const z = b.c[2] - b.d[2] / 2
    if (z < 0.02) return
    let lo = 0, hi = tops.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (tops[m].z < z - 0.02) lo = m + 1; else hi = m }
    let most = 0
    for (; lo < tops.length && tops[lo].z <= z + 0.02; lo++) {
      const o = bodies[tops[lo].i]
      const x = Math.min(b.c[0] + b.d[0] / 2, o.c[0] + o.d[0] / 2) - Math.max(b.c[0] - b.d[0] / 2, o.c[0] - o.d[0] / 2)
      const y = Math.min(b.c[1] + b.d[1] / 2, o.c[1] + o.d[1] / 2) - Math.max(b.c[1] - b.d[1] / 2, o.c[1] - o.d[1] / 2)
      if (x > 0 && y > 0 && x * y > most) { most = x * y; on[i] = tops[lo].i }
    }
  })
  return on
}

/** Walls hold a part of the payload's weight (EN 12642). Code L walls also have an upper limit. */
const MOST_L = { front: 50_000, rear: 31_000 }
/** What a curtain with laths holds before it bulges, N per m²: next to nothing. */
const CURTAIN = 40

/** A wall that is counted as holding nothing. */
export const weak = (p: Panel) => p.force < CURTAIN * 1.01 * 4 * p.half[0] * p.half[1]

const curtain = (v: Vehicle) => (v.kind === 'semi' ? v.look !== 'box' && v.look !== 'reefer' : v.look === 'tilt')

/** Without any figure for the walls nobody knows what they hold; the test lets them stand. */
export const wallsKnown = (v: Vehicle) => v.body.front + v.body.side + v.body.rear > 0

/** Newtons at which a wall gives way when the load leans on all of it. */
export function wallForce(v: Vehicle, side: Side): number {
  const at = side === 'left' || side === 'right' ? 'side' : side
  const share = v.body[at], [L, W, H] = v.inner.map(n => n * MM)
  if (share > 0) {
    const f = share * v.payload * G
    const codeL = v.kind !== 'container' && v.kind !== 'van' && at !== 'side' && share <= (at === 'front' ? 0.4 : 0.25)
    return codeL ? Math.min(f, MOST_L[at]) : f
  }
  if (at === 'side' && curtain(v)) return CURTAIN * L * H
  return wallsKnown(v) ? CURTAIN * (at === 'side' ? L : W) * H : Infinity
}

export function panelsOf(v: Vehicle): Panel[] {
  const [L, W, H] = v.inner.map(n => n * MM), out: Panel[] = []
  const wall = (side: Side, long: number, n: number, place: (a: number) => [number, number]) => {
    const force = wallForce(v, side) / (n * 3)
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const [x, y] = place(((i + 0.5) * long) / n)
      out.push({ side, c: [x, y, ((k + 0.5) * H) / 3], half: [long / n / 2, H / 6], force })
    }
  }
  const across = Math.max(1, Math.min(3, Math.round(W / 0.8))), along = Math.max(1, Math.round(L / 1.4))
  wall('front', W, across, y => [0, y])
  wall('left', L, along, x => [x, 0])
  wall('right', L, along, x => [x, W])
  wall('rear', W, across, y => [L, y])
  return out
}

/** Voids at these walls are filled: every panel stands against the goods in front of it, and
 *  the filling hands their push on to the wall. */
export function filled(panels: Panel[], bodies: Body[], sides: Side[]): Panel[] {
  return panels.map(p => {
    if (!sides.includes(p.side)) return p
    const across = p.side === 'front' || p.side === 'rear', a = across ? 0 : 1, out = p.side === 'front' || p.side === 'left' ? -1 : 1, along = 1 - a
    const before = bodies.filter(b => Math.abs(b.c[along] - p.c[along]) < b.d[along] / 2 + p.half[0] - 0.01 && Math.abs(b.c[2] - p.c[2]) < b.d[2] / 2 + p.half[1] - 0.01)
    const fill = Math.min(...before.map(b => out * (p.c[a] - b.c[a]) - b.d[a] / 2))
    return fill > 0.001 && fill < Infinity ? { ...p, fill, c: p.c.map((v, i) => (i === a ? v - out * fill : v)) as Vec3 } : p
  })
}

/** Straps share the length over which the goods fill the width. Within its share each one goes
 *  where they fill it best, because over a narrow stack it would only pull that stack over, and
 *  not onto the seam between two rows, where it would hook in between the pieces. */
export function strapPlaces(bodies: Body[], n: number, width: number): number[] {
  if (!bodies.length || n < 1) return []
  const start = Math.min(...bodies.map(b => b.c[0] - b.d[0] / 2)), end = Math.max(...bodies.map(b => b.c[0] + b.d[0] / 2))
  const cells = Math.max(1, Math.round(width / 0.05)), top = new Float32Array(cells)
  const seams = [...new Set(bodies.flatMap(b => [b.c[0] - b.d[0] / 2, b.c[0] + b.d[0] / 2]).map(x => Math.round(x * 1000)))].sort((p, q) => p - q)
  /** Part of the width that goods take up at `x`; low ones next to high ones do not count. */
  const full = (x: number) => {
    top.fill(0)
    for (const b of bodies) if (Math.abs(b.c[0] - x) < b.d[0] / 2) {
      const from = Math.max(0, Math.round((b.c[1] - b.d[1] / 2) / 0.05)), to = Math.min(cells, Math.round((b.c[1] + b.d[1] / 2) / 0.05))
      for (let y = from; y < to; y++) top[y] = Math.max(top[y], b.c[2] + b.d[2] / 2)
    }
    const high = Math.max(...top) * 0.6, next = seams.find(q => q > x * 1000 - SEAM)
    return top.reduce((s, h) => s + (h > high ? 1 : 0), 0) / cells / (next !== undefined && next < x * 1000 + SEAM ? 2 : 1)
  }
  const grid = Math.max(40, Math.min(300, n * 12)), at = Array.from({ length: grid }, (_, i) => start + ((i + 0.5) * (end - start)) / grid), fill = at.map(full)
  const good = Math.max(...fill) * 0.6, a = fill.findIndex(f => f >= good), z = grid - 1 - [...fill].reverse().findIndex(f => f >= good)
  return Array.from({ length: n }, (_, i) => {
    const mid = a + ((i + 0.5) * (z - a + 1)) / n - 0.5, reach = (z - a + 1) / n / 2.5
    let best = Math.round(mid)
    for (let k = Math.ceil(mid - reach); k <= mid + reach; k++) if (fill[k] > fill[best] + 0.05 || (fill[k] > fill[best] - 0.01 && Math.abs(k - mid) < Math.abs(best - mid))) best = k
    return at[best]
  })
}

/** The nearest place that is not on the seam between two rows; at most a hand's width away. */
export function offSeam(bodies: Body[], x: number): number {
  const seams = bodies.flatMap(b => [b.c[0] - b.d[0] / 2, b.c[0] + b.d[0] / 2]).filter(s => Math.abs(s - x) < 0.25)
  const room = (at: number) => seams.reduce((a, s) => Math.min(a, Math.abs(s - at)), Infinity)
  const near = Array.from({ length: 41 }, (_, i) => x + Math.ceil(i / 2) * (i % 2 ? 0.005 : -0.005))
  return near.find(at => room(at) >= SEAM * MM) ?? near.reduce((a, b) => (room(b) > room(a) ? b : a))
}

/** The vehicle with the walls the test counts on. */
export const walled = (v: Vehicle, w?: Walls | null): Vehicle => (w ? { ...v, payload: w.load, body: { ...v.body, front: w.front, side: w.side, rear: w.rear } } : v)

export function setupOf(vehicle: Vehicle, items: Item[], groups: Group[], o: Options, most = MOST): { setup: Setup; pieces: Pieces } {
  const v = walled(vehicle, o.walls), { bodies, pieces } = bodiesOf(items, groups, most, o.straps ? (o.tension * 10) / PRESS : 0), lay = layoutOf(v)
  const given = o.places?.length === o.straps, straps = given ? o.places!.map(x => offSeam(bodies, x)) : strapPlaces(bodies, o.straps, lay.hold[1])
  return {
    pieces,
    setup: {
      bodies, hold: lay.hold, bed: lay.bed, nose: lay.nose, roof: !curtain(v), panels: filled(panelsOf(v), bodies, o.fill ?? []),
      blocked: v.blocked.map(([x, y, z, l, w, h]) => ({ c: [(x + l / 2) * MM, (y + w / 2) * MM, (z + h / 2) * MM], d: [l * MM, w * MM, h * MM] })),
      floor: floorOf(o), piece: o.layers ? FLOOR.mat : PIECE, move: o.move, acc: o.acc, speed: o.speed,
      straps, profiles: straps.map((_, i) => Math.max(STRAP, (given && o.profiles?.[i]) || 0)), tension: o.tension * 10,
    },
  }
}

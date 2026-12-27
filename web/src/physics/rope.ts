// A strap over the load: the tight line around everything that stands below it, and how its
// tension presses on the goods at the corners of that line. Knows nothing about the engine.
import type { Vec3 } from '../model'
import type { Body } from './setup'

/** y and z in the plane of the strap. */
export type Point = [number, number]
/** What a strap does to one body, for a tension of 1. */
export interface Press { body: number; at: Vec3; pull: Vec3 }

/** Twelve numbers per body: its centre and its three half axes in the hold. */
export const FRAME = 12
export function frameOf(d: Vec3, c: ArrayLike<number>, [x, y, z, w]: ArrayLike<number> & Iterable<number>, out: Float64Array, o: number) {
  for (let a = 0; a < 3; a++) out[o + a] = c[a]
  const put = (k: number, ...e: Vec3) => e.forEach((v, a) => { out[o + 3 + 3 * k + a] = (v * d[k]) / 2 })
  put(0, 1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w))
  put(1, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w))
  put(2, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y))
}
/** How far a body reaches from its centre along the hold. */
const reach = (f: Float64Array, o: number) => Math.abs(f[o + 3]) + Math.abs(f[o + 6]) + Math.abs(f[o + 9])

/** Corners of what the plane across the hold at `x` cuts out of a body. */
export function section(round: Body['round'], f: Float64Array, o: number, x: number): Point[] {
  const out: Point[] = [], axis = (k: number) => o + 3 + 3 * k
  if (round === undefined) {
    // Every edge that crosses the plane.
    for (let k = 0; k < 3; k++) {
      const e = axis(k), i = axis((k + 1) % 3), j = axis((k + 2) % 3)
      if (Math.abs(f[e]) < 1e-9) continue
      for (const s of [1, -1]) for (const t of [1, -1]) {
        const u = (x - f[o] - s * f[i] - t * f[j]) / f[e]
        if (Math.abs(u) <= 1) out.push([f[o + 1] + s * f[i + 1] + t * f[j + 1] + u * f[e + 1], f[o + 2] + s * f[i + 2] + t * f[j + 2] + u * f[e + 2]])
      }
    }
    return out
  }
  const a = axis(round), u = axis((round + 1) % 3), v = axis((round + 2) % 3)
  const add = (s: number, turn: number) => { const p = Math.cos(turn), q = Math.sin(turn); out.push([1, 2].map(i => f[o + i] + s * f[a + i] + p * f[u + i] + q * f[v + i]) as Point) }
  // The two rims, but not where the plane only grazes the drum: a strap slips off there.
  const r = Math.hypot(f[u], f[v])
  if (r > 1e-9) for (const s of [1, -1]) {
    const c = (x - f[o] - s * f[a]) / r, at = Math.atan2(f[v], f[u])
    if (Math.abs(c) < 0.95) for (const turn of [Math.acos(c), -Math.acos(c)]) add(s, at + turn)
  }
  // The round side of a drum that lies along the hold.
  if (Math.abs(f[a]) > 1e-9) for (let k = 0; k < 12; k++) {
    const turn = (k * Math.PI) / 6, s = (x - f[o] - Math.cos(turn) * f[u] - Math.sin(turn) * f[v]) / f[a]
    if (Math.abs(s) <= 1) add(s, turn)
  }
  return out
}

/** Which side of the way from a to b the point c is on: above 0 is left. */
const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const span = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const lengthOf = (path: Point[]) => path.reduce((s, q, i) => (i ? s + span(q, path[i - 1]) : 0), 0)

/** Corners of the tight line from `left` over all points to `right`. Both ends lie below. */
export function taut(points: Point[], left: Point, right: Point): Point[] {
  const out: Point[] = []
  for (let at = left; out.length < 64;) {
    let next = right
    for (const q of points) {
      const s = side(at, next, q)
      if (span(at, q) > 1e-6 && (s > 1e-12 || (s > -1e-12 && span(at, q) > span(at, next)))) next = q
    }
    if (next === right) break
    out.push((at = next))
  }
  // Heights that differ by less than a millimetre are one straight line.
  for (let i = out.length - 1; i >= 0; i--) {
    const a = out[i - 1] ?? left, b = out[i + 1] ?? right
    if (Math.abs(side(a, b, out[i])) < 0.001 * span(a, b)) out.splice(i, 1)
  }
  return out
}

/** Goods whose edge is this much below the strap still carry a part of it, metres: protectors
 *  and cartons give way a little. What moves of it in one step, so that goods which sink under
 *  their part and those next to them do not take turns ever faster. */
const SOFT = 0.015, SHIFT = 0.25

export class Strap {
  /** Corners of the goods it lies on, from the left to the right. */
  line: Point[] = []
  length = 0
  /** Bodies it has met, and those among them that came to it from outside. */
  private met: Set<number> | null = null
  private past = new Set<number>()
  /** How firmly each body carried it one step ago, 0 to 1; left and right corners apart. */
  private firm: Map<number, number> | null = null

  /** `long`: how much of the load it covers along the hold, its own width or an edge profile. */
  constructor(readonly x: number, private long: number, private left: Point, private right: Point) {}

  private around(p: Point) {
    const path = [this.left, ...this.line, this.right, this.left]
    return path.every((q, i) => !i || side(path[i - 1], q, p) <= 1e-9)
  }

  /** Lies down tight on the goods as they stand now. */
  lay(bodies: Body[], f: Float64Array): Press[] {
    const cuts: { body: number; x: number; share: number; at: Point[] }[] = [], met = new Set<number>()
    bodies.forEach((b, i) => {
      const o = i * FRAME, c = f[o], r = reach(f, o), from = Math.max(this.x - this.long / 2, c - r), to = Math.min(this.x + this.long / 2, c + r)
      if (!(to - from > 1e-4)) return
      const x = b.round === undefined ? (from + to) / 2 : Math.min(to, Math.max(from, c)), at = section(b.round, f, o, x).filter(p => p[1] > this.left[1])
      if (!at.length || f[o + 2] < this.left[1]) return
      met.add(i)
      // What comes along later from outside lies on the strap or next to it, not below it.
      if (this.met && !this.met.has(i) && !this.around([f[o + 1], f[o + 2]])) this.past.add(i)
      if (!this.past.has(i)) cuts.push({ body: i, x, share: to - from, at })
    })
    for (const i of this.past) if (!met.has(i)) this.past.delete(i)
    this.met = met
    this.line = taut(cuts.flatMap(c => c.at), this.left, this.right)
    const path = [this.left, ...this.line, this.right], out: Press[] = [], firm = new Map<number, number>()
    this.length = lengthOf(path)
    this.line.forEach((p, i) => {
      // Towards both neighbours; all goods whose edge reaches up to the strap share it.
      const to = [path[i], path[i + 2]].map(q => { const l = span(p, q) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }), pull = [to[0][0] + to[1][0], to[0][1] + to[1][1]]
      const high = (q: Point) => -(q[0] * pull[0] + q[1] * pull[1]) / (Math.hypot(...pull) || 1), top = high(p)
      const on = cuts.map(c => {
        const best = c.at.reduce((a, q) => (high(q) > high(a) ? q : a)), key = 2 * c.body + +(pull[0] < 0), now = Math.max(0, 1 - (top - high(best)) / SOFT)
        const old = this.firm ? this.firm.get(key) ?? 0 : now, part = now && old + (now - old) * SHIFT
        if (part) firm.set(key, part)
        return { ...c, best, share: c.share * part }
      }).filter(c => c.share > 0), all = on.reduce((s, c) => s + c.share, 0)
      for (const c of on) out.push({ body: c.body, at: [c.x, ...c.best], pull: [0, (pull[0] * c.share) / all, (pull[1] * c.share) / all] })
    })
    this.firm = firm
    return out
  }
}

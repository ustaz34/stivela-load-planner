// What became of the load: counts per frame and the way of every body.
import type { Recording } from './sim'
import { BEND, FPS, POSE } from './sim'
import { standsOn, type Panel, type Setup, type Side } from './setup'

/** From here on a piece counts as moved, metres, and as tipped, degrees. The rules tolerate
 *  voids of 15 cm in all (EU guide, p. 72), and a wall gives way by 5 cm before it holds with
 *  all its strength: goods that a wall holds have not moved. */
export const VOID = 0.15
export const MOVED = VOID + BEND
export const TIPPED = 30

export interface Found {
  /** Pieces per frame. `moved`: up to then, so also those that came back. `left`: slipped off
   *  what they stood on. `off`: outside of the vehicle. */
  moved: Uint32Array
  tipped: Uint32Array
  left: Uint32Array
  off: Uint32Array
  /** Per body: longest way in metres from where it stood when the vehicle began to act, and
   *  the second it counted as moved. */
  way: Float32Array
  since: Float32Array
  /** Pieces that had left their place in the plan by then: a stack that does not stand, or
   *  goods that the straps pulled together. */
  before: number
  /** How far each wall gave way at most, metres; Infinity: it broke. */
  walls: Record<Side, number>
}

/** Cosine of the angle a body has tipped by. A drum on its side may roll: what counts is
 *  that its axis stays level. */
function leans(round: 0 | 1 | 2 | undefined, q: Float32Array, i: number) {
  const x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3]
  if (round === 0) return Math.sqrt(Math.max(0, 1 - (2 * (x * z - w * y)) ** 2))
  if (round === 1) return Math.sqrt(Math.max(0, 1 - (2 * (y * z + w * x)) ** 2))
  return 1 - 2 * (x * x + y * y)
}

export function measure(s: Setup, rec: Recording): Found {
  const n = s.bodies.length, f = rec.frames, a = rec.poses, [L, W] = s.hold, on = standsOn(s.bodies), steep = Math.cos((TIPPED * Math.PI) / 180)
  const out: Found = {
    moved: new Uint32Array(f), tipped: new Uint32Array(f), left: new Uint32Array(f), off: new Uint32Array(f),
    way: new Float32Array(n), since: new Float32Array(n).fill(Infinity), before: 0, walls: { front: 0, left: 0, right: 0, rear: 0 },
  }
  const from = rec.from * n * POSE, far = (o: number, p: number, q: number, r: number) => Math.hypot(a[o] - p, a[o + 1] - q, a[o + 2] - r)
  s.bodies.forEach((b, i) => { if (far(from + i * POSE, ...b.c) > MOVED) out.before += b.n })
  /** Half the shorter side of the base: from there on a piece hangs over the edge. */
  const edge = s.bodies.map(b => Math.max(MOVED, Math.min(b.d[0], b.d[1]) / 2))
  for (let k = 0; k < f; k++) for (let i = 0; i < n; i++) {
    const o = (k * n + i) * POSE, b = s.bodies[i], p = from + i * POSE, way = k > rec.from ? far(o, a[p], a[p + 1], a[p + 2]) : 0
    if (way > out.way[i]) out.way[i] = way
    if (out.way[i] > MOVED) { out.moved[k] += b.n; if (out.since[i] === Infinity) out.since[i] = k / FPS }
    if (leans(b.round, a, o + 3) < steep) out.tipped[k] += b.n
    if (on[i] >= 0) {
      const q = (k * n + on[i]) * POSE, c = s.bodies[on[i]].c
      if (Math.hypot(a[o] - b.c[0] - a[q] + c[0], a[o + 1] - b.c[1] - a[q + 1] + c[1]) > edge[i]) out.left[k] += b.n
    }
    if (a[o + 2] < 0 || a[o] > L + 0.3 || a[o + 1] < -0.3 || a[o + 1] > W + 0.3) out.off[k] += b.n
  }
  s.panels.forEach((p: Panel, i) => {
    for (let k = 0; k < f; k++) {
      const v = rec.panels[k * s.panels.length + i]
      out.walls[p.side] = Math.max(out.walls[p.side], Number.isNaN(v) ? Infinity : v)
    }
  })
  return out
}

// From where a block is seen best: over the goods that are already in, not through them.
import { extent, type Group, type Vec3 } from '../../model'

export interface Aim { az: number; el: number; seen: number }

const DEG = Math.PI / 180
/** Towards the viewer, in axes of the hold. 90° looks in through the doors, less is from the
 *  left behind, more from the right behind. */
export const toViewer = (az: number, el: number): Vec3 =>
  [Math.sin(az * DEG) * Math.cos(el * DEG), -Math.cos(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG)]

/** Share of the block's visible sides that no loaded block hides, seen from far away. */
export function seen(groups: readonly Group[], k: number, d: Vec3): number {
  const g = groups[k], e = extent(g), N = 4
  let all = 0, free = 0
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-6) continue
    const u = (a + 1) % 3, v = (a + 2) % 3
    const weight = e[u] * e[v] * Math.abs(d[a])
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const p: Vec3 = [0, 0, 0]
      p[a] = g.pos[a] + (d[a] > 0 ? e[a] + 1 : -1)
      p[u] = g.pos[u] + (e[u] * (i + 0.5)) / N
      p[v] = g.pos[v] + (e[v] * (j + 0.5)) / N
      all += weight
      if (!groups.some((h, q) => q < k && hits(p, d, h.pos, extent(h)))) free += weight
    }
  }
  return all ? free / all : 0
}

function hits(p: Vec3, d: Vec3, pos: Vec3, size: Vec3) {
  let near = 0, far = Infinity
  for (let a = 0; a < 3; a++) {
    const lo = pos[a] - p[a], hi = lo + size[a]
    if (Math.abs(d[a]) < 1e-9) { if (lo > 0 || hi < 0) return false; continue }
    const s = lo / d[a], t = hi / d[a]
    near = Math.max(near, Math.min(s, t))
    far = Math.min(far, Math.max(s, t))
  }
  return near < far
}

/** The best of a few natural directions. Changes sides only when that is clearly better. */
export function aim(groups: readonly Group[], k: number, inner: Vec3, before?: Aim): Aim {
  const g = groups[k], middle = g.pos[1] + extent(g)[1] / 2
  let best: Aim = { az: 60, el: 30, seen: 0 }, top = -1
  for (const el of [30, 44, 60]) for (const az of [60, 120]) {
    const share = seen(groups, k, toViewer(az, el))
    // Low is more natural than steep; a block at a wall is looked at from the other side.
    const from = Math.abs(middle - inner[1] / 2) < 200 ? 0 : (middle > inner[1] / 2) === (az < 90) ? 0.06 : 0
    const score = share - (el - 30) * 0.006 + from + (before && before.az === az ? 0.1 : 0)
    if (score > top) { top = score; best = { az, el, seen: share } }
  }
  return best
}

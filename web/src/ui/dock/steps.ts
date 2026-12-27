// The blocks of one vehicle in loading order, each described by what a person at the doors
// can see, count and measure.
import { TURNS } from '../../io/link'
import { count, type Group, type Vec3 } from '../../model'
import type { Goods, GoodsLoad } from '../../state/doc'

/** Closer than this is "against" something, mm. */
export const NEAR = 30
/** Difference in height that still counts as standing on it, mm. */
const LEVEL = 6

export interface Step {
  group: Group
  item: Goods
  pieces: number
  /** Outside measurements of the block as it stands. */
  size: Vec3
  /** Free space to the front wall, the left wall, the right wall and the floor. */
  front: number
  left: number
  right: number
  base: number
  /** Leans on goods already loaded in front of it. */
  tight: boolean
  /** Goods it stands on, the most important first. */
  under: Goods[]
  /** Width and height of the side of a piece that faces the doors; null where there is no choice. */
  face: [number, number] | null
  /** Not on its own bottom: lies on a side, or stands on its end. */
  turned: 'lying' | 'standing' | null
}

/** A block without the free space that the rules keep around pieces. */
const solid = (g: Group, gap: number): Vec3 => [g.unit[0] * g.n[0] - gap, g.unit[1] * g.n[1] - gap, g.unit[2] * g.n[2]]

export function stepOf(load: GoodsLoad, groups: Group[], inner: Vec3, k: number): Step {
  const g = groups[k], item = load.items[g.item], gap = load.rules.gap
  const size = solid(g, gap)
  const [x, y, z] = g.pos
  const turn = TURNS.find(t => t.every((own, a) => item.size[own] + (a < 2 ? gap : 0) === g.unit[a]))
  const shared = (h: Group, s: Vec3, a: number) => Math.min(g.pos[a] + size[a], h.pos[a] + s[a]) - Math.max(g.pos[a], h.pos[a])
  let leaning = 0
  const carrying = new Map<number, number>()
  for (let i = 0; i < k; i++) {
    const h = groups[i], s = solid(h, gap), across = shared(h, s, 1)
    if (across <= 0) continue
    if (Math.abs(h.pos[0] + s[0] - x) <= NEAR) leaning += across * Math.max(0, shared(h, s, 2))
    if (z > 0 && Math.abs(h.pos[2] + s[2] - z) <= LEVEL) {
      const along = shared(h, s, 0)
      if (along > 0) carrying.set(h.item, (carrying.get(h.item) ?? 0) + along * across)
    }
  }
  return {
    group: g, item, size, pieces: count(g),
    front: x, left: y, right: inner[1] - y - size[1], base: z,
    tight: x > NEAR && leaning > 0.5 * size[1] * size[2],
    under: [...carrying].sort((a, b) => b[1] - a[1]).map(([i]) => load.items[i]),
    face: item.kind === 'drum' || (item.size[0] === item.size[1] && (item.turn !== 'any' || item.size[1] === item.size[2])) ? null : [g.unit[1] - gap, g.unit[2]],
    turned: !turn || turn[2] === 2 ? null : g.unit[2] > 1.2 * Math.max(g.unit[0], g.unit[1]) ? 'standing' : 'lying',
  }
}

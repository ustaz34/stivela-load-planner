// Flat drawings of a loaded vehicle: which rectangles to paint, in painting order.
import type { Group, Vec3 } from '../model'
import { extent } from '../model'

export type FlatView = 'side' | 'top' | 'rear'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
  group: number
  item: number
  /** Pieces along the two directions of the drawing. */
  nx: number
  ny: number
}

/** Size of the drawing for a hold, in millimetres. */
export const flatSize = (view: FlatView, inner: Vec3): [number, number] =>
  view === 'side' ? [inner[0], inner[2]] : view === 'top' ? [inner[0], inner[1]] : [inner[1], inner[2]]

/** Side is seen from the left with the front wall on the left; rear is seen through the
 *  doors; top has the left wall at the bottom, like the side view folded down. */
export function flat(view: FlatView, groups: Group[], inner: Vec3): Rect[] {
  const all = groups.map((g, group) => ({ g, group, e: extent(g) }))
  if (view === 'side') all.sort((a, b) => b.g.pos[1] - a.g.pos[1])
  else if (view === 'top') all.sort((a, b) => a.g.pos[2] + a.e[2] - b.g.pos[2] - b.e[2])
  else all.sort((a, b) => a.g.pos[0] + a.e[0] - b.g.pos[0] - b.e[0])
  return all.map(({ g, group, e }) => {
    const [x, y, z] = g.pos
    if (view === 'side') return { x, y: inner[2] - z - e[2], w: e[0], h: e[2], group, item: g.item, nx: g.n[0], ny: g.n[2] }
    if (view === 'top') return { x, y: inner[1] - y - e[1], w: e[0], h: e[1], group, item: g.item, nx: g.n[0], ny: g.n[1] }
    return { x: y, y: inner[2] - z - e[2], w: e[1], h: e[2], group, item: g.item, nx: g.n[1], ny: g.n[2] }
  })
}

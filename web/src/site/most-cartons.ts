// Which size of the map of the carton chapter the sentence above it speaks about.
import type { MapCell } from '../state/advice'
import type { Vec3 } from '../model'

/** The size of the map of which more cartons fit than the `now` of today: the most, and of
 *  those the one that changes the carton least. Null when no size beats today's. */
export function mostCartons(rows: (MapCell[] | undefined)[], size: Vec3, now: number) {
  let top: { size: Vec3; by: Vec3; count: number; volume: number } | null = null, moved = 0
  for (const row of rows) {
    for (const c of row ?? []) {
      if (c.count === null || c.count <= now) continue
      const by = c.size.map((v, k) => v - size[k]) as Vec3, far = Math.abs(by[0]) + Math.abs(by[1])
      if (!top || c.count > top.count || (c.count === top.count && far < moved)) { top = { size: c.size, by, count: c.count, volume: c.volume }; moved = far }
    }
  }
  return top
}

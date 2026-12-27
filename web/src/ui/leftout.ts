// Why goods found no room, where the planner's reason alone would look like a mistake.
import type { GoodsLoad } from '../state/doc'

/** For goods that fit no vehicle: the door of a vehicle that would have room for a piece inside
 *  but does not let it in; null when a piece is too large for every hold. */
export function shutOut(load: GoodsLoad, item: number): [number, number] | null {
  const it = load.items[item]
  if (!it) return null
  const [l, w, h] = it.size
  const lies = it.turn === 'fixed' ? [[l, w, h]] : it.turn === 'upright' ? [[l, w, h], [w, l, h]] : [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]]
  // Room inside and yet refused: only the door is left to have refused it.
  const doors = load.fleet.flatMap(({ vehicle: v }) => (v.door && lies.some(o => o.every((side, a) => side <= v.inner[a])) ? [v.door] : []))
  return doors.sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? null
}

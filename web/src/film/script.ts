// What the loading film shows at which second: an empty vehicle, one block after the other,
// and the full vehicle.
import { count, type Group } from '../model'

/** `short` to show somebody, `full` to load by. */
export type Pace = 'short' | 'full'

export interface Script {
  /** Second at which each block sets out; the last entry is when all stand. */
  starts: number[]
  /** Length of the film in seconds. */
  long: number
}

const BEFORE = 1.6
const AFTER = 3.2
/** Of its time a block spends this part on the way and the rest standing still. */
const MOVING = 0.72

/** Seconds for one block, and the most for all of them together. */
const TIME: Record<Pace, { block: number; piece: number; most: number }> = {
  short: { block: 0.45, piece: 0.11, most: 22 },
  full: { block: 1.8, piece: 0.16, most: 100 },
}

export function script(groups: Group[], pace: Pace): Script {
  const { block, piece, most } = TIME[pace]
  // Many pieces take longer, though not by as much as there are more of them.
  const wish = groups.map(g => block + piece * Math.sqrt(count(g)))
  const k = Math.min(1, most / Math.max(1e-9, wish.reduce((a, b) => a + b, 0)))
  const starts = [BEFORE]
  for (const s of wish) starts.push(starts[starts.length - 1] + s * k)
  return { starts, long: starts[starts.length - 1] + AFTER }
}

/** Where the loading stands at second `t`: the block on its way (-1 before the first, the
 *  number of blocks after the last) and the value for `Cargo.setStep`. */
export function moment({ starts }: Script, t: number): { block: number; step: number } {
  const n = starts.length - 1
  if (t < starts[0] || !n) return { block: n && t < starts[0] ? -1 : n, step: n ? 0 : Infinity }
  if (t >= starts[n]) return { block: n, step: Infinity }
  let i = 0
  while (t >= starts[i + 1]) i++
  return { block: i, step: i + Math.min(0.9999, (t - starts[i]) / ((starts[i + 1] - starts[i]) * MOVING)) }
}

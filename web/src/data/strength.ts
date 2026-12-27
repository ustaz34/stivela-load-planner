// How much weight a corrugated carton can carry on its top: McKee's simplified formula and
// the reduction for transport. The sources of formula, board values
// and divisors are listed in research/kaynaklar.md.
import type { Vec3 } from '../model'

export const BOARDS = {
  E: { ect: 3.9, thick: 1.5 },
  B: { ect: 4.5, thick: 3.0 },
  C: { ect: 4.5, thick: 4.0 },
  EB: { ect: 6.5, thick: 4.5 },
  BC: { ect: 7.0, thick: 6.6 },
} as const
export type Board = keyof typeof BOARDS

export type Route = 'dry' | 'road' | 'sea'
/** Divisors: for a calculated and for a measured strength. */
export const DIVISOR: Record<Route, { calculated: number; measured: number }> = {
  dry: { calculated: 4, measured: 3.5 },
  road: { calculated: 5, measured: 3.5 },
  sea: { calculated: 7, measured: 5 },
}

const A = 5.3
const G = 9.80665

/** Compression strength of the empty closed carton in newtons. ECT in kN/m, millimetres. */
export const crush = (ect: number, thick: number, length: number, width: number, a = A) => a * ect * Math.sqrt(thick * 2 * (length + width))

export type Doubt = 'low' | 'long' | null
/** The formula holds for upright slotted cartons that are neither flat nor very long. */
export function doubt([l, w, h]: Vec3): Doubt {
  if (h < (2 * (l + w)) / 7) return 'low'
  return Math.max(l, w) > 3 * Math.min(l, w) ? 'long' : null
}

export interface Strength { board: Board; ect: number; thick: number; /** Measured by the maker, kg. */ measured: number | null; route: Route }

/** Strength of the empty carton and what may rest on it, both in kg. */
export function strengthOf(size: Vec3, s: Strength) {
  const empty = s.measured ?? crush(s.ect, s.thick, size[0], size[1]) / G
  const by = DIVISOR[s.route][s.measured === null ? 'calculated' : 'measured']
  return { empty, by, onTop: Math.floor((empty / by) * 10) / 10 }
}

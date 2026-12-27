// The mark is a letter that leaves two gaps, and the two cartons that fit them exactly.
// While the planner searches the cartons are on their way in; with the plan they are home.
import { NAME } from '../brand'
import { pulse } from '../state/plan'

/** Outline of the letter and the two cartons on a field of 28 by 44. */
export const LETTER = 'M0 0h28v7.6H7.6v10.600h20.400V44H0v-7.600h20.400V25.800H0z'
export const CARTONS = [{ x: 9.2, y: 9.2, from: 1 }, { x: 0, y: 27.4, from: -1 }] as const
export const CARTON = { w: 18.8, h: 7.4 }

export function Mark({ size = 30, busy = false }: { size?: number; busy?: boolean }) {
  return (
    <svg class={`mark${busy ? ' busy' : ''}`} height={size} width={(size * 28) / 44} viewBox="0 0 28 44" aria-hidden="true">
      <path d={LETTER} fill="currentColor" />
      {CARTONS.map(c => <rect key={c.from} class={c.from > 0 ? 'from-right' : 'from-left'} x={c.x} y={c.y} width={CARTON.w} height={CARTON.h} fill="var(--kraft)" />)}
    </svg>
  )
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span class="logo" role="img" aria-label={NAME}>
      <Mark size={size} busy={pulse.value.running} />
      <span class="logo-word" aria-hidden="true" style={{ fontSize: `${size * 0.9}px` }}>{NAME}</span>
    </span>
  )
}

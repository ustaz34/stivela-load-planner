// A vehicle seen from above, with every pallet on its floor drawn by itself. Front wall on
// the left, doors on the right. It stands in the written page and needs no script.
import { ink } from '../../data/palette'
import type { Group, Vec3 } from '../../model'

interface Props { inner: Vec3; groups: Group[]; gap: number; blocked?: Vec3[] | number[][]; label: string }

export function Floor({ inner, groups, gap, blocked = [], label }: Props) {
  const [L, W] = inner, edge = L * 0.012
  const pieces: { x: number; y: number; w: number; h: number }[] = []
  for (const g of groups) {
    if (g.pos[2] !== 0) continue
    for (let i = 0; i < g.n[0]; i++) for (let j = 0; j < g.n[1]; j++) pieces.push({ x: g.pos[0] + i * g.unit[0], y: g.pos[1] + j * g.unit[1], w: g.unit[0] - gap, h: g.unit[1] - gap })
  }
  return (
    <svg class="floor" viewBox={`${-edge} ${-edge} ${L + 2 * edge} ${W + 2 * edge}`} role="img" aria-label={label}>
      <rect class="sight-hold" width={L} height={W} />
      {blocked.map(([x, y, , l, w]) => <rect key={`${x},${y}`} class="floor-blocked" x={x} y={y} width={l} height={w} />)}
      {pieces.map(p => <rect key={`${p.x},${p.y}`} class="sight-block" x={p.x} y={p.y} width={p.w} height={p.h} fill={ink(p.w < p.h ? 1 : 0)} />)}
    </svg>
  )
}

/** What the two shades mean; only where both occur. */
export const shades = (groups: Group[]) => new Set(groups.filter(g => g.pos[2] === 0).map(g => g.unit[0] < g.unit[1])).size > 1

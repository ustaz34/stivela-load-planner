// The vehicle with the load and its straps: from the left and from behind, as the engine
// places them.
import { num } from '../../../format'
import type { Vec3 } from '../../../model'
import type { Answer, Question } from './load'
import { vehicle } from '../../calc/fleet'

/** Room around the hold, mm. */
const M = 90

export function Drawing({ q, a }: { q: Question; a: Answer }) {
  const [L, W, H] = vehicle(q.vehicle).inner, g = a.group!, [x, y] = g.pos, [l, w, h] = g.unit as Vec3
  const wall = a.wall === 'holds' || a.wall === 'part'
  const box = (width: number) => `${-M} ${-M} ${width + 2 * M} ${H + 2 * M}`
  const said = a.count === null ? 'Araçta yükün yeri' : `Araçta yük ve ${num(a.count)} spanzet`
  return (
    <div class="spanzet-views">
      <figure class="sight">
        <svg viewBox={box(L)} role="img" aria-label={`${said}, yandan`}>
          <rect width={L} height={H} class="sight-hold" />
          <rect x={x} y={H - h} width={l} height={h} class="spanzet-load" />
          {a.straps.map((s, i) => <path key={i} d={`M${s.x} ${H - h}V${H}`} class="spanzet-strap" />)}
          <path d={`M0 0V${H}`} class={wall ? 'spanzet-wall on' : 'spanzet-wall'} />
        </svg>
        <figcaption>Yandan: ön duvar solda, kapı sağda.</figcaption>
      </figure>
      <figure class="sight rear">
        <svg viewBox={box(W)} role="img" aria-label={`${said}, arkadan`}>
          <rect width={W} height={H} class="sight-hold" />
          <rect x={y} y={H - h} width={w} height={h} class="spanzet-load" />
          {a.straps.length > 0 && <path d={`M${a.straps[0].path.map(([py, pz]) => `${Math.max(0, Math.min(W, py))} ${H - pz}`).join('L')}`} class="spanzet-strap" />}
        </svg>
        <figcaption>Arkadan, kapıdan bakış.</figcaption>
      </figure>
    </div>
  )
}

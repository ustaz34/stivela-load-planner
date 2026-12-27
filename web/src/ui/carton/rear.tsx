// The loaded hold seen through the doors, with every piece outlined.
import { flat, flatSize } from '../../draw/flat'
import type { Group, Vec3 } from '../../model'

export function RearView({ layout, inner, ink }: { layout: Group[]; inner: Vec3; ink: string }) {
  const [W, H] = flatSize('rear', inner)
  return (
    <svg viewBox={`-25 -25 ${W + 50} ${H + 50}`} aria-hidden="true">
      {flat('rear', layout, inner).map((r, i) => {
        let lines = ''
        for (let k = 1; k < r.nx; k++) lines += `M${r.x + (r.w / r.nx) * k} ${r.y}v${r.h}`
        for (let k = 1; k < r.ny; k++) lines += `M${r.x} ${r.y + (r.h / r.ny) * k}h${r.w}`
        return <g key={i}><rect x={r.x} y={r.y} width={r.w} height={r.h} fill={ink} stroke="#0f1b4d" stroke-width="1" vector-effect="non-scaling-stroke" /><path d={lines} fill="none" stroke="#0f1b4d" stroke-opacity="0.55" stroke-width="1" vector-effect="non-scaling-stroke" /></g>
      })}
      <rect x="0" y="0" width={W} height={H} fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
    </svg>
  )
}

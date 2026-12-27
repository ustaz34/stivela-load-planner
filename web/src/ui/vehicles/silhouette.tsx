// A vehicle from the left, drawn from its measurements. All drawings of a list share one
// scale, so that a van next to a trailer looks as small as it is.
import type { ComponentChildren } from 'preact'
import type { Vehicle } from '../../model'
import { layoutOf } from '../../scene/layout'

/** Metres covered by the longest vehicle of the library, cab included. */
export const LONGEST = 16.7

export interface Mark { from: number; to: number; at: number; upright?: boolean; text: string; on?: boolean }

const f = (n: number) => n.toFixed(2)

export function Silhouette({ v, k, marks, below = 0, label, children }: { v: Vehicle | Omit<Vehicle, 'name'>; k: number; marks?: Mark[]; below?: number; label?: string; children?: ComponentChildren }) {
  const lay = layoutOf(v as Vehicle)
  const [L, , H] = lay.hold
  const pad = marks ? 0.5 : 0.1
  // Room behind the tail for the height written there: 34 px however small the drawing is.
  const x0 = lay.nose - pad, x1 = lay.tail + pad + (marks ? Math.max(1.1, 34 / k - 0.25) : 0)
  const top = marks ? Math.max(lay.top + 0.1, H + 32 / k) : Math.max(lay.top, H) + pad, bottom = -lay.bed - 0.08 - below
  const X = (x: number) => f((x - x0) * k), Z = (z: number) => f((top - z) * k)
  const rect = (a: number, b: number, c: number, d: number, cls: string, r = 0) => <rect class={cls} x={X(a)} y={Z(d)} width={f((b - a) * k)} height={f((d - c) * k)} rx={f(r * k)} />
  const path = (p: [number, number][]) => 'M' + p.map(([x, z]) => `${X(x)} ${Z(z)}`).join('L') + 'Z'
  const road = -lay.bed, n = lay.nose
  const w = (x1 - x0) * k, h = (top - bottom) * k
  let cab
  if (v.kind === 'van') {
    const t = H + 0.08
    cab = <>
      <path class="v-body" d={path([[0, t], [-0.35, t - 0.02], [n + 0.92, 1.32], [n + 0.16, 0.92], [n, 0.5], [n + 0.03, road + 0.3], [0, road + 0.3]])} />
      <path class="v-glass" d={path([[-0.42, t - 0.3], [-0.5, t - 0.3], [n + 1.08, 1.24], [-0.42, 1.24]])} />
    </>
  } else {
    const end = v.kind === 'rigid' ? -0.06 : Math.min(n + 2.26, -0.66), t = v.kind === 'rigid' ? lay.top - 0.05 : road + 3.8
    cab = <>
      <path class="v-body" d={path([[n, road + 0.35], [n, road + 1.7], [n + 0.24, road + 2.55], [n + 0.5, t - 0.1], [n + 0.75, t], [end, t], [end, road + 0.35]])} />
      <path class="v-glass" d={path([[n + 0.06, road + 1.75], [n + 0.26, road + 2.5], [n + 1.05, road + 2.5], [n + 1.05, road + 1.75]])} />
      {v.kind !== 'rigid' && rect(end, Math.max(...lay.wheels.filter(q => q.dual).map(q => q.x)) + 0.75, road + 0.62, road + 0.88, 'v-frame')}
    </>
  }
  return (
    <svg class="silhouette" width={f(w)} height={f(h)} viewBox={`0 0 ${f(w)} ${f(h)}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {cab}
      {v.look === 'reefer' && rect(-0.42, -0.02, H - 1.6, H, 'v-body', 0.05)}
      {rect(0, L, -0.16, 0, 'v-frame')}
      {rect(0, L, 0, H, 'v-hold')}
      {(v.blocked ?? []).map((b, i) => <rect key={i} class="v-blocked" x={X(b[0] / 1000)} y={Z((b[2] + b[5]) / 1000)} width={f((b[3] / 1000) * k)} height={f((b[5] / 1000) * k)} />)}
      {lay.wheels.map((q, i) => <g key={i}><circle class="v-tyre" cx={X(q.x)} cy={Z(road + q.r)} r={f(q.r * k)} /><circle class="v-rim" cx={X(q.x)} cy={Z(road + q.r)} r={f(q.r * k * 0.5)} /></g>)}
      <path class="v-road" d={`M0 ${Z(road)}H${f(w)}`} />
      {marks?.map((m, i) => (
        <g key={i} class={`v-mark${m.on ? ' on' : ''}`}>
          {m.upright
            ? <><path d={`M${X(m.at)} ${Z(m.from)}V${Z(m.to)}M${f((m.at - x0) * k - 4)} ${Z(m.from)}h8M${f((m.at - x0) * k - 4)} ${Z(m.to)}h8`} /><text x={f((m.at - x0) * k + 7)} y={f((top - (m.from + m.to) / 2) * k + 5)}>{m.text}</text></>
            : <><path d={`M${X(m.from)} ${Z(m.at)}H${X(m.to)}M${X(m.from)} ${f((top - m.at) * k - 4)}v8M${X(m.to)} ${f((top - m.at) * k - 4)}v8`} /><text class="mid" x={f(((m.from + m.to) / 2 - x0) * k)} y={f((top - m.at) * k - 5)}>{m.text}</text></>}
        </g>
      ))}
      {children}
    </svg>
  )
}

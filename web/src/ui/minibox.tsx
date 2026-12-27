// A small drawing of one piece in its true proportions.
import type { Kind, Vec3 } from '../model'
import { ink } from '../data/palette'

const shade = (hex: string, k: number) => `color-mix(in srgb, ${hex}, ${k < 0 ? '#1a1a30' : '#fff'} ${Math.abs(k) * 100}%)`

export function MiniBox({ size, color, kind = 'carton', px = 34 }: { size: Vec3; color: number; kind?: Kind; px?: number }) {
  const top = Math.max(...size, 1)
  const [l, w, h] = size.map(v => Math.max(0.16, v / top)) as Vec3
  // Seen from the front left, like the stage.
  const cx = 0.866, cy = 0.5
  const W = (l + w) * cx, H = (l + w) * cy + h
  const k = 1 / Math.max(W, H)
  const ox = (1 - W * k) / 2, oy = (1 - H * k) / 2
  const p = (x: number, y: number, z: number) => `${((ox + (w * cx + (x - y) * cx) * k) * 32 + 1).toFixed(2)} ${((oy + ((l + w) * cy + h - (l - x + (w - y)) * cy - z) * k) * 32 + 1).toFixed(2)}`
  const c = ink(color)
  if (kind === 'drum') {
    const r = 9.500, e = 3.600
    return (
      <svg width={px} height={px} viewBox="0 0 34 34" aria-hidden="true">
        <path d={`M${17 - r} 8v18a${r} ${e} 0 0 0 ${2 * r} 0V8z`} fill={shade(c, -0.14)} />
        <path d={`M${17 - r} 14a${r} ${e} 0 0 0 ${2 * r} 0M${17 - r} 20a${r} ${e} 0 0 0 ${2 * r} 0`} fill="none" stroke={shade(c, -0.4)} stroke-width="1" />
        <ellipse cx="17" cy="8" rx={r} ry={e} fill={shade(c, 0.2)} />
      </svg>
    )
  }
  return (
    <svg width={px} height={px} viewBox="0 0 34 34" aria-hidden="true">
      <path d={`M${p(0, 0, h)}L${p(l, 0, h)}L${p(l, w, h)}L${p(0, w, h)}Z`} fill={shade(c, 0.2)} />
      <path d={`M${p(0, w, h)}L${p(l, w, h)}L${p(l, w, 0)}L${p(0, w, 0)}Z`} fill={c} />
      <path d={`M${p(l, 0, h)}L${p(l, w, h)}L${p(l, w, 0)}L${p(l, 0, 0)}Z`} fill={shade(c, -0.26)} />
      {kind === 'carton' && <path d={`M${p(0, w / 2, h)}L${p(l, w / 2, h)}`} stroke={shade(c, -0.3)} stroke-width="1" fill="none" />}
      {kind === 'pallet' && <path d={`M${p(0, w, h * 0.1)}L${p(l, w, h * 0.1)}L${p(l, 0, h * 0.1)}`} stroke="#8a5a2b" stroke-width="2.200" fill="none" />}
      {kind === 'crate' && <path d={`M${p(0, w, h * 0.66)}L${p(l, w, h * 0.66)}M${p(0, w, h * 0.33)}L${p(l, w, h * 0.33)}`} stroke={shade(c, -0.35)} stroke-width="1" fill="none" />}
    </svg>
  )
}

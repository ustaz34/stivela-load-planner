// Shapes of the bodies in a flat picture.
import type { Vec3 } from '../model'
import type { Body } from './setup'

/** Half axes of a body. A drum is a prism with twelve sides, which its outline is a sum of as well. */
export function axesOf({ d, round }: Pick<Body, 'd' | 'round'>): Vec3[] {
  const along = (a: number, v: number) => [0, 1, 2].map(b => (a === b ? v : 0)) as Vec3
  if (round === undefined) return d.map((v, a) => along(a, v / 2))
  const [u, v] = [0, 1, 2].filter(a => a !== round), part = (Math.min(d[u], d[v]) / 2) * Math.tan(Math.PI / 12)
  return [along(round, d[round] / 2), ...Array.from({ length: 6 }, (_, k) => { const p = along(u, part * Math.cos((k * Math.PI) / 6)); p[v] = part * Math.sin((k * Math.PI) / 6); return p })]
}

/** Outline of a body from its half axes in the picture plane. */
export function outline(axes: [number, number][]): [number, number][] {
  const v = axes.map(([x, y]): [number, number] => (x < 0 || (x === 0 && y < 0) ? [-x, -y] : [x, y])).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]))
  let x = -v.reduce((s, a) => s + a[0], 0), y = -v.reduce((s, a) => s + a[1], 0)
  const out: [number, number][] = []
  for (const s of [2, -2]) for (const a of v) { out.push([x, y]); x += s * a[0]; y += s * a[1] }
  return out
}

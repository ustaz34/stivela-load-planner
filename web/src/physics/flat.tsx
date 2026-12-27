// The test as a flat film for browsers without a 3D view: from the side when the vehicle
// brakes or starts, from behind in a bend.
import { effect } from '@preact/signals'
import { useEffect, useRef } from 'preact/hooks'
import { ink } from '../data/palette'
import { dark } from '../state/ui'
import { layoutOf } from '../scene/layout'
import { turns } from './drive'
import { axesOf, outline } from './outline'
import { onStage, time, which, type Run, type Test } from './run'
import type { Pieces } from './setup'
import { FPS, POSE, rotate, STRAP } from './sim'

export function FlatFilm({ t, label }: { t: Test; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    // The end of a test is told to this effect before the canvas goes, or just after.
    const paint = () => { if (ref.current) draw(ref.current, t) }
    const off = effect(() => { dark.value; paint() }), size = new ResizeObserver(paint)
    size.observe(ref.current!)
    return () => { off(); size.disconnect() }
  }, [t])
  const { wide, high } = frame(t)
  return <canvas ref={ref} class="brake-flat" role="img" aria-label={label} style={{ aspectRatio: `${wide} / ${high}` }} />
}

/** The part of the world in the picture, metres. */
function frame(t: Test) {
  const { hold: [L, W, H], bed } = layoutOf(t.shown.type), rear = turns(t.options.move)
  return { L, W, H, bed, rear, wide: rear ? W + 5 : L + 1.7, high: H + bed + 0.35 }
}

function draw(canvas: HTMLCanvasElement, t: Test) {
  const run = onStage(t, which.value), rec = run.rec, w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1
  const moment = time.value, g = canvas.getContext('2d')
  if (!rec || !g || w < 2 || h < 2) return
  const { L, W, H, bed, rear, wide, high } = frame(t), f = Math.min(rec.frames - 1, Math.round(moment * FPS)), { setup } = run
  const css = getComputedStyle(canvas), colour = (n: string) => css.getPropertyValue(n).trim()
  const k = Math.min(w / wide, h / high), long = rear ? W : L, across = rear ? 1 : 0
  /** Picture place of a point of the hold. */
  const X = (a: number) => w / 2 + (a - long / 2) * k, Y = (z: number) => h - 2 - (z + bed) * k
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  const line = (c: string, thick: number, ...p: [number, number][]) => { g.beginPath(); p.forEach(([a, z], i) => (i ? g.lineTo(X(a), Y(z)) : g.moveTo(X(a), Y(z)))); g.strokeStyle = c; g.lineWidth = thick; g.stroke() }

  const item = itemsOf(t, run), n = setup.bodies.length, order = setup.bodies.map((_, i) => i).sort((a, b) => (rear ? setup.bodies[a].c[0] - setup.bodies[b].c[0] : setup.bodies[b].c[1] - setup.bodies[a].c[1]))
  g.lineWidth = 1
  g.strokeStyle = 'rgba(16, 28, 77, .75)'
  for (const i of order) {
    const o = (f * n + i) * POSE, p = rec.poses, q: [number, number, number, number] = [p[o + 3], p[o + 4], p[o + 5], p[o + 6]], b = setup.bodies[i]
    const axes = axesOf(b).map((a): [number, number] => { const v = rotate(q, a); return [v[across], v[2]] })
    g.beginPath()
    outline(axes).forEach(([a, z], j) => { const x = X(p[o + across] + a), y = Y(p[o + 2] + z); if (j) g.lineTo(x, y); else g.moveTo(x, y) })
    g.closePath()
    g.fillStyle = ink(t.shown.load.items[item[i]].color)
    g.fill()
    if (k * Math.min(...b.d) > 3) g.stroke()
  }
  // Straps over their edge profiles, then floor, roof and the walls with their bulges, gaps
  // and filled voids.
  const rule = colour('--rule')
  setup.straps.forEach((x, s) => {
    const o = (f * setup.straps.length + s) * STRAP, path: [number, number][] = [[rear ? 0 : x, 0]], h = setup.profiles[s] / 2
    for (let i = 0; i < rec.straps[o + 1]; i++) path.push([rear ? rec.straps[o + 2 + 2 * i] : x, rec.straps[o + 3 + 2 * i]])
    if (!rear && h > 0.05) { const top = Math.max(...path.map(p => p[1])); line(colour('--ink'), 2.5, [Math.max(0, x - h), top], [Math.min(L, x + h), top]) }
    line(colour('--strap'), 1.5, ...path, [rear ? W : x, 0])
  })
  line(rule, 2, [0, 0], [long, 0])
  line(rule, 1, [0, H], [long, H])
  line(colour('--rule-2'), 1, [-99, -bed], [99, -bed])
  for (const [side, at, out] of rear ? [['left', 0, -1], ['right', W, 1]] as const : [['front', 0, -1], ['rear', L, 1]] as const) for (const z of [0, 1, 2]) {
    let far = 0, fill = 0
    setup.panels.forEach((p, i) => { if (p.side === side && Math.floor((p.c[2] / H) * 3) === z) { const v = rec.panels[f * setup.panels.length + i]; far = Math.max(far, Number.isNaN(v) ? Infinity : v); fill = Math.max(fill, p.fill ?? 0) } })
    if (fill && far < Infinity) { g.fillStyle = colour('--rule-2'); g.fillRect(X(at + out * far - (out > 0 ? fill : 0)), Y(((z + 1) * H) / 3), fill * k, (H / 3) * k) }
    if (far < Infinity) line(rule, 1.5, [at, (z * H) / 3], [at + out * Math.max(0, far), ((z + 0.5) * H) / 3], [at, ((z + 1) * H) / 3])
  }
}

/** Row of the goods list behind every body. */
const known = new WeakMap<Pieces, Int32Array>()
function itemsOf(t: Test, { pieces, setup }: Run) {
  let out = known.get(pieces)
  if (!out) {
    known.set(pieces, (out = new Int32Array(setup.bodies.length)))
    for (let i = 0; i < pieces.body.length; i++) out[pieces.body[i]] = t.shown.plan.groups[pieces.group[i]].item
  }
  return out
}

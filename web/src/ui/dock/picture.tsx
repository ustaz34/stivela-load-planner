// The large picture of a step: the vehicle with everything loaded so far, pale, and the block
// to load now in its colours. In 3D where the device can, else as two flat drawings.
import { effect } from '@preact/signals'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as THREE from 'three'
import { ink } from '../../data/palette'
import { flat, type Rect } from '../../draw/flat'
import type { Parcel } from '../../io/link'
import type { Vec3 } from '../../model'
import { mergeBoxes } from '../../scene/cargo'
import { DARK, LIGHT, Stage, type Shot } from '../../scene/stage'
import { dark } from '../../state/ui'
import { aim, type Aim } from './aim'
import type { Talk } from './say'
import { NEAR, stepOf, type Step } from './steps'

/** More pieces than a phone can move at ease. */
export const HEAVY = 16_000

interface Props { p: Parcel; at: number; t: Talk }
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// ------------------------------------------------------------------ 3D

export function Solid({ p, at, t, onBroken }: Props & { onBroken: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const show = useRef<((k: number) => void) | null>(null)
  useEffect(() => {
    let s: Stage
    try { s = new Stage(canvas.current!) } catch (e) { console.warn(e); onBroken(); return }
    const { load, plan } = p, { groups, fleet } = plan.vehicles[0], type = load.fleet[fleet].vehicle
    s.setVehicle(type)
    s.setCargo(load.items, groups, load.items.map(i => ink(i.color)), false)
    s.insets = { top: 12, bottom: 12 }
    // Posts and rails of the open side would cross the picture; thin outlines remain.
    for (const part of ['frame', 'cage']) { const m = s.model.object.getObjectByName(part); if (m) m.visible = false }
    if (import.meta.env.DEV) Object.assign(window, { dockStage: s })
    const frame = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ color: '#ffffff' }))
    s.extras.add(frame)
    let now = -1, way = 1, last: Aim | undefined
    const enter = (dt: number) => {
      if (way >= 1) return false
      way = Math.min(1, way + dt / 1.25)
      s.cargo.setStep(now + Math.min(way, 0.9999))
      s.touch()
      return true
    }
    s.tickers.add(enter)
    const begin = () => { way = still() ? 0.9999 : 0; s.invalidate() }
    show.current = k => {
      const first = now < 0
      now = k
      const step = stepOf(load, groups, type.inner, k)
      last = aim(groups, k, type.inner, last)
      frame.geometry.dispose()
      frame.geometry = edges(step)
      s.cargo.setStep(k)
      s.cargo.mark(q => (q.group === k ? 0 : -1))
      s.fly(shot(step, type.inner, last), first || still() ? 0 : 0.8)
      begin()
    }
    // A tap on the picture shows once more how the block goes in.
    s.events = { onPick: begin }
    const lost = (e: Event) => { e.preventDefault(); onBroken() }
    canvas.current!.addEventListener('webglcontextlost', lost)
    const off = effect(() => s.theme(dark.value ? DARK : LIGHT))
    show.current(at)
    return () => {
      show.current = null
      off()
      s.canvas.removeEventListener('webglcontextlost', lost)
      frame.geometry.dispose()
      frame.material.dispose()
      s.dispose()
      s.renderer.forceContextLoss()
    }
  }, [p])
  useEffect(() => { show.current?.(at) }, [at])
  return <canvas ref={canvas} role="img" aria-label={t.list(t.place(stepOf(p.load, p.plan.vehicles[0].groups, inner(p), at)))} />
}

const inner = (p: Parcel) => p.load.fleet[p.plan.vehicles[0].fleet].vehicle.inner

/** White bars along the edges of the block. */
function edges({ group: g, size }: Step) {
  const r = 0.016, a = g.pos.map(v => v / 1000 - r / 2), b = g.pos.map((v, i) => (v + size[i]) / 1000 + r / 2)
  const bars: [number, number, number, number, number, number][] = []
  for (let along = 0; along < 3; along++) for (const u of [a, b]) for (const v of [a, b]) {
    const c = [0, 0, 0], d = [r, r, r]
    c[along] = (a[along] + b[along]) / 2
    d[along] = b[along] - a[along] + r
    c[(along + 1) % 3] = u[(along + 1) % 3]
    c[(along + 2) % 3] = v[(along + 2) % 3]
    bars.push([c[0], c[1], c[2], d[0], d[1], d[2]])
  }
  return mergeBoxes(bars)
}

/** The block with the walls and some of the hold around it. */
function shot(s: Step, inner: Vec3, { az, el }: Aim): Shot {
  const m = (mm: number) => mm / 1000
  const top = Math.min(inner[2], Math.max(1500, s.base + s.size[2] + 300))
  return { az, el, fov: 30, box: [[m(Math.max(0, s.front - 900)), 0, 0], [m(Math.min(inner[0], s.front + s.size[0] + 500)), m(inner[1]), m(top)]] }
}

// ------------------------------------------------------------------ flat

const EDGE = 14, TEXT = 18

/** The view through the doors and a plan of the whole hold with the front wall at the top: in
 *  both, left is left for a person who stands at the doors. */
export function Flat({ p, at, t }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [[W, H], setSize] = useState([0, 0])
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([Math.floor(e.contentRect.width), Math.floor(e.contentRect.height)]))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  return <div class="dock-flat" ref={box}>{W > 120 && H > 90 && <Sheets {...{ p, at, t, W, H }} />}</div>
}

function Sheets({ p, at, t, W, H }: Props & { W: number; H: number }) {
  const { groups } = p.plan.vehicles[0], hold = inner(p), [L, B, Z] = hold
  const step = stepOf(p.load, groups, hold, at)
  const near = step.left <= step.right, gap = near ? step.left : step.right
  // Room for the measurements: one at the right of either drawing, one below the first.
  const note = (W < 420 ? 66 : 76) + (t.w.rtl ? 8 : 0)
  const low = EDGE + TEXT + 4
  const s = Math.min((H - 2 * low) / L, (W * 0.24) / B)
  const r = Math.max(0, Math.min((H - EDGE - low) / Z, (W - 2 * EDGE - 2 * note - s * B) / B))
  const x = Math.max(EDGE, (W - (r + s) * B - 2 * note) / 2), y = Math.max(EDGE, (H - low - Z * r) / 2)
  const px = x + B * r + note, py = (H - L * s) / 2
  const floor = y + Z * r, foot = floor - step.base * r, from = near ? x : x + (B - gap) * r
  const front = step.front * s
  // In painting order, the block to load now last, even where loaded goods would cover it.
  const order = (list: Rect[]) => list.sort((a, b) => Number(a.group === at) - Number(b.group === at))
  const past = groups.slice(0, at + 1)
  const colour = (q: Rect) => ink(p.load.items[q.item].color)
  return (
    <svg width={W} height={H} role="img" aria-label={t.list(t.place(step))}>
      <g transform={`translate(${x} ${y})`}>
        {order(flat('rear', past, hold)).map(q => <Block key={q.group} now={q.group === at} x={q.x * r} y={q.y * r} w={q.w * r} h={q.h * r} nx={q.nx} ny={q.ny} fill={colour(q)} />)}
        <rect class="dock-hold" width={B * r} height={Z * r} />
      </g>
      <g transform={`translate(${px} ${py})`}>
        {order(flat('top', past, hold)).map(q => <Block key={q.group} now={q.group === at} x={(B - q.y - q.h) * s} y={q.x * s} w={q.h * s} h={q.w * s} nx={q.ny} ny={q.nx} fill={colour(q)} />)}
        <rect class="dock-hold" width={B * s} height={L * s} />
      </g>
      <g class="dock-scale">
        {gap > NEAR && <><path d={`M${from} ${floor + 9}h${gap * r}M${from} ${floor + 5}v8M${from + gap * r} ${floor + 5}v8`} /><text x={Math.min(Math.max(from + (gap * r) / 2, x + 24), x + B * r - 24)} y={floor + 11 + TEXT} text-anchor="middle">{t.length(gap, true)}</text></>}
        {step.base > 0 && <><path d={`M${x + B * r + 9} ${foot}V${floor}M${x + B * r + 5} ${foot}h8M${x + B * r + 5} ${floor}h8`} /><text x={x + B * r + 17} y={(foot + floor) / 2 + 6}>{t.length(step.base, true)}</text></>}
        {step.front > NEAR && <><path d={`M${px + B * s + 9} ${py}v${front}M${px + B * s + 5} ${py}h8M${px + B * s + 5} ${py + front}h8`} /><text x={px + B * s + 17} y={py + Math.max(front / 2, 8) + 6}>{t.length(step.front, true)}</text></>}
        <text class="dock-end" x={px + (B * s) / 2} y={py - 7} text-anchor="middle">{t.w.front}</text>
        <text class="dock-end" x={px + (B * s) / 2} y={py + L * s + 17} text-anchor="middle">{t.w.doors}</text>
      </g>
    </svg>
  )
}

function Block({ x, y, w, h, nx, ny, fill, now }: { x: number; y: number; w: number; h: number; nx: number; ny: number; fill: string; now: boolean }) {
  const cuts = []
  if (w / nx > 5) for (let i = 1; i < nx; i++) cuts.push(`M${(x + (w * i) / nx).toFixed(1)} ${y.toFixed(1)}v${h.toFixed(1)}`)
  if (h / ny > 5) for (let i = 1; i < ny; i++) cuts.push(`M${x.toFixed(1)} ${(y + (h * i) / ny).toFixed(1)}h${w.toFixed(1)}`)
  return <g class={now ? 'dock-now' : 'dock-past'}><rect x={x} y={y} width={w} height={h} fill={now ? fill : `color-mix(in srgb, ${fill} 62%, var(--stage))`} />{cuts.length > 0 && <path d={cuts.join('')} />}</g>
}

// The vehicle from the side with its loads, which can be dragged along the floor or moved
// with the arrow keys, its axles, the centre of gravity and the stretch it may lie in.
import { useLayoutEffect, useRef } from 'preact/hooks'
import { num } from '../../../format'
import type { Vehicle } from '../../../model'
import { laid, type Answer, type Base, type Load } from './axle'

/** Height of the drawn body, load and wheels, mm: a picture, not a measure. */
const H = 2600, TALL = 1900, R = 520
/** Width of what takes a finger, mm: 44 px on the narrowest phone for a load that stands alone. */
const GRAB = 2600

interface Props { v: Vehicle; base: Base; a: Answer; loads: Load[]; onMove: (i: number, at: number) => void }

export function Drawing({ v, base, a, loads, onMove }: Props) {
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ i: number; x: number; at: number } | null>(null)
  const L = v.inner[0], wheels = base.axles.filter(g => g.axles > 0 && g.group !== 'gross')
  const left = Math.min(0, ...wheels.map(g => g.x)) - 900, width = Math.max(L + 500, ...wheels.map(g => g.x + ((g.axles - 1) / 2) * 1320 + R + 200)) - left
  const over = new Set((a.refuse ? [] : a.rows).filter(r => r.load > r.max + 0.5 || (r.axles > 0 && r.load < -0.5)).map(r => r.by))
  // The sentences above the drawing grow and shrink with the verdict. The page is scrolled by as
  // much, so that the drawing stays where the finger is.
  const stood = useRef<number | null>(null)
  const shift = (i: number, at: number) => {
    stood.current = svg.current!.getBoundingClientRect().top
    onMove(i, at)
  }
  useLayoutEffect(() => {
    if (stood.current === null) return
    scrollBy({ top: svg.current!.getBoundingClientRect().top - stood.current, behavior: 'instant' })
    stood.current = null
  })
  // Whole centimetres, but never past the doors: a hold is not always whole centimetres long.
  const clamp = (l: Load, at: number) => Math.max(0, Math.min(L - l.length, Math.round(at / 10) * 10))
  // What a finger takes hold of: wide, but never over the picture of another load.
  const grab = (i: number, l: Load) => {
    const end = l.at + l.length, mid = l.at + l.length / 2
    let from = mid - Math.max(l.length, GRAB) / 2, to = mid + Math.max(l.length, GRAB) / 2
    loads.forEach((typed, k) => {
      const o = laid(typed, L)
      if (k === i || typed.spread) return
      if (o.at < l.at) from = Math.max(from, Math.min(l.at, o.at + o.length))
      if (o.at + o.length > end) to = Math.min(to, Math.max(end, o.at))
    })
    return { x: from, width: to - from }
  }
  const key = (i: number, l: Load) => (e: KeyboardEvent) => {
    const step = { ArrowLeft: -50, ArrowRight: 50, ArrowDown: -50, ArrowUp: 50, PageDown: -500, PageUp: 500 }[e.key]
    const to = step !== undefined ? l.at + step : e.key === 'Home' ? 0 : e.key === 'End' ? L : null
    if (to === null) return
    e.preventDefault()
    shift(i, clamp(l, to))
  }
  const down = (i: number, l: Load) => (e: PointerEvent) => {
    drag.current = { i, x: e.clientX, at: l.at }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (d) shift(d.i, clamp(laid(loads[d.i], L), d.at + ((e.clientX - d.x) * width) / svg.current!.getBoundingClientRect().width))
  }
  const up = () => { drag.current = null }
  return (
    <figure class="sight dingil-draw">
      <svg ref={svg} viewBox={`${left} -150 ${width} ${H + 2 * R + 560}`} role="group" aria-label="Araç yandan, yükler sürüklenebilir">
        <rect width={L} height={H} class="sight-hold" />
        <path d={`M0 ${H + 60}H${L}`} class="dingil-chassis" />
        {wheels.map(g => Array.from({ length: g.axles }, (_, k) => (
          <circle key={g.group + k} cx={g.x + (k - (g.axles - 1) / 2) * 1320} cy={H + R + 100} r={R} class={over.has(g.group as never) ? 'dingil-wheel over' : 'dingil-wheel'} />
        )))}
        {loads.map((typed, i) => {
          const l = laid(typed, L), free = !l.spread && l.length < L
          return (
            <g
              key={i} class={free ? 'dingil-load free' : 'dingil-load'} tabindex={free ? 0 : undefined} role={free ? 'slider' : 'img'}
              aria-label={`${i + 1}. yük, ${num(l.weight)} kg${free ? ', ön duvardan uzaklık' : ', boydan boya yayılı'}`}
              aria-valuemin={free ? 0 : undefined} aria-valuemax={free ? (L - l.length) / 10 : undefined} aria-valuenow={free ? l.at / 10 : undefined} aria-valuetext={free ? `${num(l.at / 10)} cm` : undefined}
              onKeyDown={free ? key(i, l) : undefined} onPointerDown={free ? down(i, l) : undefined} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            >
              {free && <rect class="dingil-grab" {...grab(i, l)} y={0} height={H} />}
              <rect x={l.at} y={H - (l.spread ? TALL / 2 : TALL)} width={l.length} height={l.spread ? TALL / 2 : TALL} />
              <text x={l.at + l.length / 2} y={H - (l.spread ? 250 : 700)} text-anchor="middle">{i + 1}</text>
            </g>
          )
        })}
        {a.room && !a.refuse && <path d={`M${Math.max(0, a.room.from)} ${H + 2 * R + 200}H${Math.min(L, a.room.to)}`} class="dingil-room" />}
        {!a.refuse && <path d={`M${a.x} 0V${H + 2 * R + 80}M${a.x - 160} ${H + 2 * R + 270}L${a.x} ${H + 2 * R + 80}L${a.x + 160} ${H + 2 * R + 270}Z`} class="dingil-centre" />}
      </svg>
      <figcaption>Ön duvar solda. Yükü parmakla ya da fareyle sürükleyin<span class="dingil-keys">; klavyede ok tuşları 5 cm, Page Up ve Page Down 50 cm kaydırır</span>. Kesik çizgi ağırlık merkezi{a.room ? ', yeşil şerit bu ağırlık için merkezin durabileceği yer' : ''}.</figcaption>
    </figure>
  )
}

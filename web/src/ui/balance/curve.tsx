// The load distribution curve: how much the vehicle carries with the centre of gravity at
// a given distance from the front wall, and where the present load lies.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { legalLimits } from '../../data/legal'
import { kg, metres, num, pct } from '../../format'
import type { Stats, Vehicle } from '../../model'
import { doc } from '../../state/doc'
import { arrange, LINE, measureAgain, wide, type Label, type Place } from './labels'
import { askedShare, best, binding, curve, findings, groupOf, most, rowsOf, STEERED, zone, type By, type Limits, type Line, type Piece } from './statics'
import { called, low, tie, words, type Name } from './words'

export interface Spot { /** Number of the stop served last, 0 at departure. */ no: number; stats: Stats }

const H = 226, LEFT = 27, RIGHT = 9, TOP = 26, BOTTOM = 40

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0), [typed, setType] = useState(false)
  useEffect(() => {
    // The names are measured, so they are placed again once their type has arrived.
    void document.fonts?.ready.then(() => { measureAgain(); setType(true) })
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    o.observe(ref.current!)
    return () => o.disconnect()
  }, [])
  return [ref, width, typed] as const
}

/** Round steps with at most `n` of them up to `top`. */
const stepFor = (top: number, n: number) => [0.2, 0.5, 1, 2, 5, 10, 20].find(s => top / s <= n) ?? 50

/** Tonnes without rounding a limit up. */
const t = (kg: number) => `${num(Math.floor(kg / 10) / 100, 2)} t`

export function Curve({ type, limits, spots, now }: { type: Vehicle; limits: Limits; spots: Spot[]; now: number }) {
  const w = words()
  const [ref, width, typed] = useWidth()
  const [probe, setProbe] = useState<number | null>(null)
  const length = type.inner[0], lines = useMemo(() => binding(limits), [limits])
  const here = spots[now], legal = doc.value.legal, law = legalLimits(type, legal)
  const axles = here.stats.axles, box = type.kind === 'container'
  // The pin stands for the tractor where the law for the tractor is what holds it down.
  const tractor = rowsOf(type, here.stats, law).some(r => r.by === 'tractor')
  const nameOf = (by: By) => {
    const g = groupOf(by, axles)
    return called((by === 'kingpin' && tractor ? 'tractor' : g?.group ?? by) as Name, g?.axles, box)
  }
  const driven = () => { const a = askedShare(here.stats, law.drive!.share); return a.short ? pct(a.share, 1) : pct(a.share) }
  const sub = (by: By) => (by === 'leastDrive' ? w.atLeast(driven()) : by === 'leastSteer' ? w.atLeast(pct(STEERED)) : by.startsWith('lift-') ? w.lifts
    : t(by === 'kingpin' && tractor ? law.tractor!.kg! : limits.lines.find(l => l.by === by)!.max))

  const top = Math.max(type.payload, ...spots.map(s => s.stats.weight)) * 1.04, yStep = stepFor(top / 1000, 6) * 1000, yMax = top
  const xStep = stepFor(length / 1000, Math.max(4, (width - LEFT) / 34)) * 1000
  const X = (mm: number) => LEFT + (mm / length) * (width - LEFT - RIGHT), Y = (load: number) => H - BOTTOM - (Math.min(load, yMax) / yMax) * (H - BOTTOM - TOP)

  const pieces = useMemo(() => curve(lines, length).map(p => ({ ...p, points: trace(lines, p) })), [lines, length])

  // Nothing in here depends on where somebody points.
  const { all, soft, points, names } = useMemo(() => {
    const all = pieces.flatMap(p => p.points.map(q => ({ x: X(q.x), y: Y(q.kg), by: p.by })))
    const soft = dashed(limits, lines, length).map(d => ({ by: d.by, points: d.points.map(q => ({ x: X(q.x), y: Y(q.kg) })) }))
    const points = spots.map(p => ({ x: X(p.stats.cog[0]), y: Y(p.stats.weight) }))
    const names = arrange(
      [
        ...pieces.flatMap((p): (Label & { level: boolean })[] => {
          const on = all.filter(q => q.by === p.by), a = on[0], b = on[on.length - 1], lines = [p.by === 'kingpin' && tractor ? w.tractor : nameOf(p.by), sub(p.by)], level = Math.abs(a.y - b.y) < 3
          return level ? [{ key: p.by, level, lines: [lines.join(' ')], places: above(a, b, 7) }, { key: p.by, level, lines, places: above(a, b, 7 + LINE) }] : [{ key: p.by, level, lines, places: beside(on, all) }]
        }).sort((a, b) => Number(b.level) - Number(a.level)),
        ...soft.map(({ by, points }) => ({ key: by, lines: [nameOf(by), sub(by)], places: beside(points, points, [[true, 7], [false, 7], [true, 24]]) })),
        ...(box ? [{ key: 'middle', lines: [w.middle], places: [0.55, 0.45].flatMap(k => [0.5, 0.35, 0.65, 0.2, 0.8, 0.05].map((up): Place => ({ x: X(length * k) + (k > 0.5 ? 7 : -7), y: Y(yMax * up) - 4, at: k > 0.5 ? 'start' : 'end' }))) }] : []),
      ],
      { x0: LEFT + 2, x1: width, y0: 0, y1: Y(0) - 1 },
      // Nothing may look like the name of the point itself.
      points.map((p, i) => ({ x0: p.x - (i === now ? 14 : 9), x1: p.x + (i === now ? 14 : 9), y0: p.y - 11, y1: p.y + 11 })),
      [...dense(all), ...soft.flatMap(d => d.points)],
      // The dotted lines to the axes and the way from stop to stop are better left free, too.
      [{ x0: LEFT, x1: points[now].x, y0: points[now].y - 4, y1: points[now].y + 4 }, { x0: points[now].x - 3, x1: points[now].x + 3, y0: points[now].y, y1: Y(0) }, ...(box ? [0.45, 0.55].map(k => ({ x0: X(length * k) - 2, x1: X(length * k) + 2, y0: Y(type.payload), y1: Y(0) })) : []), ...points.slice(1).flatMap((p, i) => [0.1, 0.3, 0.5, 0.7, 0.9].map(k => {
        const q = points[i], x = mix(q.x, p.x, k), y = mix(q.y, p.y, k), a = Math.abs(p.x - q.x) / 10, b = Math.abs(p.y - q.y) / 10
        return { x0: x - a, x1: x + a, y0: y - b, y1: y + b }
      }))],
    )
    return { all, soft, points, names }
  }, [pieces, limits, spots, now, width, typed, w, legal])

  const s = here.stats, x = s.cog[0], bad = findings(limits, s).some(f => f.firm)
  // In a container the code for packing it has a say in where the load has to be, too.
  const z = zone([...lines, ...limits.lines.filter(l => l.by === 'forward' || l.by === 'back')], s.weight, length) ?? zone(lines, s.weight, length)
  /** The zone in words. Its ends are rounded inwards, but never past a load that lies inside. */
  const where = () => {
    const load = kg(s.weight), near = Math.round(x / 10) * 10
    if (!z) return w.zoneNone(load)
    const from = Math.ceil(z.from / 10) * 10, to = Math.floor(z.to / 10) * 10
    if (from >= to) return w.zoneAt(load, metres((z.from + z.to) / 2), metres(x))
    const a = metres(x >= z.from ? Math.min(from, near) : from), b = metres(x <= z.to ? Math.max(to, near) : to)
    return z.fromBy && z.toBy ? w.zone(load, a, b, metres(x)) : z.toBy ? w.zoneMost(load, b, metres(x)) : z.fromBy ? w.zoneLeast(load, a, metres(x)) : w.zoneAny(load, metres(x))
  }
  const move = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    setProbe(Math.max(0, Math.min(length, ((e.clientX - r.left - LEFT) / (width - LEFT - RIGHT)) * length)))
  }
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -100, ArrowRight: 100, PageDown: -1000, PageUp: 1000 }[e.key], at = probe ?? x
    const to = by ? Math.round((at + by) / 100) * 100 : e.key === 'Home' ? 0 : e.key === 'End' ? length : null
    if (e.key === 'Escape') { setProbe(null); return }
    if (to === null) return
    setProbe(Math.max(0, Math.min(length, to)))
    e.preventDefault()
  }
  const read = probe === null ? null : most(lines, probe)
  const reading = read && w.reading(metres(probe!), kg(Math.floor(read.kg / 10) * 10), low(read.by === 'leastDrive' ? w.share(nameOf(read.by)) : nameOf(read.by)) + (read.by.startsWith('lift-') ? ` (${w.lifts})` : ''))
  return (
    <section class="balance-curve">
      <h3>{w.curve}</h3>
      <div ref={ref} class="balance-plot" style={{ height: `${H}px` }} tabIndex={0} role="slider" aria-label={w.chart} aria-valuemin={0} aria-valuemax={length / 1000} aria-valuenow={(probe ?? x) / 1000}
        aria-valuetext={reading ?? metres(x)} onKeyDown={key} onBlur={() => setProbe(null)} onPointerMove={move} onPointerDown={move} onPointerLeave={e => { if (e.pointerType === 'mouse') setProbe(null) }}>
        {width > 0 && (
          <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden="true">
            <text class="axis" x="0" y="11">{w.axisY}</text>
            {Array.from({ length: Math.floor(yMax / yStep) + 1 }, (_, i) => i * yStep).map(v => (
              <g key={v}><path class={v ? 'grid' : 'base'} d={`M${LEFT} ${Y(v)}H${width - RIGHT}`} /><text class="axis" x={LEFT - 5} y={Y(v) + 4} text-anchor="end">{num(v / 1000, 1)}</text></g>
            ))}
            {Array.from({ length: Math.floor(length / xStep) + 1 }, (_, i) => i * xStep).map(v => (
              <g key={v}><path class="tick" d={`M${X(v)} ${H - BOTTOM}v4`} />{X(v) < width - RIGHT - wide(w.doors) - 12 && <text class="axis" x={X(v)} y={H - BOTTOM + 16} text-anchor="middle">{num(v / 1000, 1)}</text>}</g>
            ))}
            <text class="axis" x={width - RIGHT} y={H - BOTTOM + 16} text-anchor="end">{w.doors}</text>
            <text class="axis" x={LEFT} y={H - 5}>{w.axisX}</text>

            <path class="area" d={`${path(all)}L${X(length)} ${Y(0)}H${X(0)}Z`} />
            {soft.map(d => <path key={d.by} class="soft" d={path(d.points)} />)}
            {box && [0.45, 0.55].map(k => <path key={k} class="soft" d={`M${X(length * k)} ${Y(0)}V${Y(type.payload)}`} />)}
            <path class="guide" d={`M${LEFT} ${Y(s.weight)}H${X(x)}V${Y(0)}`} />
            <path class="line" d={path(all)} />
            {names.map(({ key, lines, place }) => <text key={key} class="edge" text-anchor={place.at}>{lines.map((l, i) => <tspan key={i} x={place.x} y={place.y + i * LINE}>{l}</tspan>)}</text>)}
            {spots.length > 1 && <path class="trip" d={path(points)} />}
            {spots.map((p, i) => i !== now && (
              <g key={i} class={`spot${findings(limits, p.stats).some(f => f.firm) ? ' bad' : ''}`}>
                <circle cx={points[i].x} cy={points[i].y} r={spots.length > 9 || !p.no ? 3.5 : 7} />
                {spots.length <= 9 && p.no > 0 && <text x={points[i].x} y={points[i].y + 3.7} text-anchor="middle">{p.no}</text>}
              </g>
            ))}
            <circle class={`now${bad ? ' bad' : ''}`} cx={X(x)} cy={Y(s.weight)} r="6" />
            {probe !== null && <><path class="probe" d={`M${X(probe)} ${Y(0)}V${TOP - 8}`} /><circle class="probe" cx={X(probe)} cy={Y(read!.kg)} r="4" /></>}
          </svg>
        )}
      </div>
      <p class="balance-read" aria-live="off">
        {tie(reading ?? where())}
      </p>
    </section>
  )
}

type Dot = { x: number; y: number }
const path = (points: Dot[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')
const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** A line as dots close to each other, jumps included. */
const dense = (on: Dot[]) => on.slice(1).flatMap((q, i) => {
  const p = on[i], n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 4)
  return Array.from({ length: n }, (_, k): Dot => ({ x: mix(p.x, q.x, k / n), y: mix(p.y, q.y, k / n) }))
})

/** Points of one edge, evenly spread both along and up, so that steep parts stay smooth. */
function trace(lines: Line[], { by, from, to }: Piece) {
  const pad = (to - from) * 1e-6, l = lines.find(k => k.by === by)!, a = most(lines, from + pad).kg, b = most(lines, to - pad).kg
  const xs = Array.from({ length: 25 }, (_, i) => mix(from + pad, to - pad, i / 24))
  if (l.perMoment) for (let i = 1; i < 32; i++) { const w = mix(a, b, i / 32); if (w > 0) xs.push((l.max - l.base - l.perKg * w) / (l.perMoment * w)) }
  return xs.filter(x => x >= from && x <= to).sort((p, q) => p - q).map(x => ({ x, kg: most(lines, x).kg }))
}

/** The least shares on an axle that are advice and not a limit, up to the curve. */
function dashed(limits: Limits, road: Line[], length: number) {
  const top = best(road, length).kg
  return limits.lines.filter(l => (l.by === 'leastDrive' || l.by === 'leastSteer') && !road.includes(l)).map(l => ({
    by: l.by,
    points: Array.from({ length: 90 }, (_, i) => top * (1 - i / 91)).map(kg => ({ kg, x: (l.max - l.base - l.perKg * kg) / (l.perMoment * kg) })).filter(p => p.x >= 0 && p.x <= length && p.kg <= most(road, p.x).kg),
  })).filter(d => d.points.length > 1)
}

/** Places over a level edge. */
const above = (a: Dot, b: Dot, off: number): Place[] => [0.5, 0.35, 0.65, 0.2, 0.8, 0].map(k => ({ x: mix(a.x, b.x, k), y: Math.min(a.y, b.y) - off, at: 'middle' }))

/** Places next to an edge, from its middle outwards: on its open side, which is left of a rising
 *  one and right of a falling one, close by or a little off, and after those under the curve.
 *  The two lines of text keep clear of the curve over their whole height. */
function beside(on: Dot[], all: Dot[], sides: [outside: boolean, off: number][] = [[true, 7], [true, 24], [true, 42], [false, 7]]): Place[] {
  const rising = on[on.length - 1].y < on[0].y, ys = on.map(p => p.y), mid = (Math.min(...ys) + Math.max(...ys)) / 2
  const end = on[rising ? on.length - 1 : 0].x, open = all.filter(p => (rising ? p.x <= end : p.x >= end))
  return sides.flatMap(([outside, off]) => Array.from({ length: 30 }, (_, i) => mid + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 6).flatMap((y): Place[] => {
    const near = (outside ? open : on).filter(p => p.y > y - 14 && p.y < y + 22).map(p => p.x), left = rising === outside
    return near.length ? [{ x: left ? Math.min(...near) - off : Math.max(...near) + off, y, at: left ? 'end' : 'start' }] : []
  }))
}

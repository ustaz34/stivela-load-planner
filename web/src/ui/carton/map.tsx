// Cartons per vehicle for every change of length and width, as a field of colours: blue
// where more fit than today, brown where fewer do.
import { useMemo, useState } from 'preact/hooks'
import { cm, num, pct, size as sizeText } from '../../format'
import { strings } from '../../i18n'
import type { Vec3 } from '../../model'
import { best, type MapCell, type Sweep } from '../../state/advice'
import { by, share } from '../panels/carton'

const words = strings({
  tr: {
    title: 'Boy ve en değişirse', field: 'Boy ve en değişiminin haritası. Ok tuşlarıyla gezilir.', length: 'Boy, cm', width: 'En, cm', height: 'Yükseklik', heightNow: (s: string) => `${s} cm`, same: 'değişmiyor',
    pieces: (n: string) => `${n} koli`, volume: (p: string) => `koli hacmi ${p}`, sameVolume: 'koli hacmi aynı', out: 'iç hacim sınırının dışında', busy: 'hesaplanıyor', as: 'bugünkü kadar', legend: 'Bugüne göre koli sayısı', blank: 'Boş kareler iç hacim sınırının dışında kalır.',
  },
  en: {
    title: 'If length and width change', field: 'Map of changes in length and width. Move with the arrow keys.', length: 'Length, cm', width: 'Width, cm', height: 'Height', heightNow: s => `${s} cm`, same: 'unchanged',
    pieces: n => `${n} cartons`, volume: p => `carton volume ${p}`, sameVolume: 'same carton volume', out: 'outside the limits for the room inside', busy: 'being worked out', as: 'as today', legend: 'Number of cartons compared with today', blank: 'Empty squares are outside the limit for the room inside.',
  },
  de: {
    title: 'Wenn sich Länge und Breite ändern', field: 'Karte der Änderungen von Länge und Breite. Mit den Pfeiltasten bewegen.', length: 'Länge, cm', width: 'Breite, cm', height: 'Höhe', heightNow: s => `${s} cm`, same: 'unverändert',
    pieces: n => `${n} Kartons`, volume: p => `Kartonvolumen ${p}`, sameVolume: 'gleiches Kartonvolumen', out: 'außerhalb der Grenzen für den Innenraum', busy: 'wird berechnet', as: 'wie heute', legend: 'Zahl der Kartons gegenüber heute', blank: 'Leere Felder liegen außerhalb der Grenze für den Innenraum.',
  },
})

/** Colour steps on either side of "as many as today", and the change that fills them. */
const STEPS = 6
const FULL = 0.15
const tone = (v: number) => {
  const k = Math.min(STEPS, Math.ceil((Math.abs(v) / FULL) * STEPS - 1e-9))
  return k === 0 ? 'even' : `${v > 0 ? 'more' : 'less'} t${k}`
}

interface Props {
  rows: (MapCell[] | undefined)[]
  /** Rows still being worked out. */
  open: number
  side: number
  sweep: Sweep
  size: Vec3
  now: number
  pick: Vec3
  onPick: (p: Vec3) => void
  /** Only the map: no height, no notes. */
  plain?: boolean
}

export function CartonMap({ rows, open, side, sweep, size, now, pick, onPick, plain }: Props) {
  const w = words()
  const [hover, setHover] = useState<[number, number] | null>(null)
  const mid = (side - 1) / 2
  const at = (mm: number) => mm / sweep.step + mid
  const field = useMemo(() => (
    <g>
      {rows.map((row, r) => row?.map((c, k) => c.count !== null && <rect key={k} class={tone(c.count / now - 1)} x={k + 0.05} y={side - 1 - r + 0.05} width="0.9" height="0.9" />))}
    </g>
  ), [rows, now, side])

  const cell = (e: PointerEvent): [number, number] => {
    const b = (e.currentTarget as Element).getBoundingClientRect()
    const clamp = (v: number) => Math.max(0, Math.min(side - 1, Math.floor(v * side)))
    return [side - 1 - clamp((e.clientY - b.top) / b.height), clamp((e.clientX - b.left) / b.width)]
  }
  const take = ([r, c]: [number, number]) => onPick([(r - mid) * sweep.step, (c - mid) * sweep.step, pick[2]])
  const chosen: [number, number] = [at(pick[0]), at(pick[1])]
  const [r, c] = hover ?? chosen
  const shown = rows[r]?.[c]
  const l = (r - mid) * sweep.step, b = (c - mid) * sweep.step
  const now3 = [size[0] + l, size[1] + b, size[2] + pick[2]] as Vec3
  const ticks = [-1, -0.5, 0, 0.5, 1].map(k => Math.round((k * sweep.range) / sweep.step) * sweep.step)
  const box = ([row, col]: [number, number], className: string) => <rect class={className} x={col} y={side - 1 - row} width="1" height="1" vector-effect="non-scaling-stroke" />
  return (
    <section class="carton-map" aria-label={w.title}>
      <h3>{w.title}</h3>
      <p class="carton-read" aria-live="polite">
        <strong class="n">{sizeText(now3)}</strong>
        <span class="n">{!shown ? (open ? w.busy : w.out) : shown.count === null ? w.out : <><b>{w.pieces(num(shown.count))}</b>{shown.count !== now && `, ${share(shown.count / now - 1)}`}</>}</span>
        <small>{shown && shown.count !== null && (Math.abs(shown.volume) < 5e-4 ? w.sameVolume : w.volume(share(shown.volume)))}</small>
      </p>
      <div class="carton-field">
        <span class="carton-y">{w.length}</span>
        <div class="carton-ty n" aria-hidden="true">{ticks.slice().reverse().map(t => <span key={t} style={{ top: `${((side - 1 - at(t) + 0.5) / side) * 100}%` }}>{by(t) || '0'}</span>)}</div>
        <svg
          viewBox={`0 0 ${side} ${side}`} tabIndex={0} role="application" aria-label={w.field} class={open ? 'busy' : ''}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); take(cell(e)) }}
          onPointerMove={e => { const at = cell(e); if (e.buttons) take(at); if (!hover || hover[0] !== at[0] || hover[1] !== at[1]) setHover(e.pointerType === 'mouse' ? at : null) }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={e => {
            const d = ({ ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key]
            if (!d) return
            e.preventDefault()
            setHover(null)
            const to = chosen.map((v, k) => Math.max(0, Math.min(side - 1, Math.round(v) + d[k]))) as [number, number]
            take(to)
          }}
        >
          {field}
          {best.value.filter(c => c.by[2] === pick[2]).map(c => <circle key={c.by.join()} class="carton-dot" cx={at(c.by[1]) + 0.5} cy={side - 1 - at(c.by[0]) + 0.5} r="0.2" />)}
          {box([mid, mid], 'carton-now')}
          {hover && box(hover, 'carton-hover')}
          {box(chosen, 'carton-pick')}
        </svg>
        <div class="carton-tx n" aria-hidden="true">{ticks.map(t => <span key={t} style={{ left: `${((at(t) + 0.5) / side) * 100}%` }}>{by(t) || '0'}</span>)}</div>
        <span class="carton-x">{w.width}</span>
      </div>
      {!plain && <label class="carton-height">
        <span>{w.height}</span>
        <input type="range" min={-sweep.range} max={sweep.range} step={sweep.step} value={pick[2]} aria-valuetext={pick[2] ? w.heightNow(by(pick[2])) : w.same} onInput={e => onPick([pick[0], pick[1], Number(e.currentTarget.value)])} />
        <span class="n">{cm(size[2] + pick[2])} cm{pick[2] !== 0 && ` (${by(pick[2])})`}</span>
      </label>}
      <div class="carton-legend">
        <span class="sr">{w.legend}</span>
        <div aria-hidden="true">
          {Array.from({ length: 2 * STEPS + 1 }, (_, i) => i - STEPS).map(k => <i key={k} class={k === 0 ? 'even' : `${k > 0 ? 'more' : 'less'} t${Math.abs(k)}`} />)}
        </div>
        <span class="n">−{pct(FULL)}</span><span>{w.as}</span><span class="n">+{pct(FULL)}</span>
      </div>
      {!plain && <p class="hint">{w.blank}</p>}
    </section>
  )
}

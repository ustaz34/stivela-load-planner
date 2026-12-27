// The loaded vehicle as three drawings to one scale: side, top and rear. Stands in for the
// 3D view where the browser has none.
import { useEffect, useRef, useState } from 'preact/hooks'
import { ink } from '../data/palette'
import { flat, flatSize, type FlatView } from '../draw/flat'
import { strings } from '../i18n'
import { playing, step } from '../state/plan'
import { marked, overlay, shown } from '../state/stage'
import { chosen, chosenGroup } from '../state/ui'

const words = strings({
  tr: { side: 'Yandan', top: 'Üstten', rear: 'Arkadan' },
  en: { side: 'Side', top: 'Top', rear: 'Rear' },
  de: { side: 'Seite', top: 'Oben', rear: 'Hinten' },
})

export function Drawing({ label }: { label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [[W, H], setSize] = useState([0, 0])
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const s = shown.value
  return <div class="drawing" ref={box}>{s && W > 0 && <Sheets W={W} H={H} label={label} />}</div>
}

function Sheets({ W, H, label }: { W: number; H: number; label: string }) {
  const s = shown.value!, w = words(), inner = s.type.inner
  // Pixels kept free for the metre rule, the names and the lines above and below.
  // A low stage gives the lines less; a narrow one needs more below, where the search stands
  // under the name of the view from above, with one line on the lowest stages.
  const low = H < 330
  const down = 34, across = 26, edge = low ? { x: 18, top: 66, bottom: W >= 500 ? 44 : H > 300 ? 62 : 52 } : { x: 18, top: 72, bottom: W < 500 ? 84 : 58 }
  const tall = (H - edge.top - edge.bottom - down) / (inner[2] + inner[1])
  const withRear = Math.min((W - 2 * edge.x - across) / (inner[0] + inner[1]), tall)
  const without = Math.min((W - 2 * edge.x) / inner[0], tall)
  const rear = withRear > without * 0.8
  const k = Math.max(0.001, rear ? withRear : without)
  const left = (W - inner[0] * k - (rear ? across + inner[1] * k : 0)) / 2
  const top = edge.top + Math.max(0, H - edge.top - edge.bottom - down - (inner[2] + inner[1]) * k) / 2
  const views: [FlatView, number, number][] = [['side', left, top], ['top', left, top + down + inner[2] * k]]
  if (rear) views.push(['rear', left + across + inner[0] * k, top])
  const metres = Math.floor(inner[0] / 1000)
  const every = 1000 * k > 26 ? 1 : 2
  return (
    <svg width={W} height={H} role="img" aria-label={label} onClick={() => { chosenGroup.value = null; chosen.value = null }}>
      {/* On a low stage the name of the view from the rear would reach into the buttons above it. */}
      {views.map(([v, x, y]) => <One key={v} view={v} x={x} y={y} k={k} name={w[v]} below={v === 'top' || (low && v === 'rear')} />)}
      <g class="drawing-rule" transform={`translate(${left} ${top + inner[2] * k + 7})`}>
        {Array.from({ length: metres + 1 }, (_, i) => i % every === 0 && <g key={i} transform={`translate(${i * 1000 * k} 0)`}><path d="M0 0v5" /><text y="18">{i}</text></g>)}
      </g>
    </svg>
  )
}

function One({ view, x, y, k, name, below }: { view: FlatView; x: number; y: number; k: number; name: string; below: boolean }) {
  const s = shown.value!, now = step.value
  const [w, h] = flatSize(view, s.type.inner)
  const row = marked.value, group = chosenGroup.value
  return (
    <g transform={`translate(${x} ${y})`}>
      <text class="drawing-name" y={below ? h * k + 19 : -8}>{name}</text>
      <rect width={w * k} height={h * k} class="drawing-hold" />
      {flat(view, s.plan.groups, s.type.inner).map(r => {
        if (r.group > now) return null
        const item = s.load.items[r.item]
        const quiet = group !== null ? r.group !== group : row >= 0 && r.item !== row
        const lines = []
        if ((r.w * k) / r.nx > 5) for (let i = 1; i < r.nx; i++) lines.push(`M${((r.x + (r.w * i) / r.nx) * k).toFixed(1)} ${(r.y * k).toFixed(1)}v${(r.h * k).toFixed(1)}`)
        if ((r.h * k) / r.ny > 5) for (let i = 1; i < r.ny; i++) lines.push(`M${(r.x * k).toFixed(1)} ${((r.y + (r.h * i) / r.ny) * k).toFixed(1)}h${(r.w * k).toFixed(1)}`)
        return (
          <g key={r.group} class={quiet ? 'quiet-block' : ''} opacity={r.group > now - 1 && now !== Infinity ? Math.min(1, now - r.group) : undefined}
            onClick={e => { e.stopPropagation(); const off = group === r.group; chosenGroup.value = off ? null : r.group; chosen.value = off ? null : item.id }}>
            <rect x={r.x * k} y={r.y * k} width={r.w * k} height={r.h * k} fill={ink(item.color)} class="drawing-block" />
            {lines.length > 0 && <path d={lines.join('')} class="drawing-pieces" />}
          </g>
        )
      })}
      <rect width={w * k} height={h * k} class="drawing-hold" />
      {overlay.value?.(view, k)}
    </g>
  )
}

/** Moves the loading film forward; the 3D view does this itself. */
export function useFilm() {
  useEffect(() => {
    if (!playing.value) return
    let last = performance.now(), frame = 0
    const tick = (t: number) => {
      const n = shown.peek()?.plan.groups.length ?? 0
      const next = (step.peek() === Infinity ? 0 : step.peek()) + ((t - last) / 1000) * Math.max(1.2, n / 18)
      last = t
      if (next >= n) { playing.value = false; step.value = Infinity; return }
      step.value = next
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing.value])
}

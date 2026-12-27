// Axle loads and the centre of gravity where the plan is: as marks in the 3D view, or over the
// flat drawing where there is none. While the vehicle is being loaded they go along with it.
import { effect } from '@preact/signals'
import { useEffect, useRef } from 'preact/hooks'
import type { FlatView } from '../../draw/flat'
import { kg } from '../../format'
import type { Stats, Vec3 } from '../../model'
import { Marks } from '../../scene/balance'
import { step } from '../../state/plan'
import { overlay, stage, type Shown } from '../../state/stage'
import { dark } from '../../state/ui'
import { wide } from './labels'
import { aboard, type Line } from './statics'
import { called, words, type Name } from './words'

export function OnStage({ s, stats, lines }: { s: Shown; stats: Stats; lines: Line[] }) {
  const w = words(), st = stage.value, d = dark.value, marks = useRef<Marks | null>(null)
  /** Figures of what is in the picture. A block counts once it is put down. */
  const seen = (t: number) => (t === Infinity ? stats : aboard(s.plan.groups.slice(0, Math.floor(t + 0.1)), s.load.items, s.load.rules.gap, stats.axles, lines))
  useEffect(() => {
    if (!st) return
    const m = (marks.current = new Marks(st))
    return () => { m.dispose(); marks.current = null }
  }, [st])
  useEffect(() => {
    if (!st) {
      overlay.value = (view, k) => { const { weight, cog } = seen(step.value); return weight > 0 && <Centre view={view} k={k} inner={s.type.inner} cog={cog} name={w.mark} /> }
      return () => { overlay.value = null }
    }
    const box = s.type.kind === 'container', known = stats.axles.some(a => a.group === 'gross' && a.empty > 0)
    let last = -1
    return effect(() => {
      const t = step.value, n = Math.floor(t + 0.1)
      if (n === last) return
      last = n
      const { weight, cog, axles } = seen(t)
      marks.current?.set({ cog: weight > 0 ? cog : null, label: w.mark, dark: d, groups: axles.filter(a => a.axles > 0 && a.group !== 'gross').map(a => {
        const up = known && a.load < -0.5
        return { ...a, name: called(a.group as Name, a.axles, box), text: up ? w.lifts : kg(a.load), bad: up || a.load > a.max + 0.5 }
      }) })
    })
  }, [st, s, stats, lines, w, d])
  return null
}

/** The usual sign for a centre of gravity on a line that leads to its name and to the metre rule. */
function Centre({ view, k, inner: [L, W, H], cog: [x, y, z], name }: { view: FlatView; k: number; inner: Vec3; cog: Vec3; name: string }) {
  const [a, b, high] = view === 'top' ? [x, W - y, W] : [view === 'rear' ? y : x, H - z, H], r = 7, line = `M${a * k} 0V${high * k}`
  // Beside the name of the view, which stands at the left end. A short vehicle has no room for both.
  const half = wide(name) / 2 + 2, first = 48 + half, last = L * k - half
  return (
    <g class="balance-flat">
      <path class="edge" d={line} /><path d={line} />
      {view === 'side' && last >= first && <text x={Math.min(last, Math.max(first, a * k))} y="-8" text-anchor="middle">{name}</text>}
      <g transform={`translate(${a * k} ${b * k})`}><circle r={r + 2} /><path class="dark" d={`M0 0V${-r}A${r} ${r} 0 0 1 ${r} 0ZM0 0V${r}A${r} ${r} 0 0 1 ${-r} 0Z`} /><circle class="ring" r={r} /></g>
    </g>
  )
}

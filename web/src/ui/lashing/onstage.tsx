// The straps where the plan is: in the 3D view, or over the flat drawing where there is none.
// They are there only while the stage shows the goods they were worked out for.
import { useEffect, useRef } from 'preact/hooks'
import type { FlatView } from '../../draw/flat'
import type { Vec3, Vehicle } from '../../model'
import { Straps } from '../../scene/straps'
import type { V3 } from '../../scene/kit'
import { playing, step } from '../../state/plan'
import { overlay, shown, stage, type Shown } from '../../state/stage'
import { dark } from '../../state/ui'
import { lashable, type State } from './answer'
import { firstOf } from './verdict'

interface Props { s: Shown; t: State; pairs: number; section: number | null }

export function OnStage({ s, t, pairs, section }: Props) {
  const st = stage.value, straps = useRef<Straps | null>(null), d = dark.value, first = firstOf(t)
  const here = shown.value?.plan === s.plan && !playing.value && step.value === (t.after ? (first ?? NaN) - 0.001 : Infinity) && lashable(t, pairs)
  const colour = () => getComputedStyle(document.documentElement).getPropertyValue('--strap').trim()
  useEffect(() => {
    if (!st) return
    const m = (straps.current = new Straps(st))
    return () => { m.dispose(); straps.current = null }
  }, [st])
  useEffect(() => {
    if (here || straps.current?.busy) straps.current?.set({ ...(here ? webbing(t, s.type) : { straps: [], loops: [] }), colour: colour(), part: section })
  }, [st, here, t])
  useEffect(() => { straps.current?.mark(section, colour()) }, [section, d])
  useEffect(() => {
    if (st || !here) return
    overlay.value = (view, k) => <Flat view={view} k={k} t={t} inner={s.type.inner} section={section} />
    return () => { overlay.value = null }
  }, [st, here, t, section])
  return null
}

/** Knots in metres. Where the sides open, the straps are hooked in under the side rail; between
 *  fixed walls at the edge of the floor, outside of goods that stand against the wall. */
export function webbing(t: State, v: Vehicle): { straps: { part: number; knots: V3[] }[]; loops: V3[][] } {
  const W = v.inner[1] / 1000, open = v.kind !== 'container' && v.kind !== 'van' && v.look !== 'box' && v.look !== 'reefer'
  const [out, down] = open ? [-0.03, -0.08] : [0.008, 0.004]
  /** The end on the left or right side, `y` being where the goods begin. */
  const rail = (x: number, y: number, right: boolean): V3 => [x / 1000, right ? Math.max(W - out, y / 1000 + 0.012) : Math.min(out, y / 1000 - 0.012), down]
  return {
    straps: t.straps.map(({ x, section, path }) => {
      const over = path.slice(1, -1)
      return { part: section, knots: [rail(x, over[0][0], false), ...over.map(([y, z]): V3 => [x / 1000, y / 1000, z / 1000]), rail(x, over[over.length - 1][0], true)] }
    }),
    // A second strap runs a hand's breadth below the first.
    loops: t.loops.flatMap(({ n, path: [a, b, c, e] }) => Array.from({ length: n }, (_, i): V3[] => [rail(a[0], b[1], false), ...[b, c].map((p): V3 => [p[0] / 1000, p[1] / 1000, p[2] / 1000 - 0.06 - i * 0.12]), rail(e[0], c[1], true)])),
  }
}

/** Numbers of straps stand at least this far apart, pixels. */
const APART = 24

function Flat({ view, k, t, inner: [, W, H], section }: { view: FlatView; k: number; t: State; inner: Vec3; section: number | null }) {
  const off = (part: number) => (section !== null && part !== section ? ' off' : ''), wide = Math.max(2, 50 * k)
  if (view === 'rear') {
    const seen = new Map(t.straps.map(s => [s.path.join(), s]))
    return <g class="lashing-flat">{[...seen.values()].map((s, i) => <path key={i} class={off(s.section)} stroke-width={wide} d={`M${s.path.map(([y, z]) => `${y * k} ${(H - z) * k}`).join('L')}`} />)}</g>
  }
  const at = (x: number, path: [number, number][]) => (view === 'top' ? `M${x * k} -3V${W * k + 3}` : `M${x * k} ${H * k + 3}V${(H - Math.max(...path.map(p => p[1]))) * k}`)
  const loop = (p: Vec3) => `${p[0] * k} ${(view === 'top' ? W - p[1] : H - p[2]) * k}`
  let last = -Infinity
  const named = t.straps.map((s, i) => ({ s, no: i + 1 })).filter(({ s }) => (section === null || s.section === section) && (s.x * k - last >= APART ? ((last = s.x * k), true) : false))
  return (
    <g class="lashing-flat">
      {t.loops.map((l, i) => <path key={`l${i}`} stroke-width={wide} d={`M${l.path.map(loop).join('L')}`} />)}
      {t.straps.map((s, i) => <path key={i} class={off(s.section)} stroke-width={wide} d={at(s.x, s.path)} />)}
      {view === 'top' && named.map(({ s, no }) => <g key={no} transform={`translate(${s.x * k} ${(W * k) / 2})`}><rect x="-10" y="-9" width="20" height="18" rx="2" /><text y="5">{no}</text></g>)}
    </g>
  )
}

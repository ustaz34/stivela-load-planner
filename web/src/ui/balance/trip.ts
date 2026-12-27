// The load of one vehicle along its trip: as it leaves, and what is left after every stop.
// A load that is legal at departure can miss a limit once the goods at the doors are gone.
import { computed, effect, signal } from '@preact/signals'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { tool } from '../../engine/tools'
import type { Stats, Vehicle } from '../../model'
import { doc, edit, type HandLoaded } from '../../state/doc'
import { editing, planned, playing, step, stopSearch } from '../../state/plan'
import type { Shown } from '../../state/stage'
import { grounded, legsOf, type Leg, type Line } from './statics'

export { legsOf, type Leg }

/** The leg under inspection. The stage shows what is left on it by going back in the loading
 *  order, which also keeps better plans waiting. Whoever moves the loading strip or changes
 *  the goods is back at departure. While blocks are moved by hand all of them stay in sight:
 *  a hidden one would be in the way, and every move has to be seen at once. */
export function useLeg(s: Shown | null, legs: { first: number | null }[]) {
  const [at, setAt] = useState(0), mine = useRef(Infinity)
  // Listens to the step instead of reading it: the loading film changes it with every frame,
  // and none of them may draw a whole panel again.
  const show = (i: number) => {
    const first = editing.peek() ? null : legs[i]?.first ?? null
    mine.current = first === null ? Infinity : first - 0.001
    playing.value = false
    step.value = mine.current
    setAt(i)
  }
  useEffect(() => effect(() => { if (step.value !== mine.current) { mine.current = Infinity; setAt(0) } }), [])
  useEffect(() => { if (at) show(0) }, [s?.index, legs.length, editing.value])
  useEffect(() => () => { if (mine.current !== Infinity) step.value = Infinity }, [])
  return [at < legs.length ? at : 0, show] as const
}

/** Whether the vehicle in view is the one of the newest plan, and not one that waits to be
 *  replaced or belongs to goods that have changed since. */
export const isNewest = (s: Shown) => planned.value?.load === s.load && planned.value.plan.vehicles[s.index] === s.plan

/** Slides the whole load of a vehicle along the hold, as if somebody had moved every block by
 *  hand: the planner leaves them there, and undo brings the old places back. */
export function slideLoad(s: Shown, by: number) {
  const p = planned.peek()
  if (!p || p.plan.vehicles[s.index] !== s.plan) return
  const loaded = p.plan.vehicles.map((v, i): HandLoaded => ({
    vehicle: p.load.fleet[v.fleet].vehicle.id,
    groups: v.groups.map(g => ({ item: p.load.items[g.item].id, pos: [g.pos[0] + (i === s.index ? by : 0), g.pos[1], g.pos[2]], unit: g.unit, n: g.n })),
  }))
  // The new plan takes a moment to come; a second click until then asks for the same.
  if (JSON.stringify(loaded) === JSON.stringify(doc.peek().loaded)) return
  stopSearch()
  edit(d => ({ ...d, loaded }))
}

/** A name as long as fits into a sentence. */
export const short = (name: string) => (name.length > 42 ? `${[...name].slice(0, 40).join('').trim()}…` : name)

/** The name somebody gave a stop; the ones the program makes up say nothing. */
export const nameOf = (s: Pick<Shown, 'load'>, stop: number) => {
  const name = s.load.stops[stop]?.name.trim() ?? ''
  return /^(\d+\. durak|stopp? \d+)$/i.test(name) ? '' : short(name)
}

/** The legs with their figures, worked out by the engine a moment later. Until then the
 *  figures of the plan stand in at departure. */
export function useTrip(s: Shown | null): (Leg & { stats: Stats | null })[] {
  const legs = useMemo(() => (s ? legsOf(s.load, s.plan.groups) : []), [s?.plan, s?.load])
  const [done, setDone] = useState<{ legs: Leg[]; stats: Stats[] } | null>(null)
  useEffect(() => {
    if (!s) return
    let here = true
    // One after the other: many stops with many blocks at once would hold up the page.
    const ask = async () => {
      const load = JSON.stringify(s.load), stats: Stats[] = []
      for (const l of legs) { if (!here) return; stats.push(await tool<Stats>('figures', load, { ...s.plan, groups: l.groups })) }
      heard('figures')
      if (here) setDone({ legs, stats })
    }
    ask().catch(e => heard('figures', e))
    return () => { here = false }
  }, [legs])
  // While better plans keep coming in, the later figures stay until the new ones are there.
  const alike = done?.legs.length === legs.length && done.legs.every((l, i) => l.stop === legs[i].stop)
  return legs.map((l, i) => ({ ...l, stats: done?.legs === legs || (alike && i) ? done!.stats[i] : i ? null : s!.plan.stats }))
}

/** Calls the engine did not answer. While there is one, nothing on this panel can be vouched for. */
const lost = signal<string[]>([])
export const broken = computed(() => lost.value.length > 0)
function heard(name: string, error?: unknown) {
  if (error) console.error(error)
  lost.value = [...lost.value.filter(n => n !== name), ...(error ? [name] : [])]
}

const lines = new WeakMap<Vehicle, Line[]>()
const arrived = signal(0)

/** Every limit of a vehicle as a line. null until the engine has answered. */
export function useLines(v: Vehicle | null): Line[] | null {
  arrived.value
  useEffect(() => {
    if (v && !lines.has(v)) tool<Line[]>('bounds', v).then(l => { lines.set(v, grounded(l)); arrived.value++; heard('bounds') }, e => heard('bounds', e))
  }, [v])
  return (v && lines.get(v)) ?? null
}

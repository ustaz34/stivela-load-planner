// Asks the engine how the goods on the stage are secured, with the choices of the shipment.
import { signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import { laneTool, tool } from '../../engine/tools'
import { doc } from '../../state/doc'
import type { Shown } from '../../state/stage'
import { leansOn, type Securing, type Tables } from './answer'
import { read, type Options } from './choices'
import { choices, measure } from './options'
import { goal, steps, together, type Found, type Step } from './together'

/** The vehicle a calculation belongs to, and the calculation. */
export interface Answer { s: Shown; value: Securing }

const tables = signal<Tables | null>(null)

/** The last answer stays until the next one is there, so that a field somebody is typing in
 *  keeps its place. An engine that is gone vouches for nothing: `lost`. */
export function useSecuring(s: Shown | null) {
  const kept = doc.value.securing
  const [last, setLast] = useState<Answer | null>(null), [lost, setLost] = useState(false)
  useEffect(() => {
    if (!s?.plan.groups.length) return
    let here = true
    const fail = (e: Error) => { if (here && e.message !== 'stale') { console.error(e); setLost(true) } }
    if (!tables.peek()) tool<Tables>('securing_tables').then(t => { tables.value = t }, fail)
    laneTool<Securing>('lashing', 'securing', s.load, s.plan, read(kept)).then(value => { if (here) { setLast({ s, value }); setLost(false) } }, fail)
    return () => { here = false }
  }, [s?.plan, s?.load, kept])
  return { last: s && last, lost, tables: tables.value }
}

/** The same vehicle with no wall counted, for a shipment whose body may have no certificate. */
export function useBare({ s, value }: Answer): Securing | null {
  const [last, setLast] = useState<{ of: Securing; bare: Securing } | null>(null)
  useEffect(() => {
    if (!leansOn(value.states).includes('front')) return
    let here = true
    tool<Securing>('securing', s.load, s.plan, { ...choices(), walls: 'none' }).then(bare => { if (here) setLast({ of: value, bare }) }, e => { if (here) console.error(e) })
    return () => { here = false }
  }, [value])
  return last?.of === value ? last.bare : null
}

/** What several measures change together in a calculation with the choices `now`. */
export const changes = (set: Step[], now: Partial<Options>) => Object.assign({}, ...set.map(x => measure(x.id, x.value, now)))

/** Measures that do it together where none does alone, some time after the answer. */
export function useWay({ s, value }: Answer): Found | null {
  const [last, setLast] = useState<{ of: Securing; found: Found } | null>(null)
  useEffect(() => {
    const o = choices(), of = steps(value, o, s.type.kind)
    if (!goal(value) || !of.length) return
    let here = true
    // A running search sends better plans one after the other.
    const t = setTimeout(async () => {
      const load = JSON.stringify(s.load), plan = JSON.stringify(s.plan)
      const judge = (set: Step[]) => { if (!here) throw new Error('stale'); return tool<Securing>('securing', load, plan, { ...o, ...changes(set, o) }) }
      await together(of, value, judge, performance.now() + 4000).then(found => { if (here) setLast({ of: value, found }) }, e => { if (here) console.error(e) })
    }, 400)
    return () => { here = false; clearTimeout(t) }
  }, [value])
  return last?.of === value ? last.found : null
}

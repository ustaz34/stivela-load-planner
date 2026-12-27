// What the panel offers to choose from for every vehicle and rule set, and how a choice gets
// into the shipment.
import type { Vehicle } from '../../model'
import { doc, edit, type Securing as Kept } from '../../state/doc'
import type { Measure, RuleSet, Tables } from './answer'
import { read, type Options } from './choices'

type Change = { [K in keyof Options]?: Options[K] | null }

/** Notes choices in the shipment; null gives one back to the engine. */
export function choose(change: Change, key?: string) {
  edit(d => {
    const next: Kept = { ...d.securing }
    for (const [k, v] of Object.entries(change)) {
      if (v === null || v === undefined) delete next[k]
      else next[k] = Array.isArray(v) ? v.join(',') : v
    }
    return { ...d, securing: next }
  }, key && `securing.${key}`)
}

export const choices = () => read(doc.value.securing)

/** Straps in common use, STF and LC in daN: the lower ends of the EU guide (p. 31) for a strap
 *  nobody has looked at, then what makers print on 50 mm webbing. */
export const STRAPS = [[250, 1600], [300, 2500], [350, 2500], [400, 2500], [500, 2500]] as const

/** Body classes that exist for a kind of vehicle. */
export const bodies = (kind: Vehicle['kind']) =>
  kind === 'container' ? ['container', 'swap', 'none', 'own'] : kind === 'van' ? ['van', 'none', 'own'] : ['xl', 'boxL', 'dropL', 'tiltL', 'tiltL16', 'none', 'own']

/** The class the engine takes from the vehicle itself: the one with its shares, or `own`. */
export const classOf = (v: Vehicle, t: Tables) =>
  t.walls.find(w => bodies(v.kind).includes(w.id) && w.front === v.body.front && w.side === v.body.side && w.rear === v.body.rear)?.id ?? 'own'

/** Surfaces a rule set has a friction factor for. The mat is a choice of its own. */
export const surfaces = (t: Tables, rules: RuleSet) =>
  t.pairs.flatMap(p => {
    const mu = rules === 'vdi' ? p.sliding : rules === 'ctu' || p.en ? p.mu : null
    return mu === null || p.id === 'rubber_mat__any' ? [] : [{ id: p.id, mu }]
  })

/** The rule set the engine takes without a choice. */
export function usualRules(v: Vehicle): RuleSet {
  const gross = v.axles.type !== 'none' && v.axles.maxGross > 0 ? v.axles.maxGross : v.tare + v.payload
  return v.kind === 'container' ? 'ctu' : gross <= 3500 ? 'vdi' : 'en'
}

/** Where a measured friction factor starts from: what the calculation uses now. With mats that is
 *  the mat's factor, which must not stay behind as the bare surface's when they are taken out. */
export const ownMu = (used: number[], mats?: Options['mats']) => Math.min(...used, mats && mats !== 'none' ? 0.3 : 1)

/** What a measure from the answer changes. */
export function measure(id: Measure, value: number, now: Partial<Options>): Change {
  switch (id) {
    case 'sweep': return { clean: true }
    case 'mats': return { mats: 'floor' }
    case 'matsAll': return { mats: 'all' }
    case 'loops': return { loops: value }
    case 'bar': return { bar: value }
    case 'ratchet': return { stf: value, lc: Math.max(2500, now.lc ?? 0) }
    case 'xl': return { walls: 'xl' }
    default: return { [id]: true }
  }
}

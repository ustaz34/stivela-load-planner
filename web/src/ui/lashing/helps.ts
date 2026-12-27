// Why straps over the top do not hold the goods, and what would: the same sentences in the panel
// and in the report.
import { num } from '../../format'
import { holds, lashable, type Securing, type State } from './answer'
import type { Found, Step, Way } from './together'
import { measures } from './verdict'
import { listed, words } from './words'

const daN = (n: number) => `${num(n)} daN`

/** What one measure does, or several together. */
export function offered(steps: Step[], then: string) {
  const w = words(), [one, more] = steps
  return more ? `${w.together(listed(steps.map(x => w.means[x.id](num(x.value)))))} ${then}` : w.helps(w.measure[one.id](num(one.value)), then)
}

export function failing(t: State) {
  const w = words(), of = (code: string) => t.notes.find(n => n.code === code), flat = of('flat'), crush = of('crush')
  return flat ? w.flat(`${num(flat.value)}°`) : crush && t.count < 100 ? `${crush.value >= 1 ? w.crush(num(t.count), num(crush.value)) : w.crushNone(num(t.count))} ${w.crushMore}` : w.short
}

/** What has to stand behind the goods where nothing holds them on the way back. */
export const brace = (t: State) => (t.bar > 0 && t.checks.some(c => c.dir === 'rear' && c.kind !== 'tilt' && c.by === 'none' && c.need > 0) ? words().brace(daN(t.bar)) : null)

/** Lashings from the corners for everything that stands alone, never more of one than a point
 *  holds. Goods that are alike share a sentence. */
export const corners = (t: State, point: number) => [...new Set(t.cross.map(x => {
  const w = words(), kg = `${num(x.kg)} kg`, each = daN(Math.ceil(x.lc / 10) * 10)
  return x.lashings === 4 ? w.cross(kg, each) : x.lashings ? w.crossTwice(kg, each) : w.crossNone(kg, each, daN(point))
}))]

/** For the report: what would hold a load that straps alone do not. One line where something
 *  does for the whole trip, otherwise what helps at some points of it and what the rest needs. */
export function remedies(s: Securing, found: Found | null, name: (t: State) => string): string[] {
  const bad = s.states.filter(t => !lashable(t, s.pairs)), w = words(), [one] = measures(s)
  if (!bad.length) return []
  const does = (x: Way) => offered(x.steps, `${x.most ? w.then(num(x.most)) : w.thenNone}.`)
  // More straps than the vehicle has points for would be no help on the ramp.
  const fits = (x: Way | null | undefined): x is Way => !!x && x.most <= s.pairs
  const trip = found?.trip ?? (one?.fits ? { steps: [one], most: one.most } : null)
  if (fits(trip)) return [does(trip)]
  const at = new Map<string, State[]>(), say = (what: string, t: State) => at.set(what, [...(at.get(what) ?? []), t])
  const ways = bad.map(t => found?.legs[s.states.indexOf(t)]), back = bad.filter((t, i) => !fits(ways[i]) && !holds(t) && brace(t))
  // The strongest brace that is needed on the way does for every stop.
  const most = Math.max(0, ...back.map(t => t.bar))
  bad.forEach((t, i) => {
    const x = ways[i]
    if (fits(x)) return say(does(x), t)
    if (back.includes(t)) say(w.brace(daN(most)), t)
    for (const c of corners(t, s.point)) say(c, t)
  })
  return [...at].map(([what, all]) => (s.states.length > 1 ? `${all.map(name).join(', ')}: ${what}` : what))
}

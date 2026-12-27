// Several measures together, for loads that no single one holds with as many straps as the
// vehicle has lashing points for. The engine judges every set; here is only what to ask it.
import type { Vehicle } from '../../model'
import { FILL, holds, lashable, type Measure, type Securing, type State, type Wall } from './answer'
import type { Options } from './choices'
import { bodies } from './options'
import { measures } from './verdict'

export interface Step { id: Measure; value: number }
export interface Way { steps: Step[]; most: number }

/** The void a side wall holds in spite of, mm. */
const SNUG = 80

/** Measures that would change something for this load, cheapest first, as in the engine's own
 *  advice. Behind the goods a brace of timber may hold more than a certified bar. */
export function steps(s: Securing, o: Partial<Options>, kind: Vehicle['kind']): Step[] {
  const any = (f: (t: State) => boolean) => s.states.some(f), gap = (x: Wall) => x.why === 'gap' && x.gap <= FILL
  const bar = Math.max(...s.states.map(t => t.bar)), loose = any(t => t.front.force <= 0), loops = o.loops ?? 0
  const all: [Measure, number, boolean][] = [
    ['sweep', 0, o.clean === false],
    ['fillFront', 0, any(t => gap(t.front))], ['fillRear', 0, any(t => gap(t.rear))],
    // A section whose wall holds along most of its length can still have a void somewhere.
    ['fillSide', 0, !o.fillSide && s.walls.side > 0 && any(t => t.sections.some(x => x.side.gap > SNUG))],
    ['mats', 0, !o.mats || o.mats === 'none'], ['matsAll', 0, o.mats !== 'all' && any(t => t.checks.some(c => c.kind === 'upper'))],
    ['loops', 1, loose && loops < 1], ['loops', 2, loose && loops < 2], ['bar', Math.ceil(bar / 10) * 10, bar > (o.bar ?? 0)],
    ['ratchet', 500, (o.stf ?? 0) < 500], ['xl', 0, s.rules === 'en' && s.walls.id !== 'xl' && bodies(kind).includes('xl')],
  ]
  return all.filter(x => x[2]).map(([id, value]) => ({ id, value }))
}

/** Every set of `n` steps, cheap ones first. A dirty floor is swept before anything else, and
 *  nobody lays mats twice. */
export function sets(of: Step[], n: number): Step[][] {
  const kind = (x: Step) => (x.id === 'matsAll' ? 'mats' : x.id), dirty = of.some(x => x.id === 'sweep')
  const pick = (from: number, n: number): number[][] => (n ? of.flatMap((_, i) => (i < from ? [] : pick(i + 1, n - 1).map(r => [i, ...r]))) : [[]])
  return pick(0, n).filter(r => new Set(r.map(i => kind(of[i]))).size === n && (!dirty || r.some(i => of[i].id === 'sweep')))
    .sort((a, b) => a.reduce((x, y) => x + y, 0) - b.reduce((x, y) => x + y, 0)).map(r => r.map(i => of[i]))
}

/** Straps a set of measures has to get below to be worth showing: any number when nothing
 *  holds yet, a third less than the best single measure when that still asks for more straps
 *  than there are lashing points. 0: a single one will do. */
export function goal(s: Securing) {
  const held = s.states.every(t => lashable(t, s.pairs)), best = Math.min(held ? s.most : Infinity, ...measures(s).filter(a => a.fits).map(a => a.most))
  return best > s.pairs ? (best * 2) / 3 : 0
}

/** A way for the whole trip. Where nothing holds the goods all the way, one for every point of
 *  the trip at which straps alone do not hold them, with the straps needed there. */
export interface Found { trip: Way | null; legs: (Way | null)[] }

/** The cheapest way, unless another saves more than two straps on top. */
const cheapest = (ways: Way[]) => ways.find(x => x.most <= Math.min(...ways.map(y => y.most)) + 2) ?? null

/** Looks for the smallest set of measures that does it, of at most three. */
export async function together(of: Step[], s: Securing, judge: (set: Step[]) => Promise<Securing>, until = Infinity): Promise<Found> {
  const below = goal(s), trip: Way[] = [], legs: Way[][] = s.states.map(() => [])
  // A single measure for the whole trip is in the engine's own advice; one stop may be content
  // with it all the same.
  search: for (let n = below < Infinity ? 2 : 1; n <= 3 && !trip.length; n++) {
    for (const steps of sets(of, n)) {
      if (performance.now() > until) break search
      const { states, most } = await judge(steps)
      // Where no number is to be beaten, the set must also find points for its straps.
      if (states.every(below < Infinity ? holds : x => lashable(x, s.pairs)) && most < below) trip.push({ steps, most })
      s.states.forEach((t, i) => { if (!holds(t) && holds(states[i]) && (legs[i][0]?.steps.length ?? n) === n) legs[i].push({ steps, most: states[i].count }) })
    }
  }
  return { trip: cheapest(trip), legs: legs.map(cheapest) }
}

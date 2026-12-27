// What the securing calculation says about the plan on the stage, with the choices made in the
// lashing tab and in the test: the straps it places, the walls it counts on and, where straps
// over the top are not enough, what holds the load instead. The test starts from there.
import { computed, effect, signal } from '@preact/signals'
import { tool } from '../engine/tools'
import type { Group, Vehicle } from '../model'
import { holds, optionsOf, readSecured } from '../report/securing'
import { doc, type Securing } from '../state/doc'
import { pulse } from '../state/plan'
import { shown, type Shown } from '../state/stage'
import { beside } from '../ui/lashing/answer'
import type { Ground, Options, Side, Walls } from './setup'

/** A strap of the calculation: metres from the front wall, the part of the load it is counted
 *  for, and the length of the edge profile below it. */
export interface Seat { x: number; part: number; profile: number }

export interface Lashed {
  /** Straps the calculation asks for, and whether that many would hold the load. */
  count: number
  holds: boolean
  /** Pairs of lashing points the vehicle has at least. */
  pairs: number
  /** Where fewer of them lie beside one part of the load than straps have to go over it: both
   *  numbers, and whether the straps hook into a side frame. */
  beside: { need: number; have: number; frame: boolean } | null
  /** Straps the goods bear, where that is less than they need. */
  bear: number | null
  seats: Seat[]
  /** Tension of a strap, daN. */
  tension: number
  walls: Walls | null
  /** Friction factor on the floor: the least of all goods. */
  mu: number
  /** A body of code XL would be another one, and the rules know it. */
  xl: boolean
  /** Voids in metres that keep a wall from holding. */
  gaps: Record<'front' | 'side' | 'rear', number>
}

/** What the report has no use for; an engine of another version may leave it out. */
interface More { pairs?: number; states: { front?: Void; rear?: Void; sections: { bear?: number | null; side?: Void }[]; straps: { section?: number }[] }[] }
interface Void { why: string; gap: number }

export function read(v: unknown): Lashed | null {
  const s = readSecured(v)
  if (!s) return null
  const now = s.states[0], more = (v as More).states[0], pairs = Math.floor(Number((v as More).pairs)), { front, side, rear } = s.walls
  const near = beside(now), gap = (...w: (Void | undefined)[]) => Math.max(0, ...w.map(q => (q?.why === 'gap' ? q.gap / 1000 : 0)))
  return {
    count: now.count, holds: holds(now), pairs: pairs > 0 ? pairs : Infinity, beside: near && { ...near, frame: !!s.frame }, bear: now.bearable ? null : now.sections.reduce((a, k, i) => a + Math.min(k.count, more.sections[i].bear ?? k.count), 0),
    seats: now.straps.map((k, i) => { const part = more.straps[i].section ?? 0; return { x: k.x / 1000, part, profile: (now.sections[part]?.profile ?? 0) / 1000 } }),
    tension: s.ft, mu: Math.min(...now.sections.map(k => k.mu)), walls: front + side + rear > 0 ? { front, side, rear, load: s.testLoad } : null, xl: s.rules === 'en' && s.walls.id !== 'xl',
    gaps: { front: gap(more.front), side: gap(...more.sections.map(k => k.side)), rear: gap(more.rear) },
  }
}

/** Straps over the top hold the load, and all of them find a lashing point: in the vehicle and
 *  beside the goods they go over (`lashable` in the lashing tab). */
export const enough = (l: Lashed) => l.holds && l.count <= l.pairs && !l.beside
/** As many of them as find a lashing point and the goods bear. */
export const usable = (l: Lashed) => Math.max(0, Math.min(l.count - (l.beside ? l.beside.need - l.beside.have : 0), l.pairs, l.bear ?? Infinity))

/** Seams that go across the whole load, metres: between two of them stands a row. */
export function seams(groups: Group[]): number[] {
  const at = new Set(groups.flatMap(g => Array.from({ length: g.n[0] + 1 }, (_, k) => g.pos[0] + k * g.unit[0])))
  return [...at].filter(p => groups.every(g => { const r = p - g.pos[0]; return r <= 0 || r >= g.n[0] * g.unit[0] || r % g.unit[0] === 0 })).sort((a, b) => a - b).map(p => p / 1000)
}

/** How many of `n` straps each of these gets: one at least where there are enough, the rest where
 *  the calculation has most of them. */
function shares(sizes: number[], n: number): number[] {
  const each = sizes.map(() => +(n >= sizes.length))
  for (let left = n - each.reduce((a, b) => a + b, 0); left > 0; left--) {
    const need = sizes.map((s, i) => (each[i] < s ? s / (each[i] + 1) : 0))
    each[need.indexOf(Math.max(...need))]++
  }
  return each
}

/** Places for `n` of the straps: every part of the load keeps its share of them, every row one as
 *  long as there are enough, and what is left of several over a row moves into its middle. null
 *  for more straps than the calculation has places for. */
export function seatsOf(l: Lashed, n: number, groups: Group[]): Seat[] | null {
  if (n >= l.seats.length) return n > l.seats.length ? null : l.seats
  const cuts = seams(groups), parts = [...new Set(l.seats.map(s => s.part))].map(p => l.seats.filter(s => s.part === p)), each = shares(parts.map(p => p.length), n)
  return parts.flatMap((p, i) => {
    const rows = [...new Set(p.map(s => cuts.findIndex(c => c > s.x)))].map(r => p.filter(s => cuts.findIndex(c => c > s.x) === r)), k = each[i], step = (rows.length - 1) / Math.max(1, k - 1)
    const of = k >= rows.length ? shares(rows.map(r => r.length), k) : rows.map((_, j) => +(k === 1 ? j === rows.length >> 1 : Array.from({ length: k }, (_, q) => Math.round(q * step)).includes(j)))
    return rows.flatMap((r, j) => Array.from({ length: of[j] }, (_, q) => {
      const own = r.slice(Math.floor((q * r.length) / of[j]), Math.floor(((q + 1) * r.length) / of[j]))
      return { ...own[0], x: own.reduce((a, s) => a + s.x, 0) / own.length }
    }))
  }).sort((a, b) => a.x - b.x)
}

/** The floor chosen in the lashing tab. Otherwise refrigerated bodies have one of grooved
 *  aluminium, the others plywood. */
export function usualGround(v: Vehicle, c: Securing = doc.value.securing): Ground {
  if (c.clean === false) return c.pair === 'own' && Number(c.mu) <= 0.1 ? 'oily' : 'dirty'
  if (c.mats === 'floor' || c.mats === 'all') return 'mat'
  if (c.floor === 'aluminium') return 'grooved'
  if (c.floor === 'steel') return 'steel'
  return v.look === 'reefer' && c.floor !== 'plywood' ? 'grooved' : 'plywood'
}

/** The test as the calculation sees it with these choices: floor, walls and `n` straps. */
export function under(v: Vehicle, groups: Group[], c: Securing, l: Lashed | null, n: number): Omit<Options, 'move' | 'acc' | 'speed'> {
  const seats = l && seatsOf(l, n, groups)
  return {
    ground: usualGround(v, c), mu: c.pair ? l?.mu : null, layers: c.mats === 'all', walls: l?.walls, straps: n, tension: l?.tension ?? 250,
    fill: [...(c.fillFront === true ? ['front'] : []), ...(c.fillSide === true ? ['left', 'right'] : []), ...(c.fillRear === true ? ['rear'] : [])] as Side[],
    places: seats?.map(s => s.x), profiles: seats?.map(s => s.profile),
  }
}

/** Floor and tension tried in the test, as choices for the calculation. */
export interface Tried { ground: Ground | null; tension: number | null }
const ON: Record<Ground, Securing> = {
  plywood: { floor: 'plywood', clean: true, mats: 'none' }, grooved: { floor: 'aluminium', clean: true, mats: 'none' }, steel: { floor: 'steel', clean: true, mats: 'none' },
  mat: { clean: true, mats: 'floor' }, dirty: { clean: false, mats: 'none' }, oily: { clean: false, mats: 'none', pair: 'own', mu: 0.1 },
}
export function choices(c: Securing, t: Tried): Securing {
  const { pair: _, mu: _mu, ...rest } = c, lc = Math.max(Number(c.lc) || 1600, 2 * (t.tension ?? 0))
  return { ...(t.ground ? { ...rest, ...ON[t.ground] } : c), ...(t.tension ? { stf: t.tension, lc } : {}) }
}

// ------------------------------------------------------------------ what holds instead

export type Means = 'sweep' | 'fillFront' | 'fillRear' | 'fillSide' | 'mats' | 'matsAll' | 'ratchet' | 'xl'
/** Cheapest first, as in the engine's own advice. A strap with a long lever comes to 500 daN. */
const MEANS: Record<Means, Securing> = {
  sweep: { clean: true }, fillFront: { fillFront: true }, fillRear: { fillRear: true }, fillSide: { fillSide: true }, mats: { mats: 'floor' }, matsAll: { mats: 'all' }, ratchet: { stf: 500 }, xl: { walls: 'xl' },
}
/** Widest void the engine lets be filled, metres: one pallet. */
const FILLS = 1.2

export interface Remedy {
  means: Means[]
  /** The choices of the calculation that go with them. */
  choices: Securing
  lashed: Lashed
}

/** Measures that would change something for this vehicle and these choices. */
export function open(v: Vehicle, c: Securing, l: Lashed): Means[] {
  const wide = (g: number) => g > 0 && g <= FILLS
  const use: Record<Means, boolean> = {
    sweep: c.clean === false, fillFront: !c.fillFront && wide(l.gaps.front), fillRear: !c.fillRear && wide(l.gaps.rear), fillSide: !c.fillSide && wide(l.gaps.side),
    mats: c.mats !== 'floor' && c.mats !== 'all', matsAll: c.mats !== 'all', ratchet: l.tension < 500, xl: l.xl && (v.kind === 'semi' || v.kind === 'rigid'),
  }
  return (Object.keys(MEANS) as Means[]).filter(m => use[m])
}

/** All sets of `n` measures; mats lie either on the floor or between all tiers. */
export const sets = (of: Means[], n: number): Means[][] =>
  n === 0 ? [[]] : of.flatMap((m, i) => sets(of.slice(i + 1), n - 1).map(r => [m, ...r])).filter(s => !(s.includes('mats') && s.includes('matsAll')))

/** The smallest sets of measures with which the calculation holds the load by straps that find
 *  a lashing point, at most three. `ask` is the engine. */
export async function remedies(v: Vehicle, c: Securing, l: Lashed, ask: (c: Securing) => Promise<unknown>, most = 3): Promise<Remedy[]> {
  const of = open(v, c, l)
  for (let n = 1; n <= 3; n++) {
    const good: Remedy[] = []
    for (const means of sets(of, n)) {
      // A friction factor of one's own goes with the dirt it stood for.
      const { pair: _, mu: _mu, ...rest } = c, next = Object.assign({}, means.includes('sweep') ? rest : c, ...means.map(m => MEANS[m])) as Securing
      if (means.includes('ratchet')) next.lc = Math.max(2500, Number(c.lc) || 0)
      const lashed = read(await ask(next))
      if (lashed && enough(lashed)) good.push({ means, choices: next, lashed })
    }
    // Mats in every tier are only worth it when they save straps.
    const best = good.filter(g => !g.means.includes('matsAll') || !good.some(o => o.means.includes('mats') && o.lashed.count <= g.lashed.count && o.means.every(m => m === 'mats' || g.means.includes(m))))
    if (best.length) return best.slice(0, most)
  }
  return []
}

// ------------------------------------------------------------------ for the plan on the stage

interface Answer { of: Shown; lashed: Lashed | null; remedies: Remedy[] | null }
const answer = signal<Answer | null>(null)
const busy = computed(() => pulse.value.running)
const mine = computed(() => (answer.value && answer.value.of.plan === shown.value?.plan ? answer.value : null))
/** The answer for the plan on the stage; null when there is none (yet). */
export const lashed = computed(() => mine.value?.lashed ?? null)
/** What holds this load where straps over the top are not enough; null while it is looked for. */
export const instead = computed(() => mine.value?.remedies ?? null)
/** The calculation has been asked and has not answered yet. */
export const asking = signal(false)

/** Keeps the answer up to date while somebody looks at the test. */
export const consult = (tried: () => Tried) => effect(() => {
  const s = shown.value, c = choices(doc.value.securing, tried()), o = optionsOf(c), early = busy.value
  if (!s?.plan.groups.length || !o) { answer.value = null; asking.value = false; return }
  let over = false
  const ask = (o: unknown) => { if (over) throw new Error('stale'); return tool<unknown>('securing', s.load, s.plan, o) }
  asking.value = true
  // A running search sends better plans one after the other.
  const t = setTimeout(async () => {
    try {
      const l = read(await ask(o))
      if (over) return
      answer.value = { of: s, lashed: l, remedies: l && !enough(l) ? null : [] }
      asking.value = false
      if (!l || enough(l) || early) return
      const found = await remedies(s.type, c, l, async next => ask(optionsOf(next)))
      if (!over) answer.value = { of: s, lashed: l, remedies: found }
    } catch { if (!over) { answer.value = null; asking.value = false } }
  }, answer.peek() ? 250 : 0)
  return () => { over = true; clearTimeout(t); asking.value = false }
})

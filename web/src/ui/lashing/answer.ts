// The engine's answer about securing one vehicle: `Securing` in crates/loadplan-core/src/secure.
// Lengths in mm, masses in kg, forces in kN; tension and the figures of straps in daN.
export type RuleSet = 'en' | 'ctu' | 'vdi'
export type Leg = 'road' | 'rail' | 'seaA' | 'seaB' | 'seaC'
export type Dir = 'front' | 'side' | 'rear'
export type Floor = 'plywood' | 'aluminium' | 'steel'
export type Reason = Dir | 'tiltFront' | 'tiltSide' | 'tiltRear' | 'spread' | 'least' | 'pair' | 'none'
export type Why = 'holds' | 'part' | 'weak' | 'gap' | 'narrow' | 'low'
export type Measure = 'sweep' | 'fillFront' | 'fillRear' | 'fillSide' | 'mats' | 'matsAll' | 'loops' | 'bar' | 'ratchet' | 'xl'
export type NoteCode = 'flat' | 'crush' | 'soft' | 'nearTilt' | 'assumed' | 'hollow' | 'points' | 'beside' | 'tension'

export interface Securing {
  rules: RuleSet
  legs: Leg[]
  walls: { id: string; front: number; side: number; rear: number; frontMost: number | null; rearMost: number | null; tall: boolean }
  floor: Floor
  testLoad: number
  /** Tension the calculation uses, half of the lashing capacity, strength of a lashing point. */
  ft: number
  half: number
  point: number
  pairs: number
  /** The points are those of a perforated side frame, and `pairs` the straps it takes a side. */
  frame: boolean
  /** As loaded, then after every stop. */
  states: State[]
  most: number
  advice: Advice[]
}

export interface State {
  /** Stops already unloaded. */
  after: number
  groups: number[]
  kg: number
  count: number
  by: Reason
  /** Straps every reason would ask for by itself. */
  counts: [Reason, number][]
  bearable: boolean
  enclosed: boolean
  front: Wall
  rear: Wall
  sections: Section[]
  checks: Check[]
  straps: Strap[]
  tension: number
  bar: number
  loops: Loop[]
  cross: Cross[]
  notes: { code: NoteCode; sections: number[]; value: number; need?: number }[]
}

export interface Wall {
  why: Why
  /** Share of the test load that counts for these goods. */
  share: number
  force: number
  gap: number
  /** Height of the contact, and the height the strength is tested with. */
  height: number
  least: number
  width: number
}

export interface Section {
  from: number
  to: number
  kg: number
  top: number
  rows: number
  items: number[]
  side: Wall
  enclosed: boolean
  mu: number
  alpha: number
  count: number
  by: Reason
  bear: number | null
  profile: number
}

export interface Check {
  kind: 'slide' | 'upper' | 'tilt'
  dir: Dir
  leg: Leg
  c: number
  cz: number
  fs: number | null
  transfer: number
  second: boolean
  z: number
  /** The section at the wall first. */
  members: Member[]
  need: number
  by: 'none' | 'wall' | 'bar' | 'loops'
  wall: number
  count: number
  hold: number
}

export interface Member {
  section: number
  kg: number
  mu: number
  alpha: number
  /** Height of the centre of gravity over its distance from the tilting edge. */
  slender: number
  rows: number
  need: number
  grip: number
}

export interface Strap { x: number; section: number; alpha: number; path: [number, number][] }
export interface Loop { n: number; section: number; alpha: number; beta: number; lc: number; fMu: number; path: [number, number, number][] }
export interface Cross { section: number; kg: number; dir: Dir; leg: Leg; tilts: boolean; c: number; cz: number; mu: number; slender: number; alpha: number; beta: number; /** 4 or 8 diagonal lashings of `lc` each; 0: the lashing points carry neither, `lc` is that of four. */ lashings: number; lc: number; fMu: number }
export interface Advice { id: Measure; most: number; bearable: boolean; fits: boolean; value: number }

/** What the engine offers to choose from: `securing_tables`. */
export interface Tables {
  pairs: { id: string; mu: number | null; en: boolean; sliding: number | null }[]
  walls: Securing['walls'][]
}

const EPS = 1e-6
/** Widest void the engine lets be filled: one pallet, mm. */
export const FILL = 1200
export const FILLS = ['fillFront', 'fillSide', 'fillRear'] as const
/** Walls a void of this kind keeps the goods from. */
const behind = (t: State, k: (typeof FILLS)[number]) => (k === 'fillSide' ? t.sections.map(x => x.side) : [k === 'fillFront' ? t.front : t.rear])
/** Voids said to be filled that count as such, and those that are too wide for it. */
export function filled(t: State, o: { [k in (typeof FILLS)[number]]?: boolean }) {
  const said = FILLS.filter(k => o[k]), open = (x: Wall) => x.why === 'gap'
  return { counts: said.filter(k => !behind(t, k).every(open)), vain: said.filter(k => behind(t, k).some(open)) }
}

/** As much of a state as it takes to tell whether it holds; the report reads no more. */
interface Bare {
  bearable: boolean
  notes: { code: string }[]
  sections: { count: number }[]
  checks: { wall: number; members: { section: number; need: number; grip: number }[] }[]
}

/** Force that arrives at the wall with the planned straps, the goods farthest from it first;
 *  what a section holds beyond its own need also holds back its neighbours. */
export function push(c: Bare['checks'][number], sections: Bare['sections'], part = 1) {
  return c.members.reduceRight((sum, m) => Math.max(0, sum + m.need - sections[m.section].count * part * m.grip), 0)
}

/** Whether straps over the top hold the goods at all. Where they cannot, the engine counts
 *  on to hundreds, and such a number must never reach the loading dock. */
export const holds = (t: Bare) =>
  t.bearable && !t.notes.some(n => n.code === 'flat' || n.code === 'crush') && t.checks.every(c => push(c, t.sections) <= c.wall + 1e-3)

/** Whether it can be done with straps over the top: they hold, and there is a pair of lashing
 *  points for every one of them, in the whole vehicle and beside the
 *  goods the straps go over. */
export const lashable = (t: Bare & { count: number }, pairs: number) => holds(t) && t.count <= pairs && !t.notes.some(n => n.code === 'beside')

/** Where the points beside the goods are too few: the straps that have to go over that part of
 *  the load, and the most pairs that can lie beside it. */
export function beside(t: { notes: { code: string; value: number; need?: number }[] }) {
  const n = t.notes.find(n => n.code === 'beside')
  return n ? { need: n.need!, have: n.value } : null
}

/** A perforated side frame can only be hooked into from a flat or curtain body: inside a closed
 *  one the walls stand between the goods and the frame (crates/loadplan-core/src/secure/looks.rs). */
export const framed = (v: { kind: string; look?: string }) => (v.kind === 'semi' || v.kind === 'rigid') && v.look !== 'box' && v.look !== 'reefer'

/** The walls that the numbers really lean on, in any of these states. */
export const leansOn = (states: { checks: { dir: Dir; by: string; wall: number }[] }[]) =>
  (['front', 'side', 'rear'] as const).filter(d => states.some(t => t.checks.some(c => c.dir === d && c.by === 'wall' && c.wall > 0)))

/** Straps the vehicle needs on board in this state: those over the top and those around the front. */
export const aboard = (t: { count: number; loops: { n: number }[] }) => t.loops.reduce((n, l) => n + l.n, t.count)

/** Share of the necessary force that `n` straps hold, spread like the planned ones, together
 *  with walls and bars. A roadside inspection asks for it (2014/47/EU, annex III). */
export function heldWith(t: State, n: number) {
  const part = t.count ? Math.min(1, n / t.count) : 1
  return Math.min(1, ...t.checks.map(c => {
    const need = push(c, t.sections, 0), left = push(c, t.sections, part)
    return need > EPS ? 1 - Math.max(0, left - c.wall) / need : 1
  }))
}

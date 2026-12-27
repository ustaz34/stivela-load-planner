// What the top of the panel says: whether straps hold the goods, what decides their number, who
// holds the push of the goods, and which measure is the cheapest way to need fewer.
import { aboard, lashable, push, type Advice, type Check, type Dir, type Leg, type Reason, type Securing, type State } from './answer'

const G = 9.81

/** Reasons that come from a force. The others are rules about the number. */
const FORCE: Partial<Record<Reason, [tilt: boolean, dir: Dir]>> = {
  front: [false, 'front'], side: [false, 'side'], rear: [false, 'rear'], tiltFront: [true, 'front'], tiltSide: [true, 'side'], tiltRear: [true, 'rear'],
}

/** The deciding push in daN and who holds it. The parts add up to `force`. */
export interface Pushed {
  kind: Check['kind']
  dir: Dir
  leg: Leg
  force: number
  /** Held by friction, against tilting by the weight of the goods. */
  own: number
  /** Held by a wall, a bar or loops, and by which of them. */
  block: number
  by: Check['by']
  straps: number
}

/** The checks behind the reason the engine gives, the one that asks for the most straps first.
 *  None when the number comes from a rule and not from a force. */
export function deciding(t: State): Check[] {
  const f = FORCE[t.by]
  return f ? t.checks.filter(c => (c.kind === 'tilt') === f[0] && c.dir === f[1]).sort((a, b) => b.count - a.count) : []
}

export function pushed(t: State): Pushed | null {
  const fit = deciding(t)
  if (!fit.length) return null
  const { kind, leg, dir } = fit[0], seen = new Set<number>(), sum = { force: 0, need: 0, block: 0 }
  let by: Check['by'] = 'none'
  // The worst check, and with it those of the same kind on other sections.
  for (const c of fit) {
    if (c.kind !== kind || c.leg !== leg || c.members.some(m => seen.has(m.section))) continue
    for (const m of c.members) { seen.add(m.section); sum.force += (m.kg / 1000) * G * c.c }
    const need = push(c, t.sections, 0), held = Math.min(need, c.wall)
    sum.need += need
    sum.block += held
    if (held > 0 && by === 'none') by = c.by
  }
  // Tens of daN are as exact as anybody can read a label; a few kilograms need the units.
  const step = sum.force < 2 ? 1 : 10, daN = (kN: number) => Math.round((kN * 100) / step) * step
  const own = daN(sum.force - sum.need), block = daN(sum.block), straps = Math.max(step, daN(sum.need - sum.block))
  return { kind, dir, leg, force: own + block + straps, own, block, by, straps }
}

/** What the later stops of the trip ask for beyond this one. */
export function ahead(s: Securing, at: number) {
  const later = s.states.slice(at + 1), now = aboard(s.states[at])
  const able = (t: State) => lashable(t, s.pairs), good = later.filter(able), most = good.reduce((n, t) => Math.max(n, aboard(t)), now)
  return { fails: later.filter(t => !able(t)), more: most > now ? good.find(t => aboard(t) === most)! : null }
}

/** Measures that help, the one to show first at the front: the cheapest that saves at least a
 *  third of the straps, otherwise the one that saves most. */
export function measures(s: Securing): Advice[] {
  const now = s.states.every(t => lashable(t, s.pairs)) ? s.most : Infinity, all = s.advice.filter(a => a.bearable && a.most < now)
  if (!all.length) return []
  // Where the points beside the goods are what is missing, a measure that ends that comes first.
  const good = all.some(a => a.fits) ? all.filter(a => a.fits) : all
  const first = good.find(a => a.most <= (now * 2) / 3) ?? good.reduce((a, b) => (b.most < a.most ? b : a))
  return [first, ...all.filter(a => a !== first)]
}

/** Number of blocks to show in the loading order when the goods left are those loaded first;
 *  otherwise the 3D view cannot show them alone. */
export const firstOf = (t: State) => (t.after && t.groups.every((g, i) => g === i) ? t.groups.length : null)

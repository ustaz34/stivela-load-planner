// The question of the page and everything it is answered with. The engine gives the limits of
// a vehicle as straight lines (`bounds`) and its axle groups (`arrange`); what a load does to
// them is then worked out with the program's own sums (ui/balance/statics.ts), so that a load
// can be dragged without waiting for the engine.
import { num } from '../../../format'
import { legalLimits, underLaw, type Limits as Law } from '../../../data/legal'
import { LEGAL } from '../../../data/rules'
import type { AxleLoad, Group, Vehicle } from '../../../model'
import { aboard, advise, askedShare, at as loadOn, centre, driveShare, findings, followed, grounded, legal, must, roomy, rowsOf, SPARE, wayInto, zone, type Advice, type Finding, type Limits, type Line, type Row } from '../../../ui/balance/statics'
import type { Call } from '../../calc/ask'
import { listed } from '../../calc/fleet'
import { oneOf, within as between } from '../../calc/share'

export const VEHICLES = ['semi-tente-136', 'semi-mega-136', 'semi-kutu-1362', 'semi-frigo-1331', 'cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'rigid-2ax-12t', 'rigid-2ax-18t', 'rigid-3ax-26t', 'rigid-4ax-32t-daf', 'van-transit-jumbo-yt-rwd', 'van-sprinter-uzun-rwd'] as const
export const MOST_LOADS = 5

export interface Load {
  /** kg */ weight: number
  /** Along the vehicle, mm. */ length: number
  /** From the front wall to where it begins, mm. */ at: number
  /** Evenly over the whole length of the vehicle. */ spread: boolean
}

/** What a truck differs in from the one in the library. Empty weights of the axle groups, kg,
 *  from the front; for a van, whose library entry has no axles, all that describes them. */
export interface Own { tare?: number[]; van?: (number | null)[] }

/** Van: front axle before the front wall and rear axle behind it, mm; empty weight front and
 *  rear; limit front, rear and in all, kg. */
export const VAN_FIELDS = 7

export interface Setup { vehicle: string; own: Own }
/** What an address carries: the vehicle and the loads in it. */
export interface Question extends Setup { loads: Load[] }

export const FIRST: Setup = { vehicle: 'semi-tente-136', own: {} }
export const FIRST_LOADS: Load[] = [
  { weight: 15000, length: 4000, at: 0, spread: false },
  { weight: 6000, length: 4000, at: 9000, spread: false },
]

/** Empty weights as the library has them, from the front. */
export function tares(v: Vehicle): number[] {
  const a = v.axles
  return a.type === 'semi' ? [a.tareSteer, a.tareDrive, a.tareGroup] : a.type === 'rigid' ? [a.tareFront, a.tareRear] : []
}

/** The vehicle with the visitor's own weights, as described: without the law. */
export function described({ vehicle, own }: Setup): Vehicle {
  const v = listed(vehicle), a = v.axles
  if (a.type === 'semi' && own.tare) {
    const [tareSteer, tareDrive, tareGroup] = own.tare
    return { ...v, axles: { ...a, tareSteer, tareDrive, tareGroup } }
  }
  if (a.type === 'rigid' && own.tare) return { ...v, axles: { ...a, tareFront: own.tare[0], tareRear: own.tare[1] } }
  if (v.kind === 'van' && own.van?.length === VAN_FIELDS && own.van.every(n => n !== null)) {
    const [front, rear, tareFront, tareRear, maxFront, maxRear, maxGross] = own.van as number[]
    // What the papers leave for the load, not what the van of the library may carry.
    return { ...v, payload: Math.max(0, maxGross - tareFront - tareRear), axles: { type: 'rigid', front: -front, rear, tareFront, tareRear, maxFront, maxRear, maxGross, frontAxles: 1, rearAxles: 1 } }
  }
  return v
}

/** A question out of an address (calc/share.tsx): what the fields would take, or null. */
export function read({ vehicle, own, loads }: Question): Question | null {
  if (!oneOf(vehicle, VEHICLES) || !own || typeof own !== 'object' || !Array.isArray(loads) || !loads.length || loads.length > MOST_LOADS) return null
  const v = listed(vehicle), axles = tares(v).length, longest = Math.max(...VEHICLES.map(id => listed(id).inner[0]))
  const kept: Own = {}
  if (own.tare !== undefined) {
    if (!Array.isArray(own.tare) || !axles || own.tare.length !== axles || !own.tare.every(n => between(n, 1, 30_000))) return null
    kept.tare = [...own.tare]
  }
  if (own.van !== undefined) {
    // The first two are distances in mm, the rest weights in kg.
    const field = (n: number | null, i: number) => n === null || (i < 2 ? between(n, 10, 200_000) : between(n, 1, 20_000))
    if (v.kind !== 'van' || !Array.isArray(own.van) || own.van.length !== VAN_FIELDS || !own.van.every(field)) return null
    kept.van = [...own.van]
  }
  const taken = loads.map(({ weight, length, at, spread }) =>
    between(weight, 1, 60_000) && between(length, 100, longest) && between(at, 0, longest) && typeof spread === 'boolean' ? { weight, length, at, spread } : null)
  return taken.every(l => l !== null) ? { vehicle, own: kept, loads: taken as Load[] } : null
}

export interface Base {
  setup: Setup
  lines: Line[]
  axles: AxleLoad[]
  /** Empty axle already at or over its limit: nothing can be said. */
  unsound: boolean
}

const NO_STATS = { weight: 0, weightFill: 0, pieces: 0, volume: 0, fill: 0, cog: [0, 0, 0], length: 0, axles: [], issues: [] }

export async function base(setup: Setup, call: Call): Promise<Base> {
  const v = lawful(setup)
  const [lines, plan] = await Promise.all([
    call<Line[]>('bounds', v),
    call<{ stats: { axles: AxleLoad[] } }>('arrange', { items: [], stops: [], fleet: [{ vehicle: v }] }, { fleet: 0, groups: [], stats: NO_STATS }),
  ])
  const axles = plan.stats.axles
  return { setup, lines, axles, unsound: axles.some(a => a.max > 0 && a.axles > 0 && a.empty >= a.max) }
}

/** The vehicle with every limit lowered to that of the law, as the program plans it. */
export const lawful = (setup: Setup) => underLaw(described(setup), LEGAL)

/** In another vehicle a load that would stick out moves forward as far as it has to. */
export const within = (loads: Load[], L: number) => loads.map(l => ({ ...l, at: Math.max(0, Math.min(l.at, L - l.length)) }))

/** Where one more load goes: into the first stretch of free floor that takes it at the usual
 *  length, else into the longest one, as long as that is; null where less than a field takes is
 *  left. A spread load lies under all the others. mm, in whole centimetres. */
export function freeFloor(loads: Load[], L: number, usual = 1200): Pick<Load, 'at' | 'length'> | null {
  let end = 0, best = { at: 0, length: 0 }
  for (const l of [...loads.filter(l => !l.spread), { at: L, length: 0 }].sort((a, b) => a.at - b.at)) {
    const at = Math.ceil(end / 10) * 10, length = Math.floor((Math.min(l.at, L) - at) / 10) * 10
    if (length >= usual) return { at, length: usual }
    if (length > best.length) best = { at, length }
    end = Math.max(end, l.at + l.length)
  }
  return best.length >= 100 ? best : null
}

/** A load that is spread takes the whole length, whatever was typed. */
export const laid = (l: Load, L: number): Load => (l.spread ? { ...l, length: L, at: 0 } : l)

export function refusal(loads: Load[], L: number): string {
  if (!loads.length) return 'Bir yük ekleyin.'
  const i = loads.map(l => laid(l, L)).findIndex(l => l.at + l.length > L)
  return i < 0 ? '' : `${i + 1}. yük aracın dışına taşıyor: boyu ile ön duvardan uzaklığının toplamı en çok ${num(L / 10, 1)} cm olabilir.`
}

export interface Answer {
  refuse: string
  /** Payload, kg, and its centre of gravity behind the front wall, mm. */
  weight: number
  x: number
  rows: Row[]
  law: Law
  /** Every limit that is missed, the binding ones first. */
  missed: Finding[]
  /** Where the centre of gravity may lie for this weight; null: nowhere. */
  room: { from: number; to: number } | null
  advice: Advice | null
  /** What the way that is advised brings beyond the limits of the road: the usual fifth of the
   *  weight on the front axle, or some weight to spare on every axle. `road`: it brings no more
   *  than those limits, and the centre of gravity stays too far from the middle of the container. */
  also: 'steer' | 'spare' | 'road' | null
  share: ReturnType<typeof driveShare>
  /** The empty vehicle misses the share on the driven axles by itself. */
  short: boolean
  limits: Limits
  /** On the king pin, kg: from the load, and from the empty trailer. */
  pin: { load: number; empty: number } | null
}

export function evaluate(b: Base, typed: Load[]): Answer {
  const v = lawful(b.setup), [L, W] = v.inner, loads = typed.map(l => laid(l, L))
  const law = legalLimits(v, LEGAL)
  const lines = grounded(b.lines), limits: Limits = { lines, strict: !!law.drive?.firm }
  const groups: Group[] = loads.map((l, i) => ({ item: i, pos: [l.at, 0, 0], unit: [l.length, W, 1], n: [1, 1, 1] }))
  const s = aboard(groups, loads, 0, b.axles, lines)
  const front = Math.min(...loads.map(l => l.at)), end = Math.max(...loads.map(l => l.at + l.length))
  const missed = findings(limits, s), rows = rowsOf(v, s, law)
  // In a container the centre of gravity keeps near the middle, too: within the twentieth of the
  // length that the CTU Code asks for, or twice that where the axles leave no other place.
  const off = missed.some(f => f.by === 'forward' || f.by === 'back')
  const pin = s.axles.find(a => a.group === 'kingpin')
  // With the same weight to spare on every axle as the program leaves.
  // Each load is a piece of its own; one that is spread lies there as goods in parts. How broad they
  // are nobody asked, so the wheel arches of a van are in nobody's way.
  const pieces = loads.map((l, i) => ({ x: l.at, y: 0, dx: l.length, dy: W, kg: l.weight, loose: typed[i].spread }))
  const easy = roomy(limits, rows), advice = off || missed.some(f => f.firm) ? advise(limits, { weight: s.weight, cog: s.cog, length: end }, { ...v, blocked: [] }, front, easy, pieces) : null
  const done = advice && followed(pieces, advice), slid = done && findings(easy, { weight: s.weight, cog: [centre(done), s.cog[1], s.cog[2]] })
  const light = (all: Finding[]) => all.some(f => f.by === 'leastSteer'), aside = (all: Finding[]) => all.some(f => f.by === 'forward' || f.by === 'back')
  // The weight itself may leave less to spare, wherever it stands.
  const full = lines.some(l => !l.perMoment && l.max > 0 && loadOn(l, s.weight, 0) > l.max * (1 - SPARE))
  const z = (slid && aside(slid) ? null : zone(legal(limits), s.weight, L)) ?? zone(must(limits), s.weight, L)
  return {
    pin: pin ? { load: pin.load - pin.empty, empty: pin.empty } : null,
    refuse: refusal(typed, L), weight: s.weight, x: s.cog[0], rows, law, missed,
    room: z && { from: z.from, to: z.to },
    advice, also: !slid ? null : aside(slid) ? 'road' : light(missed) && !light(slid) ? 'steer' : full || slid.some(f => f.firm) ? null : 'spare',
    share: driveShare(s), short: !!law.drive && askedShare(s, law.drive.share).short, limits,
  }
}

/** Where the centre of gravity may lie, rounded inwards so that following the sentence is
 *  enough, and how far it has to go to get there: `by` is towards the doors where `back`, and 0
 *  when it lies there already. mm, the zone in whole steps of `step`. */
export function wayOf({ x, room }: Pick<Answer, 'x'> & { room: { from: number; to: number } }) {
  // Near full payload the zone may hold no whole centimetre, and at full payload it is a point.
  const step = Math.floor(room.to / 10) >= Math.ceil(room.from / 10) ? 10 : 1
  let from = Math.ceil(room.from / step) * step, to = Math.floor(room.to / step) * step
  if (from > to) from = to = Math.round((room.from + room.to) / 2)
  const back = x < room.from - 0.05, need = back ? room.from - x : x > room.to + 0.05 ? x - room.to : 0
  return { from, to, back, step, by: need && wayInto(need, room.to - room.from) }
}

/** No two loads over the same stretch: only then can each be a thing of its own in the program. */
export function apart(loads: Load[], L: number) {
  const all = loads.map(l => laid(l, L)).sort((a, b) => a.at - b.at)
  return all.every((l, i) => !i || all[i - 1].at + all[i - 1].length <= l.at)
}

// The question of the page and everything it is answered with.
import { RULES } from '../../../data/rules'
import type { Rules, Turn, Vec3 } from '../../../model'
import type { Capacity, Carton, Change } from '../../../state/advice'
import type { Call } from '../../calc/ask'
import { vehicle } from '../../calc/fleet'
import { oneOf, within } from '../../calc/share'

export interface Question { /** Outside of the full carton, mm. */ size: Vec3; weight: number; turn: Turn; vehicle: string }
export interface Answer {
  here: Capacity
  /** Every vehicle of the list, in its order. */
  all: { id: string; count: number; heavy: boolean }[]
  /** Sizes close to this one of which more fit, best first. */
  better: Change[]
}

export const VEHICLES = ['cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'cnt-45hc', 'cnt-45hcpw', 'semi-tente-136', 'semi-mega-136', 'semi-frigo-1331', 'rigid-2ax-18t', 'van-transit-jumbo-yt-rwd'] as const
export const FIRST: Question = { size: [600, 400, 400], weight: 12, turn: 'upright', vehicle: 'cnt-40dc' }

/** The longest and the shortest side the fields take, cm. */
export const SIDES = [[5, 1200], [5, 300], [5, 300]] as const
export const HEAVIEST = 5000

/** A question out of an address (calc/share.tsx): what the fields would take, or null. */
export function read({ size, weight, turn, vehicle }: Question): Question | null {
  const fits = size.length === 3 && SIDES.every(([min, max], i) => within(size[i], min * 10, max * 10)) && within(weight, 0, HEAVIEST)
  // The engine counts in whole millimetres.
  return fits && oneOf(turn, ['upright', 'any']) && oneOf(vehicle, VEHICLES) ? { size: size.map(Math.round) as Vec3, weight, turn, vehicle } : null
}

/** The same out of an address that a person can read and write, in cm and kg:
 *  ?koli=160x200x25&kg=30&arac=cnt-40hc, with &yan where the carton may lie on its side. */
export function typed(search: string): Question | null {
  const p = new URLSearchParams(search), size = p.get('koli')?.split('x').map(v => Number(v) * 10)
  return size ? read({ size: size as Vec3, weight: Number(p.get('kg') ?? FIRST.weight), turn: p.has('yan') ? 'any' : 'upright', vehicle: p.get('arac') ?? FIRST.vehicle }) : null
}

/** Up to 3 cm on every side; the carton may lose 2 % of its volume and gain 5 %. */
const NEAR = { range: 30, step: 5, height: 0, volume: [-0.02, 0.05] }

export const cartonOf = (q: Question): Carton => ({ size: q.size, weight: q.weight, turn: q.turn, topLoad: null, floorOnly: false })
export const fits = (call: Call, id: string, q: Question, rules: Rules = RULES) => call<Capacity>('capacity', vehicle(id), rules, cartonOf(q))

export async function answer(q: Question, call: Call): Promise<Answer> {
  const all = await Promise.all(VEHICLES.map(id => fits(call, id, q)))
  const here = all[VEHICLES.indexOf(q.vehicle as never)]
  // Where the weight decides, no other size helps.
  const better = here.count && !here.limitedByWeight ? await call<Change[]>('bestChanges', vehicle(q.vehicle), RULES, cartonOf(q), NEAR, 3, 0, 1) : []
  return { here, all: all.map((c, i) => ({ id: VEHICLES[i], count: c.count, heavy: c.limitedByWeight })), better }
}

export const volumeOf = (size: Vec3) => (size[0] * size[1] * size[2]) / 1e9
/** Share of the inner volume of the vehicle that the cartons take. */
export const filled = (id: string, size: Vec3, count: number) => (count * volumeOf(size)) / volumeOf(vehicle(id).inner)

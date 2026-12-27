// The sums of the page: volume, weight, the weights carriers charge by, and the load that the
// planner is asked about.
import { RULES } from '../../../data/rules'
import type { Load, Turn, Vec3 } from '../../../model'
import { vehicle } from '../../calc/fleet'
import { oneOf, within } from '../../calc/share'

/** One row of goods: outside size in mm, pieces, weight of one in kg. */
export interface Row { size: Vec3; qty: number; weight: number }
export interface Question { rows: Row[]; turn: Turn; /** kg that a cubic metre counts for on the road. */ road: number }

export const VEHICLES = ['cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'semi-tente-136'] as const
/** Above these the page only adds up; planning is the program's work. */
export const MOST = { rows: 40, pieces: 5000 }
/** The shortest and the longest side the fields take, cm; then the most pieces and the heaviest
 *  one in a row, and what a cubic metre may count for. */
export const SIDES = [[1, 1200], [1, 300], [1, 300]] as const
export const PIECES = 100_000, HEAVIEST = 20_000, ROAD = [100, 1000] as const
export const FIRST: Question = { rows: [{ size: [600, 400, 400], qty: 260, weight: 12 }, { size: [800, 600, 500], qty: 30, weight: 25 }], turn: 'upright', road: 333 }

/** IATA Resolution 801: cm³ per kg by air. Parcel services divide by 5000. */
export const AIR = 6000, COURIER = 5000

/** A question out of an address (calc/share.tsx): what the fields would take, or null. A side,
 *  a number of pieces or a weight may be 0: that is a field left empty. */
export function read({ rows, turn, road }: Question): Question | null {
  if (!Array.isArray(rows) || !rows.length || rows.length > MOST.rows || !oneOf(turn, ['upright', 'any']) || !within(road, ...ROAD)) return null
  const taken = rows.map(({ size, qty, weight }) => {
    const sides = Array.isArray(size) && size.length === 3 && SIDES.every(([min, max], i) => size[i] === 0 || (Number.isInteger(size[i]) && within(size[i], min * 10, max * 10)))
    return sides && within(qty, 0, PIECES) && Number.isInteger(qty) && within(weight, 0, HEAVIEST) ? { size: [...size] as Vec3, qty, weight } : null
  })
  return taken.every(r => r !== null) ? { rows: taken as Row[], turn, road } : null
}

export const used = (rows: Row[]) => rows.filter(r => r.qty > 0 && r.size.every(s => s > 0))
const m3 = (r: Row) => (r.size[0] * r.size[1] * r.size[2]) / 1e9
/** Up to the next half kilogram, but not for the last digit of a sum. */
const half = (kg: number) => Math.ceil(kg * 2 - 1e-6) / 2

export function sums(all: Row[]) {
  const rows = used(all)
  return {
    pieces: rows.reduce((n, r) => n + r.qty, 0),
    volume: rows.reduce((v, r) => v + r.qty * m3(r), 0),
    weight: rows.reduce((w, r) => w + r.qty * r.weight, 0),
  }
}

/** What each way of transport charges by. Sea: the larger of cubic metres and tonnes. Road and
 *  air: the larger of the weights for the whole consignment. Parcel services: piece by piece. */
export function charged(all: Row[], road: number) {
  const rows = used(all), s = sums(rows)
  // Air measures to whole centimetres, half a centimetre up.
  const air = rows.reduce((kg, r) => kg + (r.qty * r.size.reduce((v, mm) => v * Math.floor(mm / 10 + 0.5), 1)) / AIR, 0)
  return {
    sea: Math.max(s.volume, s.weight / 1000),
    road: Math.max(s.weight, s.volume * road),
    air: s.pieces ? half(Math.max(s.weight, air)) : 0,
    courier: rows.reduce((kg, r) => kg + r.qty * Math.max(r.weight, (m3(r) * 1e6) / COURIER), 0),
  }
}

export const volumeOf = (id: string) => vehicle(id).inner.reduce((v, mm) => (v * mm) / 1000, 1)

export function loadOf(q: Pick<Question, 'rows' | 'turn'>, id: string, name: (r: Row) => string): Load {
  return {
    name: '', stops: [], rules: { ...RULES }, fleet: [{ vehicle: vehicle(id), count: null, cost: 1 }],
    items: used(q.rows).map((r, i) => ({ id: `g${i}`, name: name(r), size: r.size, weight: r.weight, qty: r.qty, turn: q.turn, topLoad: null, floorOnly: false, stop: 0, kind: 'carton' as const })),
  }
}

export const tooMuch = (rows: Row[]) => rows.length > MOST.rows || sums(rows).pieces > MOST.pieces

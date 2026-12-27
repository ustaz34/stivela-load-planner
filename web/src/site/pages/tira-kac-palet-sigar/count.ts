// The weight example of the page: a few heavy pallets as one block, two side by side and
// crosswise, at different distances from the front wall.
import { RULES } from '../../../data/rules'
import type { Group, Stats, VehiclePlan } from '../../../model'
import { newGoods } from '../../../state/doc'
import type { Call } from '../../calc/ask'
import { vehicle } from '../../calc/fleet'

export const HEAVY = { id: 'semi-tente-136', pallets: 16, weight: 1500 }

const NONE: Stats = { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] }

/** Figures of the block when it begins `from` mm behind the front wall. */
export async function blockAt(call: Call, from: number) {
  const v = vehicle(HEAVY.id), rows = HEAVY.pallets / 2
  const goods = newGoods([], { name: 'Palet', size: [1200, 800, 1500], weight: HEAVY.weight, qty: HEAVY.pallets, floorOnly: true, kind: 'pallet' })
  const load = { name: '', items: [goods], stops: [], fleet: [{ vehicle: v, count: null, cost: 1 }], rules: RULES }
  const block: Group = { item: 0, pos: [from, (v.inner[1] - 2400) / 2, 0], unit: [800, 1200, 1500], n: [rows, 2, 1] }
  return (await call<VehiclePlan>('arrange', load, { fleet: 0, groups: [block], stats: NONE })).stats
}

/** The distances at which no axle is overloaded and the driven axle carries enough, mm. */
export async function goodStarts(call: Call) {
  const room = vehicle(HEAVY.id).inner[0] - (HEAVY.pallets / 2) * 800
  const good: number[] = []
  for (let from = 0; from <= room; from += 100) {
    const { issues } = await blockAt(call, from)
    if (!issues.some(i => i.code.startsWith('axle'))) good.push(from)
  }
  return good
}

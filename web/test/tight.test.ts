import { describe, expect, it } from 'vitest'
import { RULES } from '../src/data/rules'
import { now } from '../src/site/calc/now'
import { vehicle } from '../src/site/calc/fleet'
import type { Group, Vec3 } from '../src/model'
import type { Capacity } from '../src/state/advice'
import { tight } from '../src/ui/tight'

const v = vehicle('semi-tente-136')
const EURO = { size: [1200, 800, 1000] as Vec3, weight: 300, turn: 'upright', topLoad: null, floorOnly: true }
const pallets = [{ kind: 'pallet' as const }]
const row = (n: number, gap = 0): Group[] => [{ item: 0, pos: [0, 0, 0], unit: [800 + gap, 1200 + gap, 1000], n: [n, 2, 1] }]

describe('a load with no room over its length', () => {
  it('is 34 euro pallets in 13.61 m, and the engine takes 33 with 1 cm between them', async () => {
    const most = await now<Capacity>('capacity', v, RULES, EURO), apart = await now<Capacity>('capacity', v, { ...RULES, gap: 10 }, EURO)
    expect([most.count, apart.count]).toEqual([34, 33])
    // 17 rows of 800 mm are 13,600: 10 mm are left for 16 joins.
    expect(tight(pallets, most.layout, v.inner[0], 0)).toEqual({ left: 10, rows: 17 })
    expect(tight(pallets, apart.layout, v.inner[0], 10)).toBeNull()
  })
  it('counts one centimetre for every join between two rows', () => {
    // 16 rows end 810 mm before the doors; 17 rows fit with play only in a hold of 13,760 mm.
    expect(tight(pallets, row(16), 13610, 0)).toBeNull()
    expect(tight(pallets, row(17), 13760, 0)).toBeNull()
    expect(tight(pallets, row(17), 13759, 0)).toEqual({ left: 159, rows: 17 })
    // 5 mm kept by the rule: the other 5 are still asked for, 17 × 805 + 16 × 5 − 5 = 13,760.
    expect(tight(pallets, row(17, 5), 13760, 5)).toBeNull()
    expect(tight(pallets, row(17, 5), 13759, 5)).not.toBeNull()
  })
  it('says nothing about cartons, or where nothing stands behind another', () => {
    expect(tight([{ kind: 'carton' }], row(17), 13610, 0)).toBeNull()
    expect(tight(pallets, [{ item: 0, pos: [0, 0, 0], unit: [13605, 2000, 1000], n: [1, 1, 1] }], 13610, 0)).toBeNull()
  })
  it('does not mind where in the hold the load stands', () => {
    const moved = row(16).map(g => ({ ...g, pos: [810, 0, 0] as Vec3 }))
    expect(tight(pallets, moved, 13610, 0)).toBeNull()
  })
})

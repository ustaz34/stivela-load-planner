import { fromLibrary, LIBRARY } from '../src/data/vehicles'
import type { Built, Group } from '../src/model'
import type { Goods } from '../src/state/doc'

export const FLEET = [{ vehicle: fromLibrary(LIBRARY[0], 'tr'), count: null, cost: 0 }]

const goods = (id: string, name: string, high: number, weight: number, qty: number, color: number): Goods =>
  ({ id, name, size: [600, 400, high], weight, qty, turn: 'upright', topLoad: null, floorOnly: false, stop: 0, kind: 'carton', color })

/** Two layers of trousers and one of shirts on a Euro pallet. */
const layer = (item: number, z: number, high: number, up: number): Group => ({ item, pos: [0, 0, z], unit: [600, 400, high], n: [2, 2, up] })
export const BUILT: Built = {
  pallet: { name: 'EPAL 1', size: [1200, 800, 144], weight: 25 }, deck: [0, 0],
  goods: [goods('g1', 'Kot pantolon', 300, 13, 8, 4), goods('g2', 'Tişört', 350, 15, 4, 0)],
  groups: [layer(0, 144, 300, 2), layer(1, 744, 350, 1)],
}
export const PALLET: Goods = {
  id: 'p1', name: 'Palet 1: 8 × Kot pantolon + 4 × Tişört', size: [1200, 800, 1094], weight: 189, qty: 3, turn: 'upright', topLoad: 0, floorOnly: true, stop: 0, kind: 'pallet', color: 4, built: BUILT,
}

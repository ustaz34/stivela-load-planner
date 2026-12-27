import { expect, it, vi } from 'vitest'
import type { Doc, Goods, HandLoaded } from '../src/state/doc'

vi.stubGlobal('navigator', { languages: ['en'] })
vi.stubGlobal('window', globalThis)
const { emptyDoc, handLoaded } = await import('../src/state/doc')
const { demo } = await import('../src/data/demo')

/** Three trucks with a box each, put there by hand. */
function trucks(count: number | null) {
  const { fleet, items } = demo()
  const box = { ...items[0], id: 'box', size: [600, 400, 300], turn: 'any', qty: 5 } as Goods
  const by = (x: number) => ({ vehicle: fleet[0].vehicle.id, groups: [{ item: 'box', pos: [x, 0, 0], unit: [600, 400, 300], n: [1, 1, 1] }] } satisfies HandLoaded)
  const doc: Doc = { ...emptyDoc([{ ...fleet[0], count }]), items: [box], loaded: [by(0), by(600), by(1200)] }
  return handLoaded(doc, doc.items, doc.fleet)
}

it('keeps every vehicle loaded by hand while there are enough of them', () => {
  expect(trucks(null)).toHaveLength(3)
  expect(trucks(3)).toHaveLength(3)
})

it('gives the goods of vehicles that no longer exist back to the planner', () => {
  // The engine refuses to load a vehicle that is not there.
  expect(trucks(2).map(v => [v.fleet, v.groups[0].pos[0]])).toEqual([[0, 0], [0, 600]])
  expect(trucks(1)).toHaveLength(1)
})

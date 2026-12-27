// Arranging by hand, with an engine that answers only when the test lets it.
import { effect } from '@preact/signals'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { at, turned, turns, settle, type Room } from '../src/edit/blocks'
import type { Group, Item, Vec3, VehiclePlan } from '../src/model'
import { count } from '../src/model'
import type { GoodsLoad } from '../src/state/doc'

/** Calls that wait for their answer. */
let waiting: (() => void)[] = []
vi.mock('../src/engine/tools', () => ({
  tool: (_: string, __: unknown, plan: VehiclePlan) => new Promise(yes => waiting.push(() => yes(structuredClone(plan)))),
}))
const asked: GoodsLoad[] = []
vi.mock('../src/engine/client', () => ({
  Engine: class { plan(l: GoodsLoad) { asked.push(l) } stop() {} },
}))
vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }))

const settled = async () => { for (const go of waiting.splice(0)) go(); await vi.advanceTimersByTimeAsync(0) }

let docs: typeof import('../src/state/doc'), plans: typeof import('../src/state/plan'), hand: typeof import('../src/state/edit'), ui: typeof import('../src/state/ui'), stage: typeof import('../src/state/stage')

beforeAll(async () => {
  vi.useFakeTimers()
  ;[docs, plans, hand, ui, stage] = await Promise.all([import('../src/state/doc'), import('../src/state/plan'), import('../src/state/edit'), import('../src/state/ui'), import('../src/state/stage')])
  plans.startPlanning()
  hand.startEditor()
  // What the 3D view does.
  effect(() => {
    const p = plans.planned.value, v = plans.vehicle.value
    stage.shown.value = p && v ? { load: p.load, plan: v, type: p.load.fleet[v.fleet].vehicle, index: plans.active.value } : null
  })
})
afterAll(() => { vi.useRealTimers() })

const vehicle = { id: 'v', name: 'v', kind: 'van' as const, inner: [4000, 2000, 2000] as Vec3, door: null, payload: 1000, tare: 0, blocked: [], axles: { type: 'none' as const }, body: { front: 0.4, side: 0.3, rear: 0.25, mu: 0.3 } }
const goods = (id: string, part: Partial<Item> = {}) => ({ ...docs.newGoods([], { id, name: id, size: [1000, 1000, 500], weight: 10, qty: 4 }), ...part })

/** A shipment with a finished plan of these blocks. */
function start(items: ReturnType<typeof goods>[], groups: Group[], stops: { name: string }[] = []) {
  hand.stopEditing()
  docs.doc.value = { ...docs.emptyDoc([{ vehicle, count: 1, cost: 0 }]), items, stops }
  const stats = { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0] as Vec3, axles: [], issues: [] }
  plans.planned.value = { load: docs.load.peek(), plan: { vehicles: [{ fleet: 0, groups, stats }], left: [] } }
  hand.startEditing()
}
const block = (item: number, pos: Vec3, n: Vec3 = [1, 1, 1]): Group => ({ item, pos, unit: [1000, 1000, 500], n })
const places = () => stage.shown.peek()!.plan.groups.map(g => [g.item, ...g.pos, ...g.n].join())

beforeEach(() => { waiting = [] })

it('keeps every step taken before the engine has answered', async () => {
  start([goods('a'), goods('b')], [block(0, [0, 0, 0], [1, 1, 4]), block(1, [1000, 0, 0], [1, 1, 4])])
  await settled()
  ui.chosenGroup.value = 0
  hand.takeOut()
  ui.chosenGroup.value = 0
  hand.takeOut()
  expect(places()).toEqual([])
  hand.putIn(0)
  hand.putIn(1)
  expect(stage.shown.peek()!.plan.groups.map(g => g.item).sort()).toEqual([0, 1])
  await settled()
  expect(docs.load.peek().loaded![0].groups).toHaveLength(2)
  // Four moves, four steps back.
  for (let k = 0; k < 4; k++) docs.undo()
  await settled()
  expect(places()).toEqual(['0,0,0,0,1,1,4', '1,1000,0,0,1,1,4'])
})

it('leaves no trace when nothing was moved', () => {
  start([goods('a')], [block(0, [0, 0, 0], [1, 2, 2])])
  hand.stopEditing()
  const was = plans.planned.peek()
  hand.startEditing()
  expect(hand.isHandMade()).toBe(true)
  hand.stopEditing()
  expect(docs.doc.peek().loaded).toEqual([])
  expect(plans.planned.peek()!.plan).toBe(was!.plan)
  expect(plans.busy.value).toBe(false)
})

it('plans anew when the automatic plan is asked for again', async () => {
  start([goods('a')], [block(0, [0, 0, 0], [1, 2, 2])])
  hand.stopEditing()
  await vi.advanceTimersByTimeAsync(1000)
  const before = asked.length
  hand.startEditing()
  ui.chosenGroup.value = 0
  hand.moveTo(0, [2000, 0, 0])
  await settled()
  hand.backToAutomatic()
  await vi.advanceTimersByTimeAsync(1000)
  expect(asked.length).toBe(before + 1)
  expect(asked[asked.length - 1].loaded).toBeUndefined()
})

it('keeps the pieces where they are when fewer are ordered', () => {
  start([goods('a', { qty: 12 })], [block(0, [0, 0, 0], [3, 2, 2])])
  docs.edit(d => ({ ...d, items: [{ ...d.items[0], qty: 7 }] }))
  const groups = docs.load.peek().loaded![0].groups
  expect(groups.reduce((s, g) => s + count(g), 0)).toBe(7)
  expect(groups).toEqual([block(0, [0, 0, 0], [1, 2, 2]), block(0, [1000, 0, 0], [1, 1, 2]), block(0, [1000, 1000, 0], [1, 1, 1])])
})

it('does not put goods that belong on the floor, or are too much for what is below, on top', async () => {
  // The floor is full, one layer high.
  start([goods('a', { qty: 8, topLoad: 5 }), goods('b', { qty: 1 }), goods('c', { qty: 1, floorOnly: true })], [block(0, [0, 0, 0], [4, 2, 1])])
  expect(hand.putIn(1)).toBe('full')
  expect(hand.putIn(2)).toBe('full')
  docs.edit(d => ({ ...d, items: d.items.map(i => ({ ...i, topLoad: null })) }))
  await settled()
  expect(hand.putIn(2)).toBe('full')
  expect(hand.putIn(1)).toBe('in')
})

it('does not put goods of a later stop in front of an earlier one', () => {
  const stops = [{ name: '1' }, { name: '2' }]
  // Goods for the first stop stand across the doors end; nothing may go behind them from the doors.
  start([goods('first', { qty: 2 }), goods('later', { qty: 1, stop: 1 })], [block(0, [2000, 0, 0], [1, 2, 1])], stops)
  expect(hand.putIn(1)).toBe('in')
  expect(stage.shown.peek()!.plan.groups.find(g => g.item === 1)!.pos).toEqual([0, 0, 0])
})

it('puts a pallet on the floor or on pallets only, and stacks none above the door', async () => {
  // Doors of 90 cm in a hold of 2 m; the floor takes 4 x 2 blocks of 1 x 1 m.
  const pallet = goods('p', { kind: 'pallet', qty: 10 }), carton = goods('k', { qty: 9 })
  const low = { ...vehicle, door: [2000, 900] as [number, number] }
  const begin = (groups: Group[], v = low) => {
    start([carton, pallet], groups)
    docs.doc.value = { ...docs.doc.value, fleet: [{ vehicle: v, count: 1, cost: 0 }] }
    plans.planned.value = { load: docs.load.peek(), plan: plans.planned.peek()!.plan }
  }
  // Cartons cover the floor: a pallet finds no place on them.
  begin([block(0, [0, 0, 0], [4, 2, 1])])
  await settled()
  expect(hand.putIn(1)).toBe('full')
  // Pallets cover it: two of 50 cm would be 100 cm, above the door of 90.
  begin([block(1, [0, 0, 0], [4, 2, 1])])
  await settled()
  expect(hand.putIn(1)).toBe('full')
  // Under a door of 1 m they go on top of the pallets.
  begin([block(1, [0, 0, 0], [4, 2, 1])], { ...vehicle, door: [2000, 1000] })
  await settled()
  expect(hand.putIn(1)).toBe('in')
  expect(stage.shown.peek()!.plan.groups[1].pos[2]).toBe(500)
  // Cartons on the pallets go higher than the door.
  begin([block(1, [0, 0, 0], [4, 2, 1])])
  await settled()
  expect(hand.putIn(0)).toBe('in')
  expect(stage.shown.peek()!.plan.groups.at(-1)).toMatchObject({ item: 0, pos: [0, 0, 500] })
})

it('has a hand arrangement checked again when goods become pallets', async () => {
  start([goods('a')], [block(0, [0, 0, 0])])
  await settled()
  ui.chosenGroup.value = 0
  hand.moveTo(0, [2000, 0, 0])
  await settled()
  docs.edit(d => ({ ...d, items: d.items.map(i => ({ ...i, kind: 'pallet' as const })) }))
  // Figures kept from before would carry no warning about pallets.
  expect(waiting).toHaveLength(1)
  await settled()
})

it('does not load more than the vehicle may carry', async () => {
  start([goods('a', { qty: 10, weight: 300 })], [])
  await settled()
  expect(hand.putIn(0)).toBe('in')
  expect(stage.shown.peek()!.plan.groups.reduce((s, g) => s + count(g), 0)).toBe(3)
  expect(hand.putIn(0)).toBe('heavy')
})

it('stands a block that is larger than the hold against the wall instead of failing', () => {
  const room: Room = { size: [6000, 2400, 2500], gap: 0, blocked: [], support: 0.75, level: 4 }
  expect(settle([800, 6000, 500], 1000, 200, [], room)).toEqual({ pos: [1000, 0, 0], fault: 'outside' })
  expect(at([0, 0, 0], [1, 1, 1]).b).toEqual([1, 1, 1])
})

it('goes through all six ways round, and only those that fit', () => {
  const item: Item = { id: 'a', name: '', size: [600, 400, 300], weight: 1, qty: 1, turn: 'any', topLoad: null, floorOnly: false, stop: 0, kind: 'carton' }
  let g: Group = { item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [5, 2, 3] }
  const first = g, seen = new Set<string>()
  for (let k = 0; k < 6; k++) { g = turned(g, item, 0); seen.add([...g.unit, ...g.n].join()) }
  expect(seen.size).toBe(turns(first, item, 0).length)
  expect(g).toEqual(first)
  expect(turned(first, item, 0, () => false)).toBe(first)
})

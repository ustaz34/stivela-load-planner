import { effect } from '@preact/signals'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Group, VehiclePlan } from '../src/model'

// Figures that come back when the test says so.
let open: (() => void)[] = []
vi.mock('../src/engine/tools', () => ({ tool: (_: string, __: unknown, v: object) => new Promise(ok => open.push(() => ok({ ...v, stats: { fill: 0.5, issues: [] } }))) }))
vi.mock('../src/engine/client', () => ({ Engine: class { plan() {} stop() {} drop() {} } }))
vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }))

let docs: typeof import('../src/state/doc'), plans: typeof import('../src/state/plan'), edits: typeof import('../src/state/edit'), ui: typeof import('../src/state/ui'), stages: typeof import('../src/state/stage')
const answered = async () => { const now = open; open = []; now.forEach(f => f()); for (let i = 0; i < 6; i++) await Promise.resolve() }
const block = (item: number, x: number): Group => ({ item, pos: [x, 0, 0], unit: docs.doc.value.items[item].size, n: [2, 2, 3] })

beforeAll(async () => {
  ;[docs, plans, edits, ui, stages] = await Promise.all([import('../src/state/doc'), import('../src/state/plan'), import('../src/state/edit'), import('../src/state/ui'), import('../src/state/stage')])
  // The stage shows the newest plan, as the viewport sees to it.
  effect(() => {
    const p = plans.planned.value, v = plans.vehicle.value
    stages.shown.value = p && v ? { load: p.load, plan: v, type: p.load.fleet[v.fleet].vehicle, index: 0 } : null
  })
  edits.startEditor()
})
beforeEach(async () => {
  edits.stopEditing()
  docs.doc.value = (await import('../src/data/demo')).demo()
  const vehicle = { fleet: 0, groups: [block(0, 0), block(1, 1200), block(2, 2400)], stats: { fill: 0.5, issues: [] } } as unknown as VehiclePlan
  plans.planned.value = { load: docs.load.value, plan: { vehicles: [vehicle], left: [] } }
  open = []
})

it('keeps the block in hand that was picked while the figures were on their way', async () => {
  edits.startEditing()
  ui.chosenGroup.value = 1
  await answered()
  expect([ui.chosenGroup.value, edits.held.value?.group.item]).toEqual([1, 1])
})

it('goes with the block that was moved, and lets go of it for the next one', async () => {
  edits.startEditing()
  await answered()
  ui.chosenGroup.value = 0
  edits.pushTo(1, 1)
  await answered()
  expect(edits.held.value!.group.pos[1]).toBeGreaterThan(0)
  ui.chosenGroup.value = 2
  // Something else changes in the shipment; the engine is asked for the figures again.
  docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, weight: i.weight + 1 })) }))
  await answered()
  expect(ui.chosenGroup.value).toBe(2)
  edits.takeOut()
  await answered()
  expect([ui.chosenGroup.value, stages.shown.value!.plan.groups.length, edits.outside.value.some(o => o.item === 2)]).toEqual([null, 2, true])
})

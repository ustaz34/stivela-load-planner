import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { Plan } from '../src/model'
import type { GoodsLoad } from '../src/state/doc'

// An engine that answers when the test says so.
const asked: GoodsLoad[] = [], limits: { most?: number }[] = [], said: string[] = []
let answer: (p: Plan) => void = () => {}
vi.mock('../src/engine/client', () => ({
  Engine: class {
    constructor(o: { onPlan: (p: Plan) => void }) { answer = o.onPlan }
    plan(l: GoodsLoad, o: { most?: number }) { asked.push(l); limits.push(o); said.push('plan') }
    stop() { said.push('stop') }
    drop() { said.push('drop') }
  },
}))
// Works out the figures of a vehicle: here, it only marks it.
vi.mock('../src/engine/tools', () => ({ tool: async (_: string, __: unknown, v: object) => ({ ...v, stats: { fill: 0.5 } }) }))
vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)

let docs: typeof import('../src/state/doc'), plans: typeof import('../src/state/plan')
beforeAll(async () => {
  vi.useFakeTimers()
  ;[docs, plans] = await Promise.all([import('../src/state/doc'), import('../src/state/plan')])
  const demo = await import('../src/data/demo')
  docs.doc.value = demo.demo()
  plans.startPlanning()
  vi.runAllTimers()
})
afterAll(() => { vi.useRealTimers() })

/** A plan that names every goods row of the load it was made for. */
const planOf = (l: GoodsLoad): Plan => ({ vehicles: [], left: l.items.map((_, item) => ({ item, qty: 1, reason: 'noSpace' })) }) as unknown as Plan
const sound = () => { const p = plans.planned.value; return !p || (p.plan.left.length === p.load.items.length && p.plan.left.every(x => !!p.load.items[x.item])) }

it('never shows a plan with the goods of another load', () => {
  answer(planOf(asked[0]))
  expect([asked.length, asked[0].items.length, sound()]).toEqual([1, 6, true])
  // Fewer goods, and a new name before the engine has them: as when saving right after a change.
  docs.edit(d => ({ ...d, items: d.items.slice(0, 2) }))
  docs.edit(d => ({ ...d, name: 'Köln', items: d.items.map(i => ({ ...i, name: i.name + ' 2' })) }))
  expect(sound()).toBe(true)
  expect(plans.planned.value!.load.items).toHaveLength(6)
  // A late answer for the goods before still belongs to them.
  answer(planOf(asked[0]))
  expect(sound()).toBe(true)
  vi.advanceTimersByTime(300)
  expect(asked.at(-1)!.items.map(i => i.name)).toEqual(docs.doc.value.items.map(i => i.name))
  // The engine has them but has not answered yet.
  docs.edit(d => ({ ...d, items: d.items.map(i => ({ ...i, color: 5 })) }))
  expect([sound(), plans.planned.value!.load.items.length]).toEqual([true, 6])
  answer(planOf(asked.at(-1)!))
  expect([sound(), plans.planned.value!.load.items.map(i => i.color)]).toEqual([true, [5, 5]])
})

it('stays empty when an answer for the last goods comes late', () => {
  const before = docs.doc.value
  docs.edit(d => ({ ...d, items: [] }))
  vi.advanceTimersByTime(300)
  answer(planOf(asked.at(-1)!))
  expect(plans.planned.value).toBe(null)
  docs.edit(d => ({ ...d, name: 'Boş' }))
  expect(plans.planned.value).toBe(null)
  docs.edit(() => before)
  vi.advanceTimersByTime(300)
  answer(planOf(asked.at(-1)!))
  expect([sound(), plans.planned.value!.load.items.length]).toEqual([true, 2])
})

it('takes new names over without a new search', () => {
  const before = asked.length
  docs.edit(d => ({ ...d, items: d.items.map(i => ({ ...i, name: 'Kutu' })) }))
  vi.advanceTimersByTime(1000)
  expect([asked.length, plans.planned.value!.load.items[0].name, sound()]).toEqual([before, 'Kutu', true])
})

it('searches again when goods become pallets, which may not stand where cartons may', () => {
  const before = asked.length
  const as = (kind: 'carton' | 'pallet') => docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, kind })) }))
  const was = docs.doc.value.items[0].kind
  as(was === 'pallet' ? 'carton' : 'pallet')
  vi.advanceTimersByTime(300)
  expect(asked.length).toBe(before + 1)
  answer(planOf(asked.at(-1)!))
  as(was as 'carton')
  vi.advanceTimersByTime(300)
  answer(planOf(asked.at(-1)!))
})

it('gives goods that were changed a moment ago their first plan, even if stopped at once', () => {
  docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, qty: i.qty + 7 })) }))
  expect(plans.busy.value).toBe(true)
  plans.stopSearch()
  vi.advanceTimersByTime(300)
  expect(limits.at(-1)).toEqual({ most: 0 })
  answer(planOf(asked.at(-1)!))
  expect([plans.busy.value, plans.planned.value!.load.items[0].qty]).toEqual([false, docs.doc.value.items[0].qty])
  // The wish does not live on.
  docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, qty: i.qty + 1 })) }))
  vi.advanceTimersByTime(300)
  expect(limits.at(-1)).toEqual({})
  answer(planOf(asked.at(-1)!))
})

it('waits for the plan on screen to rest', async () => {
  let ran = 0
  plans.atRest(() => { ran++ })
  expect(ran).toBe(1)
  docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, qty: i.qty + 1 })) }))
  plans.atRest(() => { ran++ })
  vi.advanceTimersByTime(300)
  await Promise.resolve()
  expect(ran).toBe(1)
  answer(planOf(asked.at(-1)!))
  await Promise.resolve()
  expect(ran).toBe(2)
})

it('shows a plan of its own without a search', async () => {
  const before = asked.length
  docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, qty: i.qty + 4 })) }))
  const g = { item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [1, 1, 4] }
  plans.adopt({ vehicles: [{ fleet: 0, groups: [g] }], left: [] } as unknown as Plan)
  vi.advanceTimersByTime(300)
  for (let i = 0; i < 6; i++) await Promise.resolve()
  expect([asked.length, said.at(-1), plans.busy.value]).toEqual([before, 'drop', false])
  expect(plans.planned.value!.plan.vehicles).toEqual([{ fleet: 0, groups: [g], stats: { fill: 0.5 } }])
  // The next change is planned as ever.
  docs.edit(d => ({ ...d, items: d.items.map((i, k) => (k ? i : { ...i, qty: i.qty + 1 })) }))
  vi.advanceTimersByTime(300)
  expect(asked.length).toBe(before + 1)
})

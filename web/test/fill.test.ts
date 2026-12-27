import { beforeAll, expect, it, vi } from 'vitest'
import type { VehiclePlan } from '../src/model'
import type { Extra } from '../src/state/fill'
import type { GoodsLoad } from '../src/state/doc'

// Workers that answer one after the other, when the test says so.
let jobs: { args: unknown[] }[] = [], tell: { each: (i: number, e: Extra) => void } | null = null
vi.mock('../src/engine/client', () => ({ Engine: class { plan() {} stop() {} drop() {} } }))
vi.mock('../src/engine/crew', () => ({ crew: (list: typeof jobs, to: NonNullable<typeof tell>) => { jobs = list; tell = to; return () => {} } }))
vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
vi.stubGlobal('window', globalThis)

let fill: typeof import('../src/state/fill'), plans: typeof import('../src/state/plan')
beforeAll(async () => { [fill, plans] = await Promise.all([import('../src/state/fill'), import('../src/state/plan')]) })

const item = (id: string, mm: number) => ({ id, name: id, size: [mm, mm, mm], weight: 1, qty: 10, turn: 'any', topLoad: null, floorOnly: false, stop: 0, kind: 'carton', color: 0 })
const kinds = Array.from({ length: 14 }, (_, i) => item(`k${i}`, 100 + 10 * i))
const extra = (i: number, qty: number): Extra => ({ item: jobs[i].args[2] as number, qty, groups: [] })

it('offers what still fits in one piece, the most volume first', async () => {
  vi.useFakeTimers()
  const plan = { fleet: 0, groups: [], stats: { fill: 0.5 } } as unknown as VehiclePlan
  fill.startFilling()
  plans.planned.value = { load: { items: kinds } as unknown as GoodsLoad, plan: { vehicles: [plan], left: [] } }
  await vi.advanceTimersByTimeAsync(600)
  expect([jobs.length, fill.room.value!.skipped]).toEqual([12, 2])

  // Nothing is offered while a later answer could still push a row away.
  jobs.forEach((_, i) => { if (i < 11) tell!.each(i, extra(i, i === 3 ? 0 : 1 + i)) })
  expect([fill.room.value!.open, fill.room.value!.list.length]).toEqual([1, 0])
  tell!.each(11, extra(11, 100))
  const first = fill.room.value!.list, volume = (e: Extra) => e.qty * kinds[e.item].size[0] ** 3
  expect([first.length, first[0].qty]).toEqual([11, 100])
  expect(first.map(volume)).toEqual(first.map(volume).sort((a, b) => b - a))

  // Looking at the rest keeps what is known until all is known.
  fill.lookAtAll()
  expect([jobs.length, fill.room.value!.list, fill.room.value!.skipped]).toEqual([14, first, 0])
  jobs.forEach((_, i) => { if (i < 13) tell!.each(i, extra(i, 2)) })
  expect(fill.room.value!.list).toBe(first)
  tell!.each(13, extra(13, 2))
  expect(fill.room.value!.list).toHaveLength(14)
  vi.useRealTimers()
})

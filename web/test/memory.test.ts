import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan } from '../src/model'

const plan = (n: number): Plan => ({ vehicles: [{ fleet: n, groups: [], stats: {} as never }], left: [] })
const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
})
const fresh = () => import('../src/state/memory')

describe('plans from before', () => {
  it('come back for the same shipment, also after a reload', async () => {
    const a = await fresh()
    a.remember('one', plan(1), true)
    a.remember('two', plan(2), true)
    expect(a.recall('one')).toEqual({ plan: plan(1), done: true })
    expect(a.recall('three')).toBeNull()
    vi.runAllTimers()
    vi.resetModules()
    const b = await fresh()
    expect(b.recall('two')).toEqual({ plan: plan(2), done: true })
  })
  it('are not stored while the search is still going on', async () => {
    const a = await fresh()
    a.remember('one', plan(1))
    expect(a.recall('one')!.done).toBe(false)
    a.remember('two', plan(2), true)
    vi.runAllTimers()
    vi.resetModules()
    const b = await fresh()
    expect(b.recall('one')).toBeNull()
    expect(b.recall('two')).not.toBeNull()
  })
  it('make room for newer ones', async () => {
    const a = await fresh()
    for (let i = 0; i < 100; i++) a.remember(`s${i}`, plan(i), true)
    expect(a.recall('s0')).toBeNull()
    expect(a.recall('s99')!.plan).toEqual(plan(99))
    vi.runAllTimers()
    expect(JSON.parse(store.get('loadplan.plans')!)).toHaveLength(12)
  })
  it('survive a full or forbidden storage', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('full') }, removeItem: () => {} })
    const a = await fresh()
    a.remember('one', plan(1), true)
    expect(() => vi.runAllTimers()).not.toThrow()
    expect(a.recall('one')!.plan).toEqual(plan(1))
  })
  it('do not mix up shipments that differ in one digit', async () => {
    const a = await fresh()
    const all = new Set<string>()
    for (let i = 0; i < 20000; i++) all.add(a.hash(`[[600,400,${i}],12]`))
    expect(all.size).toBe(20000)
  })
})

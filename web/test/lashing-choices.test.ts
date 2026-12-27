import { describe, expect, it, vi } from 'vitest'
import type { Securing } from '../src/ui/lashing/answer'
import samples from './lashing.json'

vi.stubGlobal('navigator', { languages: ['tr-TR'] })
vi.stubGlobal('window', globalThis)
const { LIMITS, read, strange } = await import('../src/ui/lashing/choices')
const { bodies, choose, classOf, measure, ownMu, surfaces, usualRules } = await import('../src/ui/lashing/options')
const { heldWith, holds, push } = await import('../src/ui/lashing/answer')
const { optionsOf } = await import('../src/report/securing')
const { fromLibrary, LIBRARY } = await import('../src/data/vehicles')
const docs = await import('../src/state/doc')

const of = (name: string) => samples.find(s => s.name === name)!.answer as unknown as Securing

describe('choices of a shipment', () => {
  it('knows every option of the engine, and no other', () => {
    const known = Object.keys(samples[0].options)
    const all = { ...samples[0].options, rules: 'en', legs: 'road', walls: 'xl', pair: 'own', loops: 1 } as unknown as Record<string, never>
    expect(strange(all)).toEqual([])
    expect(Object.keys(read(all)).sort()).toEqual(known.sort())
  })
  it('reads the legs of the trip in their order', () => {
    expect(read({ legs: 'seaB, road' })).toEqual({ legs: ['road', 'seaB'] })
    expect(read({ legs: 'road,air' })).toEqual({})
  })
  it('leaves out and names what is unknown or senseless', () => {
    const kept = { stf: -5, lc: 'much', walls: '<b>', mu: 7, loops: 9, legs: 'air', clean: 1, bar: Infinity, belt: 'LC 2500', constructor: 'x', toString: 1 } as never
    expect(read(kept)).toEqual({})
    expect(strange(kept).sort()).toEqual(['bar', 'belt', 'clean', 'constructor', 'legs', 'loops', 'lc', 'mu', 'stf', 'toString', 'walls'].sort())
    expect(strange({ walls: '' })).toEqual([])
  })
  it('gives report and braking test the same options as the panel, or none', () => {
    const kept = { stf: 500, lc: 2500, legs: 'road,seaA', mats: 'floor', clean: true }
    expect(optionsOf(kept)).toEqual(read(kept))
    expect(optionsOf({ ...kept, chains: 4 })).toBeNull()
    expect(optionsOf({ ...kept, stf: 1e6 })).toBeNull()
    expect(optionsOf({})).toEqual({})
  })
  it('writes a choice into the shipment and takes it out again, one step to undo', () => {
    choose({ stf: 500, lc: 2500, legs: ['road', 'rail'] })
    expect(docs.doc.value.securing).toEqual({ stf: 500, lc: 2500, legs: 'road,rail' })
    choose({ stf: null, lc: null })
    expect(docs.doc.value.securing).toEqual({ legs: 'road,rail' })
    docs.undo()
    expect(docs.doc.value.securing).toEqual({ stf: 500, lc: 2500, legs: 'road,rail' })
    choose({ stf: null, lc: null, legs: null })
    expect(docs.doc.value.securing).toEqual({})
  })
  it('keeps every measure the engine can propose within its own limits', () => {
    for (const s of samples) for (const a of (s.answer as unknown as Securing).advice) {
      const change = measure(a.id, a.value, {})
      expect(strange(change as never), a.id).toEqual([])
      expect(Object.keys(change).length).toBeGreaterThan(0)
    }
    expect(measure('ratchet', 500, { lc: 4000 })).toEqual({ stf: 500, lc: 4000 })
    expect(LIMITS.stf[1]).toBeGreaterThan(500)
  })
})

describe('what there is to choose from', () => {
  it('starts a measured friction factor from the bare surface, not from the mat', () => {
    expect(ownMu([0.45, 0.3], 'none')).toBe(0.3)
    expect(ownMu([0.45])).toBe(0.45)
    expect(ownMu([0.6, 0.6], 'floor')).toBe(0.3)
    expect(ownMu([0.2], 'all')).toBe(0.2)
  })
  const tables = { walls: [] as never[], pairs: [{ id: 'a', mu: 0.45, en: true, sliding: 0.25 }, { id: 'b', mu: 0.5, en: false, sliding: null }, { id: 'c', mu: null, en: false, sliding: 0.2 }, { id: 'rubber_mat__any', mu: 0.6, en: true, sliding: 0.6 }] }
  it('offers a rule set only the friction factors it has', () => {
    expect(surfaces(tables, 'en')).toEqual([{ id: 'a', mu: 0.45 }])
    expect(surfaces(tables, 'ctu')).toEqual([{ id: 'a', mu: 0.45 }, { id: 'b', mu: 0.5 }])
    expect(surfaces(tables, 'vdi')).toEqual([{ id: 'a', mu: 0.25 }, { id: 'c', mu: 0.2 }])
  })
  it('names the class and the rules the engine takes from the vehicle', () => {
    const walls = [{ id: 'xl', front: 0.5, side: 0.4, rear: 0.3 }, { id: 'tiltL', front: 0.4, side: 0, rear: 0.25 }, { id: 'container', front: 0.4, side: 0.6, rear: 0.4 }, { id: 'none', front: 0, side: 0, rear: 0 }] as never[]
    const v = (id: string) => fromLibrary(LIBRARY.find(e => e.vehicle.id === id)!, 'tr')
    expect(classOf(v('semi-tente-136'), { pairs: [], walls })).toBe('tiltL')
    expect(classOf(v('cnt-40hc'), { pairs: [], walls })).toBe('container')
    expect(classOf(v('van-ducato-l3h2'), { pairs: [], walls })).toBe('none')
    expect(classOf({ ...v('semi-tente-136'), body: { front: 0.45, side: 0, rear: 0.2, mu: 0.3 } }, { pairs: [], walls })).toBe('own')
    expect([v('semi-tente-136'), v('cnt-40hc'), v('van-ducato-l3h2')].map(usualRules)).toEqual(['en', 'ctu', 'vdi'])
    for (const kind of ['semi', 'rigid', 'container', 'van'] as const) expect(bodies(kind)).toContain('own')
  })
})

describe('whether straps hold', () => {
  it('agrees with the engine on the recorded loads', () => {
    for (const s of samples) for (const t of (s.answer as unknown as Securing).states) expect(holds(t), s.name).toBe(s.name !== 'cartons')
  })
  it('counts straps and walls together, and less than the planned straps in proportion', () => {
    const t = of('trailer').states[0]
    expect(heldWith(t, t.count)).toBe(1)
    expect(heldWith(t, 0)).toBe(0)
    const some = [2, 4, 6, 8].map(n => heldWith(t, n))
    for (const [i, v] of some.entries()) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); if (i) expect(v).toBeGreaterThanOrEqual(some[i - 1]) }
  })
  it('lets nothing arrive at the wall that straps have held back', () => {
    for (const s of samples) for (const t of (s.answer as unknown as Securing).states) for (const c of t.checks) {
      expect(push(c, t.sections, 0)).toBeCloseTo(c.need, 3)
      expect(push(c, t.sections)).toBeLessThanOrEqual(c.need + 1e-9)
    }
  })
})

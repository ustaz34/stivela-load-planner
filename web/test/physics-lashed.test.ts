import { describe, expect, it, vi } from 'vitest'
import type { Group, Vehicle } from '../src/model'
import type { Securing } from '../src/state/doc'

vi.mock('../src/engine/client', () => ({ Engine: class { plan() {} stop() {} } }))
vi.mock('../src/engine/tools', () => ({ tool: () => Promise.reject(new Error('no engine')) }))
vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 8 })
vi.stubGlobal('window', globalThis)
const { choices, enough, open, read, remedies, seams, seatsOf, sets, under, usable, usualGround } = await import('../src/physics/lashed')

const type: Vehicle = { id: 'v', name: 'V', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], door: null, payload: 24750, tare: 6500, blocked: [], axles: { type: 'none' }, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 } }
interface Part { places: number[]; bear?: number | null; profile?: number; gap?: number }
/** An answer of the engine, as far as the test reads it. */
const answer = (parts: Part[], more: Record<string, unknown> = {}, state: Record<string, unknown> = {}) => ({
  rules: 'en', legs: ['road'], pairs: 16, walls: { id: 'tiltL16', front: 0.4, side: 0, rear: 0.25 }, testLoad: 20000, ft: 250, half: 800, ...more,
  states: [{
    after: 0, count: parts.reduce((a, p) => a + p.places.length, 0), by: 'side', bearable: parts.every(p => (p.bear ?? 99) >= p.places.length), tension: 200,
    straps: parts.flatMap((p, section) => p.places.map(x => ({ x, section, alpha: 80, path: [[0, 0], [0, 2700], [2480, 2700], [2480, 0]] }))),
    sections: parts.map(p => ({ count: p.places.length, mu: 0.3, profile: p.profile ?? 0, bear: p.bear ?? null, side: { why: p.gap ? 'gap' : 'weak', gap: p.gap ?? 80 } })),
    front: { why: 'holds', gap: 0 }, rear: { why: 'gap', gap: 900 }, checks: [], loops: [], notes: [], ...state,
  }],
})
const every = (from: number, step: number, n: number) => Array.from({ length: n }, (_, i) => from + i * step)
const got = (v: unknown) => read(v)!

describe('what the test reads in the securing calculation', () => {
  it('is the number of straps, their places by part of the load, the profiles below them, walls and voids', () => {
    const l = got(answer([{ places: [300, 900], profile: 600 }, { places: [2000], gap: 400 }]))
    expect(l).toMatchObject({ count: 3, holds: true, pairs: 16, bear: null, tension: 250, mu: 0.3, xl: true, walls: { front: 0.4, side: 0, rear: 0.25, load: 20000 }, gaps: { front: 0, side: 0.4, rear: 0.9 } })
    expect(l.seats).toEqual([{ x: 0.3, part: 0, profile: 0.6 }, { x: 0.9, part: 0, profile: 0.6 }, { x: 2, part: 1, profile: 0 }])
    expect(read({ states: [] })).toBeNull()
    expect(got(answer([{ places: [300] }], { walls: { id: 'xl', front: 0.5, side: 0.4, rear: 0.3 } })).xl).toBe(false)
    expect(got(answer([{ places: [300] }], { walls: { id: 'none', front: 0, side: 0, rear: 0 } })).walls).toBeNull()
  })

  it('is enough when the straps hold and find lashing points', () => {
    const at = (v: unknown) => { const l = got(v); return [enough(l), usable(l)] }
    expect(at(answer([{ places: every(100, 100, 12) }]))).toEqual([true, 12])
    expect(at(answer([{ places: every(100, 100, 30) }]))).toEqual([false, 16])
    // Goods that bear three and four of the ten straps they need.
    expect(at(answer([{ places: every(100, 100, 5), bear: 3 }, { places: every(1000, 100, 5), bear: 4 }]))).toEqual([false, 7])
    expect(at(answer([{ places: [100, 200] }], {}, { notes: [{ code: 'flat', value: 0 }] }))).toEqual([false, 2])
    expect(at(answer([{ places: [] }]))).toEqual([true, 0])
    // The vehicle has points for all twelve, but only seven pairs lie beside the goods.
    const short = { notes: [{ code: 'beside', value: 7, need: 12 }] }
    expect(at(answer([{ places: every(100, 100, 12) }], {}, short))).toEqual([false, 7])
    expect(got(answer([{ places: every(100, 100, 12) }], {}, short)).beside).toEqual({ need: 12, have: 7, frame: false })
    // Two too few beside one part of the load.
    expect(at(answer([{ places: every(100, 100, 6) }, { places: every(3000, 500, 8) }], { frame: true }, { notes: [{ code: 'beside', value: 4, need: 6 }] }))).toEqual([false, 12])
  })
})

describe('places for fewer straps than the calculation asks for', () => {
  const block = (x: number, unit: number, n: number, y = 0): Group => ({ item: 0, pos: [x, y, 0], unit: [unit, 800, 1000], n: [n, 1, 1] })

  it('know the rows of the load', () => {
    expect(seams([block(0, 800, 3), block(0, 1200, 2, 800)])).toEqual([0, 2.4])
    expect(seams([block(0, 1200, 2), block(0, 1200, 2, 800)])).toEqual([0, 1.2, 2.4])
  })

  it('leave no row without a strap as long as there are enough', () => {
    // Three over each of four rows of 1.2 m.
    const l = got(answer([{ places: every(200, 400, 12) }])), at = (n: number) => seatsOf(l, n, [block(0, 1200, 4)])?.map(s => +s.x.toFixed(2))
    expect(at(12)).toHaveLength(12)
    expect(at(4)).toEqual([0.6, 1.8, 3, 4.2])
    // The second strap over the first row: both in the middle of their share.
    expect(at(5)).toEqual([0.2, 0.8, 1.8, 3, 4.2])
    expect(at(2)).toEqual([0.6, 4.2])
    expect(at(1)).toEqual([3])
    expect(at(0)).toEqual([])
    expect(seatsOf(l, 13, [block(0, 1200, 4)])).toBeNull()
  })

  it('leave every part of the load its share', () => {
    const l = got(answer([{ places: every(100, 200, 8), profile: 300 }, { places: every(5100, 200, 4) }])), seats = seatsOf(l, 6, [block(0, 200, 8), block(5000, 200, 4)])!
    expect([seats.filter(s => s.part === 0).length, seats.filter(s => s.part === 1).length]).toEqual([4, 2])
    expect(seats.map(s => s.profile)).toEqual([0.3, 0.3, 0.3, 0.3, 0, 0])
  })
})

describe('choices of the lashing tab in the test', () => {
  it('decide on the floor, dirt before everything else', () => {
    const at = (c: Securing, look: Vehicle['look'] = 'tilt') => usualGround({ ...type, look }, c)
    expect([at({}), at({}, 'reefer'), at({ floor: 'plywood' }, 'reefer'), at({ floor: 'steel' }), at({ mats: 'floor' }), at({ clean: false }), at({ clean: false, mats: 'floor' })]).toEqual(['plywood', 'grooved', 'plywood', 'steel', 'mat', 'dirty', 'dirty'])
    expect(at(choices({}, { ground: 'oily', tension: null }))).toBe('oily')
  })

  it('come back with floor and tension tried in the test', () => {
    const c: Securing = { floor: 'steel', pair: 'own', mu: 0.35, walls: 'xl' }
    expect(choices(c, { ground: null, tension: null })).toEqual(c)
    expect(choices(c, { ground: 'mat', tension: 1000 })).toEqual({ floor: 'steel', walls: 'xl', clean: true, mats: 'floor', stf: 1000, lc: 2000 })
  })

  it('fill voids, lay mats between the tiers and take a friction factor of one’s own', () => {
    const l = got(answer([{ places: [300, 900], profile: 600 }]))
    expect(under(type, [], { mats: 'all', fillSide: true, fillRear: true }, l, 2)).toMatchObject({ ground: 'mat', mu: null, layers: true, fill: ['left', 'right', 'rear'], straps: 2, tension: 250, places: [0.3, 0.9], profiles: [0.6, 0.6] })
    expect(under(type, [], { pair: 'own', mu: 0.3 }, l, 2)).toMatchObject({ mu: 0.3, layers: false, fill: [] })
    expect(under(type, [], {}, null, 3)).toMatchObject({ straps: 3, tension: 250, places: undefined, walls: undefined })
  })
})

describe('what holds instead of straps alone', () => {
  const many = answer([{ places: every(100, 100, 30), gap: 400 }])

  it('is looked for among the measures that change something for this vehicle', () => {
    expect(open(type, {}, got(many))).toEqual(['fillRear', 'fillSide', 'mats', 'matsAll', 'ratchet', 'xl'])
    expect(open(type, { clean: false, mats: 'floor', fillRear: true, fillSide: true, stf: 500 }, { ...got(many), tension: 500 })).toEqual(['sweep', 'matsAll', 'xl'])
    // A void of more than a pallet cannot be filled, and a container has no body of code XL.
    expect(open({ ...type, kind: 'container' }, {}, { ...got(many), gaps: { front: 0, side: 0, rear: 2 } })).toEqual(['mats', 'matsAll', 'ratchet'])
    expect(sets(['mats', 'matsAll', 'xl'], 2)).toEqual([['mats', 'xl'], ['matsAll', 'xl']])
  })

  /** An engine for which a load holds with `n(choices)` straps. */
  const engine = (n: (c: Securing) => number) => { const asked: Securing[] = []; return { asked, ask: (c: Securing) => { asked.push(c); return Promise.resolve(answer([{ places: every(100, 50, n(c)) }], { ft: c.stf ?? 250 })) } } }

  it('is the smallest set with which the straps find lashing points', async () => {
    const e = engine(c => (c.mats === 'floor' ? 11 : c.stf === 500 ? 13 : 30)), found = await remedies(type, { lc: 5000 }, got(many), e.ask)
    expect(found.map(r => [r.means, r.lashed.count])).toEqual([[['mats'], 11], [['ratchet'], 13]])
    // A strap that bears more than the usual one keeps its strength.
    expect(found[1].choices).toEqual({ stf: 500, lc: 5000 })
    expect(e.asked.every(c => !('walls' in c) || !('mats' in c))).toBe(true)
  })

  it('is not one whose straps lack points beside the goods', async () => {
    const ask = async (c: Securing) => answer([{ places: every(100, 50, c.mats ? 9 : c.stf === 500 ? 6 : 12) }], { ft: c.stf ?? 250 }, { notes: c.stf === 500 ? [] : [{ code: 'beside', value: 7, need: c.mats ? 9 : 12 }] })
    const l = read(await ask({}))!
    expect(enough(l)).toBe(false)
    expect((await remedies(type, {}, l, ask)).map(r => [r.means, r.lashed.count])).toEqual([[['ratchet'], 6]])
  })

  it('may take two or three measures together', async () => {
    const e = engine(c => (c.walls === 'xl' && c.fillRear ? 4 : 30))
    expect((await remedies(type, {}, got(many), e.ask)).map(r => r.means)).toEqual([['fillRear', 'xl']])
    expect(await remedies(type, {}, got(many), engine(() => 30).ask)).toEqual([])
  })

  it('names mats in every tier only where they save straps', async () => {
    const at = async (all: number) => (await remedies(type, {}, got(many), engine(c => (c.mats === 'floor' ? 12 : c.mats === 'all' ? all : 30)).ask)).map(r => r.means[0])
    expect([await at(12), await at(9)]).toEqual([['mats'], ['mats', 'matsAll']])
  })
})

import { describe, expect, it } from 'vitest'
import { at, boxOf, carve, clash, cut, fault, letDown, lift, nook, push, rest, settle, slide, support, turned, turns, type Room } from '../src/edit/blocks'
import type { Group, Item, Vec3 } from '../src/model'
import { count, extent } from '../src/model'

const room: Room = { size: [6000, 2400, 2500], gap: 0, blocked: [], support: 0.75, level: 4 }
const block = (pos: Vec3, unit: Vec3 = [600, 400, 400], n: Vec3 = [2, 3, 4]): Group => ({ item: 0, pos, unit, n })
const item = (turn: Item['turn']): Item => ({ id: 'a', name: '', size: [600, 400, 300], weight: 10, qty: 100, turn, topLoad: null, floorOnly: false, stop: 0, kind: 'carton' })
// Small repeatable random numbers.
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }

describe('coming to rest', () => {
  it('stands on the floor or on the highest thing below', () => {
    const o = [at([0, 0, 0], [1000, 1000, 500]), at([0, 0, 500], [500, 500, 300])]
    expect(rest([400, 400, 100], 2000, 0, o)).toBe(0)
    expect(rest([400, 400, 100], 600, 600, o)).toBe(500)
    expect(rest([400, 400, 100], 400, 400, o)).toBe(800)
  })
  it('counts how much of the base is carried', () => {
    const b = at([500, 0, 500], [1000, 1000, 100])
    expect(support(b, [at([0, 0, 0], [1000, 1000, 500])], 4)).toBeCloseTo(0.5)
    expect(support(b, [at([0, 0, 0], [1000, 1000, 500]), at([1000, 0, 0], [1000, 1000, 497])], 4)).toBeCloseTo(1)
  })
})

describe('finding a place', () => {
  const e: Vec3 = [1200, 800, 1000]
  it('goes to the corner when it is near', () => {
    expect(settle(e, 70, 90, [], room)).toEqual({ pos: [0, 0, 0], fault: null })
    expect(settle(e, 4700, 1500, [], room)).toEqual({ pos: [4800, 1600, 0], fault: null })
  })
  it('stays where the hand is when nothing is near', () => {
    expect(settle(e, 2000, 700, [], room)).toEqual({ pos: [2000, 700, 0], fault: null })
  })
  it('lines up with a neighbour instead of hanging over it', () => {
    const o = [at([0, 0, 0], [1200, 1200, 1500])]
    expect(settle(e, 1130, 40, o, room)).toEqual({ pos: [1200, 0, 0], fault: null })
  })
  it('lands on top of a stack', () => {
    const o = [at([0, 0, 0], [1200, 800, 1200])]
    expect(settle(e, 60, 50, o, room)).toEqual({ pos: [0, 0, 1200], fault: null })
  })
  it('says so when the stack would be too high', () => {
    const o = [at([0, 0, 0], [1200, 2400, 1800])]
    expect(settle(e, 30, 30, o, room).fault).toBe('outside')
  })
  it('never ends inside other goods', () => {
    const roll = dice(7)
    for (let k = 0; k < 300; k++) {
      const others = [] as ReturnType<typeof at>[]
      for (let i = 0; i < 12; i++) {
        const s: Vec3 = [300 + Math.floor(roll() * 900), 300 + Math.floor(roll() * 700), 200 + Math.floor(roll() * 500)]
        const p = settle(s, roll() * 6000, roll() * 2400, others, room)
        const b = at(p.pos, s)
        expect(others.some(o => clash(o, b))).toBe(false)
        if (!p.fault) others.push(b)
      }
    }
  })
  it('keeps clear of blocked room', () => {
    const r = { ...room, blocked: [at([2000, 0, 0], [500, 400, 300])] }
    expect(settle([600, 600, 600], 1500, 20, [], r)).toEqual({ pos: [1400, 0, 0], fault: null })
    // Right above a wheel arch there is no place, and the block says so.
    expect(settle([600, 600, 600], 1900, 0, [], r).fault).toBe('floating')
  })
})

describe('without pointing', () => {
  it('finds the first free place from the front wall', () => {
    const o = [at([0, 0, 0], [1200, 1700, 2400])]
    expect(nook([600, 600, 600], o, room)).toEqual([0, 1700, 0])
    expect(nook([600, 800, 600], o, room)).toEqual([1200, 0, 0])
    expect(nook([600, 800, 2600], o, room)).toBeNull()
  })
  it('only offers places without a fault', () => {
    const roll = dice(11)
    for (let k = 0; k < 40; k++) {
      const others = [] as ReturnType<typeof at>[]
      for (let i = 0; i < 25; i++) {
        const e: Vec3 = [300 + Math.floor(roll() * 900), 300 + Math.floor(roll() * 700), 200 + Math.floor(roll() * 500)]
        const p = nook(e, others, room)
        if (p) { expect(fault(at(p, e), others, room)).toBeNull(); others.push(at(p, e)) }
      }
    }
  })
  it('slides until something is in the way', () => {
    const b = at([2000, 800, 0], [600, 600, 600])
    const o = [at([0, 700, 0], [900, 200, 500]), at([4000, 0, 700], [500, 2400, 500])]
    expect(push(b, 0, -1, o, room)).toBe(900)
    expect(push(b, 0, 1, o, room)).toBe(5400)
    expect(push(b, 1, -1, o, room)).toBe(0)
    expect(push(b, 1, 1, o, room)).toBe(1800)
  })
})

describe('turning', () => {
  it('offers only what the goods allow', () => {
    const g = block([0, 0, 0], [600, 400, 300], [2, 3, 4])
    expect(turns(g, item('fixed'), 0)).toHaveLength(1)
    expect(turns(g, item('upright'), 0)).toHaveLength(2)
    expect(turns(g, item('any'), 0)).toHaveLength(6)
  })
  it('turns the whole block and keeps the gap beside the pieces', () => {
    const g = block([0, 0, 0], [610, 410, 300], [2, 3, 4])
    const t = turned(g, item('upright'), 10)
    expect(t.unit).toEqual([410, 610, 300])
    expect(t.n).toEqual([3, 2, 4])
    expect(turned(turned(g, item('upright'), 10), item('upright'), 10)).toEqual(g)
    const flat = turns(g, item('any'), 10).find(x => x.unit[2] === 600)!
    expect(flat.unit.slice(0, 2).sort()).toEqual([310, 410])
  })
})

describe('taking a part out', () => {
  it('takes the top piece, a stack, a layer or everything', () => {
    const g = block([100, 200, 0])
    expect(cut(g, 'piece', [1, 2, 0]).part).toMatchObject({ pos: [700, 1000, 1200], n: [1, 1, 1] })
    expect(cut(g, 'stack', [1, 2, 3]).part).toMatchObject({ pos: [700, 1000, 0], n: [1, 1, 4] })
    expect(cut(g, 'layer', [0, 0, 0]).part).toMatchObject({ pos: [100, 200, 1200], n: [2, 3, 1] })
    expect(cut(g, 'block', [0, 0, 0])).toEqual({ part: g, rest: [] })
  })
  it('loses nothing and leaves no overlap', () => {
    const roll = dice(3)
    const n = (most: number) => 1 + Math.floor(roll() * most)
    for (let k = 0; k < 400; k++) {
      const g = block([n(500), n(500), n(500)], [n(600), n(600), n(600)], [n(5), n(5), n(5)])
      const m = g.n.map(v => n(v)) as Vec3
      const from = g.n.map((v, i) => Math.floor(roll() * (v - m[i] + 1))) as Vec3
      const { part, rest: left } = carve(g, from, m)
      const all = [part, ...left]
      expect(all.reduce((s, q) => s + count(q), 0)).toBe(count(g))
      const boxes = all.map(boxOf), whole = boxOf(g)
      boxes.forEach((b, i) => {
        expect(b.a.every((v, j) => v >= whole.a[j]) && b.b.every((v, j) => v <= whole.b[j])).toBe(true)
        boxes.slice(i + 1).forEach(o => expect(clash(b, o)).toBe(false))
      })
      expect(extent(part)).toEqual(m.map((v, i) => v * g.unit[i]))
    }
  })
})

describe('moving step by step', () => {
  it('stops at a neighbour instead of climbing onto it', () => {
    const b = at([2000, 800, 0], [600, 600, 600])
    const o = [at([2700, 700, 0], [900, 900, 2000])]
    expect(slide(b, 0, 50, o, room)).toEqual([2050, 800, 0])
    expect(slide(b, 0, 500, o, room)).toEqual([2100, 800, 0])
    expect(slide(b, 0, -1e6, o, room)).toEqual([0, 800, 0])
  })
  it('comes down when it slides off what carried it, and ignores what hangs above', () => {
    const b = at([0, 0, 500], [600, 600, 600])
    const o = [at([0, 0, 0], [600, 600, 500]), at([800, 0, 1200], [600, 600, 500])]
    expect(slide(b, 0, 800, o, room)).toEqual([800, 0, 0])
    expect(letDown(b, [100, 0, 500], o, room)).toEqual([100, 0, 500])
  })
  it('goes up and down between the tops below and above it', () => {
    const o = [at([0, 0, 0], [600, 600, 500]), at([300, 0, 500], [600, 600, 700])]
    const b = at([0, 0, 500], [600, 600, 600])
    expect(lift(b, 1, o, room)).toBe(1200)
    expect(lift(b, -1, o, room)).toBe(0)
    expect(lift(at([0, 0, 0], [600, 600, 2300]), 1, o, room)).toBeNull()
    expect(lift(at([3000, 0, 0], [600, 600, 600]), 1, o, room)).toBeNull()
  })
})

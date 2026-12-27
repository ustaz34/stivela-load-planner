import { describe, expect, it } from 'vitest'
import { moment, script } from '../src/film/script'
import type { Group } from '../src/model'

const block = (x: number, y = 1, z = 1): Group => ({ item: 0, pos: [0, 0, 0], unit: [600, 400, 400], n: [x, y, z] })

describe('loading film', () => {
  it('begins empty, takes the blocks in turn and ends with everything in place', () => {
    const s = script([block(2, 6, 5), block(4), block(1)], 'short')
    expect(moment(s, 0)).toEqual({ block: -1, step: 0 })
    expect(moment(s, s.long)).toEqual({ block: 3, step: Infinity })
    const seen: number[] = []
    let last = -1
    for (let t = 0; t <= s.long; t += 1 / 30) {
      const m = moment(s, t)
      expect(m.step).toBeGreaterThanOrEqual(last)
      last = m.step
      if (seen[seen.length - 1] !== m.block) seen.push(m.block)
      // A block is named while it is on its way and until the next one sets out.
      if (m.block >= 0 && m.block < 3) expect(Math.floor(m.step)).toBe(m.block)
    }
    expect(seen).toEqual([-1, 0, 1, 2, 3])
  })

  it('gives large blocks more time, and every block a moment at rest', () => {
    const s = script([block(5, 6, 5), block(1)], 'full'), [a, b, c] = s.starts
    expect(b - a).toBeGreaterThan(c - b)
    expect(c - b).toBeGreaterThan(1.8)
    expect(moment(s, b - 0.05)).toEqual({ block: 0, step: 0.9999 })
  })

  it('stays short however many blocks there are', () => {
    const many = Array.from({ length: 400 }, () => block(3, 2))
    expect(script(many, 'short').long).toBeCloseTo(22 + 4.8, 6)
    expect(script(many, 'full').long).toBeCloseTo(100 + 4.8, 6)
    const s = script(many, 'short')
    for (let i = 0; i < 400; i++) expect(moment(s, s.starts[i] + 1e-6).block).toBe(i)
  })

  it('has nothing to show but the vehicle when nothing is loaded', () => {
    expect(moment(script([], 'short'), 0)).toEqual({ block: 0, step: Infinity })
  })
})

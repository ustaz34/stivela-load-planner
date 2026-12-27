import { describe, expect, it } from 'vitest'
import { demo, isSample, open, SAMPLES } from '../src/data/demo'
import { newGoods } from '../src/state/doc'
import { place, type Box } from '../src/ui/dialogs/tour-place'

const covered = (lit: Box, [x, y]: [number, number], w: number, h: number) =>
  Math.max(0, Math.min(x + w, lit.x + lit.w) - Math.max(x, lit.x)) * Math.max(0, Math.min(y + h, lit.y + lit.h) - Math.max(y, lit.y))

describe('the card of the tour', () => {
  it('stands to the right of a panel on the left', () => {
    expect(place({ x: 0, y: 56, w: 328, h: 476 }, 348, 163, 1360, 820)).toEqual([342, 96])
  })
  it('stands above the tabs at the foot of a phone, and below a button at its head', () => {
    expect(place({ x: 0, y: 789, w: 390, h: 55 }, 348, 194, 390, 844)).toEqual([21, 581])
    expect(place({ x: 294, y: 4, w: 44, h: 44 }, 348, 194, 390, 844)[1]).toBe(62)
  })
  it('stays in the window and covers nothing wherever there is room for both', () => {
    for (const [W, H] of [[320, 568], [390, 844], [844, 390], [1360, 820]]) for (let x = 0; x < W - 60; x += 47) for (let y = 0; y < H - 60; y += 53) {
      const lit = { x, y, w: 60, h: 60 }, w = Math.min(348, W - 24), h = 170, [a, b] = place(lit, w, h, W, H)
      expect(a).toBeGreaterThanOrEqual(12); expect(b).toBeGreaterThanOrEqual(12)
      expect(a + w).toBeLessThanOrEqual(W - 12); expect(b + h).toBeLessThanOrEqual(H - 12)
      const above = y >= h + 12, below = H - y - 60 >= h + 12, left = x >= w + 12, right = W - x - 60 >= w + 12
      if (above || below || left || right) expect(covered(lit, [a, b], w, h), JSON.stringify({ W, H, lit, a, b })).toBe(0)
    }
  })
})

describe('whether a load is a sample', () => {
  it('holds for every sample, also after somebody has played with its numbers', () => {
    for (const s of SAMPLES) for (const l of ['tr', 'en', 'de'] as const) expect(isSample(open(s, l))).toBe(true)
    const d = demo()
    expect(isSample({ ...d, items: d.items.map(i => ({ ...i, qty: 3 })) })).toBe(true)
  })
  it('does not hold for goods of one’s own, nor for an empty table', () => {
    const d = demo()
    expect(isSample({ ...d, items: [] })).toBe(false)
    expect(isSample({ ...d, items: [...d.items, newGoods(d.items)] })).toBe(false)
    // Written over the rows of the sample.
    expect(isSample({ ...d, items: d.items.map((i, n) => (n ? i : { ...i, name: 'Seramik' })) })).toBe(false)
    expect(isSample({ ...d, items: d.items.map((i, n) => (n ? i : { ...i, size: [500, 400, 350] })) })).toBe(false)
  })
})

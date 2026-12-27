import { describe, expect, it } from 'vitest'
import { shutOut } from '../src/ui/leftout'
import type { GoodsLoad } from '../src/state/doc'

const load = (size: [number, number, number], turn: 'any' | 'upright' | 'fixed', door: [number, number] | null = [2340, 2275]) =>
  ({ items: [{ size, turn }], fleet: [{ vehicle: { inner: [12025, 2348, 2385], door } }] }) as unknown as GoodsLoad

describe('goods that fit no vehicle', () => {
  it('names the door when there is room inside', () => {
    expect(shutOut(load([2000, 1000, 2330], 'upright'), 0)).toEqual([2340, 2275])
  })
  it('says nothing about the door when the piece is larger than the hold', () => {
    expect(shutOut(load([2000, 1000, 2400], 'upright'), 0)).toBeNull()
    expect(shutOut(load([13000, 1000, 1000], 'any'), 0)).toBeNull()
  })
  it('keeps to the ways the goods may be turned', () => {
    expect(shutOut(load([2000, 2360, 1000], 'fixed'), 0)).toBeNull()
    expect(shutOut(load([2000, 1000, 2330], 'fixed', null), 0)).toBeNull()
  })
})

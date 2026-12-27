import { describe, expect, it } from 'vitest'
import { mostCartons } from '../src/site/most-cartons'
import type { MapCell } from '../src/state/advice'

describe('the carton sentence', () => {
  const cell = (l: number, w: number, count: number | null): MapCell => ({ size: [600 + l, 400 + w, 400], volume: 0, count })
  it('takes the size of the map that holds most, the least changed of equals', () => {
    const rows = [[cell(-60, 0, 130), cell(-20, 0, 130)], undefined, [cell(5, 5, 129), cell(0, -15, null)]]
    expect(mostCartons(rows, [600, 400, 400], 120)).toMatchObject({ by: [-20, 0, 0], size: [580, 400, 400], count: 130 })
  })
  it('names none when no size beats today', () => {
    expect(mostCartons([[cell(-5, 0, 120), cell(5, 0, 110)]], [600, 400, 400], 120)).toBeNull()
  })
})

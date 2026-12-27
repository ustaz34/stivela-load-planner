import { describe, expect, it } from 'vitest'
import { crush, doubt, strengthOf } from '../src/data/strength'

const near = (value: number, wanted: number, share = 0.005) => expect(Math.abs(value - wanted) / wanted).toBeLessThan(share)

describe('carton strength agrees with published examples', () => {
  it('Lechpack: 400 × 300, 3 mm, 3.6 kN/m', () => near(crush(3.6, 3, 400, 300), 1237))
  it('industrie-fachwissen.de: 400 × 300, BC 7 mm, 6.5 kN/m', () => near(crush(6.5, 7, 400, 300, 5.876), 3780))
  it('VantaPack: 400 × 300, C 4 mm, 6.5 kN/m', () => near(crush(6.5, 4, 400, 300, 5.87), 2855))
})

describe('load on top', () => {
  const bc = { board: 'BC' as const, ect: 7, thick: 6.6, measured: null }
  it('60 × 40 × 40 in BC board', () => {
    expect(strengthOf([600, 400, 400], { ...bc, route: 'dry' }).onTop).toBeCloseTo(108.6, 1)
    expect(strengthOf([600, 400, 400], { ...bc, route: 'road' }).onTop).toBeCloseTo(86.9, 1)
    expect(strengthOf([600, 400, 400], { ...bc, route: 'sea' }).onTop).toBeCloseTo(62, 1)
  })
  it('a measured strength is divided by less', () => {
    expect(strengthOf([600, 400, 400], { ...bc, measured: 350, route: 'road' })).toMatchObject({ by: 3.5, onTop: 100 })
  })
  it('names the cartons the formula does not cover', () => {
    expect(doubt([600, 400, 250])).toBe('low')
    expect(doubt([1300, 400, 600])).toBe('long')
    expect(doubt([600, 400, 300])).toBeNull()
  })
})

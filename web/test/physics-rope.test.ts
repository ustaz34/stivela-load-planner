import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../src/model'
import { FRAME, frameOf, lengthOf, section, Strap, taut, type Point } from '../src/physics/rope'
import type { Body } from '../src/physics/setup'

const body = (c: Vec3, d: Vec3, more: Partial<Body> = {}): Body => ({ c, d, m: 10, n: 1, kind: 'carton', ...more })
const none = [0, 0, 0, 1]
/** Bodies as they stand, some of them moved. */
const frames = (bodies: Body[], by: Record<number, Vec3> = {}, turn: Record<number, number[]> = {}) => {
  const f = new Float64Array(bodies.length * FRAME)
  bodies.forEach((b, i) => frameOf(b.d, b.c.map((v, a) => v + (by[i]?.[a] ?? 0)), turn[i] ?? none, f, i * FRAME))
  return f
}
const round = (p: Point[]) => p.map(q => q.map(v => +v.toFixed(3) + 0)).sort((a, b) => a[0] - b[0] || a[1] - b[1])
const L: Point = [-0.02, -0.08], R: Point = [2.5, -0.08]

describe('what a strap finds in its plane', () => {
  it('is the outline of a box, upright or tilted', () => {
    const b = body([2, 1, 0.5], [0.6, 0.8, 1])
    expect(round(section(undefined, frames([b]), 0, 2.2))).toEqual([[0.6, 0], [0.6, 1], [1.4, 0], [1.4, 1]])
    expect(section(undefined, frames([b]), 0, 2.31)).toEqual([])
    // Leaning by 90 degrees about the axis along the hold, it is as wide as it was high.
    const q = Math.SQRT1_2
    expect(round(section(undefined, frames([b], {}, { 0: [q, 0, 0, q] }), 0, 2))).toEqual([[0.5, 0.1], [0.5, 0.9], [1.5, 0.1], [1.5, 0.9]])
  })

  it('is the chord of a drum, and nothing where a strap would slip off its rim', () => {
    const drum = body([2, 1, 0.45], [0.6, 0.6, 0.9], { round: 2 }), at = (x: number) => round(section(2, frames([drum]), 0, x))
    expect(at(2)).toEqual([[0.7, 0], [0.7, 0.9], [1.3, 0], [1.3, 0.9]])
    expect(at(2.18)[0][0]).toBeCloseTo(1 - 0.24, 3)
    expect(at(2.295)).toEqual([])
    // Lying along the hold it is a circle.
    const lies = section(0, frames([body([2, 1, 0.3], [0.9, 0.6, 0.6], { round: 0 })]), 0, 2.1)
    expect(lies).toHaveLength(12)
    for (const [y, z] of lies) expect(Math.hypot(y - 1, z - 0.3)).toBeCloseTo(0.3, 6)
  })
})

describe('a tight strap', () => {
  it('goes from corner to corner over the highest goods', () => {
    expect(taut([[0.1, 1], [0.9, 1], [1, 0.6], [1.5, 0.6], [1.6, 1.2], [2.4, 1.2]], L, R)).toEqual([[0.1, 1], [1.6, 1.2], [2.4, 1.2]])
    expect(taut([], L, R)).toEqual([])
  })

  it('takes edges within a millimetre for one straight line', () => {
    expect(taut([[0.1, 1], [0.8, 1.0005], [1.6, 1.0004], [2.4, 1]], L, R)).toEqual([[0.1, 1], [2.4, 1]])
  })

  it('presses with its tension on every corner, towards both sides', () => {
    const b = [body([2, 1.24, 0.5], [0.6, 2, 1])], s = new Strap(2, 0.05, L, [2.5, -0.08]), press = s.lay(b, frames(b))
    expect(s.line).toEqual([[0.24, 1], [2.24, 1]])
    expect(s.length).toBeCloseTo(lengthOf([L, [0.24, 1], [2.24, 1], [2.5, -0.08]]), 9)
    // Equally steep on both sides: down only, twice the sine of the angle.
    const sum = press.reduce((a, p) => [a[0] + p.pull[1], a[1] + p.pull[2]], [0, 0]), steep = 1.08 / Math.hypot(0.26, 1.08)
    expect(sum[0]).toBeCloseTo(0, 6)
    expect(sum[1]).toBeCloseTo(-2 * steep, 6)
  })

  it('does not reach goods between the outer edges of a row', () => {
    const b = [0.4, 1.24, 2.08].map(y => body([2, y, 0.5], [0.6, 0.8, 1])), press = new Strap(2, 0.05, L, R).lay(b, frames(b))
    expect(new Set(press.map(p => p.body))).toEqual(new Set([0, 2]))
  })

  it('hangs beside goods that fall against it from outside', () => {
    const b = [body([2, 1.24, 0.5], [0.6, 2, 1]), body([4, 1.24, 1.5], [0.6, 0.6, 0.6])], s = new Strap(2, 0.05, L, R)
    s.lay(b, frames(b))
    expect(s.lay(b, frames(b, { 1: [-2, 0, 0] })).every(p => p.body === 0)).toBe(true)
    // What was there from the beginning stays below it, however high it gets.
    const t = new Strap(2, 0.05, L, R), near = frames(b, { 1: [-2, 0, -0.2] })
    t.lay(b, near)
    expect(t.lay(b, frames(b, { 1: [-2, 0, 0.3] })).some(p => p.body === 1)).toBe(true)
  })
})

describe('an edge profile', () => {
  // Three rows behind each other; the strap lies on the one in the middle.
  const rows = [1.6, 2, 2.4].map(x => body([x, 1.24, 0.5], [0.4, 2, 1]))
  const part = (press: ReturnType<Strap['lay']>, i: number) => press.filter(p => p.body === i).reduce((s, p) => s - p.pull[2], 0) / press.reduce((s, p) => s - p.pull[2], 0)

  it('hands the pressure on to the rows between two straps', () => {
    const at = (long: number) => { const press = new Strap(2, long, L, R).lay(rows, frames(rows)); return rows.map((_, i) => +part(press, i).toFixed(3)) }
    expect(at(0.05)).toEqual([0, 1, 0])
    expect(at(0.8)).toEqual([0.25, 0.5, 0.25])
  })

  it('takes its part off a row that sinks, little by little', () => {
    const s = new Strap(2, 0.8, L, R), low = frames(rows, { 1: [0, 0, -0.0075] }), seen: number[] = []
    s.lay(rows, frames(rows))
    for (let i = 0; i < 20; i++) seen.push(part(s.lay(rows, low), 1))
    // The corner is pulled down and inwards: of 7.5 mm down, 5.9 count against the 15 it gives way.
    expect(seen[0]).toBeGreaterThan(0.45)
    expect(seen.every((v, i) => !i || v <= seen[i - 1] + 1e-9)).toBe(true)
    expect(seen[19]).toBeCloseTo(0.607 / 1.607, 2)
  })
})

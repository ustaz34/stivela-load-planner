import { beforeAll, describe, expect, it } from 'vitest'
import type * as Rapier from '@dimforge/rapier3d/rapier.js'
import type { Vec3 } from '../src/model'
import { drive, G, radius } from '../src/physics/drive'
import { measure, MOVED } from '../src/physics/measure'
import { FLOOR, PIECE, standsOn, type Body, type Panel, type Setup } from '../src/physics/setup'
import { FPS, POSE, Sim, STRAP, type Recording } from '../src/physics/sim'

let R: typeof Rapier
beforeAll(async () => { R = await import('@dimforge/rapier3d/rapier.js') })

const body = (c: Vec3, d: Vec3, m: number, more: Partial<Body> = {}): Body => ({ c, d, m, n: 1, kind: 'crate', ...more })
/** A hold without walls, 13.6 x 2.48 x 2.7 m, that nothing falls out of in time. */
const setup = (bodies: Body[], more: Partial<Setup> = {}): Setup => ({
  bodies, hold: [13.6, 2.48, 2.7], bed: 1.2, nose: 0, roof: false, panels: [], blocked: [], floor: FLOOR.plywood, piece: PIECE,
  move: 'brake', acc: 0.8, speed: 60, straps: [], profiles: (more.straps ?? []).map(() => 0.05), tension: 0, ...more,
})
const run = (s: Setup): Recording => { const sim = new Sim(R, s); while (sim.step()); sim.free(); return sim.rec }
const pose = (r: Recording, f: number, i = 0) => { const n = r.poses.length / r.frames; return r.poses.subarray(f * n + i * POSE, f * n + (i + 1) * POSE) }
/** How far a body has turned away from upright, degrees. */
const tilt = (p: Float32Array) => (Math.acos(Math.max(-1, 1 - 2 * (p[3] ** 2 + p[4] ** 2))) * 180) / Math.PI
/** Every kind with the same friction, on the floor and on each other. */
const grip = (mu: number) => ({ floor: { carton: mu, pallet: mu, crate: mu, drum: mu }, piece: { carton: mu, pallet: mu, crate: mu, drum: mu } })

/** Way of a sliding body from the pull less friction, metres. */
function slide(s: Setup, mu: number, until: number) {
  const d = drive(s.move, s.acc, s.speed), h = 1e-4
  let v = 0, x = 0
  for (let t = 0; t < until; t += h) { v = Math.max(0, v + (d.at(t).a - mu) * G * h); x += v * h }
  return x
}

describe('goods at rest', () => {
  // 4 x 4 columns of eight cartons, close together.
  const cartons = Array.from({ length: 128 }, (_, i) => body([5 + 0.4 * (i % 4), 0.6 + 0.3 * ((i >> 2) % 4), 0.15 + 0.3 * (i >> 4)], [0.4, 0.3, 0.3], 9, { kind: 'carton' }))

  it('stand still for five seconds without acceleration', () => {
    const r = run(setup(cartons, { move: 'start', acc: 1e-6 })), a = Math.round(0.5 * FPS), z = a + 5 * FPS
    expect(r.frames).toBeGreaterThan(z)
    cartons.forEach((_, i) => {
      const p = pose(r, a, i), q = pose(r, z, i)
      expect(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])).toBeLessThan(0.0005)
      expect(tilt(q)).toBeLessThan(0.2)
    })
  })

  it('start exactly where the plan has them', () => {
    const r = run(setup(cartons.slice(0, 32), { acc: 0.3, speed: 20 }))
    cartons.slice(0, 32).forEach((b, i) => {
      expect([...pose(r, 0, i)].map(v => v + 0)).toEqual([...b.c.map(Math.fround), 0, 0, 0, 1])
      // Settling shows as a slow sinking by a few millimetres, never as a jump.
      const p = pose(r, 0, i), q = pose(r, 1, i)
      expect(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])).toBeLessThan(0.001)
    })
  })
})

describe('a single box', () => {
  const box = body([12, 1.24, 0.5], [1.2, 0.8, 1], 400)

  it('stays below the friction limit and slides above it', () => {
    for (const mu of [0.3, 0.45]) {
      const at = (share: number) => { const s = setup([box], { ...grip(mu), acc: mu * share, speed: 100 }), r = run(s), f = r.frames - 1; return { way: 12 - pose(r, f)[0], want: slide(s, mu, f / FPS) } }
      expect(at(0.98).way).toBeLessThan(0.01)
      const { way, want } = at(1.04)
      expect(want).toBeGreaterThan(0.5)
      expect(way / want).toBeGreaterThan(0.95)
      expect(way / want).toBeLessThan(1.05)
    }
  })

  it('slides as far as the formula says under full braking', () => {
    for (const mu of [0.3, 0.45]) {
      const s = setup([box], grip(mu)), r = run(s), f = Math.round(drive('brake', 0.8, 60).to * FPS)
      expect((12 - pose(r, f)[0]) / slide(s, mu, f / FPS)).toBeCloseTo(1, 1.7)
    }
  })

  it('goes to the right in a left bend, to the left in a right bend, to the doors when starting', () => {
    const way = (move: Setup['move']) => { const r = run(setup([body([6, 1.24, 0.25], [0.5, 0.5, 0.5], 50)], { ...grip(0.2), move, acc: 0.4, speed: 20 })), p = pose(r, r.frames - 1); return [p[0] - 6, p[1] - 1.24] }
    expect(way('left')[1]).toBeGreaterThan(0.2)
    expect(way('right')[1]).toBeLessThan(-0.2)
    expect(way('start')[0]).toBeGreaterThan(0.2)
    expect(Math.abs(way('start')[1])).toBeLessThan(0.01)
  })

  it('tips when acceleration times height exceeds the base', () => {
    for (const [b, h] of [[0.4, 1.6], [0.6, 1.5]]) {
      const end = (share: number) => { const r = run(setup([body([12, 1.24, h / 2], [b, 0.8, h], 200)], { ...grip(0.9), acc: (share * b) / h, speed: 100 })); return tilt(pose(r, r.frames - 1)) }
      expect(end(0.97)).toBeLessThan(1)
      expect(end(1.03)).toBeGreaterThan(80)
    }
  })

  it('a drum tips at its own limit', () => {
    const end = (share: number) => { const r = run(setup([body([12, 1.24, 0.6], [0.6, 0.6, 1.2], 200, { kind: 'drum', round: 2 })], { ...grip(0.9), acc: share * 0.5, speed: 100 })); return tilt(pose(r, r.frames - 1)) }
    expect(end(0.97)).toBeLessThan(1)
    expect(end(1.03)).toBeGreaterThan(60)
  })
})

describe('walls', () => {
  const wall = (force: number): Panel[] => [{ side: 'front', c: [0, 1.24, 1.35], half: [1.24, 1.35], force }]
  // 1,000 kg pressing with 0.8 g less friction 0.1: 6,867 N.
  const press = (force: number) => { const s = setup([body([0.601, 1.24, 0.6], [1.2, 2.2, 1.2], 1000)], { ...grip(0.1), panels: wall(force) }), rec = run(s); return measure(s, rec).walls.front }

  it('bend with the load up to their strength and break beyond it', () => {
    // Half of its strength bends a wall by half of the 50 mm.
    expect(press(2 * 6867)).toBeGreaterThan(0.024)
    expect(press(2 * 6867)).toBeLessThan(0.03)
    expect(press(8000)).toBeLessThan(0.06)
    expect(press(6000)).toBe(Infinity)
  })

  it('stand firm where no strength is known', () => { expect(press(Infinity)).toBe(0) })
})

describe('straps', () => {
  const block = body([6, 1.24, 0.5], [1.2, 2.4, 1], 1000)
  /** Way of a block under two straps at a share of the acceleration they can hold. */
  const way = (share: number, straps: number[]) => {
    // Eq. 10 without safety factor: friction from the weight and from the straps' tension.
    const T = 2500, limit = 0.3 * (1 + (2 * 2 * T) / (1000 * G)), r = run(setup([block], { ...grip(0.3), straps, tension: T, acc: limit * share, speed: 40 }))
    return 6 - pose(r, r.frames - 1)[0]
  }

  it('hold as much as the formula of EN 12195-1 says', () => {
    expect(way(0.93, [5.8, 6.2])).toBeLessThan(0.02)
    expect(way(1.07, [5.8, 6.2])).toBeGreaterThan(0.05)
    expect(way(0.93, [])).toBeGreaterThan(0.5)
  })

  it('keep their tension while nothing moves', () => {
    const r = run(setup([block], { ...grip(0.3), straps: [6], tension: 2500, acc: 1e-6 })), [pull, n, ...line] = r.straps.subarray((r.frames - 1) * STRAP)
    expect(pull / 2500).toBeCloseTo(1, 1)
    // It lies on the two upper edges of the block.
    expect([n, ...line.slice(0, 4).map(v => +v.toFixed(2))]).toEqual([2, 0.04, 1, 2.44, 1])
  })

  const gone = (s: Setup) => { const m = measure(s, run(s)); return { of: [...m.way].map(w => w > MOVED), before: m.before } }

  it('hold the rows next to them only under an edge profile', () => {
    const rows = [1.6, 2.4, 3.2].map(x => body([x, 1.24, 0.5], [0.8, 2.4, 1], 300))
    const at = (long: number) => gone(setup(rows, { ...grip(0.3), move: 'right', acc: 0.5, speed: 40, straps: [2.4], profiles: [long], tension: 5000 })).of
    expect(at(0.05)).toEqual([true, false, true])
    expect(at(2.4)).toEqual([false, false, false])
  })

  it('do not throw light cartons about, however hard they press and however close they lie', () => {
    // Two rows, six wide, six high, under three straps whose profiles overlap.
    const light = Array.from({ length: 72 }, (_, i) => body([4.3 + 0.6 * (i % 2), 0.22 + 0.4 * ((i >> 1) % 6), 0.175 + 0.35 * Math.floor(i / 12)], [0.6, 0.4, 0.35], 8, { kind: 'carton' }))
    const s = { move: 'start', acc: 0.5, speed: 20 } as const, { of, before } = gone(setup(light, { ...s, straps: [4.15, 4.55, 4.95], profiles: [0.8, 0.8, 0.8], tension: 5000 }))
    expect([before, of.filter(Boolean).length]).toEqual([0, 0])
    // Nothing else holds them: without straps they all go.
    expect(gone(setup(light, s)).of.filter(Boolean).length).toBe(72)
  })
})

describe('the drive', () => {
  it('brakes to a stop with a build-up', () => {
    const d = drive('brake', 0.8, 80)
    expect(d.at(0)).toEqual({ a: 0, v: 80 / 3.6 })
    expect(d.at(d.from + 0.6).a).toBeCloseTo(0.6, 6)
    expect(d.at(d.from + 1).a).toBe(0.8)
    expect(d.at(d.to).v).toBeCloseTo(0, 6)
    expect(d.at(d.time).a).toBe(0)
    // Speed is what the acceleration adds up to.
    let v = 80 / 3.6
    for (let t = 0; t < d.time; t += 1e-3) v -= d.at(t + 5e-4).a * G * 1e-3
    expect(v).toBeCloseTo(0, 2)
  })

  it('starts from standstill, keeps its speed in a bend and turns by a right angle', () => {
    const s = drive('start', 0.5, 40), b = drive('left', 0.5, 50)
    expect(s.at(0).v).toBe(0)
    expect(s.at(s.time).v).toBeCloseTo(40 / 3.6, 6)
    let turn = 0
    for (let t = 0; t < b.time; t += 1e-3) turn += ((b.at(t).a * G) / b.at(t).v) * 1e-3
    expect(turn).toBeCloseTo(Math.PI / 2, 2)
    expect(radius(0.5, 50)).toBeCloseTo(39.3, 1)
  })

  it('never lasts longer than eight seconds', () => {
    for (const acc of [0.1, 0.5, 1.2]) for (const v of [10, 50, 120]) for (const m of ['brake', 'left', 'start'] as const) {
      const d = drive(m, acc, v)
      expect(d.time).toBeLessThan(8)
      expect(d.at(d.time).v).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('what is counted', () => {
  // Two on the floor, one on top of the first.
  const bodies = [body([1, 1, 0.5], [1, 1, 1], 10), body([3, 1, 0.5], [1, 1, 1], 10, { n: 5 }), body([1, 1, 1.5], [1, 1, 1], 10)]
  const s = setup(bodies), frame = (...p: number[][]) => p.flat()
  const still = bodies.map(b => [...b.c, 0, 0, 0, 1])
  const rec = (...f: number[][]): Recording => ({ frames: f.length, from: 0, poses: new Float32Array(f.flat()), panels: new Float32Array(0), straps: new Float32Array(0) })

  it('knows what stands on what', () => { expect([...standsOn(bodies)]).toEqual([-1, -1, 0]) })

  it('does not call a rolling drum tipped, but one that stands up or falls over', () => {
    const h = Math.SQRT1_2, drum = (round: 0 | 1 | 2) => setup([body([5, 1, 0.3], round === 2 ? [0.6, 0.6, 0.9] : round ? [0.6, 0.9, 0.6] : [0.9, 0.6, 0.6], 200, { kind: 'drum', round })])
    const tipped = (round: 0 | 1 | 2, q: number[]) => measure(drum(round), { frames: 1, from: 0, poses: Float32Array.from([5, 1, 0.3, ...q]), panels: new Float32Array(0), straps: new Float32Array(0) }).tipped[0]
    // A quarter turn about x, y, z for a drum along x, along y, and upright.
    const about = [[h, 0, 0, h], [0, h, 0, h], [0, 0, h, h]]
    expect(([0, 1, 2] as const).map(r => about.map(q => tipped(r, q)))).toEqual([[0, 1, 0], [1, 0, 0], [1, 1, 0]])
  })

  it('counts pieces, not bodies', () => {
    const q = Math.SQRT1_2, m = measure(s, rec(
      frame(...still),
      // The second moves by 21 cm, five pieces in it; the upper one shifts by 19 cm.
      frame(still[0], [3.21, 1, 0.5, 0, 0, 0, 1], [1.19, 1, 1.5, 0, 0, 0, 1]),
      // The upper one falls over the edge and lies on its side; the second is out on the road.
      frame(still[0], [15, 1, -0.7, 0, 0, 0, 1], [2, 1, 0.5, 0, q, 0, q]),
    ))
    expect([...m.moved]).toEqual([0, 5, 6])
    expect([...m.tipped]).toEqual([0, 0, 1])
    expect([...m.left]).toEqual([0, 0, 1])
    expect([...m.off]).toEqual([0, 0, 5])
    expect(m.since[0]).toBe(Infinity)
    expect(m.since[1]).toBeCloseTo(1 / FPS, 6)
    expect(m.way[1]).toBeCloseTo(Math.hypot(12, 1.2), 4)
  })

  it('does not forget a piece that shifted and came back', () => {
    const m = measure(s, rec(frame(...still), frame(still[0], [3.5, 1, 0.5, 0, 0, 0, 1], still[2]), frame(...still)))
    expect([...m.moved]).toEqual([0, 5, 5])
    expect(m.way[1]).toBeCloseTo(0.5, 5)
  })
})

import { beforeAll, describe, expect, it } from 'vitest'
import type { Group, Item, Vec3, Vehicle } from '../src/model'
import { count } from '../src/model'
import { bodiesOf, floorOf, joining, offSeam, panelsOf, PIECE, PRESS, setupOf, strapPlaces, wallForce, walled, wallsKnown, weak, type Options } from '../src/physics/setup'
import type { Cargo as CargoClass } from '../src/scene/cargo'

let Cargo: typeof CargoClass
beforeAll(async () => {
  // The stage prints cartons on a canvas; a stand-in is enough to ask it where the pieces are.
  const pen = new Proxy({}, { get: () => () => ({ width: 10, addColorStop() {} }), set: () => true })
  Object.assign(globalThis, { document: { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) } })
  ;({ Cargo } = await import('../src/scene/cargo'))
})

const item = (o: Partial<Item>): Item => ({ id: 'a', name: 'A', size: [600, 400, 300], weight: 12, qty: 1, turn: 'any', topLoad: null, floorOnly: false, stop: 0, kind: 'carton', ...o })
const items = [item({}), item({ kind: 'pallet', size: [1200, 800, 1500], weight: 400 }), item({ kind: 'drum', size: [600, 600, 900], weight: 200 })]
/** Turned in every way, with and without a gap around the pieces. */
const groups: Group[] = [
  { item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [2, 3, 4] },
  { item: 0, pos: [1200, 10, 0], unit: [410, 610, 310], n: [3, 2, 5] },
  { item: 0, pos: [2500, 0, 300], unit: [300, 600, 400], n: [2, 2, 2] },
  { item: 0, pos: [3200, 0, 0], unit: [400, 300, 600], n: [1, 4, 1] },
  { item: 1, pos: [4000, 0, 0], unit: [800, 1200, 1500], n: [2, 2, 1] },
  { item: 2, pos: [6000, 0, 0], unit: [600, 600, 900], n: [2, 3, 2] },
  { item: 2, pos: [7500, 0, 0], unit: [900, 600, 600], n: [1, 2, 1] },
]
const vehicle = (o: Partial<Vehicle> = {}): Vehicle => ({
  id: 'v', name: 'V', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], door: null, payload: 24750, tare: 6500, blocked: [], axles: { type: 'none' },
  body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 }, ...o,
})
const options: Options = { move: 'brake', acc: 0.8, speed: 80, ground: 'plywood', straps: 0, tension: 250 }

describe('the load as bodies', () => {
  for (const most of [2500, 40]) it(`has every piece where the stage draws it, at most ${most} bodies`, () => {
    const cargo = new Cargo()
    cargo.set(items, groups, ['#aaa', '#bbb', '#ccc'], [13.6, 2.48, 2.7], false)
    const { bodies, pieces } = bodiesOf(items, groups, most)
    expect(pieces.body.length).toBe(cargo.pieces.length)
    cargo.pieces.forEach((p, i) => {
      const b = bodies[pieces.body[i]]
      expect(pieces.group[i]).toBe(p.group)
      p.c.forEach((v, a) => {
        expect(b.c[a] + pieces.off[i * 3 + a]).toBeCloseTo(v, 6)
        // The piece lies inside of its body.
        expect(v - p.d[a] / 2).toBeGreaterThan(b.c[a] - b.d[a] / 2 - 1e-6)
        expect(v + p.d[a] / 2).toBeLessThan(b.c[a] + b.d[a] / 2 + 1e-6)
      })
      if (b.n === 1) expect(b.d.map(d => +d.toFixed(6))).toEqual(p.d.map(d => +d.toFixed(6)))
    })
    expect(bodies.length).toBeLessThanOrEqual(most)
  })

  it('weighs what the goods weigh, joined or not', () => {
    const kg = groups.reduce((a, g) => a + count(g) * items[g.item].weight, 0)
    for (const most of [2500, 40, 10]) {
      const { bodies } = bodiesOf(items, groups, most)
      expect(bodies.reduce((a, b) => a + b.m, 0)).toBeCloseTo(kg, 6)
      expect(bodies.reduce((a, b) => a + b.n, 0)).toBe(groups.reduce((a, g) => a + count(g), 0))
    }
  })

  it('knows the axis of a drum that stands or lies', () => {
    const { bodies } = bodiesOf(items, groups)
    expect([...new Set(bodies.filter(b => b.kind === 'drum').map(b => b.round))]).toEqual([2, 0])
    expect(bodies.filter(b => b.kind !== 'drum').every(b => b.round === undefined)).toBe(true)
  })

  it('joins the finest blocks first and never more than needed', () => {
    const big: Group[] = [{ item: 0, pos: [0, 0, 0], unit: [200, 200, 150], n: [40, 12, 16] }, { item: 1, pos: [9000, 0, 0], unit: [1200, 800, 1500], n: [2, 3, 1] }]
    const k = joining(big, 2500), parts = (g: Group, i: number) => g.n.reduce((a, n, x) => a * Math.ceil(n / k[i][x]), 1)
    expect(k[1]).toEqual([1, 1, 1])
    const sum = big.reduce((a, g, i) => a + parts(g, i), 0)
    expect(sum).toBeLessThanOrEqual(2500)
    expect(sum).toBeGreaterThan(1250)
    // Joined bodies stay compact.
    const size = k[0].map((n, x) => n * big[0].unit[x])
    expect(Math.max(...size) / Math.min(...size)).toBeLessThan(2.5)
    expect(joining(groups)).toEqual(groups.map(() => [1, 1, 1]))
  })

  it('joins thin pieces in a long row along the hold, and only those', () => {
    const block = (x: number, z: number, unit: Vec3, n: Vec3): Group => ({ item: 0, pos: [x, 0, z], unit, n })
    // 45 rows of 30 cm, as 22 and 23; next to them, on another line, ten rows of 60 cm.
    expect(joining([block(0, 0, [300, 400, 400], [22, 3, 5]), block(6600, 0, [300, 400, 400], [23, 3, 5]), { ...block(0, 0, [600, 400, 400], [10, 1, 5]), pos: [0, 1200, 0] }])).toEqual([[2, 1, 1], [2, 1, 1], [1, 1, 1]])
    // Twenty rows below and twenty on top do not make a row of forty.
    expect(joining([block(0, 0, [400, 400, 400], [20, 6, 2]), block(0, 800, [400, 400, 400], [20, 6, 3])])).toEqual([[1, 1, 1], [1, 1, 1]])
    // The thinnest of a mixed row first.
    expect(joining([block(0, 0, [200, 400, 400], [30, 6, 2]), block(6000, 0, [800, 400, 400], [9, 6, 2])])).toEqual([[2, 1, 1], [1, 1, 1]])
  })

  it('joins light pieces until the straps do not press them through each other', () => {
    const load: Group[] = [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [4, 6, 6] }], light = [item({ weight: 2 })]
    const least = (straps: number, tension: number) => Math.min(...setupOf(vehicle(), light, load, { ...options, straps, tension }).setup.bodies.map(b => b.m))
    expect(least(0, 250)).toBe(2)
    expect(least(4, 250)).toBeGreaterThanOrEqual(2500 / PRESS)
    expect(least(4, 500)).toBeGreaterThanOrEqual(5000 / PRESS)
  })

  it('copes with an empty plan and pieces without weight', () => {
    expect(bodiesOf(items, []).bodies).toEqual([])
    expect(setupOf(vehicle(), items, [], { ...options, straps: 5 }).setup.straps).toEqual([])
    expect(bodiesOf([item({ weight: 0 })], [groups[0]]).bodies[0].m).toBeGreaterThan(0)
  })
})

describe('walls', () => {
  it('hold what EN 12642 says for the payload', () => {
    // Code L: 0.4 of the payload but at most 50 kN in front, 0.25 but at most 31 kN at the rear.
    expect(wallForce(vehicle(), 'front')).toBe(50_000)
    expect(wallForce(vehicle(), 'rear')).toBe(31_000)
    expect(wallForce(vehicle({ payload: 10_000 }), 'front')).toBeCloseTo(0.4 * 10_000 * 9.81, 6)
    // Code XL and containers have no such limit.
    const xl = vehicle({ body: { front: 0.5, side: 0.4, rear: 0.3, mu: 0.3 } })
    expect(wallForce(xl, 'front')).toBeCloseTo(0.5 * 24_750 * 9.81, 6)
    expect(wallForce(xl, 'left')).toBeCloseTo(0.4 * 24_750 * 9.81, 6)
    expect(wallForce(vehicle({ kind: 'container', body: { front: 0.4, side: 0.6, rear: 0.4, mu: 0.3 } }), 'front')).toBeCloseTo(0.4 * 24_750 * 9.81, 6)
  })

  it('a curtain holds next to nothing, an unknown wall stands', () => {
    expect(wallForce(vehicle(), 'left')).toBeLessThan(2000)
    const none = { front: 0, side: 0, rear: 0, mu: 0.3 }
    expect(wallsKnown(vehicle({ body: none }))).toBe(false)
    expect(wallForce(vehicle({ kind: 'van', look: undefined, body: none }), 'left')).toBe(Infinity)
    expect(wallForce(vehicle({ body: none }), 'left')).toBeLessThan(2000)
    expect(wallForce(vehicle({ body: none }), 'front')).toBe(Infinity)
  })

  it('are covered by panels that share the force', () => {
    const v = vehicle(), p = panelsOf(v).filter(q => q.side === 'front')
    expect(p.reduce((a, q) => a + q.force, 0)).toBeCloseTo(50_000, 6)
    expect(p.reduce((a, q) => a + 4 * q.half[0] * q.half[1], 0)).toBeCloseTo(2.48 * 2.7, 6)
  })
})

describe('straps', () => {
  it('spread over the load and keep off the seams between rows', () => {
    const { bodies } = bodiesOf(items, [{ item: 1, pos: [0, 0, 0], unit: [1200, 800, 1500], n: [8, 3, 1] }])
    for (const n of [1, 4, 8, 20]) {
      const at = strapPlaces(bodies, n, 2.48)
      expect(at.length).toBe(n)
      at.forEach((x, i) => {
        expect(x).toBeGreaterThan(i ? at[i - 1] - 1e-9 : 0)
        expect(x).toBeLessThan(9.6)
        expect(Math.min(x % 1.2, 1.2 - (x % 1.2))).toBeGreaterThan(0.034)
      })
    }
  })

  it('stay away from a narrow stack behind the load', () => {
    const { bodies } = bodiesOf(items, [{ item: 1, pos: [0, 0, 0], unit: [1200, 800, 1500], n: [4, 3, 1] }, { item: 0, pos: [4800, 0, 0], unit: [600, 400, 300], n: [4, 1, 5] }])
    expect(Math.max(...strapPlaces(bodies, 6, 2.48))).toBeLessThan(4.8)
  })
})

describe('what the securing calculation worked out', () => {
  const { bodies } = bodiesOf(items, [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [5, 6, 4] }])

  it('puts the straps where it wants them, a little to the side of a seam', () => {
    expect(offSeam(bodies, 0.9)).toBe(0.9)
    // Rows meet at 0.6, 1.2 m and so on.
    for (const x of [0.6, 0.58, 1.21]) {
      const at = offSeam(bodies, x)
      expect(Math.abs(at - x)).toBeLessThan(0.06)
      expect(Math.abs(at / 0.6 - Math.round(at / 0.6)) * 0.6).toBeGreaterThan(0.0349)
    }
    const g: Group[] = [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [5, 6, 4] }]
    expect(setupOf(vehicle(), items, g, { ...options, straps: 2, places: [0.9, 2.1] }).setup.straps).toEqual([0.9, 2.1])
    // Another number than the calculation has: places follow from the load.
    expect(setupOf(vehicle(), items, g, { ...options, straps: 3, places: [0.9, 2.1] }).setup.straps).toHaveLength(3)
  })

  it('takes over its edge profiles, never narrower than a strap', () => {
    const g: Group[] = [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [5, 6, 4] }], at = (o: Partial<Options>) => setupOf(vehicle(), items, g, { ...options, ...o }).setup.profiles
    expect(at({ straps: 2, places: [0.9, 2.1], profiles: [0, 1.2] })).toEqual([0.05, 1.2])
    // They belong to its places; straps at other places have none.
    expect(at({ straps: 3, places: [0.9, 2.1], profiles: [0, 1.2] })).toEqual([0.05, 0.05, 0.05])
  })

  it('takes over mats between the tiers and a friction factor of one’s own', () => {
    const g: Group[] = [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [1, 1, 1] }], at = (o: Partial<Options>) => { const { floor, piece } = setupOf(vehicle(), items, g, { ...options, ...o }).setup; return [floor.carton, floor.pallet, piece.carton] }
    expect(at({})).toEqual([0.3, 0.45, PIECE.carton])
    expect(at({ ground: 'mat' })).toEqual([0.6, 0.6, PIECE.carton])
    expect(at({ ground: 'mat', layers: true })).toEqual([0.6, 0.6, 0.6])
    expect(at({ mu: 0.35 })).toEqual([0.35, 0.35, PIECE.carton])
    expect(floorOf({ ground: 'steel', mu: null }).drum).toBe(0.2)
  })

  it('sets the wall against the goods where the void is filled', () => {
    // Goods from 0.4 to 3.4 m, 1.2 m high, against the left side.
    const g: Group[] = [{ item: 0, pos: [400, 0, 0], unit: [600, 400, 300], n: [5, 5, 4] }]
    const at = (fill: Options['fill']) => setupOf(vehicle(), items, g, { ...options, fill }).setup.panels
    expect(at([]).some(p => p.fill)).toBe(false)
    const front = at(['front']).filter(p => p.fill)
    expect(front.map(p => [p.side, p.c[0], p.fill])).toEqual(Array.from({ length: 6 }, () => ['front', expect.closeTo(0.4, 6), expect.closeTo(0.4, 6)]))
    // A panel above the goods has nothing to fill, and neither has the side they stand at.
    expect(front.every(p => p.c[2] < 1.4)).toBe(true)
    const sides = at(['left', 'right']).filter(p => p.fill)
    expect(new Set(sides.map(p => p.side))).toEqual(new Set(['right']))
    expect(sides.every(p => Math.abs(p.c[1] - 2) < 1e-6 && p.c[0] < 4)).toBe(true)
    // It holds as much as before.
    expect(front[0].force).toBe(at([])[0].force)
  })

  it('counts on the walls chosen there', () => {
    const v = vehicle(), xl = walled(v, { front: 0.5, side: 0.4, rear: 0.3, load: 24500 })
    expect(wallForce(xl, 'left')).toBeCloseTo(0.4 * 24500 * 9.81, 3)
    expect(panelsOf(v).filter(p => p.side === 'left').every(weak)).toBe(true)
    expect(panelsOf(xl).some(weak)).toBe(false)
    expect(walled(v, null)).toBe(v)
  })
})

import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Group, Item, Vec3, Vehicle } from '../src/model'
import { drive } from '../src/physics/drive'
import type { Player as PlayerClass } from '../src/physics/player'
import type { Test } from '../src/physics/run'
import { setupOf, type Options, type Setup } from '../src/physics/setup'
import { FPS, POSE, STRAP, type Recording } from '../src/physics/sim'
import type { Cargo as CargoClass } from '../src/scene/cargo'
import type { Stage } from '../src/scene/stage'
import type { VehicleModel as ModelClass } from '../src/scene/vehicle'

let Cargo: typeof CargoClass, VehicleModel: typeof ModelClass, Player: typeof PlayerClass
beforeAll(async () => {
  const pen = new Proxy({}, { get: () => () => ({ width: 10, addColorStop() {} }), set: () => true })
  Object.assign(globalThis, { document: { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) } })
  ;[{ Cargo }, { VehicleModel }, { Player }] = await Promise.all([import('../src/scene/cargo'), import('../src/scene/vehicle'), import('../src/physics/player')])
})

const item = (o: Partial<Item>): Item => ({ id: 'a', name: 'A', size: [600, 400, 300], weight: 12, qty: 1, turn: 'any', topLoad: null, floorOnly: false, stop: 0, kind: 'carton', ...o })
const items = [item({}), item({ kind: 'pallet', size: [1200, 800, 1500], weight: 400 }), item({ kind: 'drum', size: [300, 300, 900], weight: 40 })]
/** Every way a piece can lie, drums standing and lying. */
const groups: Group[] = [
  { item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [1, 2, 2] }, { item: 0, pos: [600, 0, 0], unit: [400, 600, 300], n: [1, 2, 1] },
  { item: 0, pos: [1000, 0, 0], unit: [300, 600, 400], n: [1, 1, 2] }, { item: 0, pos: [1300, 0, 0], unit: [400, 300, 600], n: [1, 3, 1] },
  { item: 0, pos: [1700, 0, 0], unit: [300, 400, 600], n: [1, 1, 1] }, { item: 0, pos: [2000, 0, 0], unit: [600, 300, 400], n: [1, 1, 1] },
  { item: 1, pos: [0, 1000, 0], unit: [800, 1200, 1500], n: [2, 1, 1] }, { item: 2, pos: [1600, 1000, 0], unit: [300, 300, 900], n: [2, 1, 1] },
  { item: 2, pos: [2200, 1000, 0], unit: [900, 300, 300], n: [1, 2, 1] }, { item: 2, pos: [2200, 1700, 0], unit: [300, 700, 300], n: [1, 1, 1] },
]
const vehicle = (o: Partial<Vehicle> = {}): Vehicle => ({
  id: 'v', name: 'V', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], door: null, payload: 24750, tare: 6500, blocked: [], axles: { type: 'none' },
  body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 }, ...o,
})
const VEHICLES: Record<string, Vehicle> = {
  curtainsider: vehicle(), box: vehicle({ look: 'box', body: { front: 0.4, side: 0.3, rear: 0.25, mu: 0.3 } }), reefer: vehicle({ look: 'reefer', inner: [13310, 2460, 2600] }),
  container: vehicle({ kind: 'container', look: undefined, inner: [5898, 2352, 2393], door: [2340, 2280], body: { front: 0.4, side: 0.6, rear: 0.4, mu: 0.3 } }),
  truck: vehicle({ kind: 'rigid', inner: [7280, 2480, 2440] }), van: vehicle({ kind: 'van', look: undefined, inner: [3555, 1870, 1932], door: [1562, 1790], body: { front: 0, side: 0, rear: 0, mu: 0.3 } }),
}

/** A recording in which the bodies stay where they are, or go where `move` puts them. */
function record(setup: Setup, time: number, move?: (f: number, i: number, c: Vec3) => number[], panel: (f: number, i: number) => number = () => 0, line: [number, number][] = []): Recording {
  const frames = Math.ceil(time * FPS) + 1, n = setup.bodies.length, poses = new Float32Array(frames * n * POSE), panels = new Float32Array(frames * setup.panels.length)
  for (let f = 0; f < frames; f++) {
    setup.bodies.forEach((b, i) => poses.set(move?.(f, i, b.c) ?? [...b.c, 0, 0, 0, 1], (f * n + i) * POSE))
    setup.panels.forEach((_, i) => { panels[f * setup.panels.length + i] = panel(f, i) })
  }
  // Every strap lies on the same corners all the time.
  const straps = new Float32Array(frames * setup.straps.length * STRAP)
  for (let k = 0; k < frames * setup.straps.length; k++) straps.set([2500, line.length, ...line.flat()], k * STRAP)
  return { frames, from: 0, poses, panels, straps }
}

function scene(v: Vehicle, o: Partial<Options> = {}, most?: number) {
  const cargo = new Cargo(), model = new VehicleModel()
  model.set(v)
  cargo.set(items, groups, ['#aaaaaa', '#bbbbbb', '#cccccc'], model.layout.hold, false)
  let touched = 0
  const stage = { cargo, model, extras: new THREE.Group(), layout: model.layout, touch: () => { touched++ } } as unknown as Stage
  const options: Options = { move: 'brake', acc: 0.8, speed: 80, ground: 'plywood', straps: 0, tension: 250, ...o }
  const { setup, pieces } = setupOf(v, items, groups, options, most), d = drive(options.move, options.acc, options.speed)
  const test = (rec: Recording): Test => ({ shown: { load: { items }, plan: { groups }, type: v, index: 0 }, options, drive: d, loose: { options, setup, pieces, rec, found: null }, tied: null, held: null }) as unknown as Test
  return { cargo, model, stage, setup, time: d.time, test, touched: () => touched }
}
/** Matrices of all drawn instances, vertices of the vehicle. */
const drawn = (c: CargoClass) => c.object.children.map(m => Float32Array.from((m as THREE.InstancedMesh).instanceMatrix.array))
const shell = (m: ModelClass) => { const out: Float32Array[] = []; m.object.traverse(o => { if (o instanceof THREE.Mesh) out.push(Float32Array.from(o.geometry.getAttribute('position').array)) }); return out }
/** Largest difference between two pictures; quicker than comparing lists of numbers. */
const apart = (a: Float32Array[], b: Float32Array[]) => (a.length === b.length ? a.reduce((m, x, i) => x.reduce((n, v, k) => Math.max(n, Math.abs(v - b[i][k])), m), 0) : Infinity)
/** What the player adds to the stage: lines of the doors, filled voids, edge profiles, the dark seam below the webbing, the webbing, then the soft walls. */
const parts = (s: Stage) => s.extras.children[0].children as [THREE.LineSegments, THREE.InstancedMesh, THREE.Mesh, THREE.Mesh, THREE.Mesh, ...THREE.Mesh[]]
const sheets = (s: Stage) => parts(s).slice(5) as THREE.Mesh[]
/** Points of a geometry without those of triangles that are folded away. */
const points = (m: THREE.Mesh) => { const p = m.geometry.getAttribute('position').array; return Array.from({ length: p.length / 9 }, (_, i) => p.slice(i * 9, i * 9 + 9)).filter(t => t.some(v => v)).flatMap(t => [0, 3, 6].map(k => [...t.slice(k, k + 3)] as Vec3)) }
const range = (p: Vec3[], a: number) => [Math.min(...p.map(q => q[a])), Math.max(...p.map(q => q[a]))]
const near = (v: number[], digits = 3) => v.map(x => expect.closeTo(x, digits))

describe('playing a recording on the stage', () => {
  for (const [name, most] of [['piece by piece', undefined], ['joined into bigger bodies', 14]] as const) it(`starts exactly from the plan, ${name}`, () => {
    const s = scene(vehicle(), {}, most), before = drawn(s.cargo)
    const p = new Player(s.stage, s.test(record(s.setup, s.time)))
    p.show(0)
    expect(apart(drawn(s.cargo), before)).toBeLessThan(1e-5)
    expect(s.touched()).toBe(1)
  })

  it('puts pieces between two frames and turns joined pieces about the middle of their body', () => {
    const s = scene(vehicle(), {}, 14), q = Math.SQRT1_2
    // Every body goes up by one metre per frame; from frame 10 on it is turned by a right angle about z.
    const p = new Player(s.stage, s.test(record(s.setup, s.time, (f, _, c) => [c[0], c[1], c[2] + f, 0, 0, f < 10 ? 0 : q, f < 10 ? 1 : q])))
    p.show(2.5 / FPS)
    expect(p.place(0)[2]).toBeCloseTo(0.15 + 2.5, 4)
    const i = s.cargo.pieces.findIndex((_, k) => Math.hypot(...[0, 1].map(a => s.cargo.pieces[k].c[a] - bodyOf(k).c[a])) > 0.1)
    function bodyOf(k: number) { return s.setup.bodies[s.test(null as never).loose.pieces.body[k]] }
    p.show(12 / FPS)
    const b = bodyOf(i), off = s.cargo.pieces[i].c.map((v, a) => v - b.c[a]), at = p.place(i)
    // Before the vehicle leans, half a second into the test.
    expect([at[0] - b.c[0], at[1] - b.c[1], at[2] - b.c[2]].map(v => +v.toFixed(4) + 0)).toEqual([-off[1], off[0], off[2] + 12].map(v => +v.toFixed(4) + 0))
  })

  for (const [name, v] of Object.entries(VEHICLES)) it(`leaves everything as it was: ${name}`, () => {
    const s = scene(v), goods = drawn(s.cargo), walls = shell(s.model)
    const p = new Player(s.stage, s.test(record(s.setup, s.time, (f, _, c) => [c[0] + f * 0.1, c[1], c[2], 0, 0, 0, 1], (f, i) => (i % 5 === 0 && f > 20 ? NaN : f * 0.004))))
    p.show(2)
    expect(apart(drawn(s.cargo), goods)).toBeGreaterThan(1)
    expect(apart(shell(s.model), walls)).toBeGreaterThan(1)
    expect(Math.abs(s.model.object.quaternion.w)).toBeLessThan(1)
    p.dispose()
    expect(apart(drawn(s.cargo), goods)).toBeLessThan(1e-5)
    expect(apart(shell(s.model), walls)).toBe(0)
    expect([s.model.object.quaternion.toArray(), s.model.object.position.toArray(), s.stage.extras.children.length]).toEqual([[0, 0, 0, 1], [0, 0, 0], 0])
  })

  for (const [name, v] of Object.entries(VEHICLES)) it(`takes over all walls that are drawn: ${name}`, () => {
    const s = scene(v), [L, W, H] = s.model.layout.hold
    new Player(s.stage, s.test(record(s.setup, s.time))).show(0)
    // Area of the soft copies, seen from their front: one front wall and two sides, less window or door openings.
    let front = 0, side = 0
    for (const m of sheets(s.stage)) {
      const p = m.geometry.getAttribute('position').array
      for (let i = 0; i < p.length; i += 9) {
        const [a, b, c] = [0, 3, 6].map(k => new THREE.Vector3(p[i + k], p[i + k + 1], p[i + k + 2])), n = b.sub(a).cross(c.sub(a)).multiplyScalar(0.5)
        // The sides of a container are folded: only what faces the hold counts.
        if (Math.max(p[i], p[i + 3], p[i + 6]) < 0.01) front += Math.abs(n.x)
        else side += Math.abs(n.y)
      }
    }
    expect(front / (W * H)).toBeGreaterThan(0.95)
    expect(front / (W * H)).toBeLessThan(1.05)
    expect(side / (2 * L * H)).toBeGreaterThan(0.95)
    expect(side / (2 * L * H)).toBeLessThan(1.05)
  })

  it('bends a wall outwards and opens a hole where it broke', () => {
    const s = scene(vehicle()), side = (i: number) => s.setup.panels[i].side
    const far = (dir: 1 | 2) => { let most = -Infinity; for (const m of sheets(s.stage)) { const p = m.geometry.getAttribute('position').array; for (let i = 0; i < p.length; i++) if (i % 3 === dir) most = Math.max(most, p[i]) } return most }
    const p = new Player(s.stage, s.test(record(s.setup, s.time, undefined, (_, i) => (side(i) === 'right' ? 0.2 : 0))))
    p.show(1)
    expect(far(1)).toBeCloseTo(s.model.layout.hold[1] + 0.2, 1)
    p.dispose()
    const q = new Player(s.stage, s.test(record(s.setup, s.time, undefined, () => NaN)))
    q.show(1)
    // Nothing is left of any wall.
    expect(sheets(s.stage).every(m => m.geometry.getAttribute('position').array.every(x => x === 0))).toBe(true)
  })

  it('lays every strap on the goods, dark below its edges, over its edge profile', () => {
    // From rail to rail over two corners, 1.5 m high.
    const s = scene(vehicle(), { straps: 2, places: [0.9, 1.9], profiles: [0, 0.8] }), line: [number, number][] = [[0.2, 1.5], [2.3, 1.5]]
    new Player(s.stage, s.test(record(s.setup, s.time, undefined, undefined, line))).show(0)
    const [, , edges, seam, band] = parts(s.stage), [a, b] = s.setup.straps
    const on = (m: THREE.Mesh, x: number) => points(m).filter(p => Math.abs(p[0] - x) < 0.5)
    for (const x of [a, b]) {
      expect(range(on(band, x), 0)).toEqual(near([x - 0.025, x + 0.025]))
      expect(range(on(seam, x), 0)).toEqual(near([x - 0.045, x + 0.045]))
      // Outside of the goods by the thickness of a strap, and down to the rails.
      expect(range(on(band, x), 1)).toEqual(near([-0.03, 2.51]))
      expect(range(on(band, x), 2)).toEqual(near([-0.08, 1.51], 2))
    }
    // Only the second one has a profile; it wraps both corners by a hand's width.
    const p = points(edges)
    expect(range(p, 0)).toEqual(near([b - 0.4, b + 0.4]))
    expect(range(p, 1)).toEqual(near([0.2, 2.3], 1))
    expect(range(p, 2)).toEqual(near([1.4, 1.5], 1))
  })

  it('shows what fills a void between the goods and the wall, and lets it go with a wall that breaks', () => {
    const s = scene(vehicle(), { fill: ['rear'] })
    const at = (way: number) => {
      const p = new Player(s.stage, s.test(record(s.setup, s.time, undefined, () => way))), m = parts(s.stage)[1], box = new THREE.Box3(), q = new THREE.Matrix4()
      p.show(1)
      for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, q); if (q.determinant()) box.union(new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(q)) }
      p.dispose()
      return box.isEmpty() ? null : [box.min.x, box.max.x]
    }
    // Behind the pallets, which end first, it begins at 1.6 m; the hold ends at 13.6 m.
    expect(at(0)).toEqual(near([1.6, 13.6]))
    expect(at(0.1)).toEqual(near([1.7, 13.7]))
    expect(at(NaN)).toBeNull()
  })

  it('lets the nose dive when braking and the outside sink in a bend, by a few centimetres only', () => {
    for (const [move, acc, speed] of [['brake', 0.8, 80], ['start', 0.5, 40], ['left', 0.5, 50], ['right', 0.5, 50]] as const) {
      const s = scene(vehicle(), { move, acc, speed }), { nose, tail, hold: [, W] } = s.model.layout
      new Player(s.stage, s.test(record(s.setup, s.time))).show(1.8)
      const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(new THREE.Matrix4().compose(s.model.object.position, s.model.object.quaternion, new THREE.Vector3(1, 1, 1))).z
      const [front, back, left, right] = [at(nose, W / 2), at(tail, W / 2), at((nose + tail) / 2, 0), at((nose + tail) / 2, W)]
      const [low, high] = { brake: [front, back], start: [back, front], left: [right, left], right: [left, right] }[move]
      expect(low).toBeLessThan(-0.02)
      expect(low).toBeGreaterThan(-0.12)
      expect(high).toBeGreaterThan(0.02)
      expect(high).toBeLessThan(0.12)
    }
  })
})

describe('the flat film', () => {
  const area = (p: [number, number][]) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y }, 0)) / 2
  it('draws boxes and drums with their outline, however they are turned', async () => {
    const { axesOf, outline } = await import('../src/physics/outline'), { rotate } = await import('../src/physics/sim')
    const seen = (b: Parameters<typeof axesOf>[0], q: [number, number, number, number] = [0, 0, 0, 1]) => outline(axesOf(b).map((a): [number, number] => { const v = rotate(q, a); return [v[0], v[2]] }))
    expect(area(seen({ d: [0.6, 0.4, 0.3] }))).toBeCloseTo(0.18, 6)
    // Turned by 45 degrees about the vertical, length and width both show.
    expect(area(seen({ d: [0.6, 0.4, 0.3] }, [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)]))).toBeCloseTo(0.3 * (0.6 + 0.4) * Math.SQRT1_2, 6)
    // A drum from the side, and one that lies across, seen as a circle (a twelve-sided one).
    expect(area(seen({ d: [0.6, 0.6, 0.9], round: 2 }))).toBeCloseTo(0.6 * 0.9, 6)
    const circle = area(seen({ d: [0.6, 0.9, 0.6], round: 1 }))
    expect(circle / (Math.PI * 0.09)).toBeGreaterThan(1)
    expect(circle / (Math.PI * 0.09)).toBeLessThan(1.03)
  })
})

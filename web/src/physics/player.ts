// Puts a moment of the test on the stage: pieces, walls that give way, filled voids, straps with
// their edge profiles, and a vehicle that nods when it brakes. Leaves everything as it was.
import * as THREE from 'three'
import type { Vec3 } from '../model'
import { basis } from '../scene/cargo'
import type { Stage } from '../scene/stage'
import { lean, turns } from './drive'
import type { Run, Test } from './run'
import { CORNERS, FPS, POSE, STRAP } from './sim'
import type { Side } from './setup'

/** Lean of the body in radians per g, and the most its ends may move up or down, metres. */
const LEAN = { along: 0.022, across: 0.05 }, SINK = 0.07

/** Parts of the vehicle's model that walls are drawn in. */
const SHEETS = ['board', 'curtain', 'panel', 'steel']
/** A wall sheet of the vehicle, cut into small triangles that follow the panels behind it. */
interface Sheet { mesh: THREE.Mesh; rest: Float32Array; at: { side: Side; u: number; v: number }[] }
interface Grid { first: number; n: number; out: Vec3; long: number }
/** Corners of a strap from rail to rail, y and z. */
type Line = [number, number][]

/** A strip of a strap: half its width, and how far it keeps off the goods. */
const WEB = [0.025, 0.014], SEAM = [0.045, 0.006]
/** Width of both sides of an edge profile. */
const EDGE = 0.1

export class Player {
  private frame: Float32Array
  private body = new Float32Array(0)
  private rest: THREE.Quaternion[]
  private lean: Float32Array
  private pivot: THREE.Vector3
  private axis: THREE.Vector3
  private hidden: { g: THREE.BufferGeometry; was: Float32Array }[] = []
  private sheets: Sheet[] = []
  private grids = {} as Record<Side, Grid>
  private door: THREE.LineSegments
  private band = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide, emissiveIntensity: 0.45 }))
  /** Dark below the webbing, so that it stands out from goods of every colour. */
  private seam = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#0b1030', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }))
  private edges = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#dfe5f3', roughness: 0.6, side: THREE.DoubleSide }))
  private filling: THREE.InstancedMesh
  private group = new THREE.Group()
  private goods: unknown

  constructor(private stage: Stage, private test: Test) {
    this.goods = stage.cargo.pieces
    const { items } = test.shown.load, { groups } = test.shown.plan, { hold: [, W], bed } = stage.layout
    this.frame = new Float32Array(test.loose.pieces.body.length * 7)
    this.rest = groups.map(g => new THREE.Quaternion().setFromRotationMatrix(basis(items[g.item].size, g.unit)))
    const { nose, tail } = stage.layout, across = turns(test.options.move), way = across ? W / 2 : (tail - nose) / 2
    const most = SINK / way / test.options.acc
    this.lean = lean(test.drive, Math.ceil(test.drive.time * FPS) + 1, FPS, Math.min(across ? LEAN.across : LEAN.along, most))
    this.pivot = new THREE.Vector3((nose + tail) / 2, W / 2, -bed)
    // The side the goods are pushed to goes down.
    const [px, py] = test.drive.push
    this.axis = new THREE.Vector3(-py, px, 0)
    this.walls()
    const lines = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 })
    this.door = new THREE.LineSegments(new THREE.BufferGeometry(), lines)
    this.door.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.grids.rear.n * 8 * 3), 3))
    this.filling = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: '#c3cfec', roughness: 0.9 }), test.loose.setup.panels.length)
    this.band.castShadow = this.edges.castShadow = this.filling.castShadow = this.filling.receiveShadow = true
    for (const o of this.own) o.frustumCulled = false
    this.group.add(...this.own, ...this.sheets.map(s => s.mesh))
    stage.extras.add(this.group)
  }

  private get own() { return [this.door, this.filling, this.edges, this.seam, this.band] }

  set strap(colour: string) { const m = this.band.material as THREE.MeshStandardMaterial; m.color.set(colour); m.emissive.set(colour) }

  /** Where a piece is at the moment, in hold coordinates. */
  place(piece: number): Vec3 { const o = piece * 7, f = this.frame; return [f[o], f[o + 1], f[o + 2]] }

  show(time: number, run: Run = this.test.loose) {
    if (!run.rec) return
    const f = Math.min(run.rec.frames - 1, Math.max(0, time * FPS)), a = Math.floor(f), b = Math.min(run.rec.frames - 1, a + 1), u = f - a
    const tilt = this.lean[Math.min(a, this.lean.length - 1)] * (1 - u) + this.lean[Math.min(b, this.lean.length - 1)] * u
    this.pieces(run, a, b, u, tilt)
    this.bend(run, a, b, u)
    this.fill(run, a, b, u)
    this.lashing(run, a, b, u)
    // The vehicle turns about a line on the road, and what hangs in it.
    const q = new THREE.Quaternion().setFromAxisAngle(this.axis, tilt), p = this.pivot.clone().sub(this.pivot.clone().applyQuaternion(q))
    for (const o of [this.stage.model.object, this.group]) { o.quaternion.copy(q); o.position.copy(p) }
    this.stage.touch()
  }

  private pieces(run: Run, a: number, b: number, u: number, tilt: number) {
    const { poses } = run.rec!, n = run.setup.bodies.length * POSE, A = a * n, Z = b * n, { hold: [L, W], bed } = this.stage.layout
    if (this.body.length < n) this.body = new Float32Array(n)
    const B = this.body
    for (let i = 0; i < n; i += POSE) {
      const s = poses[A + i + 3] * poses[Z + i + 3] + poses[A + i + 4] * poses[Z + i + 4] + poses[A + i + 5] * poses[Z + i + 5] + poses[A + i + 6] * poses[Z + i + 6] < 0 ? -u : u
      for (let k = 0; k < 3; k++) B[i + k] = poses[A + i + k] * (1 - u) + poses[Z + i + k] * u
      let l = 0
      for (let k = 3; k < 7; k++) { B[i + k] = poses[A + i + k] * (1 - u) + poses[Z + i + k] * s; l += B[i + k] ** 2 }
      l = 1 / Math.sqrt(l || 1)
      for (let k = 3; k < 7; k++) B[i + k] *= l
    }
    const { body, off, group } = run.pieces, F = this.frame, q = new THREE.Quaternion(), v = new THREE.Vector3(), t = new THREE.Quaternion().setFromAxisAngle(this.axis, tilt)
    for (let i = 0; i < body.length; i++) {
      const o = body[i] * POSE
      q.set(B[o + 3], B[o + 4], B[o + 5], B[o + 6])
      v.set(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]).applyQuaternion(q)
      v.x += B[o]; v.y += B[o + 1]; v.z += B[o + 2]
      q.multiply(this.rest[group[i]])
      // Goods in the vehicle nod with it, goods on the road do not.
      if (v.z > -0.3 * bed && v.x < L + 0.3 && v.y > -0.3 && v.y < W + 0.3) { v.sub(this.pivot).applyQuaternion(t).add(this.pivot); q.premultiply(t) }
      v.toArray(F, i * 7)
      q.toArray(F, i * 7 + 3)
    }
    this.stage.cargo.pose(F)
  }

  // ------------------------------------------------------------------ walls

  /** Takes the wall sheets out of the vehicle's meshes and lays soft copies in their place. */
  private walls() {
    const { hold: [L, W, H] } = this.stage.layout, { panels } = this.test.loose.setup
    const OUT: Record<Side, Vec3> = { front: [-1, 0, 0], rear: [1, 0, 0], left: [0, -1, 0], right: [0, 1, 0] }
    for (const side of ['front', 'left', 'right', 'rear'] as Side[]) {
      const first = panels.findIndex(p => p.side === side), n = panels.filter(p => p.side === side).length
      this.grids[side] = { first, n, out: OUT[side], long: side === 'left' || side === 'right' ? L : W }
    }
    const e = 0.004, inside = (v: number, most: number) => v > -e && v < most + e
    /** Which wall a triangle belongs to: all of it in the thin layer around the wall's plane. */
    const wall = (p: ArrayLike<number>, i: number): Side | null => {
      const all = (f: (x: number, y: number, z: number) => boolean) => [0, 3, 6].every(k => f(p[i + k], p[i + k + 1], p[i + k + 2]))
      if (all((x, y, z) => x > -0.05 && x < e && inside(y, W) && inside(z, H))) return 'front'
      if (all((x, y, z) => y > -0.05 && y < e && inside(x, L) && inside(z, H))) return 'left'
      if (all((x, y, z) => y > W - e && y < W + 0.05 && inside(x, L) && inside(z, H))) return 'right'
      return null
    }
    this.stage.model.object.traverse(o => {
      if (!(o instanceof THREE.Mesh) || !SHEETS.includes(o.name)) return
      const attr = o.geometry.getAttribute('position') as THREE.BufferAttribute, nor = o.geometry.getAttribute('normal') as THREE.BufferAttribute
      if (o.geometry.index) return
      const p = attr.array as Float32Array, pos: number[] = [], normal: number[] = [], at: Sheet['at'] = []
      let was: Float32Array | null = null
      for (let i = 0; i < p.length; i += 9) {
        const side = wall(p, i)
        if (!side) continue
        was ??= p.slice()
        const n = [nor.getX(i / 3), nor.getY(i / 3), nor.getZ(i / 3)]
        this.cut([0, 3, 6].map(k => [p[i + k], p[i + k + 1], p[i + k + 2]] as Vec3), (...t) => {
          for (const v of t) {
            pos.push(...v)
            normal.push(...n)
            at.push({ side, u: (side === 'front' ? v[1] / W : v[0] / L), v: v[2] / H })
          }
        })
        p.fill(0, i, i + 9)
      }
      if (!was) return
      attr.needsUpdate = true
      this.hidden.push({ g: o.geometry, was })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
      const mesh = new THREE.Mesh(g, o.material)
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      this.sheets.push({ mesh, rest: Float32Array.from(pos), at })
    })
  }

  /** Halves the longest side until a triangle is small. */
  private cut(t: Vec3[], add: (a: Vec3, b: Vec3, c: Vec3) => void) {
    const len = [0, 1, 2].map(i => Math.hypot(...t[i].map((v, k) => v - t[(i + 1) % 3][k]))), i = len.indexOf(Math.max(...len))
    if (len[i] < 0.75) { add(t[0], t[1], t[2]); return }
    const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], m = a.map((v, k) => (v + b[k]) / 2) as Vec3
    this.cut([a, m, c], add)
    this.cut([m, b, c], add)
  }

  private bend(run: Run, a: number, b: number, u: number) {
    const { panels } = run.rec!, n = run.setup.panels.length
    const way = (i: number) => panels[a * n + i] * (1 - u) + panels[b * n + i] * u
    /** Way of the wall at a point of it, between the middles of its panels; NaN in a hole. */
    const at = (side: Side, x: number, z: number) => {
      const g = this.grids[side], cols = g.n / 3, c = Math.min(cols - 1, Math.floor(x * cols)), r = Math.min(2, Math.floor(z * 3))
      const own = way(g.first + c * 3 + r)
      if (Number.isNaN(own)) return NaN
      const fx = Math.min(cols - 1, Math.max(0, x * cols - 0.5)), fz = Math.min(2, Math.max(0, z * 3 - 0.5)), c0 = Math.floor(fx), r0 = Math.floor(fz)
      let sum = 0
      for (const [i, wi] of [[c0, 1 - fx + c0], [Math.min(cols - 1, c0 + 1), fx - c0]]) for (const [k, wk] of [[r0, 1 - fz + r0], [Math.min(2, r0 + 1), fz - r0]]) {
        const v = way(g.first + i * 3 + k)
        sum += (Number.isNaN(v) ? own : v) * wi * wk
      }
      return Math.max(0, sum)
    }
    for (const s of this.sheets) {
      const attr = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, p = attr.array as Float32Array
      for (let i = 0; i < s.at.length; i += 3) {
        // A triangle in a broken panel is gone.
        const mid = { u: 0, v: 0 }
        for (let k = 0; k < 3; k++) { mid.u += s.at[i + k].u / 3; mid.v += s.at[i + k].v / 3 }
        const side = s.at[i].side, out = this.grids[side].out, hole = Number.isNaN(at(side, mid.u, mid.v))
        for (let k = 0; k < 3; k++) {
          const o = (i + k) * 3, w = hole ? 0 : at(side, s.at[i + k].u, s.at[i + k].v) || 0
          for (let x = 0; x < 3; x++) p[o + x] = hole ? 0 : s.rest[o + x] + out[x] * w
        }
      }
      attr.needsUpdate = true
    }
    // The doors are not in the picture. They show as lines as soon as goods lean on them.
    const g = this.grids.rear, line = this.door.geometry.getAttribute('position') as THREE.BufferAttribute
    let used = false, o = 0
    for (let i = 0; i < g.n; i++) {
      const p = run.setup.panels[g.first + i], w = way(g.first + i)
      if (w > 0.004) used = true
      const [x, y, z] = p.c, [h, v] = p.half, X = x + (p.fill ?? 0) + (w || 0)
      const c: Vec3[] = [[X, y - h, z - v], [X, y + h, z - v], [X, y + h, z + v], [X, y - h, z + v]]
      for (let k = 0; k < 4; k++) for (const q of [c[k], c[(k + 1) % 4]]) line.setXYZ(o++, ...(Number.isNaN(w) ? [0, 0, 0] as Vec3 : q))
    }
    line.needsUpdate = true
    this.door.visible = used
  }

  /** What fills a void stands between the goods and the wall, and goes with the wall. */
  private fill(run: Run, a: number, b: number, u: number) {
    const { panels } = run.setup, way = run.rec!.panels, m = new THREE.Matrix4()
    let k = 0
    panels.forEach((p, i) => {
      if (!p.fill) return
      const w = way[a * panels.length + i] * (1 - u) + way[b * panels.length + i] * u, { out } = this.grids[p.side], across = out[0] ? 0 : 1
      const size = [0, 1].map(x => (x === across ? p.fill! : 2 * p.half[0])), at = p.c.map((c, x) => c + out[x] * (p.fill! / 2 + (w || 0)))
      this.filling.setMatrixAt(k++, Number.isNaN(w) ? m.makeScale(0, 0, 0) : m.makeScale(size[0], size[1], 2 * p.half[1]).setPosition(at[0], at[1], at[2]))
    })
    this.filling.count = k
    this.filling.instanceMatrix.needsUpdate = true
  }

  // ------------------------------------------------------------------ straps

  private lashing(run: Run, a: number, b: number, u: number) {
    const { straps } = run.rec!, { straps: at, profiles } = run.setup, W = this.stage.layout.hold[1], n = at.length
    const lines = at.map((_, s): Line => {
      const i = (a * n + s) * STRAP, k = (b * n + s) * STRAP, corners = straps[i + 1]
      // Between two frames, unless it has come to lie on another corner in the meantime.
      const mid = (j: number) => (straps[k + 1] === corners ? straps[i + j] * (1 - u) + straps[k + j] * u : straps[i + j])
      return [[-0.03, -0.08], ...Array.from({ length: corners }, (_, c): [number, number] => [mid(2 + 2 * c), mid(3 + 2 * c)]), [W + 0.03, -0.08]]
    })
    ribbon(this.band.geometry, at, lines, WEB)
    ribbon(this.seam.geometry, at, lines, SEAM)
    draw(this.edges.geometry, n * CORNERS * 2, quad => at.forEach((x, s) => {
      const h = profiles[s] / 2, line = lines[s]
      if (h > 0.05) for (let c = 1; c < line.length - 1; c++) for (const to of [line[c - 1], line[c + 1]]) {
        const p = off(line, c, WEB[1] / 2), l = Math.hypot(to[0] - line[c][0], to[1] - line[c][1]) || 1, d = [0, 1].map(i => ((to[i] - line[c][i]) / l) * Math.min(l, EDGE))
        quad(Math.max(0, x - h), Math.min(this.stage.layout.hold[0], x + h), p, [p[0] + d[0], p[1] + d[1]])
      }
    }))
  }

  dispose() {
    for (const { g, was } of this.hidden) {
      const attr = g.getAttribute('position') as THREE.BufferAttribute | undefined
      if (attr) { (attr.array as Float32Array).set(was); attr.needsUpdate = true }
    }
    const { model, extras, cargo } = this.stage
    model.object.quaternion.identity()
    model.object.position.set(0, 0, 0)
    extras.remove(this.group)
    this.sheets.forEach(s => s.mesh.geometry.dispose())
    for (const o of this.own) { o.geometry.dispose(); (o.material as THREE.Material).dispose() }
    this.filling.dispose()
    // Back to the plan, unless another one is there already.
    if (cargo.pieces === this.goods) {
      cargo.pieces.forEach((p, i) => { const o = i * 7; this.frame.set(p.c, o); this.rest[this.test.loose.pieces.group[i]].toArray(this.frame, o + 3) })
      cargo.pose(this.frame)
    }
    this.stage.touch()
  }
}

/** Refills a geometry with upright strips across the hold; places without one stay empty. */
function draw(g: THREE.BufferGeometry, most: number, fill: (quad: (from: number, to: number, p: number[], q: number[]) => void) => void) {
  let attr = g.getAttribute('position') as THREE.BufferAttribute | undefined, o = 0
  if (attr?.count !== most * 6) g.setAttribute('position', (attr = new THREE.BufferAttribute(new Float32Array(most * 18), 3)))
  fill((from, to, p, q) => { for (const [x, e] of [[from, p], [to, p], [to, q], [from, p], [to, q], [from, q]] as [number, number[]][]) attr!.setXYZ(o++, x, e[0], e[1]) })
  for (; o < attr.count; o++) attr.setXYZ(o, 0, 0, 0)
  attr.needsUpdate = true
  g.computeVertexNormals()
}

/** Corner `c` of a strap, moved outwards from the goods. */
function off(line: Line, c: number, by: number): [number, number] {
  const p = line[c], q = line[c - 1], r = line[c + 1]
  if (!q || !r) return p
  const l = by / (Math.hypot(r[0] - q[0], r[1] - q[1]) || 1)
  return [p[0] - (r[1] - q[1]) * l, p[1] + (r[0] - q[0]) * l]
}

const ribbon = (g: THREE.BufferGeometry, at: number[], lines: Line[], [half, by]: number[]) => draw(g, at.length * (CORNERS + 1), quad => at.forEach((x, s) => {
  for (let c = 1; c < lines[s].length; c++) quad(x - half, x + half, off(lines[s], c - 1, by), off(lines[s], c, by))
}))

// The physics of the test. Runs in the frame of the vehicle: braking is a pull towards the
// front wall. Knows nothing about the page, so that tests can run it too.
import type { Vec3 } from '../model'
import type * as Rapier from '@dimforge/rapier3d/rapier.js'
import type { RigidBody } from '@dimforge/rapier3d/rapier.js'
import { drive, G, type Drive } from './drive'
import { FRAME, frameOf, Strap } from './rope'
import { PRESS, standsOn, type Panel, type Setup } from './setup'

/** One step per recorded frame, each divided into eight by the solver. Twice as many steps
 *  with half the parts cost half as much again and change nothing in the results. */
export const FPS = 30
const DT = 1 / FPS, PARTS = 8
/** Seven numbers per body: position and rotation. */
export const POSE = 7
export interface Recording {
  frames: number
  /** Frame in which the vehicle begins to act; by then the load has come to rest. */
  from: number
  /** `POSE` numbers per body and frame. The first frame is the plan itself. */
  poses: Float32Array
  /** How far every panel has given way per frame, metres; NaN where it has broken. */
  panels: Float32Array
  /** `STRAP` numbers per frame and strap: tension in newtons, number of its corners, then their
   *  y and z. A strap stays in its plane across the hold. */
  straps: Float32Array
}
/** A strap has eight corners at most; on more it lies almost round. */
export const CORNERS = 8, STRAP = 2 + 2 * CORNERS

/** Pieces stand next to each other with a hair of air, so that neighbours do not count as
 *  touching: half of the work, and columns do not wedge. */
const AIR = 0.0005
/** The load comes to rest before the test: first in thick air, then freely. */
const SETTLE = [0.6, 0.3]
const THICK = 10
/** Way of a wall until it holds with all its force, and until it breaks. EN 12642 allows a
 *  wall to bend by 300 mm under test. */
export const BEND = 0.05
const BREAK = 0.3
/** Friction against walls and road. Smooth painted metal 0.2 (CTU Code); the road is a guess. */
const WALL_MU = 0.2, ROAD_MU = 0.5
/** A strap stretches by up to 7 % at its capacity LC, here 1600 daN (Tata Steel TIS 0003). */
export const LC = 16_000, STRETCHED = 0.07
const STRETCH = LC / STRETCHED

// Who can touch whom: 16 bits what it is, 16 bits what it meets.
const KINDS = ['carton', 'pallet', 'crate', 'drum'] as const
const GOODS = 0x000f, SOLID = 0x0100
const floorBit = (k: number) => 0x0010 << k
const groups = (is: number, meets: number) => ((is << 16) | meets) >>> 0

interface Wall { panel: Panel; body: RigidBody; out: Vec3; broken: boolean }
interface Lashing { strap: Strap; rest: number; pull: number }

const OUT: Record<Panel['side'], Vec3> = { front: [-1, 0, 0], rear: [1, 0, 0], left: [0, -1, 0], right: [0, 1, 0] }

export class Sim {
  private world: Rapier.World
  private bodies: RigidBody[]
  private walls: Wall[] = []
  private straps: Lashing[] = []
  /** For the straps: where the bodies are, what each stands on, which of them bear how much of
   *  them now. */
  private where: Float64Array
  private on: Int32Array
  private pressed = new Map<number, number>()
  private road: RigidBody
  private drive: Drive
  private n = 0
  private settle: number
  private steps: number
  /** Bodies that were lost on the road. */
  private out: Uint8Array
  readonly rec: Recording

  constructor(private R: typeof Rapier, private s: Setup) {
    const w = (this.world = new R.World({ x: 0, y: 0, z: -G })), p = w.integrationParameters
    // Contacts as stiff as the parts of a step allow, found just before they close.
    p.dt = DT
    p.numSolverIterations = PARTS
    p.contact_natural_frequency = 60
    p.normalizedPredictionDistance = 1.8 * AIR
    this.drive = drive(s.move, s.acc, s.speed)
    this.settle = Math.round((SETTLE[0] + SETTLE[1]) / DT)
    const frames = Math.ceil(this.drive.time * FPS) + 1
    this.steps = this.settle + frames - 1
    this.bodies = this.goods()
    this.building()
    this.road = this.ground()
    const W = s.hold[1]
    this.straps = s.straps.map((x, i) => ({ strap: new Strap(x, s.profiles[i], [-0.02, -0.08], [W + 0.02, -0.08]), rest: 0, pull: 0 }))
    this.where = new Float64Array(s.bodies.length * FRAME)
    this.on = standsOn(s.bodies)
    this.out = new Uint8Array(s.bodies.length)
    this.rec = {
      frames, from: Math.round(this.drive.from * FPS),
      poses: new Float32Array(frames * s.bodies.length * POSE),
      panels: new Float32Array(frames * s.panels.length),
      straps: new Float32Array(frames * s.straps.length * STRAP),
    }
  }

  get progress() { return this.n / this.steps }

  private goods() {
    const { R, s, world: w } = this
    return s.bodies.map(b => {
      const body = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...b.c).setCanSleep(false).setSoftCcdPrediction(0.2).setLinearDamping(THICK).setAngularDamping(THICK))
      const half = b.d.map((d, i) => d / 2 - (i < 2 ? Math.min(AIR, d * 0.02) : 0)) as Vec3
      const k = KINDS.indexOf(b.kind)
      const add = (shape: Rapier.ColliderDesc, m: number) => w.createCollider(shape.setMass(m).setFriction(s.piece[b.kind]).setFrictionCombineRule(R.CoefficientCombineRule.Min)
        .setRestitution(0).setCollisionGroups(groups(1 << k, GOODS | floorBit(k) | SOLID)), body)
      if (b.round === undefined) { add(R.ColliderDesc.cuboid(...half), b.m); return body }
      // Rapier's cylinders stand along y, and on a square inside their base: a drum would tip too
      // early. A post inside, whose corners reach the rim in the directions of the pull, helps.
      const i = b.round, r = Math.min(...half.filter((_, a) => a !== i)), q = Math.SQRT1_2, c = Math.cos(Math.PI / 8), d = Math.sin(Math.PI / 8)
      const post = half.map((h, a) => (a === i ? h : r * q)) as Vec3
      add(R.ColliderDesc.cylinder(half[i], r).setRotation(i === 2 ? { x: q, y: 0, z: 0, w: q } : i ? { x: 0, y: 0, z: 0, w: 1 } : { x: 0, y: 0, z: q, w: q }), b.m)
      add(R.ColliderDesc.cuboid(...post).setRotation({ x: i === 0 ? d : 0, y: i === 1 ? d : 0, z: i === 2 ? d : 0, w: c }), 0)
      return body
    })
  }

  private solid(c: Vec3, d: Vec3, mu = WALL_MU, body?: RigidBody) {
    const { R, world: w } = this
    return w.createCollider(R.ColliderDesc.cuboid(d[0] / 2, d[1] / 2, d[2] / 2).setTranslation(...c).setFriction(mu)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0).setCollisionGroups(groups(SOLID, GOODS)), body)
  }

  private building() {
    const { R, s, world: w } = this, [L, W, H] = s.hold
    // One floor per kind of goods: every kind has its own friction on it.
    KINDS.forEach((k, i) => {
      w.createCollider(R.ColliderDesc.cuboid(L / 2, W / 2, 0.1).setTranslation(L / 2, W / 2, -0.1).setFriction(s.floor[k] / s.piece[k])
        .setFrictionCombineRule(R.CoefficientCombineRule.Multiply).setRestitution(0).setCollisionGroups(groups(floorBit(i), 1 << i)))
    })
    for (const b of s.blocked) this.solid(b.c, b.d)
    if (s.roof) this.solid([L / 2, W / 2, H + 0.1], [L + 1, W + 1, 0.2])
    // Behind the front wall stands the cab.
    const gap = 0.65
    if (s.nose < -gap - 0.3) this.solid([(s.nose - gap) / 2, W / 2, (H - s.bed) / 2], [-gap - s.nose, W + 0.2, H + s.bed])
    const anchor = w.createRigidBody(R.RigidBodyDesc.fixed())
    for (const p of s.panels) {
      const out = OUT[p.side], along = out[0] ? 1 : 0, t = 0.05
      const size: Vec3 = [0, 0, p.half[1] * 2]
      size[along] = p.half[0] * 2
      size[1 - along] = 2 * t
      const c = p.c.map((v, i) => v + out[i] * t) as Vec3
      if (p.force === Infinity) { this.solid(c, size); this.walls.push({ panel: p, body: anchor, out, broken: false }); continue }
      const m = Math.max(5, (p.force / G) * 0.05), k = p.force / BEND
      // Walls that nothing leans on sleep: they cost as much as goods. The goods never do.
      const body = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...c).setSleeping(true))
      this.solid([0, 0, 0], size, WALL_MU, body).setMass(m)
      const at = (v: Vec3) => ({ x: v[0], y: v[1], z: v[2] })
      const j = w.createImpulseJoint(R.JointData.prismatic(at(c), at([0, 0, 0]), at(out)), anchor, body, false) as Rapier.PrismaticImpulseJoint
      j.setLimits(0, 2)
      j.configureMotorModel(R.MotorModel.ForceBased)
      j.configureMotorPosition(0, k, 1.4 * Math.sqrt(k * m))
      j.setMotorMaxForce(p.force)
      this.walls.push({ panel: p, body, out, broken: false })
    }
  }

  /** The road passes below the vehicle; what falls down stays behind on it. */
  private ground() {
    const { R, s, world: w } = this
    const road = w.createRigidBody(R.RigidBodyDesc.kinematicVelocityBased())
    this.solid([0, 0, -s.bed - 0.5], [600, 200, 1], ROAD_MU, road)
    return road
  }

  /** One step. False when the test is over. */
  step(): boolean {
    const { world: w } = this
    if (this.n >= this.steps) return false
    const t = (this.n - this.settle) * DT
    if (this.n === Math.round(SETTLE[0] / DT)) for (const b of this.bodies) { b.setLinearDamping(0); b.setAngularDamping(0) }
    if (this.n === this.settle) this.frame(0)
    const now = this.drive.at(Math.max(0, t + DT / 2)), [px, py] = this.drive.push
    w.gravity = { x: px * now.a * G, y: py * now.a * G, z: -G }
    this.road.setLinvel({ x: now.v, y: 0, z: 0 }, false)
    this.tighten(Math.min(1, this.n / (SETTLE[0] / DT) / 0.8))
    w.step()
    this.n++
    for (const q of this.walls) if (!q.broken && q.panel.force !== Infinity && this.way(q) > BREAK) { q.broken = true; q.body.setEnabled(false) }
    if (this.n > this.settle) this.frame(this.n - this.settle)
    return this.n < this.steps
  }

  private way(q: Wall) {
    if (q.panel.force === Infinity) return 0
    const p = q.body.translation()
    return q.out[0] ? (p.x - q.panel.c[0]) * q.out[0] - 0.05 : (p.y - q.panel.c[1]) * q.out[1] - 0.05
  }

  // ------------------------------------------------------------------ straps

  /** Longer way: tighter. Shorter way: the strap hangs loose. They are tightened once more just
   *  before the vehicle moves off. */
  private tighten(part: number) {
    if (!this.straps.length) return
    const { s, bodies, where } = this
    bodies.forEach((b, i) => {
      if (this.out[i]) { where[i * FRAME] = NaN; return }
      const p = b.translation(), q = b.rotation()
      frameOf(s.bodies[i].d, [p.x, p.y, p.z], [q.x, q.y, q.z, q.w], where, i * FRAME)
    })
    for (const i of this.pressed.keys()) { bodies[i].resetForces(false); bodies[i].resetTorques(false) }
    this.pressed.clear()
    for (const q of this.straps) {
      const press = q.strap.lay(s.bodies, where), l = q.strap.length
      if ((this.n - this.settle) * DT <= this.drive.from) q.rest = l
      q.pull = press.length ? Math.min(LC, Math.max(0, s.tension * part + (STRETCH * (l - q.rest)) / q.rest)) : 0
      for (const { body, at, pull } of press) {
        // Through a light piece the strap presses on what it stands on.
        const all = Math.hypot(...pull) * q.pull
        for (let i = body, rest = all > 0 ? 1 : 0; rest > 1e-3 && i >= 0; i = this.on[i]) {
          const has = this.pressed.get(i) ?? 0, part = Math.min(rest, Math.max(0, PRESS * s.bodies[i].m - has) / all)
          if (part <= 0) continue
          bodies[i].addForceAtPoint({ x: 0, y: pull[1] * q.pull * part, z: pull[2] * q.pull * part }, { x: at[0], y: at[1], z: at[2] }, false)
          this.pressed.set(i, has + all * part)
          rest -= part
        }
      }
    }
  }

  // ------------------------------------------------------------------ recording

  private frame(f: number) {
    const { s, rec, bodies } = this, n = bodies.length, [L, W] = s.hold
    // The load sank by a few millimetres while it settled; that is blended in at the start.
    const u = Math.min(1, f / FPS / 0.4), mix = u * u * (3 - 2 * u)
    for (let i = 0; i < n; i++) {
      const o = (f * n + i) * POSE, c = s.bodies[i].c, a = rec.poses
      if (this.out[i]) { a.copyWithin(o, o - n * POSE, o - n * POSE + POSE); continue }
      const p = bodies[i].translation(), q = bodies[i].rotation()
      a[o] = c[0] + (p.x - c[0]) * mix
      a[o + 1] = c[1] + (p.y - c[1]) * mix
      a[o + 2] = c[2] + (p.z - c[2]) * mix
      const sign = q.w < 0 ? -mix : mix, w = 1 - mix + q.w * sign, l = Math.hypot(q.x * mix, q.y * mix, q.z * mix, w) || 1
      a[o + 3] = (q.x * sign) / l
      a[o + 4] = (q.y * sign) / l
      a[o + 5] = (q.z * sign) / l
      a[o + 6] = w / l
      // Far behind on the road nothing of interest happens any more.
      if (p.x > L + 25 || Math.abs(p.y - W / 2) > 15 || p.z < -s.bed - 2) { this.out[i] = 1; bodies[i].setEnabled(false) }
    }
    this.walls.forEach((q, i) => { rec.panels[f * this.walls.length + i] = q.broken ? NaN : this.way(q) })
    this.straps.forEach((q, i) => {
      const line = q.strap.line.slice(0, CORNERS)
      rec.straps.set([q.pull, line.length, ...line.flat()], (f * this.straps.length + i) * STRAP)
    })
  }

  free() { this.world.free() }
}

/** Turns a vector by a quaternion x, y, z, w. */
export function rotate([x, y, z, w]: [number, number, number, number], [a, b, c]: Vec3): Vec3 {
  const u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), t = 2 * (x * b - y * a)
  return [a + w * u + y * t - z * v, b + w * v + z * u - x * t, c + w * t + x * v - y * u]
}

// The 3D view of one vehicle: owns renderer, camera, light and interaction.
// It draws only when something changed.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Group, Item, Vehicle } from '../model'
import { Cargo } from './cargo'
import { Post } from './post'
import type { Layout } from './layout'
import { VehicleModel } from './vehicle'
import type { V3 } from './kit'
import { Yard } from './yard'

export type ViewName = 'iso' | 'side' | 'top' | 'rear' | 'inside'

export interface StageTheme {
  back: string
  line: string
  linePower: number
  /** The painted metre rule; white unless given. */
  rule?: string
  shadow: string
  shadowOpacity: number
  crease: string
  /** Overall strength of the light. */
  light: number
}

export const LIGHT: StageTheme = { back: '#1f3fc8', line: '#ffffff', linePower: 1, shadow: '#050f4a', shadowOpacity: 0.55, crease: '#1a2666', light: 1 }
export const DARK: StageTheme = { back: '#0a1650', line: '#9db4ff', linePower: 0.75, shadow: '#01041c', shadowOpacity: 0.6, crease: '#0e1645', light: 0.86 }

/** Any other look at the hold: direction in degrees (`az` 0 from the left side, 90 through the
 *  doors) and the box, in metres of the hold, that fills the picture. */
export interface Shot { az: number; el: number; fov: number; box: [V3, V3] }

export interface Pin { at: V3; el: HTMLElement; show?: (camera: THREE.Vector3) => boolean }

export interface StageEvents {
  /** Piece under the pointer changed: index into `cargo.pieces`, or -1. */
  onHover?(piece: number, x: number, y: number): void
  onPick?(piece: number, e: PointerEvent): void
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200)
  /** Everything in here uses hold coordinates in metres. */
  readonly hold = new THREE.Group()
  readonly cargo = new Cargo()
  readonly model = new VehicleModel()
  readonly yard = new Yard()
  readonly controls: OrbitControls
  /** Things other parts of the program hang into the hold (straps, markers, bars). */
  readonly extras = new THREE.Group()
  /** Called before every frame with the time step. Return true to keep running. */
  readonly tickers = new Set<(dt: number) => boolean>()
  events: StageEvents = {}
  view: ViewName | Shot | null = 'iso'

  private post: Post
  private sun = new THREE.DirectionalLight('#fff6ea', 2.7)
  private sky = new THREE.HemisphereLight('#e6edff', '#4a66dd', 1.25)
  private pins = new Set<Pin>()
  private frame = 0
  private last = 0
  private dirty = true
  private flight: { t: number; time: number; from: Pose; to: Pose } | null = null
  private w = 1
  private h = 1
  private ratio = 1
  private slow = 0
  private hovered = -1
  private pointer: { x: number; y: number } | null = null
  private watcher: ResizeObserver
  /** Words painted at the ends of the metre rule. */
  names = { front: '', back: '' }
  /** Pixels at the edges that controls cover; standard views keep clear of them. */
  insets: { top: number; bottom: number; left?: number; right?: number } = { top: 0, bottom: 0 }
  private gone = false
  /** Draws only when asked. */
  private led = false

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.toneMapping = THREE.NoToneMapping
    this.post = new Post(this.renderer)
    const pm = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.34
    pm.dispose()

    this.hold.rotation.x = -Math.PI / 2
    this.hold.add(this.yard.object, this.model.object, this.cargo.object, this.extras)
    this.scene.add(this.hold, this.sun, this.sun.target, this.sky)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.normalBias = 0.018
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.radius = 2.2

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.09
    this.controls.maxPolarAngle = Math.PI * 0.492
    this.controls.minDistance = 2
    this.controls.maxDistance = 400
    this.controls.zoomToCursor = true
    this.controls.addEventListener('change', () => this.invalidate())
    this.controls.addEventListener('start', () => { this.flight = null; this.view = null })

    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerleave', this.onLeave)
    canvas.addEventListener('pointerdown', this.onDown)
    canvas.addEventListener('pointerup', this.onUp)
    this.watcher = new ResizeObserver(() => this.resize())
    this.watcher.observe(canvas.parentElement ?? canvas)
    this.theme(LIGHT)
  }

  get layout(): Layout { return this.model.layout }

  theme(t: StageTheme) {
    this.post.back = t.back
    this.post.tint = t.crease
    this.cargo.fade = t.back
    this.yard.theme(t.line, t.linePower, t.shadow, t.shadowOpacity, t.rule)
    this.sun.intensity = 2.7 * t.light
    this.sky.intensity = 1.25 * t.light
    this.sky.groundColor.set(t.back).lerp(new THREE.Color('#8ea4ff'), 0.35)
    this.invalidate()
  }

  setNames(front: string, back: string) {
    this.names = { front, back }
    if (this.model.layout) this.yard.set(this.layout, front, back)
    this.invalidate()
  }

  setVehicle(v: Vehicle) {
    this.model.set(v)
    const { hold: [L, W], bed, nose, tail, top } = this.layout
    this.hold.position.set(-L / 2, bed, W / 2)
    this.hold.updateMatrixWorld(true)
    this.yard.set(this.layout, this.names.front, this.names.back)
    // Light from the upper left behind the viewer, fitted tightly around the vehicle.
    const dir = new THREE.Vector3(0.3, 1, 0.66).normalize()
    const mid = new THREE.Vector3((nose + tail) / 2 - L / 2, 1.6, 0)
    this.sun.target.position.copy(mid)
    this.sun.position.copy(mid).addScaledVector(dir, 40)
    const cam = this.sun.shadow.camera
    cam.position.copy(this.sun.position)
    cam.lookAt(mid)
    cam.updateMatrixWorld(true)
    const inv = cam.matrixWorld.clone().invert()
    const b = new THREE.Box3()
    for (const x of [nose, tail]) for (const y of [-0.4, W + 0.4]) for (const z of [-bed, top]) b.expandByPoint(this.world([x, y, z]).applyMatrix4(inv))
    cam.left = b.min.x - 0.3; cam.right = b.max.x + 0.3; cam.bottom = b.min.y - 0.3; cam.top = b.max.y + 0.3
    cam.near = -b.max.z - 3; cam.far = -b.min.z + 14
    cam.updateProjectionMatrix()
    this.touch()
  }

  setCargo(items: Item[], groups: Group[], colors: string[], morph: boolean) {
    this.cargo.set(items, groups, colors, this.layout.hold, morph)
    this.hovered = -1
    this.touch()
  }

  /** Something that casts shadows moved. */
  touch() {
    this.renderer.shadowMap.needsUpdate = true
    this.invalidate()
  }

  world(p: V3) { return this.hold.localToWorld(new THREE.Vector3(...p)) }

  pin(p: Pin) {
    this.pins.add(p)
    this.invalidate()
    return () => { this.pins.delete(p) }
  }

  // ------------------------------------------------------------------ camera

  fly(view: ViewName | Shot, time = 0.9) {
    this.view = view
    const to = this.pose(view)
    if (time <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.apply(to); this.flight = null } else this.flight = { t: 0, time, from: this.current(), to }
    this.invalidate()
  }

  private current(): Pose {
    return { eye: this.camera.position.clone(), look: this.controls.target.clone(), fov: this.camera.fov }
  }

  private pose(view: ViewName | Shot): Pose {
    const { hold: [L, W, H], bed, nose, tail } = this.layout
    const { top, bottom, left = 0, right: side = 0 } = this.insets
    const wide = Math.max(0.3, 1 - (left + side) / this.w)
    const tall = (this.w * wide) / this.h < 1.12
    if (view === 'inside') return { eye: this.world([L + 1.5, W / 2, Math.min(1.75, H * 0.66)]), look: this.world([L * 0.35, W / 2, H * 0.4]), fov: tall ? 78 : 58 }
    const deg = Math.PI / 180
    // The plain views use a long lens, so that lengths can be compared with the painted rule.
    const lens = (widest: number) => (this.w > this.h ? (2 * Math.atan(Math.tan((widest * deg) / 2) * (this.h / this.w))) / deg : widest)
    const spec: Record<Exclude<ViewName, 'inside'>, Shot> = {
      // On a tall screen the vehicle is seen more from behind, which fills the height.
      iso: { az: tall ? 58 : 27, el: tall ? 30 : 24, fov: tall ? 30 : 24, box: tall ? [[-0.9, 0, -bed], [L, W, H]] : [[nose * 0.86, -0.6, -bed], [tail, W, H]] },
      side: { az: 0, el: 3, fov: lens(9), box: [[nose, -1.6, -bed], [tail, W, H]] },
      top: { az: 0, el: 89.4, fov: lens(5), box: [[-0.5, -1.75, 0], [L + 0.5, W + 0.15, H]] },
      rear: { az: 90, el: 4, fov: lens(16), box: [[L * 0.4, -0.2, -bed], [L, W + 0.2, H]] },
    }
    const s = typeof view === 'string' ? spec[view] : view
    const eye = new THREE.Vector3(Math.sin(s.az * deg) * Math.cos(s.el * deg), Math.sin(s.el * deg), Math.cos(s.az * deg) * Math.cos(s.el * deg))
    const right = new THREE.Vector3(Math.cos(s.az * deg), 0, -Math.sin(s.az * deg))
    const up = eye.clone().cross(right)
    const c = this.world([(s.box[0][0] + s.box[1][0]) / 2, (s.box[0][1] + s.box[1][1]) / 2, (s.box[0][2] + s.box[1][2]) / 2])
    const free = Math.max(0.4, 1 - (top + bottom) / this.h)
    const lift = (bottom - top) / this.h, shift = (left - side) / this.w
    const full = Math.tan((s.fov * deg) / 2)
    const ty = full * free, tx = full * (this.w / this.h) * wide
    const room = tall ? 0.94 : 0.92
    // Shift the target until the picture is centred, then step back until all corners fit.
    let dist = 10
    for (let k = 0; k < 6; k++) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, need = 0
      for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
        const p = this.world([s.box[x][0], s.box[y][1], s.box[z][2]]).sub(c)
        const d = dist - p.dot(eye)
        const px = p.dot(right), py = p.dot(up)
        x0 = Math.min(x0, px / d); x1 = Math.max(x1, px / d)
        y0 = Math.min(y0, py / d); y1 = Math.max(y1, py / d)
        need = Math.max(need, Math.abs(px) / (tx * room) + p.dot(eye), Math.abs(py) / (ty * room) + p.dot(eye))
      }
      c.addScaledVector(right, ((x0 + x1) / 2) * dist).addScaledVector(up, ((y0 + y1) / 2) * dist)
      dist = need
    }
    c.addScaledVector(up, -lift * full * dist).addScaledVector(right, -shift * full * (this.w / this.h) * dist)
    return { eye: c.clone().addScaledVector(eye, dist), look: c, fov: s.fov }
  }

  private apply(p: Pose) {
    this.camera.fov = p.fov
    this.camera.position.copy(p.eye)
    this.controls.target.copy(p.look)
    this.camera.lookAt(p.look)
    this.clip()
  }

  private clip() {
    const d = this.camera.position.distanceTo(this.controls.target)
    this.camera.near = Math.max(0.08, d - 24)
    this.camera.far = d + 46
    this.camera.updateProjectionMatrix()
  }

  // ------------------------------------------------------------------ pointer

  /** Ray through a point of the canvas, in hold coordinates. */
  ray(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect()
    const c = new THREE.Raycaster()
    c.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera)
    return c.ray.applyMatrix4(this.hold.matrixWorld.clone().invert())
  }

  private down: { x: number; y: number; t: number } | null = null
  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY, t: e.timeStamp } }
  private onUp = (e: PointerEvent) => {
    const d = this.down
    this.down = null
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6 && e.timeStamp - d.t < 600) this.events.onPick?.(this.cargo.pick(this.ray(e.clientX, e.clientY)), e)
  }
  private onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return
    this.pointer = { x: e.clientX, y: e.clientY }
    this.wake()
  }
  private onLeave = () => {
    this.pointer = null
    if (this.hovered !== -1) { this.hovered = -1; this.events.onHover?.(-1, 0, 0) }
  }

  // ------------------------------------------------------------------ drawing

  invalidate() { this.dirty = true; this.wake() }

  private wake() {
    if (!this.frame && !this.gone && !this.led) this.frame = requestAnimationFrame(this.loop)
  }

  private loop = (now: number) => {
    this.frame = 0
    clearTimeout(this.rest)
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016)
    this.last = now
    let more = false
    if (this.pointer && this.events.onHover) {
      const p = this.pointer
      this.pointer = null
      const hit = this.cargo.pick(this.ray(p.x, p.y))
      if (hit !== this.hovered || hit >= 0) this.events.onHover(hit, p.x, p.y)
      this.hovered = hit
    }
    if (this.flight) {
      const f = this.flight
      f.t = Math.min(1, f.t + dt / f.time)
      const k = ease(f.t)
      // Travel around the target instead of through the vehicle.
      const a = new THREE.Spherical().setFromVector3(f.from.eye.clone().sub(f.from.look))
      const b = new THREE.Spherical().setFromVector3(f.to.eye.clone().sub(f.to.look))
      let turn = b.theta - a.theta
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI
      const fov = THREE.MathUtils.lerp(f.from.fov, f.to.fov, k)
      // Keep the picture size steady while the lens changes.
      const size = (s: THREE.Spherical, v: number) => s.radius * Math.tan((v * Math.PI) / 360)
      const r = THREE.MathUtils.lerp(size(a, f.from.fov), size(b, f.to.fov), k) / Math.tan((fov * Math.PI) / 360)
      const s = new THREE.Spherical(r, THREE.MathUtils.lerp(a.phi, b.phi, k), a.theta + turn * k)
      const look = f.from.look.clone().lerp(f.to.look, k)
      this.apply({ look, eye: new THREE.Vector3().setFromSpherical(s).add(look), fov })
      if (f.t >= 1) { this.apply(f.to); this.flight = null } else more = true
      this.dirty = true
    } else if (this.controls.update(dt)) more = true
    if (this.cargo.tick(dt)) { this.renderer.shadowMap.needsUpdate = true; this.dirty = true; more = true }
    for (const f of this.tickers) if (f(dt)) { this.dirty = true; more = true }
    if (this.dirty) {
      this.dirty = false
      // Before drawing: a canvas that changes its size is empty until it is drawn again.
      this.pace(more, now)
      this.draw()
    }
    if (more || this.dirty) { this.wake(); return }
    this.last = 0
    if (this.ratio < 1) this.rest = window.setTimeout(() => { this.scale(1); this.draw() }, 180)
  }

  private draw() {
    if (!this.flight) this.clip()
    this.post.render(this.scene, this.camera)
    if (!this.pins.size) return
    this.camera.updateMatrixWorld()
    const v = new THREE.Vector3()
    const eye = this.hold.worldToLocal(this.camera.position.clone())
    for (const p of this.pins) {
      v.copy(this.world(p.at)).project(this.camera)
      const on = v.z < 1 && (!p.show || p.show(eye))
      p.el.style.visibility = on ? 'visible' : 'hidden'
      if (on) p.el.style.transform = `translate(${(((v.x + 1) / 2) * this.w).toFixed(1)}px, ${(((1 - v.y) / 2) * this.h).toFixed(1)}px)`
    }
  }

  /** On slow machines the picture gets coarser while it moves and sharp again at rest. */
  private lastFrame = 0
  private rest = 0
  private pace(more: boolean, now: number) {
    const gap = now - this.lastFrame
    this.lastFrame = now
    if (more && gap < 400) this.slow = this.slow * 0.8 + (gap > 34 ? 0.2 : 0)
    const want = more && this.slow > 0.55 ? 0.6 : 1
    if (want < 1 && this.ratio === 1) this.scale(want)
  }

  private scale(ratio: number) {
    this.ratio = ratio
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * ratio
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(this.w, this.h, false)
    this.post.size(Math.round(this.w * dpr), Math.round(this.h * dpr))
    this.post.shade = ratio === 1
  }

  resize() {
    if (this.led) return
    const r = (this.canvas.parentElement ?? this.canvas).getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    this.w = Math.round(r.width)
    this.h = Math.round(r.height)
    this.camera.aspect = this.w / this.h
    this.scale(1)
    // A flight on its way was aimed for the old size, at first even for a canvas not laid out yet.
    if (this.view && this.model.layout) { this.apply(this.pose(this.view)); this.flight = null }
    this.clip()
    this.dirty = true
    // Draw at once: a resized canvas is blank until the next frame.
    if (this.model.layout) this.draw()
    this.wake()
  }

  /** For a stage that is not on the page, such as that of a film: pictures of a fixed size,
   *  each drawn when `shoot` is called and at no other time. */
  byHand(w: number, h: number) {
    this.led = true
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.watcher.disconnect()
    this.controls.enabled = false
    this.w = w
    this.h = h
    this.camera.aspect = w / h
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    this.post.size(w, h)
    this.post.shade = true
  }

  shoot(view: ViewName | Shot) {
    this.apply(this.pose(view))
    this.draw()
  }

  /** A still picture of a view, for reports. */
  still(view: ViewName | Pose, w: number, h: number): HTMLCanvasElement {
    const keep = { pose: this.current(), view: this.view, w: this.w, h: this.h, ratio: this.ratio }
    this.w = w
    this.h = h
    this.camera.aspect = w / h
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    this.post.size(w, h)
    this.post.shade = true
    const insets = this.insets
    this.insets = { top: 0, bottom: 0 }
    this.apply(typeof view === 'string' ? this.pose(view) : view)
    this.insets = insets
    this.renderer.shadowMap.needsUpdate = true
    this.post.render(this.scene, this.camera)
    const out = document.createElement('canvas')
    out.width = w
    out.height = h
    out.getContext('2d')!.drawImage(this.canvas, 0, 0)
    this.w = keep.w
    this.h = keep.h
    this.camera.aspect = keep.w / keep.h
    this.scale(1)
    this.apply(keep.pose)
    this.view = keep.view
    this.draw()
    return out
  }

  dispose() {
    this.gone = true
    cancelAnimationFrame(this.frame)
    clearTimeout(this.rest)
    this.watcher.disconnect()
    this.canvas.removeEventListener('pointermove', this.onMove)
    this.canvas.removeEventListener('pointerleave', this.onLeave)
    this.canvas.removeEventListener('pointerdown', this.onDown)
    this.canvas.removeEventListener('pointerup', this.onUp)
    this.controls.dispose()
    this.cargo.dispose()
    this.model.dispose()
    this.yard.dispose()
    this.post.dispose()
    this.scene.environment?.dispose()
    this.renderer.dispose()
  }
}

export interface Pose { eye: THREE.Vector3; look: THREE.Vector3; fov: number }

// Weight distribution in the 3D view: a pole through the centre of gravity, whose cross on
// the ground reaches the painted rule, and beside every axle group a column as high as its
// load with a ring at its limit.
import * as THREE from 'three'
import type { Vec3 } from '../model'
import type { V3 } from './kit'
import type { Pin, Stage } from './stage'

/** `bad`: the group carries too much, or nothing at all. */
export interface Column { group: string; x: number; empty: number; load: number; max: number; name: string; text: string; bad: boolean }
/** Lengths in mm, weights in kg. Without a load there is no centre of gravity. */
export interface Marking { cog: Vec3 | null; label: string; dark: boolean; groups: Column[] }

/** Between the wheels and the painted rule, on the side the standard views look from. */
const SIDE = -0.55
/** Height of the largest limit as a share of the height of the whole vehicle. */
const TALL = 0.6
/** Seconds for a change. */
const TIME = 0.45

interface Post { object: THREE.Group; empty: THREE.Mesh; load: THREE.Mesh; rod: THREE.Mesh; ring: THREE.Mesh; el: HTMLElement; pin: Pin; off: () => void; now: Heights; from: Heights; to: Heights }
interface Heights { x: number; empty: number; load: number; max: number }

const mix = (a: number, b: number, k: number) => a + (b - a) * k

export class Marks {
  private object = new THREE.Group()
  /** The pole with its cross on the ground. */
  private centre = new THREE.Group()
  private layer = document.createElement('div')
  private posts = new Map<string, Post>()
  private pole: { el: HTMLElement; pin: Pin; off: () => void; from: V3; now: V3; to: V3 } | null = null
  private t = 1

  // Shapes of size one, stretched to what they show.
  private tube = new THREE.CylinderGeometry(1, 1, 1, 32).rotateX(Math.PI / 2).translate(0, 0, 0.5)
  private hoop = new THREE.TorusGeometry(0.2, 0.021, 10, 40)
  private strip = new THREE.PlaneGeometry(1, 1)
  private ball = new THREE.SphereGeometry(0.085, 24, 16)
  private white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 })
  private pale = new THREE.MeshStandardMaterial({ color: '#b9c6f2', roughness: 0.75 })
  private red = new THREE.MeshStandardMaterial({ color: '#ff4a3a', roughness: 0.75 })
  private deep = new THREE.MeshStandardMaterial({ color: '#c93328', roughness: 0.75 })
  private line = new THREE.MeshBasicMaterial({ color: '#ffffff' })
  private paint = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false })
  /** Shows through the load where the pole is inside it. */
  private ghost = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthTest: false, depthWrite: false })
  private dot = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
  private stick = [new THREE.Mesh(this.tube, this.line), new THREE.Mesh(this.tube, this.ghost)]
  private cross = [new THREE.Mesh(this.strip, this.paint), new THREE.Mesh(this.strip, this.paint)]
  private heart = new THREE.Mesh(this.ball, this.dot)

  constructor(private stage: Stage) {
    this.layer.className = 'balance-marks'
    // First in the stage: over the picture, under the buttons.
    stage.canvas.before(this.layer)
    for (const m of [this.stick[1], this.heart]) m.renderOrder = 5
    this.centre.add(...this.stick, ...this.cross, this.heart)
    this.object.add(this.centre)
    stage.extras.add(this.object)
    stage.tickers.add(this.tick)
  }

  set(d: Marking) {
    const { hold: [, , H], bed } = this.stage.layout
    const scale = (TALL * (H + bed)) / Math.max(1, ...d.groups.map(g => g.max))
    for (const m of [this.white, this.line, this.paint, this.ghost, this.dot]) m.color.set(d.dark ? '#dce4ff' : '#ffffff')
    this.pale.color.set(d.dark ? '#94a5e0' : '#b9c6f2')

    for (const [k, p] of this.posts) if (!d.groups.some(g => g.group === k)) { this.drop(p); this.posts.delete(k) }
    for (const g of d.groups) {
      const to = { x: g.x / 1000, empty: Math.max(0, Math.min(g.empty, g.load)) * scale, load: Math.max(0, g.load) * scale, max: g.max * scale }
      const p = this.posts.get(g.group) ?? this.post(g.group, to)
      p.from = { ...p.now }
      p.to = to
      p.empty.material = g.bad ? this.deep : this.pale
      p.load.material = g.bad ? this.red : this.white
      this.write(p.el, g.name, g.text)
      p.el.classList.toggle('over', g.bad)
    }
    const at = d.cog?.map(v => v / 1000) as V3 | undefined
    if (!this.pole) {
      const start: V3 = at ?? [0, 0, 0], [el, pin, off] = this.label('cog', [start[0], start[1], H + 0.55], () => this.centre.visible)
      this.pole = { el, pin, off, from: start, now: start, to: start }
    }
    // It appears where it belongs and only then starts to travel.
    this.pole.from = at && !this.centre.visible ? at : [...this.pole.now]
    this.pole.to = at ?? this.pole.now
    this.centre.visible = !!at
    this.write(this.pole.el, d.label, '')
    this.t = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
    if (this.t) this.place(1)
    this.stage.invalidate()
  }

  dispose() {
    for (const p of this.posts.values()) this.drop(p)
    this.posts.clear()
    this.pole?.off()
    this.stage.tickers.delete(this.tick)
    this.object.removeFromParent()
    this.layer.remove()
    for (const g of [this.tube, this.hoop, this.strip, this.ball]) g.dispose()
    for (const m of [this.white, this.pale, this.red, this.deep, this.line, this.paint, this.ghost, this.dot]) m.dispose()
    this.stage.touch()
  }

  private tick = (dt: number) => {
    const moving = this.t < 1 && !!this.pole
    if (moving) {
      this.t = Math.min(1, this.t + dt / TIME)
      this.place(1 - Math.pow(1 - this.t, 3))
    }
    this.spread()
    return moving && this.t < 1
  }

  /** On the screen labels make way for each other, for the buttons and for the edges. */
  private spread() {
    if (!this.pole) return
    const { canvas, camera, hold, insets } = this.stage, W = canvas.clientWidth, H = canvas.clientHeight
    camera.updateMatrixWorld()
    const eye = hold.worldToLocal(camera.position.clone()), done: { x: number; y: number; w: number }[] = []
    // A column without its label is just a stick.
    for (const { object, pin } of this.posts.values()) if (object.visible !== pin.show!(eye)) { object.visible = !object.visible; this.stage.touch() }
    const labels = [...this.posts.values(), this.pole].filter(p => p.pin.show!(eye)).map(({ el, pin }) => {
      const v = this.stage.world(pin.at).project(camera)
      return { text: el.firstElementChild as HTMLElement, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H }
    })
    // From the lowest one up, so that a label only ever has to move up.
    for (const { text, x: px, y: py } of labels.sort((a, b) => b.y - a.y)) {
      const w = text.offsetWidth, h = text.offsetHeight
      const x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, px))
      let y = Math.max(insets.top + h, py)
      for (const d of done) if (Math.abs(d.x - x) < (d.w + w) / 2 + 3 && Math.abs(d.y - y) < h + 3) y = d.y - h - 3
      done.push({ x, y, w })
      text.style.visibility = px < 0 || px > W ? 'hidden' : ''
      text.style.transform = `translate(calc(-50% + ${(x - px).toFixed(1)}px), calc(-100% + ${(y - py).toFixed(1)}px))`
    }
  }

  /** Everything `k` of the way from the last picture to the next one. */
  private place(k: number) {
    const { hold: [, W, H], bed } = this.stage.layout
    for (const p of this.posts.values()) {
      const n = p.now
      for (const f of ['x', 'empty', 'load', 'max'] as const) n[f] = mix(p.from[f], p.to[f], k)
      p.object.position.set(n.x, SIDE, -bed)
      const size = (m: THREE.Mesh, r: number, from: number, to: number) => { m.visible = to - from > 1e-4; m.scale.set(r, r, Math.max(1e-4, to - from)); m.position.z = from }
      size(p.empty, 0.115, 0, n.empty)
      size(p.load, 0.115, n.empty, n.load)
      size(p.rod, 0.013, n.load, n.max)
      p.ring.position.z = n.max
      p.pin.at = [n.x, SIDE, Math.max(n.load, n.max) - bed + 0.24]
    }
    const c = this.pole!
    c.now = [0, 1, 2].map(i => mix(c.from[i], c.to[i], k)) as V3
    const [x, y, z] = c.now, top = H + 0.5
    for (const m of this.stick) { m.scale.set(0.016, 0.016, top + bed); m.position.set(x, y, -bed) }
    this.heart.position.set(x, y, z)
    // One arm along the vehicle, the other out to the edge of the painted rule at y = -1.
    const [along, across] = this.cross, far = Math.min(W, y + 0.45)
    along.scale.set(0.9, 0.035, 1)
    along.position.set(x, y, 0.012 - bed)
    across.scale.set(0.035, far + 1, 1)
    across.position.set(x, (far - 1) / 2, 0.012 - bed)
    c.pin.at = [x, y, top + 0.04]
    this.stage.touch()
  }

  private post(name: string, to: Heights): Post {
    const object = new THREE.Group(), start = { x: to.x, empty: 0, load: 0, max: to.max }
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; object.add(o); return o }
    const [el, pin, off] = this.label(name, [to.x, SIDE, 0], eye => {
      // From the back all columns stand in one line and their labels on top of each other,
      // from the other side the vehicle is in the way.
      const { hold: [L, W] } = this.stage.layout
      return W / 2 - eye.y > 0.35 * Math.abs(eye.x - L / 2)
    })
    const p: Post = { object, empty: mesh(this.tube, this.pale), load: mesh(this.tube, this.white), rod: mesh(this.tube, this.line), ring: mesh(this.hoop, this.white), el, pin, off, now: start, from: start, to }
    // On the goods behind it the shadow of the ring would look like a stain.
    p.ring.castShadow = false
    this.object.add(object)
    this.posts.set(name, p)
    return p
  }

  private drop(p: Post) {
    p.off()
    p.el.remove()
    p.object.removeFromParent()
  }

  private label(kind: string, at: V3, show: (eye: THREE.Vector3) => boolean): [HTMLElement, Pin, () => void] {
    const el = document.createElement('div')
    el.className = `balance-mark ${kind}`
    el.append(document.createElement('span'))
    this.layer.append(el)
    const pin: Pin = { at, el, show }
    return [el, pin, this.stage.pin(pin)]
  }

  private write(el: HTMLElement, name: string, text: string) {
    const i = document.createElement('i'), b = document.createElement('b')
    i.textContent = name
    b.textContent = text
    el.firstElementChild!.replaceChildren(...(text ? [i, b] : [i]))
  }
}

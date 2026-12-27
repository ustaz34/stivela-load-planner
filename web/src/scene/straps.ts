// Lashing straps in the 3D view: webbing 50 mm wide from the side rail up over the goods and
// down again, ratchets on alternating sides, a number on every strap. When they first appear
// they are thrown over one after the other, from the front wall to the doors.
import * as THREE from 'three'
import { Kit, type V3 } from './kit'
import type { Pin, Stage } from './stage'

/** Knots in metres of the hold; a strap belongs to a section of the load. */
export interface Webbing { part: number; knots: V3[] }
export interface Lashing {
  straps: Webbing[]
  /** Straps around the front of the goods, drawn back on both sides. */
  loops: V3[][]
  colour: string
  /** Section whose straps stand out; null: all alike. */
  part: number | null
}

const WIDE = 0.05
/** How far the webbing keeps off the goods, and the steps of a bend. */
const OFF = 0.012, STEPS = 4
/** Under the webbing lies a dark seam that sets it off from goods of a similar colour. */
const SEAM = 0.09, UNDER = 0.004
/** Seconds until all straps are thrown over. */
const TIME = 1.2

interface Tag { el: HTMLElement; pin: Pin; off: () => void; part: number }

export class Straps {
  private object = new THREE.Group()
  private layer = document.createElement('div')
  private web = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide })
  private faint = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.3 })
  private steel = new THREE.MeshStandardMaterial({ color: '#e6ebf7', roughness: 0.4, metalness: 0.35 })
  private band = new THREE.Mesh(new THREE.BufferGeometry(), [this.web, this.faint])
  private dark = [0.45, 0.12].map(opacity => new THREE.MeshBasicMaterial({ color: '#0b1030', transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }))
  private seam = new THREE.Mesh(new THREE.BufferGeometry(), this.dark)
  private ratchet = ratchet(this.steel)
  private gear: THREE.InstancedMesh | null = null
  private tags: Tag[] = []
  private seen = new Set<Pin>()
  /** Vertices up to the end of every strap. */
  private ends: number[] = []
  private parts: number[] = []
  private t = 1
  private fresh = true

  constructor(private stage: Stage) {
    this.layer.className = 'lashing-marks'
    // First in the stage: over the picture, under the buttons.
    stage.canvas.before(this.layer)
    this.band.castShadow = this.band.receiveShadow = true
    this.band.frustumCulled = this.seam.frustumCulled = false
    this.object.add(this.band, this.seam)
    stage.extras.add(this.object)
    stage.tickers.add(this.tick)
  }

  /** Straps are on the stage. */
  get busy() { return this.ends.length > 0 || this.band.geometry.hasAttribute('position') }

  set(d: Lashing) {
    this.clear()
    const pos: number[] = [], nor: number[] = [], under: number[] = [], places: THREE.Matrix4[] = []
    const both = (knots: V3[], out: THREE.Vector3[]) => { lay(knots, out, WIDE, OFF, pos, nor); lay(knots, out, SEAM, UNDER, under) }
    this.parts = d.straps.map(s => s.part)
    this.ends = d.straps.map(({ knots }, i) => {
      // Seen along the vehicle the webbing goes clockwise around the goods.
      const out = knots.slice(1).map((b, k) => new THREE.Vector3(0, knots[k][2] - b[2], b[1] - knots[k][1]).normalize())
      both(knots, out)
      const k = i % 2 ? knots.length - 2 : 0, low = new THREE.Vector3(...knots[i % 2 ? knots.length - 1 : 0]), up = new THREE.Vector3(...knots[i % 2 ? k : 1]).sub(low)
      const y = up.clone().normalize(), z = out[k], at = low.addScaledVector(up, Math.min(0.45, 1.05 / up.length())).addScaledVector(z, 0.004)
      places.push(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(at))
      return pos.length / 3
    })
    for (const knots of d.loops) both(knots, [new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)])
    this.band.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    this.band.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    this.seam.geometry.setAttribute('position', new THREE.Float32BufferAttribute(under, 3))
    if (places.length) {
      this.gear = new THREE.InstancedMesh(this.ratchet, this.steel, places.length)
      places.forEach((m, i) => this.gear!.setMatrixAt(i, m))
      this.gear.castShadow = true
      this.gear.frustumCulled = false
      this.object.add(this.gear)
    }
    d.straps.forEach(({ knots, part }, i) => {
      const el = document.createElement('div'), text = document.createElement('span')
      el.className = 'lashing-mark'
      text.textContent = String(i + 1)
      el.append(text)
      this.layer.append(el)
      const top = Math.max(...knots.map(k => k[2])), high = knots.filter(k => k[2] === top)
      const pin: Pin = { at: [knots[0][0], (high[0][1] + high[high.length - 1][1]) / 2, top + 0.03], el, show: () => this.seen.has(pin) }
      this.tags.push({ el, pin, off: this.stage.pin(pin), part })
    })
    this.mark(d.part, d.colour)
    this.t = this.fresh && places.length && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1
    this.fresh = false
    this.reveal()
  }

  /** Lets the straps of one section stand out. */
  mark(part: number | null, colour: string) {
    // A little light of its own keeps the thin webbing visible on dark goods.
    for (const m of [this.web, this.faint]) { m.color.set(colour); m.emissive.set(colour); m.emissiveIntensity = 0.45 }
    const g = this.band.geometry, total = g.getAttribute('position')?.count ?? 0
    g.clearGroups()
    let from = 0
    this.ends.forEach((end, i) => {
      const look = part !== null && this.parts[i] !== part ? 1 : 0, last = g.groups[g.groups.length - 1]
      if (last?.materialIndex === look) last.count = end - last.start
      else g.addGroup(from, end - from, look)
      from = end
    })
    if (total > from) g.addGroup(from, total - from, part === null ? 0 : 1)
    this.seam.geometry.groups = g.groups
    for (const t of this.tags) t.el.classList.toggle('on', part !== null && t.part === part)
    this.stage.invalidate()
  }

  dispose() {
    this.clear()
    this.stage.tickers.delete(this.tick)
    this.object.removeFromParent()
    this.layer.remove()
    for (const g of [this.band.geometry, this.seam.geometry, this.ratchet]) g.dispose()
    for (const m of [this.web, this.faint, this.steel, ...this.dark]) m.dispose()
    this.stage.touch()
  }

  private clear() {
    for (const t of this.tags) { t.off(); t.el.remove() }
    this.tags = []
    this.gear?.removeFromParent()
    this.gear?.dispose()
    this.gear = null
  }

  private tick = (dt: number) => {
    const moving = this.t < 1
    if (moving) {
      this.t = Math.min(1, this.t + dt / TIME)
      this.reveal()
    }
    this.thin()
    return moving && this.t < 1
  }

  /** As much of the webbing as is thrown over by now. */
  private reveal() {
    const total = this.band.geometry.getAttribute('position').count, now = Math.floor((total * this.t) / 6) * 6
    for (const m of [this.band, this.seam]) m.geometry.setDrawRange(0, this.t < 1 ? now : Infinity)
    if (this.gear) this.gear.count = this.ends.filter(e => e <= now).length
    this.stage.touch()
  }

  /** Numbers that would cover each other are left out; those of the chosen section and those
   *  close to the viewer stay. */
  private thin() {
    const { canvas, camera } = this.stage, W = canvas.clientWidth, H = canvas.clientHeight, done: [number, number][] = []
    this.seen.clear()
    camera.updateMatrixWorld()
    const near = this.tags.slice(0, this.gear?.count ?? 0).map(t => {
      const p = this.stage.world(t.pin.at), far = p.distanceTo(camera.position) - (t.el.classList.contains('on') ? 1e3 : 0)
      p.project(camera)
      return { t, far, x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H }
    }).sort((a, b) => a.far - b.far)
    for (const { t, x, y } of near) {
      if (done.some(d => Math.abs(d[0] - x) < 26 && Math.abs(d[1] - y) < 22)) continue
      done.push([x, y])
      this.seen.add(t.pin)
    }
  }
}

/** Lays a band along the knots, `off` the goods; `out` points away from the goods on every
 *  stretch between two knots. Bends are as wide as they can be without cutting a corner. */
function lay(knots: V3[], out: THREE.Vector3[], wide: number, off: number, pos: number[], nor?: number[]) {
  const last = knots.length - 1, line: { p: THREE.Vector3; n: THREE.Vector3 }[] = []
  const P = knots.map((k, i) => (i && i < last ? new THREE.Vector3(...k).addScaledVector(out[i - 1], off).addScaledVector(out[i], off) : new THREE.Vector3(...k)))
  P.forEach((p, i) => {
    if (!i || i === last) { line.push({ p, n: out[i ? last - 1 : 0] }); return }
    const a = P[i - 1].clone().sub(p), b = P[i + 1].clone().sub(p), r = Math.min(off * 3.75, a.length() / 2, b.length() / 2)
    a.setLength(r).add(p)
    b.setLength(r).add(p)
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS
      line.push({ p: a.clone().lerp(p, t).lerp(p.clone().lerp(b, t), t), n: out[i - 1].clone().lerp(out[i], t).normalize() })
    }
  })
  const side = line.map(({ n }, i) => line[Math.min(line.length - 1, i + 1)].p.clone().sub(line[Math.max(0, i - 1)].p).cross(n).setLength(wide / 2))
  for (let i = 1; i < line.length; i++) {
    const [a, b, s, t] = [line[i - 1], line[i], side[i - 1], side[i]]
    for (const [q, w, sign] of [[a, s, -1], [a, s, 1], [b, t, 1], [a, s, -1], [b, t, 1], [b, t, -1]] as const) {
      pos.push(q.p.x + w.x * sign, q.p.y + w.y * sign, q.p.z + w.z * sign)
      nor?.push(q.n.x, q.n.y, q.n.z)
    }
  }
}

/** A ratchet, a little larger than life so that it can be made out: x across the webbing, y
 *  up along it, z away from the goods. */
function ratchet(m: THREE.Material) {
  const k = new Kit<'steel'>()
  for (const s of [-1, 1]) k.box('steel', [s * 0.041 - 0.004, -0.055, 0], [s * 0.041 + 0.004, 0.06, 0.036])
  k.rod('steel', [-0.045, 0, 0.022], [0.045, 0, 0.022], 0.015, 12)
  k.box('steel', [-0.033, 0.01, 0.034], [0.033, 0.16, 0.05], 0.004)
  k.box('steel', [-0.03, -0.09, 0.002], [0.03, -0.03, 0.009])
  let g!: THREE.BufferGeometry
  k.build({ steel: m }, (_, mesh) => { g = mesh.geometry })
  return g
}

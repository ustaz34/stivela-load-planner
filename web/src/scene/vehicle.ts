// Vehicles built from their measurements, like white paper models standing on the blueprint.
// Walls exist only as sheets facing inwards: from any side the near wall is absent and the
// far wall closes the picture. What is taken away stays as a thin white outline.
import * as THREE from 'three'
import type { Vehicle } from '../model'
import { Kit, type V3 } from './kit'
import { layoutOf, MM, type Layout, type Wheel } from './layout'

type Look =
  | 'paper' | 'shade' | 'ink' | 'glass' | 'tyre' | 'rim' | 'paint' | 'floor'
  | 'board' | 'curtain' | 'panel' | 'alu' | 'steel' | 'roof' | 'lamp' | 'tail' | 'blocked' | 'frame' | 'cage'

// ---------------------------------------------------------------- running gear

function wheels(k: Kit<Look>, lay: Layout) {
  const W = lay.hold[1]
  for (const w of lay.wheels) {
    const z = w.r - lay.bed
    for (const side of [-1, 1]) {
      const out = W / 2 + side * 1.24
      tyre(k, w, w.x, out - side * w.w / 2, z)
      if (w.dual) tyre(k, w, w.x, out - side * (w.w * 1.5 + 0.03), z)
      rim(k, w, w.x, out, z, side)
    }
    k.rod('ink', [w.x, W / 2 - 1, z], [w.x, W / 2 + 1, z], 0.07, 12)
  }
}

function tyre(k: Kit<Look>, w: Wheel, x: number, y: number, z: number) {
  const h = w.w / 2, R = w.r, b = R * 0.56
  const p = [[b, -h + 0.03], [b + 0.05, -h + 0.004], [R - 0.07, -h], [R - 0.02, -h + 0.025], [R, -h + 0.06]]
  for (const g of [-0.45, 0, 0.45]) p.push([R, g * h - 0.007], [R - 0.014, g * h - 0.005], [R - 0.014, g * h + 0.005], [R, g * h + 0.007])
  p.push([R, h - 0.06], [R - 0.02, h - 0.025], [R - 0.07, h], [b + 0.05, h - 0.004], [b, h - 0.03])
  k.add('tyre', new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), 40).translate(x, y, z))
}

/** The visible face of the wheel. `dish` > 0 sinks the disc, < 0 lets it bulge out. */
function rim(k: Kit<Look>, w: Wheel, x: number, out: number, z: number, side: number) {
  const b = w.r * 0.57
  const deep = Math.max(0, w.dish) * w.w * 0.42
  const hub = w.dish < 0 ? 0.03 : -deep + 0.09
  const pts: [number, number][] = [
    [b, -0.05], [b, -0.018], [b - 0.018, -0.012], [b - 0.03, -0.03],
    [b - 0.045, -0.03 - deep], [b * 0.62, -0.035 - deep + (w.dish < 0 ? 0.03 : 0)], [b * 0.42, hub - 0.04], [b * 0.36, hub], [b * 0.3, hub + 0.012], [0, hub + 0.014],
  ]
  const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 40)
  if (side < 0) g.rotateX(Math.PI)
  k.add('rim', doubleSided(g).translate(x, out, z))
  const at = -0.03 - deep + (w.dish < 0 ? 0.03 : 0.004)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const c = new THREE.CylinderGeometry(b * 0.085, b * 0.085, 0.012, 10)
    k.add('ink', c.translate(x + Math.cos(a) * b * 0.72, out + side * at, z + Math.sin(a) * b * 0.72))
    const n = new THREE.CylinderGeometry(b * 0.045, b * 0.045, 0.03, 6)
    const c2 = a + Math.PI / 10
    k.add('shade', n.translate(x + Math.cos(c2) * b * 0.54, out + side * (at + 0.012), z + Math.sin(c2) * b * 0.54))
  }
}

function doubleSided(g: THREE.BufferGeometry) {
  const a = g.toNonIndexed()
  const p = a.getAttribute('position').array as Float32Array
  const n = a.getAttribute('normal').array as Float32Array
  const P = new Float32Array(p.length * 2), N = new Float32Array(n.length * 2)
  P.set(p); N.set(n)
  for (let i = 0; i < p.length; i += 9) for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) {
    P[p.length + i + j * 3 + c] = p[i + (2 - j) * 3 + c]
    N[p.length + i + j * 3 + c] = -n[i + (2 - j) * 3 + c]
  }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', new THREE.BufferAttribute(P, 3))
  o.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  return o
}

function mudguard(k: Kit<Look>, x: number, y0: number, y1: number, z: number, r: number, from = 0.15, to = Math.PI - 0.15) {
  const s = new THREE.Shape()
  s.absarc(x, z, r + 0.022, from, to, false)
  s.absarc(x, z, r, to, from, true)
  k.profile('shade', s, y0, y1)
}

// ---------------------------------------------------------------- cabs

interface CabSpec { nose: number; len: number; mid: number; width: number; road: number; roof: number; axle: number; r: number }

/** Cab-over truck cab from its side outline. */
function cab(k: Kit<Look>, c: CabSpec) {
  const y0 = c.mid - c.width / 2, y1 = c.mid + c.width / 2
  const X = (u: number) => c.nose + u
  const Z = (v: number) => c.road + v
  const lip = 0.37
  const arch = c.r + 0.09
  const d = Math.asin(Math.max(0, c.r - lip) / arch)
  const glassTop = Math.min(2.82, c.roof - 0.2)
  const B = 0.13
  const s = new THREE.Shape()
  s.moveTo(X(0.14), Z(lip - 0.03))
  s.lineTo(c.axle - arch * Math.cos(d), Z(lip))
  s.absarc(c.axle, Z(c.r), arch, Math.PI + d, -d, true)
  s.lineTo(X(c.len), Z(lip + 0.05))
  s.lineTo(X(c.len), Z(c.roof - 0.12))
  s.quadraticCurveTo(X(c.len), Z(c.roof), X(c.len - 0.12), Z(c.roof))
  s.lineTo(X(1.2), Z(c.roof))
  s.quadraticCurveTo(X(0.56), Z(c.roof - 0.01), X(0.31), Z(glassTop))
  s.lineTo(X(0.075), Z(1.62))
  s.quadraticCurveTo(X(0), Z(1.5), X(0), Z(1.32))
  s.lineTo(X(0), Z(0.56))
  s.quadraticCurveTo(X(0), Z(lip - 0.03), X(0.14), Z(lip - 0.03))
  k.profile('paper', s, y0, y1, B, 5)

  // Windscreen, a hand's breadth narrower than the cab.
  const lean = (0.31 - 0.075) / (glassTop - 1.62)
  const at = (v: number) => X(0.075 + (v - 1.62) * lean)
  const g = new THREE.Shape()
  g.moveTo(at(1.68) - 0.012, Z(1.68)); g.lineTo(at(glassTop - 0.05) - 0.012, Z(glassTop - 0.05))
  g.lineTo(at(glassTop - 0.05) + 0.05, Z(glassTop - 0.05)); g.lineTo(at(1.68) + 0.05, Z(1.68))
  k.profile('glass', g, y0 + B + 0.01, y1 - B - 0.01)
  for (const y of [c.mid - 0.45, c.mid + 0.35]) k.rod('ink', [at(1.7) - 0.03, y - 0.28, Z(1.7)], [at(1.98) - 0.03, y + 0.28, Z(1.98)], 0.009, 6)
  k.box('shade', [at(glassTop) - 0.2, y0 + 0.16, Z(glassTop - 0.03)], [at(glassTop) + 0.05, y1 - 0.16, Z(glassTop + 0.05)], 0.02)

  // Front: grille, lamps, bumper.
  for (let i = 0; i < 5; i++) k.box('ink', [X(-0.01), c.mid - 0.74, Z(0.86 + i * 0.105)], [X(0.03), c.mid + 0.74, Z(0.92 + i * 0.105)], 0.012)
  k.box('shade', [X(-0.045), y0 + 0.1, Z(0.29)], [X(0.32), y1 - 0.1, Z(0.55)], 0.05)
  k.box('ink', [X(-0.052), c.mid - 0.42, Z(0.35)], [X(-0.03), c.mid + 0.42, Z(0.46)], 0.008)
  for (const [a, b] of [[y0 + 0.15, y0 + 0.52], [y1 - 0.52, y1 - 0.15]]) {
    k.box('ink', [X(-0.014), a - 0.02, Z(0.6)], [X(0.04), b + 0.02, Z(0.79)], 0.02)
    k.box('lamp', [X(-0.022), a + 0.01, Z(0.63)], [X(0.03), b - 0.01, Z(0.76)], 0.014)
  }

  // Sides: window, door, steps, mirror.
  for (const [y, o] of [[y0, -1], [y1, 1]] as const) {
    const w = new THREE.Shape()
    const top = Math.min(2.64, glassTop - 0.12)
    const lx = (v: number) => at(v) + 0.27
    w.moveTo(lx(1.76), Z(1.76)); w.lineTo(lx(top), Z(top)); w.lineTo(X(1.28), Z(top)); w.lineTo(X(1.28), Z(1.76))
    k.profile('glass', w, Math.min(y, y + o * 0.008), Math.max(y, y + o * 0.008))
    const e = y + o * 0.004
    k.seam([X(0.33), e, Z(1.02)], [at(1.62) + 0.21, e, Z(1.64)], [lx(top) - 0.05, e, Z(top + 0.07)], [X(1.35), e, Z(top + 0.07)], [X(1.35), e, Z(1.02)], [X(0.33), e, Z(1.02)])
    k.seam([X(0.2), e, Z(1.6)], [X(c.len - 0.14), e, Z(1.6)])
    k.box('ink', [X(1.08), y - 0.012, Z(1.45)], [X(1.26), y + 0.012, Z(1.49)], 0.006)
    for (const v of [0.52, 0.8]) k.box('ink', [X(0.3), y - 0.01, Z(v)], [X(0.3 + 0.4), y + 0.01, Z(v + 0.05)], 0.006)
    const m0 = y + o * 0.05, m1 = y + o * 0.29
    k.box('paper', [X(0.2), Math.min(m0, m1), Z(1.95)], [X(0.35), Math.max(m0, m1), Z(2.52)], 0.045)
    k.box('ink', [X(0.345), Math.min(m0, m1) + 0.03, Z(1.99)], [X(0.355), Math.max(m0, m1) - 0.03, Z(2.48)])
    k.rod('ink', [X(0.27), y - o * 0.06, Z(2.44)], [X(0.27), y + o * 0.12, Z(2.44)], 0.016, 8)
    k.rod('ink', [X(0.27), y - o * 0.06, Z(2.04)], [X(0.27), y + o * 0.12, Z(2.04)], 0.016, 8)
  }
}

function tractor(k: Kit<Look>, lay: Layout, kingpin: number) {
  const W = lay.hold[1], mid = W / 2, road = -lay.bed
  const steer = lay.wheels[0], drives = lay.wheels.filter(w => w.dual)
  const rear = Math.max(...drives.map(w => w.x)), first = Math.min(...drives.map(w => w.x))
  const len = Math.min(2.26, -0.66 - lay.nose)
  const back = lay.nose + len
  cab(k, { nose: lay.nose, len, mid, width: 2.5, road, roof: 3.8, axle: steer.x, r: steer.r })
  // Side fairings that guide the air to the trailer.
  for (const y of [mid - 1.2, mid + 1.17]) {
    const s = new THREE.Shape()
    s.moveTo(back - 0.05, road + 1.0); s.lineTo(back + 0.34, road + 1.0); s.lineTo(back + 0.3, road + 3.4); s.lineTo(back - 0.05, road + 3.68)
    k.profile('paper', s, y, y + 0.03)
  }
  for (const y of [mid - 0.42, mid + 0.34]) k.box('ink', [back - 0.6, y, road + 0.62], [rear + 0.75, y + 0.08, road + 0.9])
  k.box('shade', [back + 0.02, mid - 0.95, road + 0.92], [first - steer.r - 0.12, mid + 0.95, road + 0.95])
  const tank0 = back - 0.02, tank1 = first - drives[0].r - 0.16
  if (tank1 - tank0 > 0.4) for (const [a, b] of [[mid - 1.22, mid - 0.56], [mid + 0.56, mid + 1.22]]) {
    k.box('rim', [tank0, a, road + 0.36], [tank1, b, road + 0.9], 0.09)
    for (const f of [0.25, 0.75]) k.box('ink', [tank0 + (tank1 - tank0) * f - 0.02, a - 0.004, road + 0.355], [tank0 + (tank1 - tank0) * f + 0.02, b + 0.004, road + 0.905], 0.02)
  }
  for (const w of drives) for (const [a, b] of [[mid - 1.25, mid - 0.6], [mid + 0.6, mid + 1.25]]) mudguard(k, w.x, a, b, road + w.r, w.r + 0.07)
  k.rod('ink', [kingpin, mid, -0.24], [kingpin, mid, -0.17], 0.46, 28)
  k.box('ink', [rear + 0.72, mid - 1.1, road + 0.62], [rear + 0.8, mid + 1.1, road + 0.76])
  for (const y of [mid - 1.08, mid + 0.8]) k.box('tail', [rear + 0.79, y, road + 0.64], [rear + 0.82, y + 0.28, road + 0.74], 0.01)
}

// ---------------------------------------------------------------- trailers and bodies

function underframe(k: Kit<Look>, lay: Layout, from: number, neck: number, skeletal: boolean) {
  const W = lay.hold[1], mid = W / 2, road = -lay.bed
  const L = Math.max(lay.hold[0], lay.tail - 0.12)
  const top = skeletal ? -0.17 : -0.03
  const axles = lay.wheels.filter(w => !w.dual && w !== lay.wheels[0])
  const s = new THREE.Shape()
  s.moveTo(from, top); s.lineTo(L - 0.12, top); s.lineTo(L - 0.12, top - 0.3); s.lineTo(neck + 0.5, top - 0.4); s.lineTo(neck, top - 0.13); s.lineTo(from, top - 0.13)
  for (const y of [mid - 0.72, mid + 0.58]) k.profile('ink', s, y, y + 0.14)
  const step = skeletal ? 2.2 : 0.62
  for (let x = from + 0.3; x < L - 0.2; x += step) k.box(skeletal ? 'ink' : 'shade', [x, 0.02, top - 0.1], [x + (skeletal ? 0.14 : 0.05), W - 0.02, top])
  // Landing gear, wound up.
  const leg = neck + 0.75
  for (const y of [mid - 0.95, mid + 0.83]) {
    k.box('shade', [leg, y, road + 0.42], [leg + 0.12, y + 0.12, top - 0.1])
    k.box('ink', [leg - 0.08, y - 0.06, road + 0.38], [leg + 0.2, y + 0.18, road + 0.42])
  }
  k.box('ink', [leg + 0.04, mid - 0.9, road + 0.72], [leg + 0.08, mid + 0.9, road + 0.76])
  const x1 = axles.length ? axles[0].x - axles[0].r - 0.2 : L - 1
  if (x1 - leg > 1.2) for (const y of [0.0, W - 0.035]) for (const v of [0.48, 0.78]) k.box('rim', [leg + 0.35, y, road + v], [x1, y + 0.035, road + v + 0.1], 0.012)
  if (!skeletal && x1 - leg > 3) {
    k.box('shade', [leg + 0.6, 0.16, road + 0.42], [leg + 2.5, W - 0.16, -0.46], 0.03)
    for (const y of [0.158, W - 0.158]) k.seam([leg + 1.55, y, road + 0.46], [leg + 1.55, y, -0.5])
  }
  for (const w of axles) for (const [a, b] of [[mid - 1.25, mid - 0.82], [mid + 0.82, mid + 1.25]]) mudguard(k, w.x, a, b, road + w.r, w.r + 0.06, 0.55, Math.PI - 0.55)
  bumper(k, lay, L - 0.02)
}

function bumper(k: Kit<Look>, lay: Layout, x: number) {
  const W = lay.hold[1], z = -lay.bed + 0.5
  k.box('rim', [x - 0.1, 0.04, z], [x, W - 0.04, z + 0.13], 0.02)
  for (const y of [0.08, W - 0.5]) {
    k.box('ink', [x - 0.02, y - 0.02, z + 0.17], [x + 0.03, y + 0.44, z + 0.33], 0.02)
    k.box('tail', [x + 0.02, y + 0.01, z + 0.2], [x + 0.042, y + 0.27, z + 0.3], 0.008)
    k.box('lamp', [x + 0.02, y + 0.29, z + 0.2], [x + 0.042, y + 0.41, z + 0.3], 0.008)
  }
}

/** Inward facing sheets on all sides but the back. */
function walls(k: Kit<Look>, [L, W, H]: V3, side: Look, front: Look, roof: Look) {
  k.sheet(side, [0, 0, 0], [0, 0, H], [L, 0, 0])
  k.sheet(side, [0, W, 0], [L, 0, 0], [0, 0, H])
  k.sheet(front, [0, 0, 0], [0, W, 0], [0, 0, H])
  k.sheet(roof, [0, 0, H], [0, W, 0], [L, 0, 0])
}

function trailer(k: Kit<Look>, v: Vehicle, lay: Layout) {
  const [L, W, H] = lay.hold
  const kingpin = v.axles.type === 'semi' ? v.axles.kingpin * MM : 1.6
  const solid = v.look === 'box' || v.look === 'reefer'
  k.box(v.look === 'reefer' ? 'alu' : 'floor', [0, 0, -0.028], [L, W, 0])
  for (const [a, b] of [[-0.036, 0], [W, W + 0.036]]) {
    k.box('paper', [-0.05, a, -0.15], [L + 0.05, b, -0.001], 0.01)
    if (!solid) for (let x = 0.5; x < L - 0.2; x += 0.65) k.box('ink', [x, a - 0.003, -0.1], [x + 0.09, b + 0.003, -0.05])
  }
  if (solid) walls(k, lay.hold, 'panel', 'panel', 'roof')
  else walls(k, lay.hold, 'curtain', 'board', 'roof')
  if (v.look === 'reefer') {
    // Cooling unit on the front wall, under the edge of the cab's air deflector.
    const y0 = W / 2 - 0.98, y1 = W / 2 + 0.98, z0 = H - 1.72, z1 = H + 0.02
    k.box('paper', [-0.47, y0, z0], [-0.05, y1, z1], 0.07)
    for (let z = z0 + 0.22; z < z0 + 0.92; z += 0.1) k.box('ink', [-0.476, y0 + 0.2, z], [-0.466, y1 - 0.2, z + 0.035])
    for (const y of [y0 - 0.004, y1 - 0.006]) for (let z = z0 + 0.3; z < z1 - 0.3; z += 0.1) k.box('ink', [-0.4, y, z], [-0.12, y + 0.01, z + 0.035])
  }
  for (const [a, b] of [[-0.036, 0.0], [W, W + 0.036]]) {
    k.box('frame', [-0.05, a, -0.02], [0, b, H + 0.1], 0.01)
    k.box('frame', [L, a, -0.02], [L + 0.07, b, H + 0.1], 0.01)
    k.box('frame', [-0.05, a, H + 0.03], [L + 0.07, b, H + 0.1], 0.01)
  }
  k.box('frame', [-0.05, -0.036, H + 0.02], [0, W + 0.036, H + 0.1], 0.01)
  k.box('frame', [L, -0.036, H], [L + 0.07, W + 0.036, H + 0.1], 0.01)
  k.box('paper', [L, -0.036, -0.16], [L + 0.07, W + 0.036, -0.005], 0.01)
  underframe(k, lay, 0.02, kingpin + 1.05, false)
  tractor(k, lay, kingpin)
}

function container(k: Kit<Look>, v: Vehicle, lay: Layout) {
  const [L, W, H] = lay.hold
  const kingpin = v.axles.type === 'semi' ? v.axles.kingpin * MM : 0.7
  k.box('floor', [0, 0, -0.028], [L, W, 0])
  corrugated(k, L, H, (x, z, o) => [x, -o, z], true)
  corrugated(k, L, H, (x, z, o) => [x, W + o, z], false)
  corrugated(k, W, H, (y, z, o) => [-o, y, z], false)
  k.sheet('steel', [0, 0, H], [0, W, 0], [L, 0, 0])
  const e = 0.045
  for (const y of [-e, W]) {
    // A hair away from the sheets, whose edges would otherwise flicker.
    k.box('paint', [-e, y, -0.15], [L + e, y + e, -0.004])
    k.box('cage', [-e, y, H + 0.003], [L + e, y + e, H + 0.06])
    k.box('cage', [-e, y + (y < 0 ? -0.004 : 0.004), -0.15], [-0.004, y + e + (y < 0 ? -0.004 : 0.004), H + 0.06])
    k.box('cage', [L, y - (y < 0 ? 0 : 0.02), -0.15], [L + 0.1, y + e + (y < 0 ? 0.02 : 0), H + 0.06])
  }
  k.box('cage', [-e, 0, H], [0, W, H + 0.06])
  k.box('cage', [L, 0, H - 0.04], [L + 0.1, W, H + 0.06])
  k.box('paint', [L, 0, -0.15], [L + 0.1, W, -0.005])
  k.box('paint', [-e, 0, -0.15], [-0.004, W, -0.004])
  for (const x of [-e - 0.004, L + 0.1 - 0.174]) for (const y of [-e - 0.004, W + e + 0.004 - 0.162]) for (const z of [-0.16, H + 0.065 - 0.118]) {
    const top = z > 0
    // Upper castings would reach into the hold: only their outer shell is drawn.
    const yy: [number, number] = y < 0 ? [y, top ? 0 : y + 0.162] : [top ? W : y, y + 0.162]
    k.box('paint', [x, yy[0], z], [x + 0.178, yy[1], z + 0.118 - (top ? 0 : 0.0)], 0.008)
    const f = y < 0 ? yy[0] - 0.002 : yy[1] - 0.004
    k.box('ink', [x + 0.05, f, z + 0.035], [x + 0.128, f + 0.006, z + 0.085], 0.002)
  }
  underframe(k, lay, -0.05, Math.max(kingpin + 1.05, 1.2), true)
  tractor(k, lay, kingpin)
}

/** Trapezoidal steel sheet; `place` maps (along, up, outwards) into the hold. */
function corrugated(k: Kit<Look>, len: number, H: number, place: (a: number, z: number, out: number) => V3, flip: boolean) {
  const n = Math.max(2, Math.round(len / 0.278))
  const p = len / n
  const cut = [0, 0.26, 0.5, 0.76, 1]
  const out = [0, 0, 0.036, 0.036, 0]
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    const a = place((i + cut[j]) * p, 0, out[j]), b = place((i + cut[j + 1]) * p, 0, out[j + 1])
    const u: V3 = [b[0] - a[0], b[1] - a[1], 0]
    if (flip) k.sheet('steel', a, [0, 0, H], u)
    else k.sheet('steel', a, u, [0, 0, H])
  }
}

function boxBody(k: Kit<Look>, lay: Layout, look: Vehicle['look']) {
  const [L, W, H] = lay.hold, mid = W / 2, road = -lay.bed
  k.box('floor', [0, 0, -0.028], [L, W, 0])
  const side = look === 'tilt' ? 'curtain' : look ? 'panel' : 'board'
  walls(k, lay.hold, side, look === 'tilt' || !look ? 'board' : 'panel', 'roof')
  for (const [a, b] of [[-0.045, 0], [W, W + 0.045]]) {
    k.box('paper', [-0.05, a, -0.16], [L + 0.06, b, -0.001], 0.012)
    k.box('frame', [-0.05, a, -0.02], [0, b, H + 0.07], 0.012)
    k.box('frame', [L, a, -0.02], [L + 0.06, b, H + 0.07], 0.012)
    k.box('frame', [-0.05, a, H + 0.01], [L + 0.06, b, H + 0.07], 0.012)
  }
  for (const x of [-0.05, L]) k.box('frame', [x, -0.045, H + (x < 0 ? 0.01 : 0)], [x + 0.055, W + 0.045, H + 0.07], 0.012)
  k.box('paper', [L, -0.045, -0.16], [L + 0.06, W + 0.045, -0.005], 0.012)
  const front = lay.wheels.filter(w => !w.dual), rear = lay.wheels.filter(w => w.dual)
  const len = Math.min(2.3, -0.1 - lay.nose)
  cab(k, { nose: lay.nose, len, mid, width: Math.min(2.5, W + 0.06), road, roof: Math.min(3.1, Math.max(2.75, H + lay.bed - 0.25)), axle: front[0].x, r: front[0].r })
  for (const y of [mid - 0.43, mid + 0.35]) k.box('ink', [lay.nose + 0.6, y, -0.42], [L - 0.05, y + 0.08, -0.16])
  for (let x = 0.3; x < L; x += 0.8) k.box('shade', [x, 0.02, -0.16], [x + 0.06, W - 0.02, -0.03])
  const a = Math.max(0.15, front[front.length - 1].x + front[0].r + 0.4), b = Math.min(...rear.map(w => w.x)) - rear[0].r - 0.2
  if (b - a > 0.9) {
    k.box('rim', [a, 0.03, road + 0.42], [Math.min(a + 1.1, b), 0.58, road + 0.9], 0.08)
    for (const y of [0.0, W - 0.035]) for (const v of [0.46, 0.76]) k.box('rim', [y > 0.5 ? a : Math.min(a + 1.25, b), y, road + v], [b, y + 0.035, road + v + 0.1], 0.012)
  }
  for (const w of rear) for (const [p, q] of [[mid - 1.24, mid - 0.62], [mid + 0.62, mid + 1.24]]) mudguard(k, w.x, p, q, road + w.r, w.r + 0.06)
  bumper(k, lay, L + 0.02)
}

function van(k: Kit<Look>, lay: Layout) {
  const [L, W, H] = lay.hold, mid = W / 2, road = -lay.bed
  const half = W / 2 + 0.11
  const y0 = mid - half, y1 = mid + half
  k.box('floor', [0, 0, -0.024], [L, W, 0])
  walls(k, lay.hold, 'board', 'board', 'roof')
  const f = lay.wheels[0], r = lay.wheels[1]
  // Sills with cut-outs for the rear wheels.
  const s = new THREE.Shape()
  const arch = r.r + 0.06
  s.moveTo(-0.1, road + 0.26); s.lineTo(r.x - arch, road + 0.26); s.absarc(r.x, road + r.r, arch, Math.PI + 0.24, -0.24, true); s.lineTo(L + 0.06, road + 0.3); s.lineTo(L + 0.06, -0.01); s.lineTo(-0.1, -0.01)
  k.profile('paper', s, y0, y0 + 0.1)
  k.profile('paper', s, y1 - 0.1, y1)
  for (const [a, b] of [[y0, 0], [W, y1]]) {
    k.box('frame', [L, a, -0.02], [L + 0.07, b, H + 0.08], 0.02)
    k.box('frame', [-0.1, a + 0.02, H + 0.02], [L + 0.07, b - 0.02, H + 0.08], 0.02)
  }
  k.box('frame', [L, y0, H], [L + 0.07, y1, H + 0.08], 0.02)
  k.box('shade', [L, y0 + 0.02, road + 0.32], [L + 0.12, y1 - 0.02, road + 0.52], 0.03)
  for (const y of [y0 - 0.002, y1 - 0.098]) k.box('tail', [L + 0.05, y, 0.25], [L + 0.075, y + 0.1, 0.72], 0.01)
  // Nose and cab.
  const X = (u: number) => lay.nose + u, Z = (v: number) => road + v
  const len = -0.02 - lay.nose, top = H + lay.bed + 0.09
  const fa = f.r + 0.06
  const c = new THREE.Shape()
  c.moveTo(X(0.1), Z(0.24))
  c.lineTo(f.x - fa * 0.97, Z(0.26)); c.absarc(f.x, Z(f.r), fa, Math.PI + 0.24, -0.24, true)
  c.lineTo(X(len), Z(0.26)); c.lineTo(X(len), Z(top))
  c.lineTo(X(Math.max(1.75, len - 0.25)), Z(top))
  c.quadraticCurveTo(X(1.5), Z(top - 0.02), X(1.3), Z(Math.min(2.12, top - 0.22)))
  c.lineTo(X(0.66), Z(1.3)); c.quadraticCurveTo(X(0.28), Z(1.2), X(0.12), Z(1.0))
  c.quadraticCurveTo(X(0), Z(0.86), X(0), Z(0.62)); c.lineTo(X(0), Z(0.38)); c.quadraticCurveTo(X(0), Z(0.24), X(0.1), Z(0.24))
  k.profile('paper', c, y0, y1, 0.1, 5)
  const gt = Math.min(2.08, top - 0.26), lean = (1.3 - 0.66) / (Math.min(2.12, top - 0.22) - 1.3)
  const at = (v: number) => X(0.66 + (v - 1.3) * lean)
  const g = new THREE.Shape()
  g.moveTo(at(1.36) - 0.012, Z(1.372)); g.lineTo(at(gt) - 0.012, Z(gt + 0.012)); g.lineTo(at(gt) + 0.05, Z(gt)); g.lineTo(at(1.36) + 0.05, Z(1.36))
  k.profile('glass', g, y0 + 0.13, y1 - 0.13)
  for (const [y, o] of [[y0, -1], [y1, 1]] as const) {
    const w = new THREE.Shape()
    w.moveTo(at(1.38) + 0.24, Z(1.38)); w.lineTo(at(gt - 0.1) + 0.16, Z(gt - 0.1)); w.lineTo(X(len - 0.18), Z(gt - 0.1)); w.lineTo(X(len - 0.18), Z(1.38))
    if (X(len - 0.18) - at(gt - 0.1) - 0.16 > 0.15) k.profile('glass', w, Math.min(y, y + o * 0.007), Math.max(y, y + o * 0.007))
    const e = y + o * 0.003
    k.seam([X(len - 0.1), e, Z(0.45)], [X(len - 0.1), e, Z(gt)])
    k.box('paper', [at(1.5) + 0.08, Math.min(y + o * 0.04, y + o * 0.24), Z(1.4)], [at(1.5) + 0.2, Math.max(y + o * 0.04, y + o * 0.24), Z(1.72)], 0.04)
  }
  k.box('ink', [X(-0.008), mid - 0.5, Z(0.6)], [X(0.03), mid + 0.5, Z(0.78)], 0.02)
  k.box('shade', [X(-0.03), y0 + 0.08, Z(0.24)], [X(0.25), y1 - 0.08, Z(0.44)], 0.05)
  for (const [a, b] of [[y0 + 0.12, y0 + 0.4], [y1 - 0.4, y1 - 0.12]]) k.box('lamp', [X(-0.005), a, Z(0.68)], [X(0.08), b, Z(0.86)], 0.03)
}

// ---------------------------------------------------------------- materials

/** Lets a material colour itself from the position in the hold. */
function drawn(m: THREE.MeshStandardMaterial, code: string) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vH;
float line(float x, float w) { float a = fwidth(x) + 1e-5; return (1.0 - smoothstep(w, w + a, abs(x))) * min(1.0, 2.0 * w / a + 0.15); }
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h1(i.x + i.y * 57.0), b = h1(i.x + 1.0 + i.y * 57.0), c = h1(i.x + (i.y + 1.0) * 57.0), d = h1(i.x + 1.0 + (i.y + 1.0) * 57.0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 c = diffuseColor.rgb;\n${code}\ndiffuseColor.rgb = c; }`)
  }
  m.customProgramCacheKey = () => code
  return m
}

function looks(): Record<Look, THREE.MeshStandardMaterial> {
  const m = (color: string, roughness = 0.75, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more })
  return {
    paper: m('#e9eefb', 0.62),
    shade: m('#a7b5de', 0.7),
    ink: m('#16226a', 0.6),
    glass: m('#0c164f', 0.08, { metalness: 0.2 }),
    tyre: m('#171d38', 0.92),
    rim: m('#d3dcf3', 0.42, { metalness: 0.15 }),
    paint: m('#a63a2b', 0.55),
    frame: m('#e9eefb', 0.62),
    cage: m('#a63a2b', 0.55),
    lamp: m('#fff3cf', 0.25, { emissive: '#ffe9b0', emissiveIntensity: 0.25 }),
    tail: m('#d9261c', 0.3, { emissive: '#d9261c', emissiveIntensity: 0.25 }),
    blocked: m('#d9261c', 0.8, { transparent: true, opacity: 0.35 }),
    floor: drawn(m('#b9a78c', 0.78), `
      float w = 0.206; float k = floor(vH.y / w);
      float grain = n2(vec2(vH.x * 1.6 + k * 13.0, vH.y * 60.0)) * 0.6 + n2(vec2(vH.x * 9.0 + k * 5.0, vH.y * 210.0)) * 0.4;
      c *= 0.86 + 0.2 * grain; c *= 0.93 + 0.12 * h1(k + 3.0);
      c *= 1.0 - 0.45 * line((fract(vH.y / w) - 0.5) * w + (fract(vH.y / w) < 0.5 ? w * 0.5 : -w * 0.5), 0.0022);`),
    board: drawn(m('#c6d1ef', 0.6), `
      float w = 0.3; float f = fract(vH.z / w);
      c *= 1.0 - 0.2 * line((f - 0.5) * w + (f < 0.5 ? w * 0.5 : -w * 0.5), 0.0025);
      c *= 0.97 + 0.05 * f;`),
    curtain: drawn(m('#bccaf0', 0.7), `
      float p = 0.5 + 0.5 * sin(vH.x * 9.0 + sin(vH.x * 2.7) * 1.4);
      c *= 0.93 + 0.08 * p;
      float lath = step(abs(fract(vH.z / 0.56) - 0.62) * 0.56, 0.055) * step(0.25, vH.z);
      c = mix(c, vec3(0.86, 0.89, 0.97) * (0.96 + 0.04 * p), lath * 0.75);
      float e = (abs(fract(vH.z / 0.56) - 0.62) * 0.56 - 0.055);
      c *= 1.0 - 0.18 * line(e, 0.003) * step(0.25, vH.z);
      float q = abs(fract(vH.x / 2.72) - 0.5) * 2.72;
      float post = 1.0 - step(0.06, 1.36 - q);
      float inside = step(0.4, vH.x);
      c = mix(c, vec3(0.80, 0.84, 0.95), post * 0.9 * inside);
      c *= 1.0 - 0.25 * line(1.36 - q - 0.06, 0.004) * inside;`),
    panel: drawn(m('#cfd9f3', 0.5), `
      float a = max(vH.x, 0.0) + vH.y * 0.5; float f = fract(a / 1.22);
      c *= 1.0 - 0.22 * line((f - 0.5) * 1.22 + (f < 0.5 ? 0.61 : -0.61), 0.0035);
      c *= 1.0 - 0.3 * line(vH.z - 0.24, 0.004); c *= vH.z < 0.24 ? 0.93 : 1.0;`),
    alu: drawn(m('#aab4cf', 0.42, { metalness: 0.25 }), `
      float g = abs(fract(vH.y / 0.05) - 0.5) * 2.0; c *= 0.72 + 0.34 * smoothstep(0.25, 0.55, g);`),
    steel: m('#cbd3e8', 0.55),
    roof: m('#d5def5', 0.8, { emissive: '#93a7e8', emissiveIntensity: 0.45 }),
  }
}

export class VehicleModel {
  readonly object = new THREE.Group()
  layout!: Layout
  private mats = looks()
  private seams = new THREE.LineBasicMaterial({ color: '#2743b8', transparent: true, opacity: 0.75 })
  private ghosts = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42 })

  set(v: Vehicle) {
    this.clear()
    this.layout = layoutOf(v)
    const k = new Kit<Look>()
    wheels(k, this.layout)
    if (v.kind === 'semi') trailer(k, v, this.layout)
    else if (v.kind === 'container') container(k, v, this.layout)
    else if (v.kind === 'rigid') boxBody(k, this.layout, v.look)
    else van(k, this.layout)
    for (const [x, y, z, l, w, h] of v.blocked ?? []) {
      const a: V3 = [x * MM, y * MM, z * MM], b: V3 = [(x + l) * MM, (y + w) * MM, (z + h) * MM]
      k.box('blocked', a, b)
      k.ghostBox(a, b)
    }
    // The frame around the opened hold throws no shadow on the goods.
    const thin = new Set<Look>(['board', 'curtain', 'panel', 'steel', 'roof', 'blocked', 'frame', 'cage'])
    this.object.add(k.build(this.mats, (look, m) => {
      m.name = look
      m.receiveShadow = look !== 'glass'
      m.castShadow = !thin.has(look)
    }))
    for (const [list, mat] of [[k.seams, this.seams], [k.ghosts, this.ghosts]] as const) if (list.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3))
      this.object.add(new THREE.LineSegments(g, mat))
    }
  }

  private clear() {
    this.object.traverse(o => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose() })
    this.object.clear()
  }

  dispose() {
    this.clear()
    Object.values(this.mats).forEach(m => m.dispose())
    this.seams.dispose()
    this.ghosts.dispose()
  }
}

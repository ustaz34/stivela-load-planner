// A small modelling kit: parts are collected by look and merged into one mesh per look.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type V3 = [number, number, number]

export class Kit<Look extends string> {
  private parts = new Map<Look, THREE.BufferGeometry[]>()
  /** Seams drawn in ink on the model. */
  seams: number[] = []
  /** Outlines of parts that are taken away to show the inside. */
  ghosts: number[] = []

  add(look: Look, g: THREE.BufferGeometry) {
    const flat = g.index ? g.toNonIndexed() : g
    for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name)
    const list = this.parts.get(look)
    if (list) list.push(flat)
    else this.parts.set(look, [flat])
  }

  box(look: Look, a: V3, b: V3, r = 0) {
    const s: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const g = r > 0 ? new RoundedBoxGeometry(s[0], s[1], s[2], 2, r) : new THREE.BoxGeometry(s[0], s[1], s[2])
    this.add(look, g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
  }

  /** An outline in the (x, z) plane drawn out from y0 to y1, edges rounded by `bevel`. */
  profile(look: Look, shape: THREE.Shape, y0: number, y1: number, bevel = 0, segments = 4) {
    const depth = y1 - y0 - 2 * bevel
    const g = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: segments, curveSegments: 14,
    })
    g.rotateX(Math.PI / 2).translate(0, y1 - bevel, 0)
    this.add(look, bevel > 0 ? toCreasedNormals(g, 0.7) : g)
  }

  /** A sheet that is visible only from the side its normal (u x v) points to. */
  sheet(look: Look, p: V3, u: V3, v: V3) {
    const n = new THREE.Vector3(...u).cross(new THREE.Vector3(...v)).normalize()
    const q = (a: number, b: number) => [p[0] + u[0] * a + v[0] * b, p[1] + u[1] * a + v[1] * b, p[2] + u[2] * a + v[2] * b]
    const pos = [...q(0, 0), ...q(1, 0), ...q(1, 1), ...q(0, 0), ...q(1, 1), ...q(0, 1)]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 6 }, () => [n.x, n.y, n.z]).flat(), 3))
    this.add(look, g)
  }

  /** A round bar or disc between two points on a line along `axis`. */
  rod(look: Look, a: V3, b: V3, r: number, sides = 20) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b)
    const d = B.clone().sub(A)
    const g = new THREE.CylinderGeometry(r, r, d.length(), sides)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    this.add(look, g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2))
  }

  seam(...points: V3[]) { polyline(this.seams, points) }
  ghost(...points: V3[]) { polyline(this.ghosts, points) }

  /** The twelve edges of a box, as a ghost. */
  ghostBox(a: V3, b: V3) {
    const [x0, y0, z0] = a, [x1, y1, z1] = b
    this.ghost([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1])
    this.ghost([x1, y0, z0], [x1, y0, z1])
    this.ghost([x1, y1, z0], [x1, y1, z1])
    this.ghost([x0, y1, z0], [x0, y1, z1])
  }

  build(materials: Record<Look, THREE.Material>, set: (look: Look, m: THREE.Mesh) => void) {
    const group = new THREE.Group()
    for (const [look, list] of this.parts) {
      let n = 0
      for (const g of list) n += g.getAttribute('position').count
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3)
      let o = 0
      for (const g of list) {
        pos.set(g.getAttribute('position').array as Float32Array, o)
        nor.set(g.getAttribute('normal').array as Float32Array, o)
        o += g.getAttribute('position').count * 3
        g.dispose()
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
      const m = new THREE.Mesh(g, materials[look])
      set(look, m)
      group.add(m)
    }
    return group
  }
}

function polyline(out: number[], p: V3[]) {
  for (let i = 1; i < p.length; i++) out.push(...p[i - 1], ...p[i])
}

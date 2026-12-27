// A frame of bars around a block, and its footprint below: shows where a dragged block
// would come to rest and whether it may stay there.
import * as THREE from 'three'
import type { Vec3 } from '../model'

const BAR = 0.022

export class Frame {
  readonly object = new THREE.Group()
  private bars: THREE.InstancedMesh
  private foot: THREE.Mesh
  private good = new THREE.MeshBasicMaterial({ color: '#ffffff' })
  private bad = new THREE.MeshBasicMaterial({ color: '#ff5a48' })
  private goodFoot = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, depthWrite: false })
  private badFoot = new THREE.MeshBasicMaterial({ color: '#ff5a48', transparent: true, opacity: 0.45, depthWrite: false })

  constructor() {
    this.bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.good, 12)
    this.bars.frustumCulled = false
    this.foot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.goodFoot)
    this.object.add(this.bars, this.foot)
    this.object.visible = false
  }

  /** Corner and size in metres. */
  show(a: Vec3, e: Vec3, ok: boolean) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
    let i = 0
    for (const k of [0, 1, 2]) {
      const [u, v] = [(k + 1) % 3, (k + 2) % 3]
      for (const cu of [0, 1]) for (const cv of [0, 1]) {
        const c = [0, 0, 0], d = [BAR, BAR, BAR]
        c[k] = a[k] + e[k] / 2
        c[u] = a[u] + cu * e[u]
        c[v] = a[v] + cv * e[v]
        d[k] = e[k] + BAR
        this.bars.setMatrixAt(i++, m.compose(p.set(c[0], c[1], c[2]), q, s.set(d[0], d[1], d[2])))
      }
    }
    this.bars.instanceMatrix.needsUpdate = true
    this.bars.material = ok ? this.good : this.bad
    this.foot.material = ok ? this.goodFoot : this.badFoot
    this.foot.position.set(a[0] + e[0] / 2, a[1] + e[1] / 2, a[2] + 0.006)
    this.foot.scale.set(e[0], e[1], 1)
    this.object.visible = true
  }

  hide() { this.object.visible = false }

  dispose() {
    this.bars.geometry.dispose()
    this.bars.dispose()
    this.foot.geometry.dispose()
    for (const m of [this.good, this.bad, this.goodFoot, this.badFoot]) m.dispose()
  }
}

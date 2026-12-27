// The ground: a blueprint grid, the shadow of the vehicle and a painted metre rule that
// starts at the front wall of the hold.
import * as THREE from 'three'
import type { Layout } from './layout'

const PX = 160

export class Yard {
  readonly object = new THREE.Group()
  private grid: THREE.Mesh
  private shade: THREE.Mesh
  private rule: THREE.Mesh
  private canvas = document.createElement('canvas')
  private paint = new THREE.CanvasTexture(this.canvas)
  private gridMat: THREE.ShaderMaterial
  private shadeMat = new THREE.ShadowMaterial({ color: '#040c3a', opacity: 0.5 })
  private ruleMat = new THREE.MeshBasicMaterial({ map: this.paint, transparent: true, depthWrite: false })

  constructor() {
    this.gridMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uLine: { value: new THREE.Color('#ffffff') }, uCentre: { value: new THREE.Vector2() }, uReach: { value: 16 }, uPower: { value: 1 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform vec3 uLine; uniform vec2 uCentre; uniform float uReach; uniform float uPower;
        float grid(vec2 p, float w) {
          vec2 a = fwidth(p) + 1e-5;
          vec2 d = abs(fract(p - 0.5) - 0.5);
          vec2 l = (1.0 - smoothstep(vec2(w), w + a, d)) * min(vec2(1.0), 2.0 * w / a);
          return max(l.x, l.y);
        }
        void main() {
          float far = 1.0 - smoothstep(uReach * 0.35, uReach, length((vP - uCentre) * vec2(0.62, 1.0)));
          float a = grid(vP, 0.007) * 0.22 + grid(vP / 5.0, 0.0022) * 0.34;
          gl_FragColor = vec4(uLine, a * far * uPower);
        }`,
    })
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), this.gridMat)
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), this.shadeMat)
    this.shade.receiveShadow = true
    // Written to the depth buffer for the contact shadows, pushed back a little so that the
    // lines on the ground stay in front.
    this.shadeMat.depthWrite = true
    this.shadeMat.polygonOffset = true
    this.shadeMat.polygonOffsetFactor = 2
    this.shadeMat.polygonOffsetUnits = 4
    this.rule = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ruleMat)
    this.shade.renderOrder = -3
    this.grid.renderOrder = -2
    this.rule.renderOrder = -1
    this.object.add(this.shade, this.grid, this.rule)
    this.paint.colorSpace = THREE.SRGBColorSpace
    this.paint.anisotropy = 8
  }

  /** `left` and `right` are painted next to the rule, for example "ÖN DUVAR" and "KAPI". */
  set(lay: Layout, front: string, back: string) {
    const [L, W] = lay.hold
    this.object.position.z = -lay.bed
    this.gridMat.uniforms.uCentre.value.set(L / 2, W / 2)
    this.gridMat.uniforms.uReach.value = Math.max(11, L * 1.25)
    const m = Math.ceil(L)
    const pad = 1.2
    const w = Math.min(4096, Math.round((L + 2 * pad) * PX)), k = w / (L + 2 * pad), h = Math.round(0.95 * k)
    this.canvas.width = w
    this.canvas.height = h
    const c = this.canvas.getContext('2d')!
    c.clearRect(0, 0, w, h)
    c.fillStyle = '#fff'
    const X = (x: number) => (x + pad) * k
    const line = 0.03 * k
    c.fillRect(X(0), 0, L * k, line)
    for (let i = 0; i <= L * 10 + 1e-6; i++) {
      const x = i / 10
      const len = i % 10 === 0 ? 0.32 : i % 5 === 0 ? 0.2 : 0.1
      c.fillRect(X(x) - (i % 10 === 0 ? 0.012 : 0.007) * k, 0, (i % 10 === 0 ? 0.024 : 0.014) * k, len * k)
    }
    c.fillRect(X(L) - 0.012 * k, 0, 0.024 * k, 0.5 * k)
    c.textAlign = 'center'
    c.textBaseline = 'top'
    c.font = `700 ${0.46 * k}px "Sofia Sans Condensed", "Arial Narrow", sans-serif`
    for (let i = 0; i < m; i++) if (L - i > 0.45) c.fillText(String(i), X(i), 0.42 * k)
    c.font = `800 ${0.34 * k}px "Sofia Sans Condensed", "Arial Narrow", sans-serif`
    c.textAlign = 'left'
    void front
    c.fillText(back, X(L) + 0.08 * k, 0.5 * k)
    this.paint.dispose()
    this.paint.needsUpdate = true
    this.rule.scale.set(L + 2 * pad, h / k, 1)
    this.rule.position.set(L / 2, -1.0 - h / k / 2, 0.004)
  }

  theme(line: string, power: number, shadow: string, opacity: number, rule = '#ffffff') {
    this.gridMat.uniforms.uLine.value.set(line)
    this.gridMat.uniforms.uPower.value = power
    this.shadeMat.color.set(shadow)
    this.shadeMat.opacity = opacity
    this.ruleMat.color.set(rule)
    this.ruleMat.opacity = Math.min(1, 0.55 + 0.4 * power)
  }

  dispose() {
    for (const m of [this.grid, this.shade, this.rule]) m.geometry.dispose()
    this.gridMat.dispose()
    this.shadeMat.dispose()
    this.ruleMat.dispose()
    this.paint.dispose()
  }
}

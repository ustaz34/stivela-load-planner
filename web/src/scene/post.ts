// Draws the scene into a multisampled HDR buffer, darkens the creases where surfaces meet
// (ambient occlusion from the depth buffer) and lays the result over the flat stage colour.
import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

const quadVertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

const occlusion = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uProj, uUnproj;
uniform vec2 uRes;
uniform float uRadius;
vec3 at(vec2 uv) {
  vec4 p = uUnproj * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float d = texture2D(tDepth, vUv).r;
  vec3 P = at(vUv);
  if (d >= 1.0) { gl_FragColor = vec4(1.0, 6e4, 0.0, 1.0); return; }
  vec2 px = 1.0 / uRes;
  vec3 l = P - at(vUv - vec2(px.x, 0.0)), r = at(vUv + vec2(px.x, 0.0)) - P;
  vec3 b = P - at(vUv - vec2(0.0, px.y)), t = at(vUv + vec2(0.0, px.y)) - P;
  vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  float span = uRadius * uProj[1][1] * 0.5 / -P.z;
  span = clamp(span, 3.0 * px.y, 0.18);
  float turn = dither(gl_FragCoord.xy) * 6.2831853;
  float sum = 0.0;
  float bias = 0.0012 * -P.z;
  for (int i = 0; i < 16; i++) {
    float k = (float(i) + 0.6) / 16.0;
    float a = turn + float(i) * 2.3999632;
    vec2 o = vec2(cos(a) * uRes.y / uRes.x, sin(a)) * span * k;
    vec3 v = at(vUv + o) - P;
    float vv = dot(v, v);
    float fall = max(0.0, 1.0 - vv / (uRadius * uRadius));
    sum += fall * max(0.0, dot(v, N) - bias) / (sqrt(vv) + 0.004);
  }
  gl_FragColor = vec4(clamp(1.0 - sum * 1.9 / 16.0, 0.0, 1.0), -P.z, 0.0, 1.0);
}`

const blur = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uStep;
void main() {
  vec4 c = texture2D(tMap, vUv);
  float sum = c.r, w = 1.0;
  for (int i = -4; i <= 4; i++) {
    if (i == 0) continue;
    vec4 s = texture2D(tMap, vUv + uStep * float(i));
    float k = exp(-float(i * i) / 9.0) * max(0.0, 1.0 - abs(s.g - c.g) * 90.0 / c.g);
    sum += s.r * k;
    w += k;
  }
  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
}`

const compose = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor, tShade;
uniform vec3 uBack, uTint;
uniform float uShade;
float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 tone(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  float o = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= o;
  float p = max(c.r, max(c.g, c.b));
  if (p < 0.76) return c;
  float n = 1.0 - 0.0576 / (p - 0.52);
  c *= n / p;
  return mix(c, vec3(n), 1.0 - 1.0 / (0.15 * (p - n) + 1.0));
}
void main() {
  vec4 c = texture2D(tColor, vUv);
  vec3 col = c.a > 0.001 ? tone(max(c.rgb / c.a, 0.0)) : vec3(0.0);
  col = mix(uBack, col, clamp(c.a, 0.0, 1.0));
  float ao = mix(1.0, texture2D(tShade, vUv).r, uShade);
  col *= mix(uTint, vec3(1.0), ao);
  gl_FragColor = vec4(col, 1.0);
  gl_FragColor = sRGBTransferOETF(gl_FragColor);
  gl_FragColor.rgb += (noise(gl_FragCoord.xy) - 0.5) / 255.0;
}`

export class Post {
  shade = true
  private color: THREE.WebGLRenderTarget
  private a: THREE.WebGLRenderTarget
  private b: THREE.WebGLRenderTarget
  private occ = new THREE.ShaderMaterial({
    vertexShader: quadVertex, fragmentShader: occlusion, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uUnproj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uRadius: { value: 0.42 } },
  })
  private soft = new THREE.ShaderMaterial({
    vertexShader: quadVertex, fragmentShader: blur, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { tMap: { value: null }, uStep: { value: new THREE.Vector2() } },
  })
  private out = new THREE.ShaderMaterial({
    vertexShader: quadVertex, fragmentShader: compose, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    uniforms: { tColor: { value: null }, tShade: { value: null }, uBack: { value: new THREE.Color('#1f3fc8') }, uTint: { value: new THREE.Color('#1b2560') }, uShade: { value: 1 } },
  })
  private quad = new FullScreenQuad()

  constructor(private r: THREE.WebGLRenderer, samples = 4) {
    const depth = new THREE.DepthTexture(4, 4, THREE.FloatType)
    this.color = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthTexture: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
    const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }
    this.a = new THREE.WebGLRenderTarget(4, 4, half)
    this.b = new THREE.WebGLRenderTarget(4, 4, half)
  }

  set back(c: THREE.ColorRepresentation) { this.out.uniforms.uBack.value.set(c) }
  set tint(c: THREE.ColorRepresentation) { this.out.uniforms.uTint.value.set(c) }

  size(w: number, h: number) {
    this.color.setSize(w, h)
    const x = Math.max(2, Math.ceil(w / 2)), y = Math.max(2, Math.ceil(h / 2))
    this.a.setSize(x, y)
    this.b.setSize(x, y)
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.r
    r.setRenderTarget(this.color)
    r.setClearColor(0x000000, 0)
    r.clear()
    r.render(scene, camera)
    if (this.shade) {
      const u = this.occ.uniforms
      u.tDepth.value = this.color.depthTexture
      u.uProj.value.copy(camera.projectionMatrix)
      u.uUnproj.value.copy(camera.projectionMatrixInverse)
      u.uRes.value.set(this.a.width, this.a.height)
      this.pass(this.occ, this.a)
      this.soft.uniforms.tMap.value = this.a.texture
      this.soft.uniforms.uStep.value.set(1 / this.a.width, 0)
      this.pass(this.soft, this.b)
      this.soft.uniforms.tMap.value = this.b.texture
      this.soft.uniforms.uStep.value.set(0, 1 / this.a.height)
      this.pass(this.soft, this.a)
    }
    this.out.uniforms.tColor.value = this.color.texture
    this.out.uniforms.tShade.value = this.a.texture
    this.out.uniforms.uShade.value = this.shade ? 1 : 0
    this.pass(this.out, null)
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m
    this.r.setRenderTarget(to)
    this.quad.render(this.r)
  }

  dispose() {
    for (const t of [this.color, this.a, this.b]) t.dispose()
    for (const m of [this.occ, this.soft, this.out]) m.dispose()
    this.quad.dispose()
  }
}

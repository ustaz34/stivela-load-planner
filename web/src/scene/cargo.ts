// Everything that is loaded: thousands of pieces drawn as instances of one shape whose
// look (cardboard, wood, stretch film, steel) is computed in the shader.
import * as THREE from 'three'
import type { Group, Item, Vec3 } from '../model'
import { eachPiece } from '../model'
import { ink } from '../data/palette'
import { Atlas, inkFor } from './atlas'

const MM = 0.001

/** One drawn shape. A carton is a single one; a pallet is its wood and what stands on it. */
interface Part {
  mesh: 'box' | 'wood' | 'drum'
  i: number
  /** Place and size inside the piece, measured along its own axes from its centre. */
  local: THREE.Matrix4 | null
  color: THREE.Color
}

export interface Piece {
  group: number
  item: number
  /** Centre in metres, in hold coordinates. */
  c: Vec3
  /** Size along the hold axes, metres. */
  d: Vec3
}

/** Turns the piece's own length, width, height axes onto the hold axes. */
export function basis(own: Vec3, unit: Vec3): THREE.Matrix4 {
  const pick: Vec3[] = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]]
  let best = pick[0]
  let gap = Infinity
  for (const p of pick) {
    const e = Math.abs(own[p[0]] - unit[0]) + Math.abs(own[p[1]] - unit[1]) + Math.abs(own[p[2]] - unit[2])
    if (e < gap) { gap = e; best = p }
  }
  const axis = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  axis[best[0]].set(1, 0, 0)
  axis[best[1]].set(0, 1, 0)
  axis[best[2]].set(0, 0, 1)
  // Keep it a rotation: flip one axis when the mapping would mirror the piece.
  if (axis[0].clone().cross(axis[1]).dot(axis[2]) < 0) axis[1].negate()
  return new THREE.Matrix4().makeBasis(axis[0], axis[1], axis[2])
}

/** 24 vertices: the four corners of six faces. Neighbouring faces are bridged by narrow
 *  quads that share their vertices, so normals blend and the edge looks rounded. */
function boxGeometry() {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const at = new Map<string, number>()
  const key = (c: number[], f: number) => c.join() + '|' + f
  for (let ax = 0; ax < 3; ax++) {
    for (const s of [1, -1]) {
      const u = (ax + 1) % 3
      const v = (ax + 2) % 3
      const f = ax * 2 + (s < 0 ? 1 : 0)
      const ring: number[] = []
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const c = [0, 0, 0]
        c[ax] = s; c[u] = a; c[v] = b
        const n = [0, 0, 0]
        n[ax] = s
        at.set(key(c, f), pos.length / 3)
        ring.push(pos.length / 3)
        pos.push(...c)
        nor.push(...n)
      }
      if (s < 0) ring.reverse()
      idx.push(ring[0], ring[1], ring[2], ring[0], ring[2], ring[3])
    }
  }
  const tri = (a: number, b: number, c: number) => {
    // Outward facing, judged from the corner signs and normals.
    const p = (i: number) => new THREE.Vector3(pos[i * 3] + nor[i * 3], pos[i * 3 + 1] + nor[i * 3 + 1], pos[i * 3 + 2] + nor[i * 3 + 2])
    const A = p(a), B = p(b), C = p(c)
    const n = B.clone().sub(A).cross(C.clone().sub(A))
    if (n.dot(A.add(B).add(C)) >= 0) idx.push(a, b, c)
    else idx.push(a, c, b)
  }
  const face = (ax: number, s: number) => ax * 2 + (s < 0 ? 1 : 0)
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3
    const v = (ax + 2) % 3
    for (const su of [1, -1]) for (const sv of [1, -1]) {
      const c0 = [0, 0, 0], c1 = [0, 0, 0]
      c0[ax] = -1; c1[ax] = 1
      c0[u] = c1[u] = su
      c0[v] = c1[v] = sv
      const a = at.get(key(c0, face(u, su)))!, b = at.get(key(c1, face(u, su)))!
      const c = at.get(key(c1, face(v, sv)))!, d = at.get(key(c0, face(v, sv)))!
      tri(a, b, c)
      tri(a, c, d)
    }
  }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1])
    tri(at.get(key([x, y, z], face(0, x)))!, at.get(key([x, y, z], face(1, y)))!, at.get(key([x, y, z], face(2, z)))!)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

const VERT_HEAD = /* glsl */ `
attribute vec3 iSize;
attribute vec4 iMeta;
varying vec3 vP;
varying vec3 vF;
varying vec3 vS;
varying vec4 vM;
`
const VERT_BODY = /* glsl */ `
float r = min(0.006, 0.12 * min(iSize.x, min(iSize.y, iSize.z)));
vec3 transformed = position * (iSize * 0.5 - r) + normal * r;
vP = transformed;
vF = normal;
vS = iSize;
vM = iMeta;
`
const FRAG_HEAD = /* glsl */ `
varying vec3 vP;
varying vec3 vF;
varying vec3 vS;
varying vec4 vM;
uniform sampler2D uAtlas;
uniform float uInk[32];
uniform vec3 uFade;
float gRough;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
// Anti-aliased band |x| < w.
float band(float x, float w) { float a = fwidth(x) + 1e-5; return 1.0 - smoothstep(w - a, w + a, abs(x)); }
// Pieces packed face to face get a dark joint between them.
float joint(vec2 q, vec2 hs) {
  float e = min(hs.x - abs(q.x), hs.y - abs(q.y));
  float a = max(fwidth(e), 1e-5);
  return mix(1.0, smoothstep(0.0, 0.014 + a, e + 0.002), clamp(0.02 / a, 0.0, 1.0));
}
vec3 look(vec3 base) {
  vec3 af = abs(vF);
  vec2 q; vec2 hs; vec2 seed = vec2(vM.y * 17.0, vM.y * 91.0);
  bool top = af.z > 0.5;
  bool end = af.x > 0.5;
  if (top) { q = vP.xy; hs = vS.xy * 0.5; }
  else if (end) { q = vec2(vP.y * sign(vF.x), vP.z); hs = vec2(vS.y, vS.z) * 0.5; }
  else { q = vec2(-vP.x * sign(vF.y), vP.z); hs = vec2(vS.x, vS.z) * 0.5; }
  float kind = vM.w;
  vec3 col = base;
  gRough = 0.86;
  float shade = joint(q, hs);
  float fib = noise(q * vec2(90.0, 700.0) + seed) * 0.5 + noise(q * 14.0 + seed) * 0.5;
  col *= 0.94 + 0.10 * fib;
  col *= 0.97 + 0.06 * h21(vec2(vM.y, 3.1));
  if (kind < 0.5) {
    // Regular slotted carton: flaps meet lengthwise on top, tape over the joint.
    if (top) {
      float tape = band(q.y, 0.026);
      float seam = band(q.y, 0.0012);
      vec3 t = mix(col * 1.05, vec3(0.80, 0.66, 0.44), 0.55);
      col = mix(col, t, tape * 0.8);
      gRough = mix(gRough, 0.32, tape);
      col *= 1.0 - 0.45 * seam;
    } else if (end) {
      float tape = band(q.x, 0.026) * smoothstep(hs.y - 0.075, hs.y - 0.073, q.y);
      col = mix(col, mix(col * 1.05, vec3(0.80, 0.66, 0.44), 0.55), tape * 0.8);
      gRough = mix(gRough, 0.32, tape);
    }
  } else if (kind < 1.5) {
    // Goods on a pallet: layers of cartons under stretch film.
    vec2 cell = top ? vec2(vS.x / max(1.0, floor(vS.x / 0.4 + 0.5)), vS.y / max(1.0, floor(vS.y / 0.3 + 0.5)))
                    : vec2((end ? vS.y / max(1.0, floor(vS.y / 0.3 + 0.5)) : vS.x / max(1.0, floor(vS.x / 0.4 + 0.5))), vS.z / max(1.0, floor(vS.z / 0.28 + 0.5)));
    vec2 k = (q + hs) / cell;
    vec2 g = (fract(k) - 0.5) * cell;
    shade *= mix(0.6, 1.0, joint(g, cell * 0.5));
    col *= 0.93 + 0.12 * h21(floor(k) + seed);
    float film = noise(vec2(q.x * 2.0 + q.y * 9.0, q.y * 40.0 - q.x * 12.0) + seed);
    col = mix(col, vec3(0.93), 0.10 + 0.14 * smoothstep(0.55, 0.9, film));
    gRough = 0.28;
  } else if (kind < 2.5) {
    // Wooden crate: boards and a frame.
    float bw = 0.12;
    float y = top ? q.y : q.y;
    float n = floor(y / bw);
    float line = band(fract(y / bw) * bw, 0.004);
    float grain = noise(vec2(q.x * 3.0 + n * 7.0, y * 160.0) + seed);
    col *= 0.86 + 0.22 * grain;
    float frame = 1.0 - min(1.0, (1.0 - step(hs.x - 0.09, abs(q.x))) + 0.0) * (1.0 - step(hs.y - 0.09, abs(q.y)));
    col *= mix(1.0 - 0.45 * line, 1.10, frame);
    float fe = band(min(abs(abs(q.x) - (hs.x - 0.09)), abs(abs(q.y) - (hs.y - 0.09))), 0.003);
    shade *= 1.0 - 0.35 * fe;
  }
  // Printed panel on the four upright faces.
  if (!top && vM.x > -0.5 && kind < 2.5) {
    float w = min(0.40, hs.x * 1.62);
    vec2 ps = vec2(w, w * 0.5);
    if (ps.y > hs.y * 1.7) ps *= hs.y * 1.7 / ps.y;
    vec2 uv = q / ps + 0.5;
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      float cellNo = floor(vM.x + 0.5);
      vec2 at = vec2(mod(cellNo, 4.0), floor(cellNo / 4.0));
      vec2 tuv = (at + vec2(uv.x, 1.0 - uv.y)) / vec2(4.0, 8.0);
      float ink = textureGrad(uAtlas, tuv, dFdx(q) / ps / vec2(4.0, -8.0), dFdy(q) / ps / vec2(4.0, -8.0)).r;
      float light = uInk[int(cellNo)];
      col = mix(col, mix(vec3(0.045, 0.05, 0.075), vec3(0.97, 0.96, 0.93), light), ink * 0.88);
    }
  }
  col *= mix(0.38, 1.0, shade);
  // Highlight 1 = under the pointer, 2 = selected, negative = pushed into the background.
  if (vM.z > 0.5) col = mix(col, vec3(1.0, 0.93, 0.80), vM.z > 1.5 ? 0.38 : 0.20);
  if (vM.z < -0.5) col = mix(col, uFade, 0.80);
  return col;
}
`

function dress(m: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD).replace('#include <begin_vertex>', VERT_BODY)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = look(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
  }
}

const KIND_NO = { carton: 0, pallet: 1, crate: 2, drum: 3 } as const
/** Prints that find room in the texture. */
const PRINTS = 32
const WHITE = new THREE.Color('#fff')

export class Cargo {
  readonly object = new THREE.Group()
  pieces: Piece[] = []
  private first: number[] = []
  private box: THREE.InstancedMesh | null = null
  private wood: THREE.InstancedMesh | null = null
  private drum: THREE.InstancedMesh | null = null
  private geo = boxGeometry()
  private palletGeo = palletGeometry()
  private drumGeo = drumGeometry()
  private atlas = new Atlas()
  private uniforms = {
    uAtlas: { value: this.atlas.texture },
    uInk: { value: new Float32Array(32) },
    uFade: { value: new THREE.Color('#2748cf') },
  }
  private mat = new THREE.MeshStandardMaterial({ metalness: 0 })
  private depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  private woodMat = new THREE.MeshStandardMaterial({ color: '#b98d5c', roughness: 0.9 })
  private drumMat = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.25 })
  private rot: THREE.Matrix4[] = []
  private items: Item[] = []
  private colors: THREE.Color[] = []
  private at: Float32Array = new Float32Array(0)
  private step = Infinity
  private exit = 14
  private parts: Part[][] = []
  private from: Float32Array | null = null
  /** A group that is shown away from its place, and by how much (metres). */
  private away: { group: number; by: Vec3 } | null = null
  private work = new THREE.Matrix4()
  private whole = new THREE.Matrix4()
  /** Number of the print on every item, or on all goods of a finished pallet. */
  private print: number[][] = []
  private mix = 1

  constructor() {
    dress(this.mat, this.uniforms)
    this.depth.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 iSize;\n')
        .replace('#include <beginnormal_vertex>', '')
        .replace('#include <begin_vertex>', 'vec3 transformed = position * (iSize * 0.5);')
    }
    this.object.name = 'cargo'
  }

  set fade(c: THREE.ColorRepresentation) { this.uniforms.uFade.value.set(c) }

  /** Shows an arrangement. With `morph`, pieces travel from where they were. */
  set(items: Item[], groups: Group[], colors: string[], hold: Vec3, morph: boolean) {
    const old = morph ? this.snapshot() : null
    this.away = null
    this.items = items
    this.colors = colors.map(c => new THREE.Color(c))
    this.exit = hold[0] * MM
    this.prints(colors)
    this.pieces = []
    this.first = []
    this.rot = []
    groups.forEach((g, k) => {
      this.first.push(this.pieces.length)
      const it = items[g.item]
      const m = basis(it.size, g.unit)
      this.rot.push(m)
      // The gap around a piece is left visible: it is drawn at its own size.
      const own = new THREE.Vector3(...it.size).multiplyScalar(MM)
      const e = m.elements
      const d: Vec3 = [0, 1, 2].map(r => Math.abs(e[r]) * own.x + Math.abs(e[4 + r]) * own.y + Math.abs(e[8 + r]) * own.z) as Vec3
      eachPiece(g, (x, y, z) => {
        this.pieces.push({ group: k, item: g.item, d, c: [x * MM + d[0] / 2, y * MM + d[1] / 2, z * MM + d[2] / 2] })
      })
    })
    this.first.push(this.pieces.length)
    this.at = new Float32Array(this.pieces.length * 3)
    this.pieces.forEach((p, i) => this.at.set(p.c, i * 3))
    this.build()
    this.step = Infinity
    if (old && old.size) {
      this.from = new Float32Array(this.at)
      // What stays in its place stays the same piece; only the others travel.
      const still = new Set<number>()
      this.pieces.forEach((p, i) => {
        const l = old.get(p.item)
        const k = l ? l.findIndex(q => Math.abs(q[0] - p.c[0]) + Math.abs(q[1] - p.c[1]) + Math.abs(q[2] - p.c[2]) < 0.002) : -1
        if (k >= 0) { l!.splice(k, 1); still.add(i) }
      })
      this.pieces.forEach((p, i) => {
        if (still.has(i)) return
        const was = old.get(p.item)?.pop()
        if (was) this.from!.set(was, i * 3)
        else this.from!.set([this.exit + 2 + (i % 7) * 0.3, p.c[1], p.c[2] + 0.4], i * 3)
      })
      this.mix = 0
    } else {
      this.from = null
      this.mix = 1
    }
    this.refresh()
  }

  private snapshot() {
    const m = new Map<number, Vec3[]>()
    this.pieces.forEach((p, i) => {
      let l = m.get(p.item)
      if (!l) m.set(p.item, (l = []))
      l.push([this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]])
    })
    for (const l of m.values()) l.sort((a, b) => b[0] - a[0] || b[2] - a[2])
    return m
  }

  /** Gives every kind of carton its print. Those on finished pallets have one of their own. */
  private prints(colors: string[]) {
    const shown: { item: Item; color: string }[] = []
    this.print = this.items.map((it, k) => (it.built ? it.built.goods.map(g => ({ item: g as Item, color: ink(g.color) })) : [{ item: it, color: colors[k] }]).map(p => {
      const like = shown.findIndex(q => q.color === p.color && q.item.name === p.item.name && q.item.weight === p.item.weight && q.item.size.join() === p.item.size.join())
      return like >= 0 ? like : shown.push(p) - 1
    }))
    this.atlas.draw(shown.map(p => p.item))
    shown.slice(0, PRINTS).forEach((p, k) => { this.uniforms.uInk.value[k] = inkFor(p.color) })
  }

  private build() {
    for (const m of [this.box, this.wood, this.drum]) if (m) { this.object.remove(m); m.dispose() }
    this.box = this.wood = this.drum = null
    const n = { box: 0, wood: 0, drum: 0 }
    const sizes: number[] = [], metas: number[] = []
    const shift = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x * MM, y * MM, z * MM)
    const box = (size: Vec3, print: number, kind: number, local: Part['local'], color: THREE.Color): Part => {
      sizes.push(size[0] * MM, size[1] * MM, size[2] * MM)
      metas.push(print < PRINTS ? print : -1, (n.box * 0.6180339) % 1, 0, kind)
      return { mesh: 'box', i: n.box++, local, color }
    }
    const drum = (size: Vec3, local: THREE.Matrix4, color: THREE.Color): Part =>
      ({ mesh: 'drum', i: n.drum++, local: local.multiply(new THREE.Matrix4().makeScale(size[0] * MM, size[1] * MM, size[2] * MM)), color })
    const wood = (size: Vec3, local: THREE.Matrix4): Part =>
      ({ mesh: 'wood', i: n.wood++, local: local.multiply(new THREE.Matrix4().makeScale(size[0] / 1200, size[1] / 800, size[2] / 144)), color: WHITE })
    // Where every carton of a finished pallet belongs; the same for all pallets of the kind.
    const inside = this.items.map(it => it.built && it.built.groups.flatMap(g => {
      const own = it.built!.goods[g.item], turn = basis(own.size, g.unit), out: { item: number; at: THREE.Matrix4 }[] = []
      eachPiece(g, (x, y, z) => out.push({ item: g.item, at: shift(x + (g.unit[0] - it.size[0]) / 2, y + (g.unit[1] - it.size[1]) / 2, z + (g.unit[2] - it.size[2]) / 2).multiply(turn) }))
      return out
    }))
    this.parts = this.pieces.map(p => {
      const it = this.items[p.item], color = this.colors[p.item], print = this.print[p.item], b = it.built
      if (b) return [
        wood(b.pallet.size, shift(b.deck[0] + (b.pallet.size[0] - it.size[0]) / 2, b.deck[1] + (b.pallet.size[1] - it.size[1]) / 2, -it.size[2] / 2)),
        ...inside[p.item]!.map(k => {
          const own = b.goods[k.item], c = new THREE.Color(ink(own.color))
          return own.kind === 'drum' ? drum(own.size, k.at.clone(), c) : box(own.size, print[k.item], KIND_NO[own.kind], k.at, c)
        }),
      ]
      if (it.kind === 'drum') return [drum(it.size, new THREE.Matrix4(), color)]
      if (it.kind === 'pallet') return [
        box([it.size[0], it.size[1], it.size[2] - 144], print[0], KIND_NO.pallet, shift(0, 0, 72), color),
        wood([it.size[0], it.size[1], 144], shift(0, 0, -it.size[2] / 2)),
      ]
      return [box(it.size, print[0], KIND_NO[it.kind], null, color)]
    })
    if (n.box) {
      const g = this.geo.clone()
      g.setAttribute('iSize', new THREE.InstancedBufferAttribute(new Float32Array(sizes), 3))
      g.setAttribute('iMeta', new THREE.InstancedBufferAttribute(new Float32Array(metas), 4))
      this.box = new THREE.InstancedMesh(g, this.mat, n.box)
      this.box.customDepthMaterial = this.depth
      this.box.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n.box * 3), 3)
    }
    if (n.wood) this.wood = new THREE.InstancedMesh(this.palletGeo, this.woodMat, n.wood)
    if (n.drum) {
      this.drum = new THREE.InstancedMesh(this.drumGeo, this.drumMat, n.drum)
      this.drum.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n.drum * 3), 3)
    }
    for (const m of [this.box, this.wood, this.drum]) if (m) {
      m.frustumCulled = false
      m.castShadow = m.receiveShadow = true
      this.object.add(m)
    }
    this.paint(null)
  }

  /** Paints pieces by `pick` (for example by stop or by load), or in their own colours. */
  paint(pick: ((i: number, p: Piece) => THREE.Color) | null) {
    this.pieces.forEach((p, i) => {
      const own = pick?.(i, p)
      for (const s of this.parts[i]) if (s.mesh !== 'wood') {
        const c = own ?? s.color
        this[s.mesh]!.instanceColor!.setXYZ(s.i, c.r, c.g, c.b)
      }
    })
    if (this.box) this.box.instanceColor!.needsUpdate = true
    if (this.drum) this.drum.instanceColor!.needsUpdate = true
  }

  /** `level(i)`: 0 plain, 1 hover, 2 selected, -1 in the background. */
  mark(level: (p: Piece) => number) {
    if (!this.box) return
    const meta = this.box.geometry.getAttribute('iMeta') as THREE.InstancedBufferAttribute
    this.pieces.forEach((p, i) => {
      const z = level(p)
      for (const s of this.parts[i]) if (s.mesh === 'box') meta.setZ(s.i, z)
    })
    meta.needsUpdate = true
  }

  /** Shows one group away from its place while it is dragged; null puts it back. */
  shift(group: number, by: Vec3 | null) {
    const was = this.away?.group
    this.away = by ? { group, by } : null
    for (const g of new Set([was, group])) if (g !== undefined && g >= 0 && g < this.first.length - 1)
      for (let i = this.first[g]; i < this.first[g + 1]; i++) this.place(i)
    this.commit()
  }

  /** Loading progress: groups below `t` are in place, the one at `t` is on its way in. */
  setStep(t: number) {
    if (t === this.step) return
    this.step = t
    this.refresh()
  }

  /** Advances a running rearrangement. Returns true while pieces are still moving. */
  tick(dt: number): boolean {
    if (this.mix >= 1) return false
    this.mix = Math.min(1, this.mix + dt / 0.75)
    this.refresh()
    return true
  }

  /** Places every piece from recorded transforms (seven numbers each: position, quaternion). */
  pose(frame: Float32Array) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
    for (let i = 0; i < this.pieces.length; i++) {
      const o = i * 7
      v.set(frame[o], frame[o + 1], frame[o + 2]).toArray(this.at, i * 3)
      q.set(frame[o + 3], frame[o + 4], frame[o + 5], frame[o + 6])
      m.compose(v, q, one)
      this.put(i, m)
    }
    this.commit()
  }

  private refresh() {
    for (let i = 0; i < this.pieces.length; i++) this.place(i)
    this.commit()
  }

  /** Puts piece `i` where it belongs at this moment of loading, moving or dragging. */
  private place(i: number) {
    const m = this.work
    const p = this.pieces[i]
    let [x, y, z] = p.c
    let shown = true
    const ease = this.mix < 1 ? 1 - Math.pow(1 - this.mix, 3) : 1
    if (this.from && ease < 1) {
      const o = i * 3
      const [fx, fy, fz] = [this.from[o], this.from[o + 1], this.from[o + 2]]
      const far = Math.min(1, Math.abs(x - fx) + Math.abs(y - fy) + Math.abs(z - fz))
      const lift = Math.sin(Math.PI * ease) * 0.35 * far
      x = fx + (x - fx) * ease
      y = fy + (y - fy) * ease
      z = fz + (z - fz) * ease + lift
    }
    const whole = Math.floor(this.step)
    if (p.group > whole) shown = false
    else if (p.group === whole && this.step !== Infinity) {
      // In through the doors, along the hold, then down onto its place.
      const part = this.step - whole
      const a = Math.min(1, part / 0.72)
      const b = Math.max(0, (part - 0.66) / 0.34)
      const ea = 1 - Math.pow(1 - a, 2.4)
      const eb = b * b * (3 - 2 * b)
      x += (this.exit + 1.2 - x + (p.c[0] - this.pieces[this.first[p.group]].c[0])) * (1 - ea)
      z += 0.28 * (1 - eb)
      shown = part > 0.02
    }
    if (this.away?.group === p.group) {
      x += this.away.by[0]
      y += this.away.by[1]
      z += this.away.by[2]
    }
    this.at[i * 3] = x
    this.at[i * 3 + 1] = y
    this.at[i * 3 + 2] = z
    if (shown) {
      m.copy(this.rot[p.group])
      m.setPosition(x, y, z)
    } else {
      m.makeScale(0, 0, 0)
    }
    this.put(i, m)
  }

  private put(i: number, m: THREE.Matrix4) {
    for (const s of this.parts[i]) this[s.mesh]!.setMatrixAt(s.i, s.local ? this.whole.multiplyMatrices(m, s.local) : m)
  }

  private commit() {
    for (const m of [this.box, this.wood, this.drum]) if (m) {
      m.instanceMatrix.needsUpdate = true
      m.boundingSphere = null
    }
  }

  /** Piece under a ray given in hold coordinates (metres), or -1. */
  pick(ray: THREE.Ray): number {
    let best = Infinity
    let hit = -1
    const box = new THREE.Box3()
    const p = new THREE.Vector3()
    for (let i = 0; i < this.pieces.length; i++) {
      if (this.pieces[i].group > this.step) continue
      const d = this.pieces[i].d
      const o = i * 3
      box.min.set(this.at[o] - d[0] / 2, this.at[o + 1] - d[1] / 2, this.at[o + 2] - d[2] / 2)
      box.max.set(this.at[o] + d[0] / 2, this.at[o + 1] + d[1] / 2, this.at[o + 2] + d[2] / 2)
      if (ray.intersectBox(box, p)) {
        const t = p.distanceToSquared(ray.origin)
        if (t < best) { best = t; hit = i }
      }
    }
    return hit
  }

  dispose() {
    for (const m of [this.box, this.wood, this.drum]) m?.dispose()
    this.geo.dispose()
    this.palletGeo.dispose()
    this.drumGeo.dispose()
    this.mat.dispose()
    this.depth.dispose()
    this.woodMat.dispose()
    this.drumMat.dispose()
    this.atlas.dispose()
  }
}

/** EUR pallet, 1200 x 800 x 144 mm, standing on z = 0 and centred on the origin. */
function palletGeometry() {
  const parts: [number, number, number, number, number, number][] = []
  for (const [y, w] of [[-0.3275, 0.145], [-0.17, 0.1], [0, 0.145], [0.17, 0.1], [0.3275, 0.145]]) parts.push([0, y, 0.133, 1.2, w, 0.022])
  for (const x of [-0.5275, 0, 0.5275]) parts.push([x, 0, 0.111, 0.145, 0.8, 0.022])
  for (const x of [-0.5275, 0, 0.5275]) for (const [y, w] of [[-0.35, 0.1], [0, 0.145], [0.35, 0.1]]) parts.push([x, y, 0.061, 0.145, w, 0.078])
  for (const [y, w] of [[-0.35, 0.1], [0, 0.145], [0.35, 0.1]]) parts.push([0, y, 0.011, 1.2, w, 0.022])
  return mergeBoxes(parts)
}

export function mergeBoxes(parts: [number, number, number, number, number, number][]) {
  const pos: number[] = [], nor: number[] = [], idx: number[] = []
  for (const [x, y, z, a, b, c] of parts) {
    const g = new THREE.BoxGeometry(a, b, c).translate(x, y, z)
    const o = pos.length / 3
    pos.push(...(g.getAttribute('position').array as Float32Array))
    nor.push(...(g.getAttribute('normal').array as Float32Array))
    idx.push(...Array.from(g.index!.array, i => i + o))
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** Steel drum of unit size with rolling hoops and rims. */
function drumGeometry() {
  const p: THREE.Vector2[] = []
  const r = 0.5
  p.push(new THREE.Vector2(0, -0.485), new THREE.Vector2(r * 0.93, -0.485), new THREE.Vector2(r * 0.93, -0.5), new THREE.Vector2(r, -0.5), new THREE.Vector2(r, -0.485), new THREE.Vector2(r * 0.965, -0.475))
  for (const c of [-0.17, 0.17]) p.push(new THREE.Vector2(r * 0.965, c - 0.02), new THREE.Vector2(r, c - 0.008), new THREE.Vector2(r, c + 0.008), new THREE.Vector2(r * 0.965, c + 0.02))
  p.push(new THREE.Vector2(r * 0.965, 0.475), new THREE.Vector2(r, 0.485), new THREE.Vector2(r, 0.5), new THREE.Vector2(r * 0.93, 0.5), new THREE.Vector2(r * 0.93, 0.485), new THREE.Vector2(0, 0.485))
  const g = new THREE.LatheGeometry(p, 28)
  return g.rotateX(Math.PI / 2)
}

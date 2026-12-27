// The loaded vehicle on paper: side, top and rear to one scale, with block numbers. Every
// kind of goods has its colour and its own hatching, so a black and white copy says the same.
import { ink } from '../data/palette'
import { flat, flatSize, type FlatView, type Rect } from '../draw/flat'
import type { Group, Item, Vec3, Vehicle } from '../model'
import { GREY, INK, RULE, TINT, WHITE, type Press, type Type } from './press'
import { circle, polygon, strokes, type Color, type Path } from './sheet'

export interface Look { color: number; pattern: number }

/** Colour and hatching of the goods at `index`; the pair repeats only after 144 kinds. */
export const lookOf = (index: number, color: number): Look => ({ color, pattern: (index + Math.floor(index / PATTERNS.length)) % PATTERNS.length })

/** Lines at an angle in degrees with a gap in points, or dots. */
type Stroke = { turn: number; gap: number } | { dots: number }
const PATTERNS: Stroke[][] = [
  [], [{ turn: 45, gap: 5 }], [{ turn: 135, gap: 5 }], [{ dots: 5 }], [{ turn: 45, gap: 6.5 }, { turn: 135, gap: 6.5 }], [{ turn: 45, gap: 2.4 }],
  [{ turn: 135, gap: 2.4 }], [{ dots: 3 }], [{ turn: 68, gap: 4 }], [{ turn: 112, gap: 4 }], [{ turn: 45, gap: 3.4 }, { turn: 135, gap: 3.4 }], [{ turn: 22, gap: 4 }],
]

const channels = (c: Color) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
export const mix = (a: Color, b: Color, k: number): Color => {
  const p = channels(a), q = channels(b)
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')
}
const light = (c: Color) => { const [r, g, b] = channels(c); return (0.3 * r + 0.59 * g + 0.11 * b) / 255 }

/** Fills a box with the look of its goods. */
export function swatch(p: Press, x: number, y: number, w: number, h: number, look: Look, outline = 0.6) {
  const fill = mix(ink(look.color), WHITE, 0.22)
  const line = light(fill) > 0.45 ? mix(fill, INK, 0.5) : mix(fill, WHITE, 0.6)
  p.rect(x, y, w, h, { fill })
  for (const s of PATTERNS[look.pattern]) {
    const d: number[] = []
    if ('dots' in s) {
      for (let j = Math.ceil(y / s.dots); j * s.dots < y + h; j++)
        for (let i = Math.ceil(x / s.dots); (i + (j & 1) / 2) * s.dots < x + w; i++) { const a = (i + (j & 1) / 2) * s.dots, b = j * s.dots; if (a > x + 0.5 && b > y + 0.5 && a < x + w - 0.5 && b < y + h - 0.5) d.push(a, b, a + 0.05, b) }
      if (d.length) p.path(strokes(d), { line, width: 0.95, round: true })
      continue
    }
    const a = (s.turn * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a)
    // Every line satisfies n·x + c·y = t; the steps are counted from the corner of the page.
    const corners = [x * n + y * c, (x + w) * n + y * c, x * n + (y + h) * c, (x + w) * n + (y + h) * c]
    for (let t = Math.ceil(Math.min(...corners) / s.gap) * s.gap; t < Math.max(...corners); t += s.gap) {
      const cut: number[] = []
      const add = (px: number, py: number) => { if (px >= x - 1e-6 && px <= x + w + 1e-6 && py >= y - 1e-6 && py <= y + h + 1e-6 && cut.length < 4 && (cut.length < 2 || Math.hypot(px - cut[0], py - cut[1]) > 0.01)) cut.push(px, py) }
      if (Math.abs(c) > 1e-6) { add(x, (t - x * n) / c); add(x + w, (t - (x + w) * n) / c) }
      if (Math.abs(n) > 1e-6) { add((t - y * c) / n, y); add((t - (y + h) * c) / n, y + h) }
      if (cut.length === 4) d.push(...cut)
    }
    p.strokes(d, line, 0.35)
  }
  if (outline) p.rect(x, y, w, h, { line: INK, width: outline })
}

/** The best free spot for a number on every block: the part of it that nothing covers. */
export function spots(rects: Rect[]): ({ x: number; y: number; w: number; h: number } | null)[] {
  const sorted = (v: number[]) => [...new Set(v)].sort((a, b) => a - b)
  const xs = sorted(rects.flatMap(r => [r.x, r.x + r.w])), ys = sorted(rects.flatMap(r => [r.y, r.y + r.h]))
  const X = new Map(xs.map((v, i) => [v, i])), Y = new Map(ys.map((v, i) => [v, i])), n = xs.length
  const owner = new Int32Array(n * ys.length).fill(-1)
  const span = (r: Rect) => [X.get(r.x)!, X.get(r.x + r.w)!, Y.get(r.y)!, Y.get(r.y + r.h)!]
  rects.forEach((r, i) => { const [a, b, c, d] = span(r); for (let y = c; y < d; y++) owner.fill(i, y * n + a, y * n + b) })
  return rects.map((r, i) => {
    const [a, b, c, d] = span(r)
    const tall = new Array(b - a).fill(0)
    let best = null, most = 0
    for (let y = c; y < d; y++) {
      for (let x = a; x < b; x++) tall[x - a] = owner[y * n + x] === i ? tall[x - a] + ys[y + 1] - ys[y] : 0
      for (let x = a; x < b; x++) {
        let h = tall[x - a]
        for (let e = x; e < b && h > 0; e++) {
          h = Math.min(h, tall[e - a])
          const w = xs[e + 1] - xs[x]
          // A number needs height as much as width; beyond that the larger spot wins.
          const score = Math.min(w, 1.4 * h) + 0.02 * Math.sqrt(w * h)
          if (h > 0 && score > most) { most = score; best = { x: xs[x], y: ys[y + 1] - h, w, h } }
        }
      }
    }
    return best
  })
}

export interface Scene {
  vehicle: Vehicle
  groups: Group[]
  look: (item: number) => Look
  /** Short name of the goods for large blocks. */
  name: (item: number) => string
  cog: Vec3 | null
  /** The view that sees the pieces of a block as discs. */
  discs?: (g: Group) => FlatView | null
  /** Lashing straps: where they lie along the vehicle, and how high they reach. */
  straps?: { x: number; top: number }[]
}

/** The view that looks along the axis of a drum, standing or lying. The room of a piece
 *  includes the gap to its neighbours. */
export function along(item: Item, { unit }: Group, gap: number): FlatView | null {
  const axis = item.kind === 'drum' ? [2, 0, 1].find(a => Math.abs(unit[a] - (a < 2 ? gap : 0) - item.size[2]) < 1) : undefined
  return axis === undefined ? null : (['rear', 'side', 'top'] as const)[axis]
}

const NUMBER: Type = { face: 'narrow-bold', size: 8, color: INK }
const NAME: Type = { face: 'narrow', size: 7, color: INK }

/** One view with its upper left corner at (x, y) and `k` points per millimetre. Returns the
 *  blocks that could be marked with their number. */
export function view(p: Press, which: FlatView, s: Scene, x: number, y: number, k: number) {
  const inner = s.vehicle.inner
  const [W, H] = flatSize(which, inner)
  p.rect(x, y, W * k, H * k, { fill: WHITE })
  const rects = flat(which, s.groups, inner)
  const free = spots(rects)
  rects.forEach((r, i) => {
    if (!free[i]) return
    const [a, b, w, h] = [x + r.x * k, y + r.y * k, r.w * k, r.h * k]
    const look = s.look(r.item)
    swatch(p, a, b, w, h, look, 0)
    const pw = w / r.nx, ph = h / r.ny
    if (Math.min(pw, ph) > 6 && s.discs?.(s.groups[r.group]) === which) {
      // One white piece with round holes covers the hatching between the drums.
      const d = polygon(a, b, a, b + h, a + w, b + h, a + w, b)
      for (let c = 0; c < r.nx; c++) for (let l = 0; l < r.ny; l++) d.push(...circle(a + pw * (c + 0.5), b + ph * (l + 0.5), pw / 2 - 0.3, ph / 2 - 0.3))
      p.path(d, { fill: WHITE, line: INK, width: 0.45 })
      p.rect(a, b, w, h, { line: INK, width: 0.75 })
      return
    }
    const faint: number[] = []
    if (pw > 2.2) for (let c = 1; c < r.nx; c++) faint.push(a + pw * c, b, a + pw * c, b + h)
    if (ph > 2.2) for (let c = 1; c < r.ny; c++) faint.push(a, b + ph * c, a + w, b + ph * c)
    const fill = mix(ink(look.color), WHITE, 0.22)
    p.strokes(faint, light(fill) > 0.45 ? mix(fill, INK, 0.62) : mix(fill, WHITE, 0.72), 0.3)
    p.rect(a, b, w, h, { line: INK, width: 0.75 })
  })
  zones(p, which, s, x, y, k)
  if (which !== 'rear') for (const t of s.straps ?? []) { const long = which === 'side' ? Math.min(t.top, H) : H; strap(p, x + t.x * k, y + (H - long) * k, long * k, k) }
  const middle = s.cog && [x + (which === 'rear' ? s.cog[1] : s.cog[0]) * k, y + (which === 'top' ? inner[1] - s.cog[1] : inner[2] - s.cog[2]) * k]
  // Numbers last, on top of everything.
  const marked = new Set<number>()
  rects.forEach((r, i) => {
    const f = free[i]
    if (!f) return
    const w = f.w * k, h = f.h * k, no = String(r.group + 1)
    const size = Math.min(8, h * 0.95, ((w - 1.6) * 8) / p.measure(no, NUMBER))
    if (size < 4.6) return
    const type = { ...NUMBER, size }, wide = p.measure(no, type)
    const name = size > 6.4 ? p.fit(s.name(r.item), NAME, w - wide - 11, 1)[0] : ''
    let long = name && !name.endsWith('…') ? p.measure(name, NAME) + 3 : 0
    const pad = Math.min(1.6, (w - wide) / 2), bh = size * 1.02
    const place = () => aside([x + f.x * k, y + f.y * k, w, h], wide + long + 2 * pad, bh, middle)
    // A name that cannot get out from under the sign for the centre of gravity is left out.
    let at = place()
    if (!at.clear && long) { long = 0; at = place() }
    const { x: cx, y: cy } = at, bw = wide + long + 2 * pad
    marked.add(r.group)
    p.rect(cx, cy, bw, bh, { fill: WHITE, line: INK, width: 0.4 })
    p.text(cx + pad, cy + size * 0.83, no, type)
    if (long) p.text(cx + pad + wide + 3, cy + size * 0.83 - 0.2, name, NAME)
  })
  if (middle) centre(p, middle[0], middle[1])
  p.rect(x, y, W * k, H * k, { line: INK, width: 1.1 })
  // The floor carries everything, so it is the strongest line.
  if (which !== 'top') p.rect(x - 1, y + H * k, W * k + 2, 2.2, { fill: INK })
  return marked
}

/** Place for a label of w × h in the middle of its block, or as near to it as the sign for
 *  the centre of gravity allows. */
function aside([a, b, c, d]: number[], w: number, h: number, middle: number[] | null) {
  const x = a + (c - w) / 2, y = b + (d - h) / 2
  if (!middle) return { x, y, clear: true }
  const r = 5.6, [mx, my] = middle, far = (v: number[]) => Math.hypot(v[0] - x, v[1] - y)
  const [left, right, top, low] = [a + 1, a + c - 1 - w, b + 1, b + d - 1 - h]
  const free = ([px, py]: number[]) => px > mx + r || px + w < mx - r || py > my + r || py + h < my - r
  const inside = ([px, py]: number[]) => px >= left && px <= right && py >= top && py <= low
  const ways = [[x, my - r - h - 0.1], [x, my + r + 0.1], [mx - r - w - 0.1, y], [mx + r + 0.1, y], [left, top], [right, top], [left, low], [right, low]]
  const best = free([x, y]) ? [x, y] : ways.filter(v => inside(v) && free(v)).sort((p, q) => far(p) - far(q))[0]
  return best ? { x: best[0], y: best[1], clear: true } : { x, y, clear: false }
}

/** Places no goods may stand on, and the opening of the doors. */
function zones(p: Press, which: FlatView, s: Scene, x: number, y: number, k: number) {
  const [, W, H] = s.vehicle.inner
  for (const [a, b, c, l, w, h] of s.vehicle.blocked) {
    const r = which === 'side' ? [a, H - c - h, l, h] : which === 'top' ? [a, W - b - w, l, w] : [b, H - c - h, w, h]
    const [px, py, pw, ph] = [x + r[0] * k, y + r[1] * k, r[2] * k, r[3] * k]
    p.rect(px, py, pw, ph, { fill: '#d9d9d9', line: GREY, width: 0.5 })
    p.strokes([px, py, px + pw, py + ph, px, py + ph, px + pw, py], GREY, 0.4)
  }
  const door = s.vehicle.door
  if (which === 'rear' && door) p.path(['M', x + ((W - door[0]) / 2) * k, y + H * k, 'L', x + ((W - door[0]) / 2) * k, y + (H - door[1]) * k, 'L', x + ((W + door[0]) / 2) * k, y + (H - door[1]) * k, 'L', x + ((W + door[0]) / 2) * k, y + H * k], { line: RULE, width: 0.8, dash: [3, 2] })
}

/** A strap in its true width of 50 mm, as long as it can still be seen. */
export function strap(p: Press, x: number, y: number, long: number, k: number) {
  const w = Math.max(1.7, 50 * k)
  p.rect(x - w / 2, y, w, long, { fill: WHITE, line: INK, width: 0.35 })
}

/** The usual sign for a centre of gravity: a disc with two filled quarters. */
export function centre(p: Press, x: number, y: number, r = 4) {
  p.path(circle(x, y, r), { fill: WHITE, line: INK, width: 0.7 })
  const q = r * 0.5522847
  p.path(['M', x, y, 'L', x + r, y, 'C', x + r, y - q, x + q, y - r, x, y - r, 'Z', 'M', x, y, 'L', x - r, y, 'C', x - r, y + q, x - q, y + r, x, y + r, 'Z'], { fill: INK })
}

/** Metre rule on top of a view: long marks every metre, short ones every half. */
export function rule(p: Press, x: number, y: number, mm: number, k: number) {
  const marks: number[] = [], half: number[] = []
  const every = 1000 * k > 13 ? 1 : 2
  for (let m = 0; m * 1000 <= mm; m++) {
    const at = x + m * 1000 * k
    marks.push(at, y, at, y - 4.4)
    if (m * 1000 + 500 <= mm) half.push(at + 500 * k, y, at + 500 * k, y - 2.6)
    if (m % every === 0) p.text(at, y - 6, String(m), { face: 'narrow', size: 7.4, color: INK }, { align: 'center' })
  }
  p.strokes(marks, INK, 0.6)
  p.strokes(half, INK, 0.4)
}

// ------------------------------------------------------------------ the vehicle itself

/** Where the parts of the vehicle are, in metres (scene/layout.ts). */
export interface Outline {
  bed: number
  nose: number
  tail: number
  wheels: { x: number; r: number }[]
}

/** Lower edge of a body at the height `low`, with an arch over every wheel on the way. */
function edge(from: number, to: number, low: number, wheels: { x: number; r: number }[]): Path {
  const d: Path = []
  for (const w of [...wheels].sort((a, b) => a.x - b.x)) {
    const r = w.r + 0.08, a = Math.asin(Math.max(-1, Math.min(1, (low - w.r) / r)))
    if (w.x - r < from || w.x + r > to) continue
    // Clockwise over the top in four pieces.
    const turn = Math.PI - 2 * a, step = turn / 4, q = (4 / 3) * Math.tan(step / 4) * r
    const at = (t: number) => [w.x + r * Math.cos(t), w.r + r * Math.sin(t)]
    d.push('L', ...at(Math.PI - a))
    for (let i = 0, t = Math.PI - a; i < 4; i++, t -= step) {
      const [p, e] = [at(t), at(t - step)]
      d.push('C', p[0] + q * Math.sin(t), p[1] - q * Math.cos(t), e[0] - q * Math.sin(t - step), e[1] + q * Math.cos(t - step), e[0], e[1])
    }
  }
  return [...d, 'L', to, low]
}

/** Cab, frame and wheels in the blue of the form. (x, y) is the front end of the floor. */
export function truck(p: Press, v: Vehicle, o: Outline, x: number, y: number, k: number) {
  const X = (m: number) => x + m * 1000 * k, Y = (above: number) => y + (o.bed - above) * 1000 * k
  const shape = (d: Path, fill = WHITE) => p.path(d.map((c, i, all) => (typeof c === 'string' ? c : coordinate(all, i) ? Y(c) : X(c))), { fill, line: RULE, width: 0.7 })
  const [L, , H] = v.inner.map(n => n / 1000)
  const beam = (a: number, b: number, low: number, high: number, fill = WHITE) => shape(['M', a, low, 'L', b, low, 'L', b, high, 'L', a, high, 'Z'], fill)
  const n = o.nose, front = o.wheels[0]
  if (v.kind === 'van') {
    const top = H + o.bed + 0.09, len = -0.02 - n
    const pane = Math.min(2.12, top - 0.22)
    shape(['M', n + 0.1, 0.26, ...edge(n + 0.1, L + 0.08, 0.26, o.wheels), 'L', L + 0.08, top, 'L', n + Math.max(1.75, len - 0.25), top, 'C', n + 1.58, top, n + 1.4, top - 0.1, n + 1.3, pane, 'L', n + 0.66, 1.3,
      'C', n + 0.4, 1.23, n + 0.17, 1.12, n + 0.12, 1, 'C', n + 0.04, 0.9, n, 0.78, n, 0.62, 'L', n, 0.38, 'C', n, 0.3, n + 0.04, 0.26, n + 0.1, 0.26, 'Z'])
    shape(['M', n + 0.98, 1.38, 'L', n + 1.42, pane - 0.12, 'L', n + len - 0.18, pane - 0.12, 'L', n + len - 0.18, 1.38, 'Z'], TINT)
  } else {
    const semi = v.kind === 'semi' || v.kind === 'container'
    const len = semi ? Math.min(2.26, -0.66 - n) : Math.min(2.3, -0.1 - n), back = n + len
    const roof = semi ? 3.8 : Math.min(3.1, Math.max(2.75, H + o.bed - 0.25)), glass = Math.min(2.82, roof - 0.2)
    const drive = semi ? Math.max(...o.wheels.slice(1).filter(w => w.x < L / 2).map(w => w.x), front.x) : L
    if (semi) beam(back - 0.4, drive + 0.75, 0.62, 0.88)
    // A chassis can reach out in front of its container and behind it.
    const kingpin = semi ? Math.min(0.02, drive - 1.2) : back - 0.4
    beam(kingpin, Math.max(L - 0.05, o.tail - 0.4), o.bed - 0.4, o.bed - 0.12)
    if (v.look === 'reefer') beam(-0.42, -0.03, o.bed + H - 1.6, o.bed + H, TINT)
    shape(['M', n + 0.14, 0.34, ...edge(n + 0.14, back, 0.34, [front]), 'L', back, roof - 0.12, 'C', back, roof - 0.04, back - 0.04, roof, back - 0.12, roof, 'L', n + 1.2, roof, 'C', n + 0.76, roof, n + 0.44, roof - 0.1, n + 0.31, glass,
      'L', n + 0.075, 1.62, 'C', n + 0.02, 1.54, n, 1.44, n, 1.32, 'L', n, 0.56, 'C', n, 0.42, n + 0.06, 0.34, n + 0.14, 0.34, 'Z'])
    const lean = (0.31 - 0.075) / (glass - 1.62), pane = (h: number) => n + 0.345 + (h - 1.62) * lean, top = Math.min(2.64, glass - 0.12)
    shape(['M', pane(1.76), 1.76, 'L', pane(top), top, 'L', n + 1.28, top, 'L', n + 1.28, 1.76, 'Z'], TINT)
  }
  for (const w of o.wheels) {
    p.path(circle(X(w.x), Y(w.r), w.r * 1000 * k), { fill: WHITE, line: RULE, width: 1.3 })
    p.path(circle(X(w.x), Y(w.r), w.r * 560 * k), { line: RULE, width: 0.5 })
  }
}

/** Whether the number at `i` of a path is a y value. */
function coordinate(d: Path, i: number) {
  let k = i
  while (typeof d[k - 1] === 'number') k--
  return (i - k) % 2 === 1
}

/** The next smaller scale of the tidy row 1:10, 1:15, 1:20 … for `k` points per millimetre. */
export function tidy(k: number) {
  const ratio = Math.max(10, Math.ceil(72 / 25.4 / k / 5 - 1e-9) * 5)
  return { ratio, k: 72 / 25.4 / ratio }
}

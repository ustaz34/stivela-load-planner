// Reads the report's own TrueType files (web/tools/fonts): which glyph a letter has, how wide
// it runs, what it looks like, and a copy of the file with only the glyphs a document uses.
// The same numbers go into the PDF and onto the preview, so the two cannot differ.

export type Face = 'sans' | 'sans-bold' | 'narrow' | 'narrow-bold'
export type Fonts = Record<Face, Font>

export interface Shape {
  glyphs: number[]
  /** Unicode of every glyph, for searching and copying in the PDF. */
  codes: number[]
  /** Way to the next glyph in thousandths of the type size, kerning included. */
  moves: number[]
  /** Whole length in the same unit. */
  width: number
  /** False when the font lacks one of the letters. */
  whole: boolean
}

/** Outline in font units, y upwards: M x y, L x y, Q cx cy x y, Z. */
export type Outline = (string | number)[]

const DROP = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g

/** Text as it is set: composed letters, no control characters, tabs and breaks as spaces. */
export const clean = (s: string) => s.normalize('NFC').replace(/[\t\n\r]+/g, ' ').replace(DROP, '')

export class Font {
  readonly upm: number
  readonly ascent: number
  readonly descent: number
  readonly capHeight: number
  readonly box: number[]
  readonly glyphs: number
  private view: DataView
  private at = new Map<string, [number, number]>()
  private map = new Map<number, number>()
  private wide: number
  private kerns: number[] = []
  private shapes = new Map<string, Shape>()
  private outlines = new Map<number, Outline>()

  /** `name` is the PostScript name that readers of the PDF will see. */
  constructor(readonly name: string, readonly bold: boolean, private data: Uint8Array) {
    const v = (this.view = new DataView(data.buffer, data.byteOffset, data.byteLength))
    for (let i = 0, n = v.getUint16(4); i < n; i++) {
      const o = 12 + i * 16
      this.at.set(String.fromCharCode(...data.subarray(o, o + 4)), [v.getUint32(o + 8), v.getUint32(o + 12)])
    }
    const head = this.table('head'), hhea = this.table('hhea'), os2 = this.table('OS/2')
    this.upm = v.getUint16(head + 18)
    this.box = [36, 38, 40, 42].map(o => v.getInt16(head + o))
    this.ascent = v.getInt16(hhea + 4)
    this.descent = v.getInt16(hhea + 6)
    this.wide = v.getUint16(hhea + 34)
    this.glyphs = v.getUint16(this.table('maxp') + 4)
    this.capHeight = v.getInt16(os2 + 88)
    this.readMap()
    if (this.at.has('kern')) {
      const k = this.table('kern')
      for (let i = 0, o = k + 4; i < v.getUint16(k + 2); i++, o += v.getUint16(o + 2)) if (v.getUint8(o + 4) === 2) this.kerns.push(o)
    }
  }

  private table(tag: string) {
    const t = this.at.get(tag)
    if (!t) throw new Error(`font without "${tag}"`)
    return t[0]
  }

  /** Character map, format 4. */
  private readMap() {
    const v = this.view, o = this.table('cmap')
    let s = 0
    for (let i = 0; i < v.getUint16(o + 2); i++) {
      const t = o + v.getUint32(o + 4 + i * 8 + 4)
      if (v.getUint16(t) === 4) s = t
    }
    if (!s) throw new Error('font without a character map')
    const n = v.getUint16(s + 6) / 2
    const end = s + 14, start = end + 2 * n + 2, delta = start + 2 * n, range = delta + 2 * n
    for (let i = 0; i < n; i++) {
      const from = v.getUint16(start + 2 * i), to = v.getUint16(end + 2 * i), d = v.getInt16(delta + 2 * i), r = v.getUint16(range + 2 * i)
      for (let c = from; c <= to && c !== 0xffff; c++) {
        const g = r ? v.getUint16(range + 2 * i + r + 2 * (c - from)) : c
        if (r === 0 || g) this.map.set(c, (g + d) & 0xffff)
      }
    }
  }

  glyph(code: number) { return this.map.get(code) ?? 0 }

  advance(glyph: number) {
    return this.view.getUint16(this.table('hmtx') + 4 * Math.min(glyph, this.wide - 1))
  }

  /** Class based kerning, format 2 of the kern table. */
  private kern(a: number, b: number) {
    const v = this.view
    for (const o of this.kerns) {
      const side = (at: number, g: number) => {
        const t = o + v.getUint16(o + at), i = g - v.getUint16(t)
        return i >= 0 && i < v.getUint16(t + 2) ? v.getUint16(t + 4 + 2 * i) : -1
      }
      const row = side(8, a), column = side(10, b)
      if (row < 0 || column < 0) continue
      const k = v.getInt16(o + row + column)
      if (k) return k
    }
    return 0
  }

  /** Lines up the glyphs of cleaned text. */
  shape(text: string): Shape {
    const known = this.shapes.get(text)
    if (known) return known
    const s: Shape = { glyphs: [], codes: [], moves: [], width: 0, whole: true }
    for (const ch of text) {
      const c = ch.codePointAt(0)!, g = this.glyph(c)
      if (!g) s.whole = false
      s.glyphs.push(g)
      s.codes.push(c)
    }
    const k = 1000 / this.upm
    s.glyphs.forEach((g, i) => {
      const m = (this.advance(g) + (i + 1 < s.glyphs.length ? this.kern(g, s.glyphs[i + 1]) : 0)) * k
      s.moves.push(m)
      s.width += m
    })
    if (this.shapes.size > 6000) this.shapes.clear()
    this.shapes.set(text, s)
    return s
  }

  private span(glyph: number): [number, number] {
    const v = this.view, l = this.table('loca'), g = this.table('glyf')
    const long = v.getInt16(this.table('head') + 50) === 1
    const at = (i: number) => g + (long ? v.getUint32(l + 4 * i) : 2 * v.getUint16(l + 2 * i))
    return [at(glyph), at(glyph + 1)]
  }

  outline(glyph: number): Outline {
    const known = this.outlines.get(glyph)
    if (known) return known
    const out: Outline = []
    this.outlines.set(glyph, out)
    const v = this.view
    const [from, to] = this.span(glyph)
    const n = from < to ? v.getInt16(from) : 0
    if (n < 1) return out
    let o = from + 10
    const ends = Array.from({ length: n }, (_, i) => v.getUint16(o + 2 * i))
    o += 2 * n
    o += 2 + v.getUint16(o)
    const total = ends[n - 1] + 1
    const flags: number[] = []
    while (flags.length < total) {
      const f = v.getUint8(o++)
      flags.push(f)
      if (f & 8) for (let r = v.getUint8(o++); r > 0; r--) flags.push(f)
    }
    const read = (short: number, same: number) => {
      let p = 0
      return flags.map(f => {
        if (f & short) p += f & same ? v.getUint8(o++) : -v.getUint8(o++)
        else if (!(f & same)) { p += v.getInt16(o); o += 2 }
        return p
      })
    }
    const xs = read(2, 16), ys = read(4, 32)
    let first = 0
    for (const last of ends) {
      const p = Array.from({ length: last - first + 1 }, (_, i) => ({ x: xs[first + i], y: ys[first + i], on: !!(flags[first + i] & 1) }))
      first = last + 1
      if (p.length < 2) continue
      const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true })
      const s = p.findIndex(q => q.on)
      const start = s < 0 ? mid(p[p.length - 1], p[0]) : p[s]
      const ring = s < 0 ? p : [...p.slice(s + 1), ...p.slice(0, s)]
      out.push('M', start.x, start.y)
      ring.forEach((q, i) => {
        if (q.on) { if (!i || ring[i - 1].on) out.push('L', q.x, q.y); return }
        const next = ring[i + 1] ?? start
        const e = next.on ? next : mid(q, next)
        out.push('Q', q.x, q.y, e.x, e.y)
      })
      out.push('Z')
    }
    return out
  }

  /** The file with the outlines of the given glyphs only. Numbers of glyphs stay as they are. */
  subset(used: Iterable<number>): Uint8Array {
    const keep = new Set([0, ...used])
    const parts: Uint8Array[] = []
    const loca = new DataView(new ArrayBuffer(4 * (this.glyphs + 1)))
    let size = 0
    for (let g = 0; g < this.glyphs; g++) {
      loca.setUint32(4 * g, size)
      if (!keep.has(g)) continue
      const [a, b] = this.span(g)
      parts.push(this.data.subarray(a, b))
      size += b - a
    }
    loca.setUint32(4 * this.glyphs, size)
    const copy = (tag: string) => { const [o, n] = this.at.get(tag)!; return this.data.slice(o, o + n) }
    const head = copy('head')
    const h = new DataView(head.buffer)
    h.setUint32(8, 0)
    h.setInt16(50, 1)
    const tables: [string, Uint8Array][] = [
      ['glyf', join(parts)], ['head', head], ['hhea', copy('hhea')], ['hmtx', copy('hmtx')], ['loca', new Uint8Array(loca.buffer)], ['maxp', copy('maxp')],
    ]
    const n = tables.length, power = 2 ** Math.floor(Math.log2(n))
    const top = new DataView(new ArrayBuffer(12 + 16 * n))
    top.setUint32(0, 0x00010000)
    top.setUint16(4, n)
    top.setUint16(6, 16 * power)
    top.setUint16(8, Math.log2(power))
    top.setUint16(10, 16 * n - 16 * power)
    let o = top.byteLength
    let headAt = 0
    const out: Uint8Array[] = [new Uint8Array(top.buffer)]
    tables.forEach(([tag, bytes], i) => {
      const e = 12 + 16 * i
      for (let k = 0; k < 4; k++) top.setUint8(e + k, tag.charCodeAt(k))
      top.setUint32(e + 4, sum(bytes))
      top.setUint32(e + 8, o)
      top.setUint32(e + 12, bytes.length)
      if (tag === 'head') headAt = o
      out.push(bytes, new Uint8Array(-bytes.length & 3))
      o += (bytes.length + 3) & ~3
    })
    const file = join(out)
    new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - sum(file)) >>> 0)
    return file
  }
}

export function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

/** Checksum of a table as TrueType defines it. */
function sum(b: Uint8Array) {
  let s = 0
  for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0
  return s
}

export const FACES: Record<Face, [name: string, bold: boolean]> = {
  'sans': ['SofiaSans-Regular', false], 'sans-bold': ['SofiaSans-Bold', true],
  'narrow': ['SofiaSansCondensed-Regular', false], 'narrow-bold': ['SofiaSansCondensed-Bold', true],
}

/** Opens all faces; `load` fetches the bytes of one file. */
export async function openFonts(load: (face: Face) => Promise<Uint8Array>): Promise<Fonts> {
  const all = await Promise.all((Object.keys(FACES) as Face[]).map(async f => [f, new Font(...FACES[f], await load(f))] as const))
  return Object.fromEntries(all) as Fonts
}

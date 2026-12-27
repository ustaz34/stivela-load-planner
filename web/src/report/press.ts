// The typesetter: measures text, breaks and shortens it so that it never leaves its box,
// and builds ruled forms and tables that run over several pages.
import { clean, type Face, type Fonts } from './font'
import { A4, MM, polygon, strokes, type Color, type Op, type Page, type Path, type Pictures } from './sheet'

/** Colours of the printed form. Typed words are pure black, so they stay sharp on any printer. */
export const RULE = '#1f3fc8', FAINT = '#b4c0ec', TINT = '#eef2fd', INK = '#000000', GREY = '#555555', WHITE = '#ffffff'
export const TONES = { error: '#c2201a', warning: '#8f4c06', note: '#1f3fc8', ok: '#19703f', next: '#1f3fc8' } as const

export interface Type { face: Face; size: number; color?: Color }
export type Align = 'left' | 'right' | 'center'

/** Sets words the report's own fonts have no letters for, as pictures in the device's fonts. */
export interface Foreign {
  /** Everything set so far, by id. */
  readonly pictures: Pictures
  width(s: string, face: Face, size: number): number
  picture(s: string, face: Face, size: number, color: Color): { id: string; w: number; h: number; up: number }
}

export const LABEL: Type = { face: 'sans', size: 6.8, color: RULE }
export const BODY: Type = { face: 'narrow', size: 8.6, color: INK }
export const STRONG: Type = { face: 'narrow-bold', size: 8.6, color: INK }

export interface FormCell {
  /** Share of the width of the row. */
  w: number
  no?: number
  label?: string
  value?: string
  type?: Type
  /** Most lines the value may take. */
  lines?: number
  /** Lines to write on by hand when there is no value. */
  blanks?: number
  draw?: (x: number, y: number, w: number, h: number) => void
  fill?: Color
}
export interface FormRow { h: number; cells: FormCell[] }

export interface Column<R> {
  head: string
  w: number
  align?: Align
  type?: Type | ((r: R) => Type)
  lines?: number
  /** Room kept free in front of the text, for something drawn there. */
  indent?: number
  text?: (r: R) => string
  /** A second line in small type. */
  under?: (r: R) => string
  draw?: (r: R, x: number, y: number, w: number, h: number) => void
}
export interface TableOptions<R> {
  /** Least height of a row. */
  row?: number
  /** Rows that run over the whole width, such as the name of a stop. */
  band?: (r: R) => boolean
  tint?: (r: R) => Color | undefined
  /** Rows that must not be the last on a page. */
  keep?: (r: R) => boolean
  /** Draws the title above the table's head on every page it continues on, with the row
   *  that comes next. */
  again?: (next: R) => void
}

const PAD = 3.2

export class Press {
  readonly pages: Page[] = []
  page!: Page
  /** Where the next thing goes. */
  y = 0
  left = 14 * MM
  right = 0
  bottom = 0
  /** Draws the head of a page that continues; returns where its content starts. */
  runningHead: (first: boolean) => number = () => 10 * MM
  private wide = false

  constructor(readonly fonts: Fonts, readonly foreign: Foreign | null = null) {}

  get width() { return this.right - this.left }

  open(landscape = this.wide, first = false) {
    this.wide = landscape
    this.page = { w: landscape ? A4.h : A4.w, h: landscape ? A4.w : A4.h, ops: [] }
    this.pages.push(this.page)
    this.right = this.page.w - 10 * MM
    this.bottom = this.page.h - 18 * MM
    this.y = this.runningHead(first)
  }

  /** Goes to a new page when less than `h` is left. Returns true when it did. */
  room(h: number) {
    if (this.y + h <= this.bottom) return false
    this.open()
    return true
  }

  // ------------------------------------------------------------------ marks

  op(o: Op) { this.page.ops.push(o) }
  line(x0: number, y0: number, x1: number, y1: number, line = RULE, width = 0.5) { this.op({ k: 'path', d: ['M', x0, y0, 'L', x1, y1], line, width }) }
  rect(x: number, y: number, w: number, h: number, o: { fill?: Color; line?: Color; width?: number }) { this.op({ k: 'rect', x, y, w, h, ...o }) }
  path(d: Path, o: { fill?: Color; line?: Color; width?: number; dash?: number[]; round?: boolean }) { this.op({ k: 'path', d, ...o }) }
  strokes(d: number[], line: Color, width: number) { if (d.length) this.path(strokes(d), { line, width }) }

  // ------------------------------------------------------------------ text

  measure(s: string, t: Type) {
    const c = clean(s), shape = this.fonts[t.face].shape(c)
    return shape.whole || !this.foreign ? (shape.width * t.size) / 1000 : this.foreign.width(c, t.face, t.size)
  }

  /** The text in a size and length that fit: first a little smaller, then cut with an ellipsis. */
  fit(s: string, t: Type, max: number, least = 0.86): [string, Type] {
    const w = this.measure(s, t)
    if (w <= max) return [s, t]
    const k = max / w
    if (k >= least) return [s, { ...t, size: t.size * k * 0.998 }]
    const small = { ...t, size: t.size * least }
    const letters = [...clean(s)]
    let lo = 0, hi = letters.length
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.measure(letters.slice(0, mid).join('').trimEnd() + '…', small) <= max) lo = mid
      else hi = mid - 1
    }
    return [lo ? letters.slice(0, lo).join('').trimEnd() + '…' : '', small]
  }

  /** Writes one line with its base at `y`; never wider than `max`. Returns its width. */
  text(x: number, y: number, s: string, t: Type, o: { align?: Align; max?: number; least?: number; turn?: number; alpha?: number } = {}) {
    if (!clean(s).trim()) return 0
    const [words, type] = o.max === undefined ? [s, t] as const : this.fit(s, t, o.max, o.least)
    const w = this.measure(words, type), c = clean(words)
    const at = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x
    const color = type.color ?? INK
    if (this.foreign && !this.fonts[type.face].shape(c).whole) {
      const p = this.foreign.picture(c, type.face, type.size, color)
      this.op({ k: 'picture', x: at, y: y - p.up, w: p.w, h: p.h, id: p.id, text: c })
    } else this.op({ k: 'text', x: at, y, s: c, face: type.face, size: type.size, color, ...(o.turn ? { turn: o.turn } : {}), ...(o.alpha ? { alpha: o.alpha } : {}) })
    return w
  }

  /** Breaks text into lines at spaces, and long words where they are full. */
  wrap(s: string, t: Type, max: number, most = 99): string[] {
    const out: string[] = []
    for (const part of s.split(/\r?\n/)) {
      let line = ''
      // A number and its unit stay together.
      for (let word of clean(part).replace(/(\d) (kg|t|m³|m|cm|mm)(?!\p{L})/gu, '$1\u00a0$2').split(' ')) {
        if (!word) continue
        const longer = line ? `${line} ${word}` : word
        if (this.measure(longer, t) <= max) { line = longer; continue }
        if (line) out.push(line)
        while (this.measure(word, t) > max && [...word].length > 1) {
          const letters = [...word]
          let n = letters.length - 1
          while (n > 1 && this.measure(letters.slice(0, n).join(''), t) > max) n--
          // A break after a hyphen, a slash or a comma reads better than one inside a word.
          const nice = letters.slice(0, n).findLastIndex((c, i) => i > n / 2 && /[-/,;+_]/.test(c)) + 1
          out.push(letters.slice(0, nice || n).join(''))
          word = letters.slice(nice || n).join('')
        }
        line = word
      }
      if (line) out.push(line)
    }
    if (out.length > most) {
      const rest = out.slice(most - 1).join(' ')
      out.length = most - 1
      out.push(this.shorten(rest, t, max))
    }
    return out
  }

  private shorten(s: string, t: Type, max: number) { return this.fit(s, t, max, 1)[0] }

  /** A paragraph; `y` is its upper edge. Returns the height. */
  para(x: number, y: number, w: number, s: string, t: Type, o: { lines?: number; leading?: number; align?: Align } = {}) {
    const step = t.size * (o.leading ?? 1.28)
    const lines = this.wrap(s, t, w, o.lines)
    lines.forEach((l, i) => this.text(o.align === 'right' ? x + w : o.align === 'center' ? x + w / 2 : x, y + t.size * 0.82 + i * step, l, t, { align: o.align }))
    return lines.length * step
  }

  // ------------------------------------------------------------------ forms

  /** Label with its number in the corner of a cell. */
  label(x: number, y: number, w: number, label: string, no?: number) {
    let at = x + PAD
    if (no !== undefined) at += this.text(at, y + 8.6, String(no), { face: 'narrow-bold', size: 8.4, color: RULE }) + 3
    this.text(at, y + 8.4, label, LABEL, { max: x + w - PAD - at })
  }

  cell(c: FormCell, x: number, y: number, w: number, h: number) {
    if (c.fill) this.rect(x, y, w, h, { fill: c.fill })
    if (c.label !== undefined) this.label(x, y, w, c.label, c.no)
    c.draw?.(x, y, w, h)
    const head = c.label === undefined ? 0 : 10.5
    const room = w - 2 * PAD
    if (c.value?.trim()) {
      let type = c.type ?? { face: 'sans-bold', size: 9.6 }
      const most = c.lines ?? 1
      const step = () => type.size * 1.2
      // Long addresses are set smaller before anything is cut off.
      while (type.size > 6.8 && (this.wrap(c.value, type, room).length > Math.min(most, Math.floor((h - head - 2) / step() + 0.2)))) type = { ...type, size: type.size - 0.4 }
      const lines = this.wrap(c.value, type, room, Math.max(1, Math.min(most, Math.floor((h - head - 2) / step() + 0.2))))
      // Low cells hold their line in the middle, so that neighbours stand on one line.
      const from = lines.length > 1 || (most > 1 && h > 36) ? y + head + type.size * 0.95 : y + h - (h - head - type.size * 0.72) / 2 - 1
      lines.forEach((l, i) => this.text(x + PAD, from + i * step(), l, type, { max: room }))
    } else if (c.blanks) {
      const step = (h - head) / c.blanks
      for (let i = 1; i <= c.blanks; i++) this.line(x + PAD, y + head + i * step - 4, x + w - PAD, y + head + i * step - 4, FAINT, 0.5)
    }
  }

  /** Rows of cells inside one frame. Moves down by its height. */
  form(rows: FormRow[], o: { x?: number; w?: number; frame?: boolean } = {}) {
    const x0 = o.x ?? this.left, w0 = o.w ?? this.width, top = this.y
    const inner: number[] = []
    let y = top
    rows.forEach((r, i) => {
      const sum = r.cells.reduce((s, c) => s + c.w, 0)
      let x = x0
      r.cells.forEach((c, k) => {
        const w = (w0 * c.w) / sum
        this.cell(c, x, y, w, r.h)
        x += w
        if (k + 1 < r.cells.length) inner.push(x, y, x, y + r.h)
      })
      y += r.h
      if (i + 1 < rows.length) inner.push(x0, y, x0 + w0, y)
    })
    this.strokes(inner, RULE, 0.5)
    if (o.frame !== false) this.rect(x0, top, w0, y - top, { line: RULE, width: 1.1 })
    this.y = y
  }

  // ------------------------------------------------------------------ tables

  /** A ruled table. Its head comes again on every page it reaches. */
  table<R>(columns: Column<R>[], rows: R[], o: TableOptions<R> = {}) {
    const sum = columns.reduce((s, c) => s + c.w, 0)
    let xs: number[] = []
    const place = () => {
      xs = [this.left]
      for (const c of columns) xs.push(xs[xs.length - 1] + (this.width * c.w) / sum)
      xs[xs.length - 1] = this.right
    }
    place()
    const type = (c: Column<R>, r: R) => (typeof c.type === 'function' ? c.type(r) : (c.type ?? BODY))
    const least = o.row ?? 13
    const height = (r: R) => {
      if (o.band?.(r)) return least + 1
      let h = columns.some(c => c.under?.(r)) ? least + UNDER.size * 1.1 : least
      columns.forEach((c, i) => {
        if (!c.text || !c.lines || c.lines < 2) return
        const t = type(c, r), n = this.wrap(c.text(r), t, xs[i + 1] - xs[i] - 2 * PAD - (c.indent ?? 0), c.lines).length
        h = Math.max(h, least + (n - 1) * t.size * 1.16)
      })
      return h
    }
    const headLines = () => Math.max(...columns.map((c, i) => this.wrap(c.head, HEAD, xs[i + 1] - xs[i] - 2 * PAD, 3).length))
    let top = 0
    let cuts: number[] = []
    const start = (next?: R) => {
      if (next !== undefined) o.again?.(next)
      place()
      top = this.y
      const h = headLines() * 7.6 + 5
      this.rect(this.left, top, this.width, h, { fill: TINT })
      columns.forEach((c, i) => {
        const w = xs[i + 1] - xs[i] - 2 * PAD
        const lines = this.wrap(c.head, HEAD, w, 3)
        lines.forEach((l, k) => this.text(c.align === 'right' ? xs[i + 1] - PAD : c.align === 'center' ? (xs[i] + xs[i + 1]) / 2 : xs[i] + PAD, top + h - 4.4 - (lines.length - 1 - k) * 7.6, l, HEAD, { align: c.align, max: w }))
      })
      this.y += h
      this.line(this.left, this.y, this.right, this.y, RULE, 0.7)
      cuts = []
    }
    // Column lines stop at the bands, which run over the whole width.
    let from = 0
    const columnLines = (to: number) => { if (to > from) for (let i = 1; i < columns.length; i++) cuts.push(xs[i], from, xs[i], to) }
    const close = () => {
      columnLines(this.y)
      this.strokes(cuts, FAINT, 0.45)
      this.rect(this.left, top, this.width, this.y - top, { line: RULE, width: 0.9 })
    }
    if (this.y + 34 + rows.slice(0, 2).reduce((s, r) => s + height(r), 0) > this.bottom) this.open()
    start()
    from = top
    rows.forEach((r, i) => {
      let need = height(r)
      for (let k = i; o.keep?.(rows[k]) && k + 1 < rows.length; k++) need += height(rows[k + 1])
      if (this.y + need > this.bottom) {
        close()
        this.open()
        start(r)
        from = top
      }
      const h = height(r), y = this.y, band = o.band?.(r)
      const tint = o.tint?.(r)
      if (tint) this.rect(this.left, y, this.width, h, { fill: tint })
      if (band) { columnLines(y); from = y + h }
      columns.forEach((c, k) => {
        const x = xs[k], w = xs[k + 1] - x
        if (c.draw) c.draw(r, x, y, w, h)
        if (!c.text) return
        const t = type(c, r), s = c.text(r)
        if (!s) return
        const at = x + PAD + (band ? 0 : c.indent ?? 0), room = (band ? this.right : x + w) - PAD - at
        const lines = c.lines && c.lines > 1 && !band ? this.wrap(s, t, room, c.lines) : [s]
        const step = t.size * 1.16, small = c.under?.(r)
        const base = y + h / 2 + t.size * 0.34 - ((lines.length - 1) * step + (small ? UNDER.size * 1.1 : 0)) / 2
        lines.forEach((l, j) => this.text(c.align === 'right' ? x + w - PAD : c.align === 'center' ? x + w / 2 : at, base + j * step, l, t, { align: c.align, max: room }))
        if (small) this.text(at, base + UNDER.size * 1.2, small, UNDER, { max: room, least: 0.8 })
      })
      this.y += h
      if (i + 1 < rows.length) this.line(this.left, this.y, this.right, this.y, FAINT, 0.45)
    })
    close()
  }

  // ------------------------------------------------------------------ signs

  /** Signs in front of findings, readable without colour. */
  sign(kind: keyof typeof TONES, x: number, y: number, size = 9) {
    const k = size / 20, p = (...v: number[]) => v.map((n, i) => (i % 2 ? y : x) + n * k)
    const c = TONES[kind], width = 1.7 * k * 1.1
    const bars = (...v: number[]) => this.path(strokes(p(...v)), { line: c, width })
    if (kind === 'ok') { const [a, b, d, e, f, g] = p(3.5, 10.5, 8, 15, 16.5, 5.5); this.path(['M', a, b, 'L', d, e, 'L', f, g], { line: c, width: width * 1.25 }) }
    else if (kind === 'next') { const [a, b, d, e, f, g] = p(7.5, 4, 13.5, 10, 7.5, 16); this.path(['M', a, b, 'L', d, e, 'L', f, g], { line: c, width: width * 1.25 }) }
    else if (kind === 'warning') { this.path(polygon(...p(10, 2.5, 18.5, 17, 1.5, 17)), { line: c, width }); bars(10, 7.5, 10, 12, 10, 13.4, 10, 15) }
    else if (kind === 'error') { this.path(polygon(...p(6.5, 2, 13.5, 2, 18, 6.5, 18, 13.5, 13.5, 18, 6.5, 18, 2, 13.5, 2, 6.5)), { fill: c }); this.path(strokes(p(6.6, 6.6, 13.4, 13.4, 13.4, 6.6, 6.6, 13.4)), { line: WHITE, width: width * 1.15 }) }
    else { this.path(polygon(...p(3, 3, 17, 3, 17, 17, 3, 17)), { line: c, width }); bars(10, 9, 10, 14.4, 10, 5.4, 10, 7) }
  }

  /** An empty box to tick. */
  box(x: number, y: number, size: number) { this.rect(x, y, size, size, { fill: WHITE, line: INK, width: 0.7 }) }
}

const HEAD: Type = { face: 'sans', size: 6.6, color: RULE }
const UNDER: Type = { face: 'narrow', size: 7.2, color: GREY }

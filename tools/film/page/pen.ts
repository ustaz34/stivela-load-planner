// Words and shapes over the 3D view, in the look of the program: cobalt, white paper with thin
// blue rules, and the program's own type.
export const W = 1920, H = 1080
export const BACK = '#1f3fc8', INK = '#101c4d', SOFT = '#4a5688', PAPER = '#ffffff', RULE = '#c6d0f3', ACCENT = '#1f3fc8'
export const GOOD = '#19703f', BAD = '#c2201a', STRAP = '#ff8a3c'
const SANS = '"Sofia Sans", sans-serif', NARROW = '"Sofia Sans Condensed", sans-serif'

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** Slow at both ends. */
export const ease = (v: number) => { const k = clamp(v); return k * k * k * (k * (6 * k - 15) + 10) }
/** Quick at first, and comes to rest. */
export const land = (v: number) => 1 - (1 - clamp(v)) ** 4
/** 0 before `from`, 1 after `from + time`. */
export const grow = (t: number, from: number, time = 0.5) => land((t - from) / time)

export interface Type { size: number; weight?: number; narrow?: boolean; color?: string; align?: CanvasTextAlign; max?: number }

export class Pen {
  constructor(readonly c: CanvasRenderingContext2D) {}

  font(o: Type) { this.c.font = `${o.weight ?? 700} ${o.size}px ${o.narrow ? NARROW : SANS}` }
  width(s: string, o: Type) { this.font(o); return this.c.measureText(s).width }

  /** `y` is the base line. Too long a line gets smaller. */
  text(s: string, x: number, y: number, o: Type) {
    const { c } = this
    let size = o.size
    while (o.max && size > 20 && this.width(s, { ...o, size }) > o.max) size--
    this.font({ ...o, size })
    c.fillStyle = o.color ?? PAPER
    c.textAlign = o.align ?? 'left'
    c.textBaseline = 'alphabetic'
    c.fillText(s, x, y)
    return this.width(s, { ...o, size })
  }

  /** Draws `what` faded by `alpha` and moved down by what is missing. */
  come(alpha: number, what: () => void, rise = 26) {
    if (alpha <= 0.002) return
    const { c } = this
    c.save()
    c.globalAlpha *= clamp(alpha)
    c.translate(0, (1 - alpha) * rise)
    what()
    c.restore()
  }

  box(x: number, y: number, w: number, h: number, fill: string = PAPER, line?: string, thick = 3) {
    const { c } = this
    c.beginPath()
    c.roundRect(x, y, w, h, 4)
    c.fillStyle = fill
    c.fill()
    if (line) { c.strokeStyle = line; c.lineWidth = thick; c.stroke() }
  }

  rule(x0: number, y0: number, x1: number, y1: number, color = RULE, thick = 2) {
    const { c } = this
    c.strokeStyle = color
    c.lineWidth = thick
    c.beginPath()
    c.moveTo(x0, y0)
    c.lineTo(x1, y1)
    c.stroke()
  }

  /** Paper squared for drawing, faint. */
  grid(alpha: number, shift = 0) {
    const { c } = this, step = 60
    c.save()
    c.globalAlpha *= alpha
    c.strokeStyle = PAPER
    for (let x = -(shift % step); x < W; x += step) { c.lineWidth = Math.round((x + shift) / step) % 4 ? 0.8 : 1.8; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke() }
    for (let y = 0; y < H; y += step) { c.lineWidth = Math.round(y / step) % 4 ? 0.8 : 1.8; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke() }
    c.restore()
  }

  /** The program's mark (web/src/ui/logo.tsx) and its name. */
  tick(x: number, y: number, s: number, color: string) {
    const { c } = this
    c.strokeStyle = color
    c.lineWidth = s * 0.17
    c.lineCap = 'butt'
    c.beginPath()
    c.moveTo(x, y + s * 0.52)
    c.lineTo(x + s * 0.36, y + s * 0.86)
    c.lineTo(x + s, y + s * 0.14)
    c.stroke()
  }
}

// Paints a page of drawing commands on a canvas, letter by letter from the same outlines
// that the PDF carries.
import type { Font, Fonts } from './font'
import { clean } from './font'
import type { Op, Page, Path } from './sheet'

type Canvas = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Images = Map<string, CanvasImageSource>

const letters = new WeakMap<Font, Map<number, Path2D>>()

function letter(font: Font, glyph: number) {
  let all = letters.get(font)
  if (!all) letters.set(font, (all = new Map()))
  let p = all.get(glyph)
  if (p) return p
  all.set(glyph, (p = new Path2D()))
  const d = font.outline(glyph)
  for (let i = 0; i < d.length; ) {
    const n = (k: number) => d[i + k] as number
    switch (d[i]) {
      case 'M': p.moveTo(n(1), n(2)); i += 3; break
      case 'L': p.lineTo(n(1), n(2)); i += 3; break
      case 'Q': p.quadraticCurveTo(n(1), n(2), n(3), n(4)); i += 5; break
      default: p.closePath(); i++
    }
  }
  return p
}

function trace(c: Canvas, d: Path) {
  c.beginPath()
  for (let i = 0; i < d.length; ) {
    const n = (k: number) => d[i + k] as number
    switch (d[i]) {
      case 'M': c.moveTo(n(1), n(2)); i += 3; break
      case 'L': c.lineTo(n(1), n(2)); i += 3; break
      case 'C': c.bezierCurveTo(n(1), n(2), n(3), n(4), n(5), n(6)); i += 7; break
      default: c.closePath(); i++
    }
  }
}

function paint(c: Canvas, o: Op, fonts: Fonts, images: Images) {
  if (o.k === 'text') {
    const font = fonts[o.face], s = font.shape(clean(o.s)), k = o.size / font.upm
    c.save()
    c.translate(o.x, o.y)
    if (o.turn) c.rotate((-o.turn * Math.PI) / 180)
    c.scale(k, -k)
    c.fillStyle = o.color
    c.globalAlpha = o.alpha ?? 1
    s.glyphs.forEach((g, i) => { c.fill(letter(font, g)); c.translate((s.moves[i] * font.upm) / 1000, 0) })
    c.restore()
  } else if (o.k === 'picture') {
    const i = images.get(o.id)
    if (i) c.drawImage(i, o.x, o.y, o.w, o.h)
  } else {
    if (o.k === 'rect') { c.beginPath(); c.rect(o.x, o.y, o.w, o.h) } else trace(c, o.d)
    if (o.fill) { c.fillStyle = o.fill; c.fill() }
    if (o.line) {
      const round = o.k === 'path' && o.round
      c.strokeStyle = o.line
      c.lineWidth = o.width ?? 0.5
      c.setLineDash((o.k === 'path' && o.dash) || [])
      c.lineCap = round ? 'round' : 'butt'
      c.lineJoin = round ? 'round' : 'miter'
      c.stroke()
    }
  }
}

/** Draws the page `scale` pixels per point, on white. */
export function paintPage(c: Canvas, page: Page, scale: number, fonts: Fonts, images: Images) {
  c.setTransform(scale, 0, 0, scale, 0, 0)
  c.imageSmoothingQuality = 'high'
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, page.w, page.h)
  for (const o of page.ops) paint(c, o, fonts, images)
}

// Words in letters the report's own fonts do not have (Arabic, Greek, Chinese …). The browser
// sets them in the fonts of the device; they go onto the page as a one-bit picture, fine
// enough for any printer, with the words behind it for searching and copying.
import type { Face } from './font'
import type { Foreign } from './press'
import type { Color, Pictures } from './sheet'

export type Canvas = HTMLCanvasElement | OffscreenCanvas
export type NewCanvas = (w: number, h: number) => Canvas
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export const penOf = (c: Canvas) => c.getContext('2d', { willReadFrequently: true }) as Pen

/** Dots per point: 576 to the inch. */
const FINE = 8
const TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

const font = (face: Face, px: number) => `${face.endsWith('bold') ? 700 : 400} ${px}px "Segoe UI", "Noto Sans", Roboto, Arial, sans-serif`
/** The narrow faces have no counterpart on the device, so their letters are pressed together. */
const press = (face: Face) => (face.startsWith('narrow') ? 0.86 : 1)

export class Strangers implements Foreign {
  readonly pictures: Pictures = new Map()
  private pen: Pen

  constructor(private sheet: NewCanvas) { this.pen = penOf(sheet(8, 8)) }

  width(s: string, face: Face, size: number) {
    this.pen.font = font(face, 100)
    return (this.pen.measureText(s).width * press(face) * size) / 100
  }

  picture(s: string, face: Face, size: number, color: Color) {
    const id = `${face} ${size.toFixed(2)} ${color} ${s}`, up = size * 1.1
    let p = this.pictures.get(id)
    if (!p) {
      const w = Math.ceil((this.width(s, face, size) + 1) * FINE), h = Math.ceil(size * 1.5 * FINE)
      const c = penOf(this.sheet(w, h))
      c.scale(FINE * press(face), FINE)
      c.font = font(face, size)
      c.textAlign = 'left'
      c.direction = TO_LEFT.test(s) ? 'rtl' : 'ltr'
      c.fillText(s, 0, up)
      const px = c.getImageData(0, 0, w, h).data, row = (w + 7) >> 3, bits = new Uint8Array(row * h)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[4 * (y * w + x) + 3] > 127) bits[y * row + (x >> 3)] |= 128 >> (x & 7)
      this.pictures.set(id, (p = { w, h, bits, color }))
    }
    return { id, w: p.w / FINE, h: p.h / FINE, up }
  }
}

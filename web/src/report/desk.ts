// The work behind the report window: sets a job, paints its pages and writes the PDF. It
// runs in the worker, and on the page itself in browsers whose workers cannot draw.
import { NAME } from '../brand'
import { paintPage, type Images } from './canvas'
import { compose, LOCALE, type Job, type Report } from './compose'
import { openFonts, type Face, type Fonts } from './font'
import { penOf, Strangers, type Canvas, type NewCanvas } from './foreign'
import { writePdf } from './pdf'
import type { Picture } from './sheet'

const FILES: Record<Face, URL> = {
  'sans': new URL('./fonts/sans.ttf', import.meta.url), 'sans-bold': new URL('./fonts/sans-bold.ttf', import.meta.url),
  'narrow': new URL('./fonts/narrow.ttf', import.meta.url), 'narrow-bold': new URL('./fonts/narrow-bold.ttf', import.meta.url),
}

async function fetchFont(face: Face) {
  const r = await fetch(FILES[face])
  if (!r.ok) throw new Error(`font ${face}: ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}

export interface Painted { canvas: Canvas; page: number; pages: number; w: number; h: number }

export class Desk {
  private fonts: Fonts | null = null
  private job: Job | null = null
  private report: Report | null = null
  private images = new WeakMap<Picture, CanvasImageSource>()

  constructor(private sheet: NewCanvas) {}

  async set(job: Job) {
    this.fonts ??= await openFonts(fetchFont)
    this.job = job
    this.report = compose(job, this.fonts, new Strangers(this.sheet))
  }

  /** Page `at` of the job, `width` pixels wide. */
  async page(at: number, width: number): Promise<Painted> {
    const r = this.report!, i = Math.min(Math.max(0, at), r.pages.length - 1), p = r.pages[i], scale = width / p.w
    const canvas = this.sheet(Math.round(width), Math.round(p.h * scale))
    const images: Images = new Map()
    for (const o of p.ops) {
      const picture = o.k === 'picture' && !images.has(o.id) && r.pictures.get(o.id)
      if (picture) images.set((o as { id: string }).id, await this.image(picture))
    }
    paintPage(penOf(canvas), p, scale, this.fonts!, images)
    return { canvas, page: i, pages: r.pages.length, w: p.w, h: p.h }
  }

  private async image(p: Picture): Promise<CanvasImageSource> {
    const known = this.images.get(p)
    if (known) return known
    let made: CanvasImageSource
    if (p.jpeg) made = await createImageBitmap(new Blob([p.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
    else {
      const c = this.sheet(p.w, p.h), data = new ImageData(p.w, p.h)
      if (p.pixels) data.data.set(p.pixels)
      else {
        const dots = new Uint32Array(data.data.buffer), row = (p.w + 7) >> 3
        const ink = [5, 3, 1].reduce((s, i) => (s << 8) | parseInt(p.color!.slice(i, i + 2), 16), 255) >>> 0
        for (let i = 0; i < dots.length; i++) { const x = i % p.w; if (p.bits![((i - x) / p.w) * row + (x >> 3)] & (128 >> (x & 7))) dots[i] = ink }
      }
      penOf(c).putImageData(data, 0, 0)
      made = c
    }
    this.images.set(p, made)
    return made
  }

  pdf() {
    const r = this.report!, j = this.job!
    const pdf = writePdf(r.pages, this.fonts!, r.pictures, {
      title: r.title, author: j.company.trim() || j.papers.sender.split('\n')[0].trim(), subject: r.marks[0]?.title ?? '', creator: `${NAME} ${j.version}`, date: new Date(j.at), lang: LOCALE[j.lang],
    }, r.marks)
    return { pdf, title: r.title }
  }
}

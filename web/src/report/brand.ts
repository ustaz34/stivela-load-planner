// Name and logo of the company that prints. They stay on this device and are never part of
// a shipment that is shared.
import { signal } from '@preact/signals'
import { keep, kept } from '../state/storage'
import type { Picture } from './sheet'

export interface Brand { company: string; /** Small PNG or JPEG file as a data URL. */ logo: string | null }

const clean = (b: Partial<Brand> | null): Brand => ({
  company: typeof b?.company === 'string' ? b.company.slice(0, 120) : '',
  logo: typeof b?.logo === 'string' && /^data:image\/(png|jpeg);base64,/.test(b.logo) && b.logo.length < MOST_KEPT ? b.logo : null,
})

const MOST_KEPT = 400_000
const MOST_FILE = 8_000_000
/** Longest side of the kept logo in pixels; on paper it is at most five centimetres wide. */
const SIDE = 640

export const brand = signal<Brand>(clean(kept('brand')))

/** False when the browser would not keep it. */
export function setBrand(part: Partial<Brand>) {
  brand.value = clean({ ...brand.value, ...part })
  return keep('brand', brand.value)
}

/** Whose name and mark head the video: null where neither was typed, and the program's own name
 *  stays. */
export function letterhead(b: Brand): Brand | null {
  const company = b.company.trim()
  return company || b.logo ? { company, logo: b.logo } : null
}

export type LogoFault = 'type' | 'size' | 'broken'

/** Reads a PNG, JPEG or SVG file, cuts empty margins off and makes it small enough to keep. */
export async function readLogo(file: File): Promise<{ logo: string } | { fault: LogoFault }> {
  const svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
  if (!svg && !/^image\/(png|jpeg)$/.test(file.type)) return { fault: 'type' }
  if (file.size > MOST_FILE) return { fault: 'size' }
  try {
    const image = await load(svg ? new Blob([sized(await file.text())], { type: 'image/svg+xml' }) : file)
    const w0 = image.naturalWidth, h0 = image.naturalHeight
    if (!w0 || !h0) return { fault: 'broken' }
    if (!svg && w0 * h0 > 60e6) return { fault: 'size' }
    // Drawn once to find its edges, once more at its final size.
    const first = Math.min(1, 1200 / Math.max(w0, h0)) * (svg ? 1200 / Math.max(w0, h0, 1200) : 1)
    const probe = draw(image, 0, 0, w0, h0, Math.max(1, Math.round(w0 * first)), Math.max(1, Math.round(h0 * first)))
    const [x, y, w, h] = edges(probe).map((n, i) => n * (i % 2 ? h0 / probe.height : w0 / probe.width))
    if (!w || !h) return { fault: 'broken' }
    for (let side = SIDE; side >= 120; side = Math.round(side * 0.7)) {
      const k = Math.min(svg ? Infinity : 1, side / Math.max(w, h))
      const c = draw(image, x, y, w, h, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
      const png = c.toDataURL('image/png')
      if (png.length < MOST_KEPT / 2) return { logo: png }
      // Photographs are smaller as JPEG, but only without see-through parts.
      if (opaque(c)) { const jpeg = c.toDataURL('image/jpeg', 0.88); if (jpeg.length < MOST_KEPT / 2) return { logo: jpeg } }
    }
    return { fault: 'size' }
  } catch {
    return { fault: 'broken' }
  }
}

/** The kept logo as the report wants it, standing on white paper. */
export async function logoPicture(url: string): Promise<Picture | null> {
  try {
    const i = await load(url), w = i.naturalWidth, h = i.naturalHeight
    if (url.startsWith('data:image/jpeg')) return { w, h, jpeg: Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0)) }
    return { w, h, pixels: pixels(draw(i, 0, 0, w, h, w, h, '#ffffff')) }
  } catch {
    return null
  }
}

function load(from: Blob | string) {
  const url = typeof from === 'string' ? from : URL.createObjectURL(from)
  return new Promise<HTMLImageElement>((yes, no) => {
    const i = new Image()
    i.onload = () => yes(i)
    i.onerror = () => no(new Error('picture'))
    i.src = url
  }).finally(() => { if (typeof from !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000) })
}

/** Browsers need a width and a height to draw an SVG; many files carry only a view box. */
function sized(text: string) {
  const d = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = d.documentElement
  if (svg.nodeName !== 'svg') throw new Error('no svg')
  const box = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  const plain = (n: string) => /^[\d.]+(px)?$/.test(svg.getAttribute(n) ?? '')
  if (!(plain('width') && plain('height')) && box.length === 4 && box[2] > 0 && box[3] > 0) {
    svg.setAttribute('width', String(box[2]))
    svg.setAttribute('height', String(box[3]))
  }
  return new XMLSerializer().serializeToString(d)
}

function draw(i: HTMLImageElement, x: number, y: number, w: number, h: number, dw: number, dh: number, back?: string) {
  const c = document.createElement('canvas')
  c.width = dw
  c.height = dh
  const p = c.getContext('2d', { willReadFrequently: true })!
  if (back) { p.fillStyle = back; p.fillRect(0, 0, dw, dh) }
  p.imageSmoothingQuality = 'high'
  p.drawImage(i, x, y, w, h, 0, 0, dw, dh)
  return c
}

const pixels = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
const opaque = (c: HTMLCanvasElement) => { const p = pixels(c); for (let i = 3; i < p.length; i += 4) if (p[i] < 255) return false; return true }

/** The part that is neither see-through nor white: x, y, width, height. */
function edges(c: HTMLCanvasElement) {
  const p = pixels(c), { width: w, height: h } = c
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x)
    if (p[i + 3] < 12 || (p[i] > 248 && p[i + 1] > 248 && p[i + 2] > 248)) continue
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    y1 = y
  }
  return x1 < 0 ? [0, 0, 0, 0] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
}

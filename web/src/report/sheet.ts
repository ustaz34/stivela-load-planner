// What a page is made of: a list of plain drawing commands. The PDF writer and the preview
// both read this list and nothing else. Points (1/72 inch), y downwards.
import type { Face } from './font'

export type Color = string

/** M x y, L x y, C x1 y1 x2 y2 x y, Z in one flat list. */
export type Path = (string | number)[]

export type Op =
  | { k: 'text'; x: number; y: number; s: string; face: Face; size: number; color: Color; turn?: number; /** 0 to 1; solid unless given. */ alpha?: number }
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill?: Color; line?: Color; width?: number }
  | { k: 'path'; d: Path; fill?: Color; line?: Color; width?: number; dash?: number[]; round?: boolean }
  | { k: 'picture'; x: number; y: number; w: number; h: number; id: string; text?: string }

export interface Page {
  w: number
  h: number
  ops: Op[]
}

/** A picture used on the pages: a ready JPEG file, plain pixels, or one colour through a mask.
 *  Nothing in them is half see-through: old printers stumble over that. */
export interface Picture {
  w: number
  h: number
  jpeg?: Uint8Array
  /** Red, green, blue and one unused byte, as a canvas hands them out. */
  pixels?: Uint8Array | Uint8ClampedArray
  /** One bit for every dot, rows filled up to whole bytes; 1 takes the colour. */
  bits?: Uint8Array
  color?: Color
}
export type Pictures = Map<string, Picture>

export interface Mark { title: string; page: number }

export const MM = 72 / 25.4

export const A4 = { w: 210 * MM, h: 297 * MM }

/** Many short strokes of one kind as a single path. */
export function strokes(d: number[]): Path {
  const p: Path = []
  for (let i = 0; i + 3 < d.length; i += 4) p.push('M', d[i], d[i + 1], 'L', d[i + 2], d[i + 3])
  return p
}

/** Four Bézier arcs around a centre, clockwise on the sheet; `s` is the half height of an oval. */
export function circle(x: number, y: number, r: number, s = r): Path {
  const k = r * 0.5522847, l = s * 0.5522847
  return [
    'M', x + r, y, 'C', x + r, y + l, x + k, y + s, x, y + s, 'C', x - k, y + s, x - r, y + l, x - r, y,
    'C', x - r, y - l, x - k, y - s, x, y - s, 'C', x + k, y - s, x + r, y - l, x + r, y, 'Z',
  ]
}

export const polygon = (...p: number[]): Path => p.flatMap((v, i) => (i % 2 ? [v] : [i ? 'L' : 'M', v])).concat('Z')

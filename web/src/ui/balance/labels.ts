// Puts names into a drawing so that they cover neither each other nor what is drawn there.
export interface Box { x0: number; x1: number; y0: number; y1: number }
export interface Place { x: number; y: number; at: 'start' | 'middle' | 'end' }
export interface Label { key: string; lines: string[]; /** The best one first. */ places: Place[] }

/** Height of a line of the condensed 13.5 px type. */
export const LINE = 15

let pen: CanvasRenderingContext2D | null | undefined
const known = new Map<string, number>()
/** Width of such a line. Where there is no canvas to measure with, a safe guess. */
export function wide(s: string) {
  let w = known.get(s)
  if (w !== undefined) return w
  if (pen === undefined) pen = globalThis.document?.createElement?.('canvas').getContext('2d') ?? null
  if (!pen) return s.length * 6.1
  if (!known.size || known.size > 400) {
    known.clear()
    pen.font = `600 13.5px ${getComputedStyle(document.documentElement).getPropertyValue('--narrow') || 'sans-serif'}`
  }
  known.set(s, (w = pen.measureText(s).width + 1))
  return w
}
/** To be called when another type may have arrived. */
export const measureAgain = () => known.clear()

export function boxOf(lines: string[], { x, y, at }: Place, w = Math.max(...lines.map(wide))): Box {
  const x0 = at === 'start' ? x : at === 'end' ? x - w : x - w / 2
  return { x0, x1: x0 + w, y0: y - 11, y1: y + 4 + LINE * (lines.length - 1) }
}

const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
/** Area that two boxes share. */
const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))

/** Space between two names, so that they do not read as one. */
const GAP = 4

/** Labels in the order of their importance. `line` and `taken` must stay visible, `thin` as far
 *  as there is a choice. A label without a free place is left out, or tried again in the
 *  next form that is given under the same key. */
export function arrange(labels: Label[], inside: Box, taken: Box[], line: { x: number; y: number }[], thin: Box[] = []) {
  const full = [...taken], out: { key: string; lines: string[]; place: Place }[] = []
  for (const { key, lines, places } of labels) {
    if (out.some(o => o.key === key)) continue
    const width = Math.max(...lines.map(wide)), box = (p: Place) => boxOf(lines, p, width)
    const free = (p: Place) => {
      const b = box(p)
      return b.x0 >= inside.x0 && b.x1 <= inside.x1 && b.y0 >= inside.y0 && b.y1 <= inside.y1 && !full.some(t => meet(t, b)) && !line.some(q => q.x > b.x0 - 3 && q.x < b.x1 + 3 && q.y > b.y0 && q.y < b.y1)
    }
    let place: Place | null = null, least = Infinity
    for (const p of places.filter(free)) {
      const b = box(p), over = thin.reduce((n, t) => n + shared(t, b), 0)
      if (over < least) { place = p; least = over }
    }
    if (!place) continue
    const b = box(place)
    full.push({ ...b, y0: b.y0 - GAP, y1: b.y1 + GAP })
    out.push({ key, lines, place })
  }
  return out
}

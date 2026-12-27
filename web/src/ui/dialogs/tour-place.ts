// Where the tour finds what it talks about, and where its words go.
export interface Box { x: number; y: number; w: number; h: number }

/** From the lit part to the words, and from the words to the edge of the window. */
const GAP = 14, EDGE = 12

/** What can be seen of an element: its box, cut by everything around it that scrolls. */
export function seen(el: Element): Box | null {
  let { left, top, right, bottom } = el.getBoundingClientRect()
  const cut = (l: number, t: number, r: number, b: number) => { left = Math.max(left, l); top = Math.max(top, t); right = Math.min(right, r); bottom = Math.min(bottom, b) }
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflow === 'visible') continue
    const r = p.getBoundingClientRect()
    cut(r.left, r.top, r.right, r.bottom)
  }
  cut(0, 0, innerWidth, innerHeight)
  return right - left > 8 && bottom - top > 8 ? { x: left, y: top, w: right - left, h: bottom - top } : null
}

/** The place for a card of `w` × `h` in a window of `W` × `H`: beside, below or above the lit
 *  part, wherever it covers least of it. */
export function place(lit: Box, w: number, h: number, W: number, H: number): [x: number, y: number] {
  const x = lit.x + (lit.w - w) / 2, y = lit.y + Math.min(40, (lit.h - h) / 2)
  const within = (v: number, size: number, all: number) => Math.max(EDGE, Math.min(all - size - EDGE, v))
  const covers = ([a, b]: [number, number]) => Math.max(0, Math.min(a + w, lit.x + lit.w) - Math.max(a, lit.x)) * Math.max(0, Math.min(b + h, lit.y + lit.h) - Math.max(b, lit.y))
  const spots = ([[lit.x + lit.w + GAP, y], [lit.x - GAP - w, y], [x, lit.y + lit.h + GAP], [x, lit.y - GAP - h]] as [number, number][])
    .map(([a, b]) => [within(a, w, W), within(b, h, H)] as [number, number])
  return spots.reduce((best, s) => (covers(s) < covers(best) - 1 ? s : best))
}

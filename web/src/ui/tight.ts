// A load that fills the length with nothing to spare. 34 euro pallets are 13.60 m in a hold of
// 13.61 m: on the screen they fit, on the ramp one pallet that sits askew keeps the last row
// out.
import { count, type Group, type Item } from '../model'

/** Room between two rows that the warning asks for, mm: the step of the rule «gap». */
export const PLAY = 10
/** More pieces than this are not a matter of rows of pallets. */
const MOST = 2000

/** What is left over the length, when unit loads stand in rows with less than `PLAY` for every
 *  join between two rows; otherwise null. Pallets and crates only: cartons are stacked by hand
 *  and give way. `gap` is the room the plan already keeps beside every piece. */
export function tight(items: Pick<Item, 'kind'>[], groups: Group[], length: number, gap: number): { left: number; rows: number } | null {
  if (gap >= PLAY) return null
  const floor = groups.filter(g => g.pos[2] === 0 && items[g.item].kind !== 'carton' && items[g.item].kind !== 'drum')
  if (!floor.length || floor.reduce((n, g) => n + count(g), 0) > MOST) return null
  const pieces = floor.flatMap(g => Array.from({ length: g.n[0] * g.n[1] }, (_, i) => ({
    x: g.pos[0] + (i % g.n[0]) * g.unit[0], y: g.pos[1] + Math.floor(i / g.n[0]) * g.unit[1], dx: g.unit[0], dy: g.unit[1],
  }))).sort((a, b) => a.x - b.x)
  const first = pieces[0].x
  // Where each piece would stand with the play in front of it, and how many rows lead there.
  const moved: { end: number; rows: number }[] = []
  for (const [i, p] of pieces.entries()) {
    let at = p.x - first, rows = 1
    for (let k = 0; k < i; k++) {
      const q = pieces[k]
      if (q.x + q.dx > p.x || q.y >= p.y + p.dy || p.y >= q.y + q.dy) continue
      const behind = moved[k].end + PLAY - gap
      if (behind > at) { at = behind; rows = moved[k].rows + 1 }
    }
    moved.push({ end: at + p.dx, rows })
  }
  const worst = moved.reduce((a, b) => (b.end > a.end ? b : a))
  const used = Math.max(...pieces.map(p => p.x + p.dx)) - first - gap
  return worst.end - gap > length ? { left: length - used, rows: worst.rows } : null
}

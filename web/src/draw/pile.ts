// A finished pallet in parallel perspective, seen from above one corner: flat areas in
// painting order, for the screen as well as for paper.
import type { Built, Group, Vec3 } from '../model'
import { extent } from '../model'

export type Side = 'top' | 'left' | 'right'

export interface Area {
  side: Side
  /** Index into `Built.groups`, or -1 for the pallet itself. */
  group: number
  /** Corners in millimetres on the paper, y downwards. */
  at: number[]
  /** Joints between pieces: x1, y1, x2, y2 and so on. */
  joints: number[]
}

const X = 0.866, Y = 0.5

/** Size of the picture of a box, in the millimetres of its areas. */
export const pileSize = ([l, w, h]: Vec3): [number, number] => [(l + w) * X, (l + w) * Y + h]

interface Block { lo: Vec3; hi: Vec3; n: Vec3; group: number }

/** Seen from this corner, `a` stands behind `b` or under it. */
const behind = (a: Block, b: Block) => [0, 1, 2].some(k => a.hi[k] <= b.lo[k]) && ![0, 1, 2].some(k => b.hi[k] <= a.lo[k])

/** What stands behind comes first. Blocks can stand around each other in a ring, so that none
 *  is the last one; then every piece is painted by itself. */
function painted(blocks: Block[], whole = true): Block[] {
  const waits = blocks.map(b => blocks.filter(a => a !== b && behind(a, b)).length)
  const out: Block[] = [], done = new Set<number>()
  while (out.length < blocks.length) {
    let next = blocks.findIndex((_, i) => !done.has(i) && !waits[i])
    if (next < 0 && whole) return painted(blocks.flatMap(pieces), false)
    // Single pieces hardly ever do that. If they do, any order has one small fault.
    if (next < 0) next = blocks.findIndex((_, i) => !done.has(i))
    done.add(next)
    out.push(blocks[next])
    blocks.forEach((b, i) => { if (!done.has(i) && behind(blocks[next], b)) waits[i]-- })
  }
  return out
}

function pieces(b: Block): Block[] {
  const unit = [0, 1, 2].map(k => (b.hi[k] - b.lo[k]) / b.n[k]), out: Block[] = []
  for (let z = 0; z < b.n[2]; z++) for (let y = 0; y < b.n[1]; y++) for (let x = 0; x < b.n[0]; x++) {
    const lo = [x, y, z].map((v, k) => b.lo[k] + v * unit[k]) as Vec3
    out.push({ lo, hi: lo.map((v, k) => v + unit[k]) as Vec3, n: [1, 1, 1], group: b.group })
  }
  return out
}

export function pile(size: Vec3, b: Pick<Built, 'pallet' | 'deck' | 'groups'>): Area[] {
  const [, w, h] = size
  const p = (x: number, y: number, z: number): [number, number] => [(w + x - y) * X, (x + y) * Y + h - z]
  const areas: Area[] = []
  const add = (side: Side, group: number, lo: Vec3, hi: Vec3, n: Vec3 = [1, 1, 1]) => {
    // The two directions of the face, and the third that stands still.
    const [u, v, k] = side === 'top' ? [0, 1, 2] : side === 'left' ? [0, 2, 1] : [1, 2, 0]
    const at = (a: number, c: number) => { const q: Vec3 = [0, 0, 0]; q[u] = a; q[v] = c; q[k] = hi[k]; return p(...q) }
    const joints: number[] = []
    for (let i = 1; i < n[u]; i++) { const a = lo[u] + ((hi[u] - lo[u]) * i) / n[u]; joints.push(...at(a, lo[v]), ...at(a, hi[v])) }
    for (let i = 1; i < n[v]; i++) { const a = lo[v] + ((hi[v] - lo[v]) * i) / n[v]; joints.push(...at(lo[u], a), ...at(hi[u], a)) }
    areas.push({ side, group, at: [at(lo[u], lo[v]), at(hi[u], lo[v]), at(hi[u], hi[v]), at(lo[u], hi[v])].flat(), joints })
  }
  const box = (group: number, lo: Vec3, hi: Vec3, n?: Vec3) => (['left', 'right', 'top'] as const).forEach(s => add(s, group, lo, hi, n))
  wood(b.pallet.size).forEach(([lo, hi]) => box(-1, [lo[0] + b.deck[0], lo[1] + b.deck[1], lo[2]], [hi[0] + b.deck[0], hi[1] + b.deck[1], hi[2]]))
  painted(b.groups.map((g: Group, group) => { const e = extent(g); return { lo: g.pos, hi: [0, 1, 2].map(k => g.pos[k] + e[k]) as Vec3, n: g.n, group } }))
    .forEach(q => box(q.group, q.lo, q.hi, q.n))
  return areas
}

/** Boards and blocks of the pallet as far as they can be seen, from behind to the front. */
function wood([l, w, h]: Vec3): [Vec3, Vec3][] {
  const board = Math.min(22, h / 5), foot = Math.min(145, l / 5, w / 5)
  const three = (len: number) => [0, (len - foot) / 2, len - foot]
  const out: [Vec3, Vec3][] = three(w).map(y => [[0, y, 0], [l, y + foot, board]])
  for (const x of three(l)) for (const y of three(w)) out.push([[x, y, board], [x + foot, y + foot, h - board * 1.5]])
  out.push([[0, 0, h - board * 1.5], [l, w, h]])
  return out
}

export interface Layer {
  /** Numbers of the layers that look like this, counted from 1 at the bottom. */
  no: number[]
  /** Pieces seen from above, in millimetres inside the outer size. */
  pieces: { item: number; x: number; y: number; w: number; h: number }[]
}

/** How the goods lie, from the bottom up: pieces that stand at one height are a layer. */
export function layers(groups: Group[]): Layer[] {
  const at = new Map<number, Layer['pieces']>()
  for (const g of groups) for (let k = 0; k < g.n[2]; k++) {
    const z = g.pos[2] + k * g.unit[2]
    let l = at.get(z)
    if (!l) at.set(z, (l = []))
    for (let i = 0; i < g.n[0]; i++) for (let j = 0; j < g.n[1]; j++) l.push({ item: g.item, x: g.pos[0] + i * g.unit[0], y: g.pos[1] + j * g.unit[1], w: g.unit[0], h: g.unit[1] })
  }
  const out: Layer[] = [], known = new Map<string, Layer>()
  ;[...at].sort((a, b) => a[0] - b[0]).forEach(([, pieces], i) => {
    pieces.sort((a, b) => a.y - b.y || a.x - b.x)
    const like = JSON.stringify(pieces), l = known.get(like)
    if (l) { l.no.push(i + 1); return }
    const fresh = { no: [i + 1], pieces }
    known.set(like, fresh)
    out.push(fresh)
  })
  return out
}

/** Numbers in a row become a range: 1, 2, 3, 5 is "1–3, 5". */
export function ranges(no: number[]): string {
  const out: string[] = []
  for (let i = 0; i < no.length; i++) {
    const from = i
    while (no[i + 1] === no[i] + 1) i++
    out.push(i > from ? `${no[from]}–${no[i]}` : String(no[i]))
  }
  return out.join(', ')
}

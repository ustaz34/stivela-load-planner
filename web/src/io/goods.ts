// Finds out which quantities, sizes, weights and names of a message speak of the same goods. Every
// phrase goes to the goods spoken of, begins others, holds for all of them or is left aside; each of
// that has its price, and so has everything that goods still lack in the end. Of all ways to read the
// message the cheapest one wins, so that a missing comma or an unusual order does no harm by itself.
import { kin, millimetres, stems, usual, type Phrase, type Side } from './phrases'
import type { Row } from './rows'
import type { Pack } from './words'

/** `each` when the words say that it is the weight of one of them, `open` for a figure without its unit. */
export interface Mass { kg: number; each?: boolean; open?: boolean; /** Of the goods before: "dito". */ soft?: boolean }
/** Goods as they are counted: pallets, or the cartons on them. */
export interface Part {
  pack?: Pack
  /** 0 when nobody said. */
  n: number
  /** So many in or on each of the others, and what those are. */
  per?: number
  on?: string
  /** The words say that these stand on the others, or hold them: "palete dizildi", "mit 40 Kartons". */
  tied?: boolean
  sides: Side[]
  base?: [number, number]
  /** Taken from the goods before: "aynı ölçü". */
  soft?: boolean
  gross?: Mass
  net?: Mass
  /** Of all of them together. */
  grossAll?: number
  netAll?: number
  /** What one of them weighs when it is empty. */
  tare?: number
}
export interface Good {
  id: number
  parts: Part[]
  name: string
  stems: string[]
  /** Some of the goods named before them. */
  child?: 'some' | 'rest' | 'nth'
  /** The id of those. */
  head?: number
  /** Named behind so many blank lines. */
  para?: number
  /** "Toplam 24 palet": the sum of others, if there are any. */
  total?: boolean
  /** Cancelled further on. */
  off?: boolean
  /** From a row of a table: never the sum of others. */
  row?: Row
  /** "The motor", "die Presse": there is one of it. */
  one?: boolean
  /** "Ölçüsünü bilmiyorum": the size is missing for a reason. */
  vague?: boolean
  /** One of several that were counted together and got a size or a weight each: the id of the first. */
  twin?: number
  /** "Palletised on 10 pallets, each 120x100x165": all goods named before stand on these. */
  holds?: boolean
  lack: number
  hash: number
}
/** To whom a phrase went: the id of the goods, or one of these. */
export const NOBODY = -1, SUM = -2, ALL = -3
export interface Trail { i: number; owner: number; before: Trail | null }
export interface State {
  cost: number
  rank: number
  goods: Good[]
  /** Goods that nothing reaches any more. */
  done: { goods: Good[]; before: State['done'] } | null
  made: number
  /** The goods spoken of, and the part of them. */
  now: number
  part: number
  /** 1: what follows is said of all goods, or of all that are counted in `of`; 2: of their sum; 3: of
   *  all pieces of the goods spoken of, "ikisi 600 kg". */
  scope: 0 | 1 | 2 | 3
  of: string
  join: number
  fresh: number
  sum: { n?: number; gross?: number; net?: number }
  /** The first of the goods that a series of figures is for. */
  run?: number
  trail: Trail | null
}

const START: State = { cost: 0, rank: 0, goods: [], done: null, made: 0, now: -1, part: 0, scope: 0, of: '', join: 0, fresh: 0, sum: {}, trail: null }
/** How many goods may still be spoken of. */
const REACH = 48
/** What lies further behind the cheapest way than this hardly ever wins, unless there are only a few. */
const BEHIND = 4, FEW = 24
/** What goods lack on the way may still come, above all while there are sizes ahead. */
const HOPE = 0.35, LATE = 0.7

export function search(phrases: Phrase[]): State {
  const width = Math.max(4, Math.min(240, Math.round(12000 / (phrases.length + 1)))), words = phrases.map(p => (p.name ? stems(p.name.split(/[^\p{L}\d'’]+/u).map(plain)) : []))
  const sizes = phrases.findLastIndex(p => p.is === 'size' || p.row)
  let beam = [START]
  phrases.forEach((p, i) => {
    const all: State[] = []
    // "3 palet seramik": the name that follows is that of the three.
    const own = p.name ? words[i] : phrases[i + 1]?.is === 'name' && (phrases[i + 1].sure! > 2 || p.lead) && !phrases[i + 1].join ? words[i + 1] : []
    const led = i && phrases[i - 1].is === 'name' && phrases[i - 1].to === p.from ? words[i - 1] : []
    for (const s of beam) step(s, p, i, words[i], own, led, i < sizes ? HOPE : LATE, all)
    const last = all.reduce((least, s) => Math.min(least, s.rank), Infinity) + BEHIND, near = all.filter(s => s.rank <= last), few = near.length < FEW, next = (few ? all : near).sort((a, b) => a.rank - b.rank)
    const seen = new Set<number>()
    beam = []
    for (const s of next) {
      const h = hashOf(s)
      if (seen.has(h)) continue
      seen.add(h)
      beam.push(s.goods.length > REACH ? { ...s, done: { goods: s.goods.slice(0, 16), before: s.done }, goods: s.goods.slice(16), now: Math.max(-1, s.now - 16) } : s)
      if (beam.length === (few ? Math.min(FEW, width) : width)) break
    }
  })
  for (const s of beam) s.rank = s.cost + lacks(everything(s), s.sum.gross)
  return called(beam.reduce((a, b) => (b.rank < a.rank ? b : a)), phrases)
}
/** "Ayrıca makine 200x150x180": a word nobody knows, right in front of goods without a name, is what they are. */
function called(s: State, phrases: Phrase[]): State {
  const owner: number[] = []
  for (let t = s.trail; t; t = t.before) owner[t.i] = t.owner
  const names = new Map<number, string>()
  for (const g of everything(s)) {
    const at = g.name || g.child ? 0 : owner.indexOf(g.id), p = at > 0 ? phrases[at - 1] : undefined
    if (p?.is === 'name' && owner[at - 1] === -1 && p.to === phrases[at].from && !p.gone && (p.sure ?? 0) >= 0.7) names.set(g.id, p.name!)
  }
  if (!names.size) return s
  const named = (all: Good[]) => all.map(g => (names.has(g.id) ? { ...g, name: names.get(g.id)! } : g)), back = (d: State['done']): State['done'] => (d ? { goods: named(d.goods), before: back(d.before) } : null)
  return { ...s, goods: named(s.goods), done: back(s.done) }
}
/** All goods of a way to read the message, in the order in which they came. */
export function everything(s: State): Good[] {
  const out = [s.goods]
  for (let d = s.done; d; d = d.before) out.push(d.goods)
  return out.reverse().flat()
}

const plain = (t: string) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/ß/g, 'ss')
const mix = (h: number, x: number) => { let a = Math.imul(h ^ (h >>> 15), 0x85ebca6b) + Math.imul((Math.round(x * 1000) | 0) ^ 0x9e3779b9, 0xc2b2ae35); a = Math.imul(a ^ (a >>> 13), 0x27d4eb2f); return a ^ (a >>> 16) }
const textHash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h }
function hashOf(s: State): number {
  let h = mix(mix(mix(mix(s.made, s.now), s.part * 7 + s.scope), s.join * 31 + s.fresh), textHash(s.of))
  for (const g of s.goods) h = mix(h, g.hash)
  return mix(mix(h, s.sum.n ?? -1), s.sum.gross ?? -1)
}

// -------------------------------------------------------------------- goods

const EMPTY: Part = { n: 0, sides: [] }
const wide = (s: Side[]) => s.reduce((n, x) => n + (x.axis === 'across' ? 2 : 1), 0)
/** How many of the three sides are known. */
export const known = (p: Part) => Math.min(3, Math.max(wide(p.sides), p.base ? 2 : 0) + (p.base && p.sides.length === 1 && p.sides[0].axis !== 'across' ? 1 : 0))
const piece = (p?: Pack) => !p || p.level === 0
/** How many of a part there are, going by what is said of the others. */
export function countOf(g: Good, p: Part): number {
  if (p.n) return p.n
  const outer = g.parts.find(x => x !== p && x.n && !piece(x.pack) && x.pack!.level > (p.pack?.level ?? 0)), inner = g.parts.find(x => x !== p && x.n && x.per)
  if (p.per && outer) return p.per * outer.n
  // "Her big bag bir palet üstünde"
  if (p.per === 1) { const o = g.parts.find(x => x !== p && !x.per); return o ? countOf(g, o) : 0 }
  if (inner && p.pack && p.pack.level > (inner.pack?.level ?? 0)) return inner.n % inner.per! === 0 ? inner.n / inner.per! : 0
  // "18 ton, palet başı 750 kg"
  const all = g.parts.map(x => x.grossAll ?? x.netAll ?? (x !== p && !x.n && !x.gross?.each ? x.gross?.kg : undefined)).find(Boolean), q = p.gross?.each && all ? all / p.gross.kg : 0
  return q > 1 && Math.abs(q - Math.round(q)) < 0.02 ? Math.round(q) : 0
}
/** Cubic millimetres, or 0. */
export const volume = (p: Part) => {
  const mm = p.sides.map(s => millimetres(s, p.sides))
  if (p.base && p.sides.length < 2) return p.base[0] * p.base[1] * (mm[0] ?? 0)
  const across = p.sides.findIndex(s => s.axis === 'across')
  return across >= 0 ? (mm[across] ** 2 * (mm[1 - across] ?? 0) * Math.PI) / 4 : mm.length === 3 ? mm[0] * mm[1] * mm[2] : 0
}
/** Kilograms of one piece in every way the weight can be read. */
export function weights(p: Part, n: number): number[] {
  const m = p.gross ?? p.net, all = p.grossAll ?? p.netAll, q = Math.max(1, n)
  return m ? (m.each || all ? [m.kg] : [m.kg, m.kg / q]) : all ? [all / q] : []
}
const heavy = (p: Part) => !!(p.gross ?? p.net ?? p.grossAll ?? p.netAll)

/** What it costs to load the goods as this part of them. */
export function worth(g: Good, p: Part): number {
  const n = countOf(g, p), sides = known(p), level = p.pack?.level ?? 0
  let c = Math.min([4, 2.7, 2.2, 0][sides], g.vague ? 1 : 4) + (n || g.child === 'nth' ? 0 : g.one ? 0.3 : 1)
  // What they hold or stand on may weigh something instead.
  const all = g.parts.some(x => x.grossAll ?? x.netAll), other = g.parts.some(x => x !== p && (x.gross ?? x.net) && countOf(g, x))
  c += heavy(p) || all ? 0 : other ? 0.2 : 0.7
  for (const o of g.parts) if (o !== p && !piece(o.pack) && o.pack!.level > level && countOf(g, o)) c += known(o) > 1 ? 3 : 1
  // "Paletler … 60x40x40" speaks of something else.
  if (level === 2 && p.sides.length > 1 && p.pack!.key === 'pallet' && sides > 1 && !p.sides.some(s => s.axis === 'across')) {
    const mm = p.sides.slice(0, 2).map(s => millimetres(s, p.sides))
    if (Math.min(...mm) < 390 || Math.max(...mm) < 590) c += 2
  }
  if (sides === 3) {
    const v = volume(p) / 1e9, kg = weights(p, n)
    if (v > 60) c += 2
    if (v > 0 && kg.length && !kg.some(k => k / v > 12 && k / v < 9000)) c += 1.5
  }
  return c
}
/** What speaks against one part of the goods standing in or on the other: they are too long for it, too many, or
 *  weigh next to nothing of what it weighs. "16 drums of 9 kg" and "5 pallets of 500 kg" are two kinds of goods. */
function strain(g: Good): number {
  let c = 0
  for (const o of g.parts) if (!piece(o.pack)) for (const p of g.parts) {
    const a = countOf(g, p), b = countOf(g, o), tied = o.tied || p.tied || p.per
    if (o === p || o.pack!.level < (p.pack?.level ?? 0) || !b) continue
    // "Kompresör 150x90x140 600 kg" and four stacks of something else
    if (!a && !tied && known(p) > 2 && known(o) > 2 && (p.gross ?? p.net)) c += 1.5
    if (!a || o.pack!.level === (p.pack?.level ?? 0)) continue
    // Where the words say it, sizes that were only guessed do no harm.
    const more = tied ? 1.5 : 1.1
    const long = (x: Part) => Math.max(...x.sides.map(s => millimetres(s, x.sides)), ...(x.base ?? [])), own = weights(p, a), all = weights(o, b)
    if (known(p) > 2 && known(o) > 2 && (long(p) > long(o) * more || volume(p) * a > volume(o) * b * more)) c += p.per ? 1 : 3
    if (!tied && own.length && all.length && !own.some(k => all.some(q => k * a <= q * b * 1.03 && k * a >= q * b * 0.5 - 60 * b))) c += 2
  }
  return c
}
function good(g: Omit<Good, 'lack' | 'hash'>): Good {
  // Which name it is makes no other way of it.
  let best = Infinity, h = mix(g.id, (g.child ? 1 : 0) + (g.name ? 2 : 0) + (g.total ? 4 : 0) + (g.off ? 8 : 0) + (g.one ? 0.5 : 0) + (g.vague ? 0.25 : 0) + (g.holds ? 0.125 : 0) + (g.head ?? -1) * 16)
  for (const p of g.parts) {
    h = mix(mix(mix(h, textHash(p.pack?.key ?? '')), p.n), p.per ?? 0)
    for (const s of p.sides) h = mix(mix(h, s.n), (s.unit?.length ?? 0) + (s.axis ? textHash(s.axis) % 97 : 0))
    h = mix(mix(mix(mix(mix(h, p.base?.[0] ?? 0), (p.gross?.kg ?? 0) + (p.gross?.each ? 0.25 : 0)), (p.net?.kg ?? 0) + (p.tare ?? 0) / 7), p.grossAll ?? 0), p.netAll ?? 0)
  }
  const out = { ...g, lack: 0, hash: h }
  for (const p of g.parts) best = Math.min(best, worth(out, p))
  out.lack = g.off ? 0 : best + (g.name || g.child ? 0 : 0.3) + (g.parts.length > 1 ? strain(out) : 0)
  return out
}
/** The outermost count of goods. */
export const many = (g: Good) => { let n = 0, level = -1; for (const p of g.parts) { const c = countOf(g, p), l = p.pack?.level ?? 0; if (c && l > level) { n = c; level = l } } return n }
export const sized = (g: Good) => g.parts.some(p => known(p) > 1)

/** "24 palet: 12'si …, 12'si …": goods whose number is that of the ones behind them are their sum. For
 *  each of the goods the one that it is a part of, or -1. */
export function heads(goods: Good[]): number[] {
  const of = goods.map(() => -1), kind = (g: Good) => g.parts.flatMap(p => (p.pack && p.pack.level > 0 && p.pack.key !== 'unit' ? [p.pack] : [])).reduce<Pack | undefined>((a, b) => (a && a.level >= b.level ? a : b), undefined)?.key
  for (let i = 0; i < goods.length - 1; i++) {
    if (of[i] >= 0 || goods[i].off || goods[i].row) continue
    const n = many(goods[i])
    if (!n) continue
    // What is called a sum is one, even if it is wrong.
    if (goods[i].total && !sized(goods[i])) { for (let j = i + 1; j < goods.length && !goods[j].total; j++) of[j] = i; continue }
    let sum = 0, k = i + 1
    const some = !!goods[k].child, open = sized(goods[i])
    // Goods with a size of their own lose only what is said to be some of them.
    for (; k < goods.length; k++) {
      const g = goods[k]
      if ((g.head !== undefined && g.head !== goods[i].id) || g.row) break
      // "Kasa 1" and "Kasa 2" below three pallets come on top of them, and so do two pallets below three cartons.
      if ((open ? g.child === 'nth' : !goods[i].total && !g.child) && kind(g) && kind(goods[i]) && kind(g) !== kind(goods[i])) break
      if (open ? !g.child : some && !g.child && many(g) + sum > n) break
      sum += many(g) || 1
      if (g.child === 'rest' && !many(g)) { sum = n; k++; break }
      if (sum >= n) { k++; break }
    }
    const got = k - i - 1
    if (open ? got > 0 && sum <= n && some : sum === n ? got > 1 || some : some && sum < n) for (let j = i + 1; j < k; j++) of[j] = i
  }
  // "4 IBC ve 12 big bag … IBC'lerin üçü": some of goods further up.
  goods.forEach((g, j) => {
    if (g.head === undefined || of[j] >= 0) return
    const i = goods.findIndex(x => x.id === g.head)
    if (i >= 0 && i < j && !goods[i].off && of[i] < 0 && goods.reduce((n, x) => (x.head === g.head ? n + (many(x) || 1) : n), 0) <= many(goods[i])) of[j] = i
  })
  return of
}

/** What all of them weigh, by what was said of one of them or of all; 0 if nothing was. */
export const kilosOf = (g: Good) => { const p = g.parts.find(q => q.grossAll ?? q.gross ?? q.net); return p ? (p.grossAll ?? (p.gross ?? p.net)!.kg * countOf(g, p)) : 0 }
/** The goods that stand on or in others which came later, and get loaded with them. */
export const carried = (goods: Good[]) => { const k = holder(goods); return goods.map((g, i) => i < k && lies(g, goods[k])) }
const holder = (goods: Good[]) => goods.findLastIndex(g => g.holds && sized(g))
/** Whether one of the first can be on one of the second: a frame 2.50 m long stands on no pallet of 1.20 m. */
function lies(g: Good, on: Good): boolean {
  const [a, b] = [g, on].map(x => { const p = x.parts.find(q => q.sides.length > 1); return p ? p.sides.map(s => millimetres(s, p.sides)).sort((m, n) => n - m) : [] })
  return !a.length || !b.length || (a[0] <= b[0] * 1.25 && a[1] <= b[1] * 1.25)
}

function lacks(goods: Good[], total?: number): number {
  let sum = 0
  const on = carried(goods), lack = goods.map((g, i) => (on[i] ? g.lack / 4 : g.lack))
  for (const x of lack) sum += x
  // "Palletised on 10 pallets, total gross weight incl. pallets 7,020 kg": a little more than what is on them.
  if (on.some(Boolean)) {
    const below = goods[holder(goods)], own = kilosOf(below), whole = total ?? own, load = goods.reduce((n, g, i) => n + (on[i] ? kilosOf(g) : 0), 0)
    if (load > whole * 0.7 && load < whole * 1.002) sum -= 1
    // Their names and weights are those of what stands on them.
    if (!below.name && goods.some((g, i) => on[i] && g.name)) sum -= 0.3
    if (!own && !total && goods.every((g, i) => !on[i] || kilosOf(g))) sum -= 0.7
  }
  if (total) for (const g of goods) if (!g.parts.some(heavy)) sum -= 0.5
  if (goods.length < 2) return sum
  const of = heads(goods)
  goods.forEach((g, i) => { if (g.total && of[i + 1] === i && !goods.some((x, j) => of[j] === i && x.child === 'rest' && !many(x)) && goods.reduce((n, x, j) => (of[j] === i ? n + (many(x) || 1) : n), 0) !== many(g)) sum += 0.8 })
  // "10 palet, 8'i …, 2'si …": the numbers prove it.
  goods.forEach((g, i) => { const own = goods.filter((_, j) => of[j] === i); if (own.length > 1 && own.reduce((n, x) => n + many(x), 0) === many(g)) sum -= 0.5 })
  for (let j = 1; j < goods.length; j++) {
    if (of[j] < 0) { if (goods[j].child) sum += 0.6; continue }
    const h = goods[of[j]], g = goods[j]
    // The sum itself needs nothing; the parts have its name, and count one each where nothing is said.
    if (of[j - 1] !== of[j]) sum -= !sized(h) ? lack[of[j]] : !h.parts.some(heavy) && goods.reduce((n, x, k) => (of[k] === of[j] ? n + (many(x) || 1) : n), 0) === many(h) ? 0.7 : 0
    if (!g.name && !g.child && h.name) sum -= 0.3
    if (!many(g) && g.child !== 'nth') sum -= Math.min(g.child ? 1 : 0.6, g.lack)
    // "4 x 1.2x1.0x1.4m 520kg, the fifth one is 560": the same size.
    if (sized(h) && !sized(g)) sum -= Math.min(g.lack, 4)
    else if (!g.parts.some(heavy) && h.parts.some(heavy)) sum -= 0.6
  }
  return sum
}

// -------------------------------------------------------------------- what a phrase may do

const same = (a: Side, b: Side) => Math.abs(millimetres(a) - millimetres(b)) < 1 || (a.n === b.n && (!a.unit || !b.unit))
/** "45 Rollen, 1,60 lang und 35 cm dick": beside its length the other side of a roll goes across it. */
/** "Boy: 420", "En: 160", "Yükseklik: 230": alone the first one seems to be millimetres. */
function agree(sides: Side[]): Side[] {
  const open = sides.filter(s => !s.unit && s.guess !== 'm')
  if (new Set(open.map(s => s.guess)).size < 2) return sides
  const guess = usual(open[0], open.map(s => ({ ...s, guess: undefined })))
  return sides.map(s => (open.includes(s) ? { ...s, guess } : s))
}
function thick(pack: Pack | undefined, sides: Side[]): Side[] {
  if (!pack?.round || sides.length !== 2 || !sides.every(s => s.axis && s.axis !== 'across')) return sides
  const long = sides.findIndex(s => s.axis === 'length'), at = long >= 0 ? long : sides.findIndex(s => s.axis === 'height')
  return sides.map((s, i) => (at < 0 || i === at ? s : { ...s, axis: 'across' }))
}
/** Adds a size to what is known; the second number is what that costs. */
function measured(p: Part, sides: Side[], base?: [number, number]): [Part, number] | null {
  if (base) {
    if (!piece(p.pack) && p.pack!.key !== 'pallet') return null
    if (p.base) return p.base[0] === base[0] && p.base[1] === base[1] ? [p, 0.05] : null
    return wide(p.sides) > 1 ? [p, 0.1] : [{ ...p, base }, 0]
  }
  if (p.soft) {
    // The same size as before, but another height.
    if (sides.length === 1 && p.sides.length === 3) return [{ ...p, soft: false, sides: [p.sides[0], p.sides[1], { ...sides[0], axis: 'height' }] }, 0.05]
    if (sides.length === 1 && p.base) return [{ ...p, soft: false, sides }, 0.05]
    return [{ ...p, soft: false, sides, base: undefined }, 0.1]
  }
  const have = wide(p.sides), more = wide(sides)
  // "Euro palet, h 1.20": two sides more can only be those of its base.
  if (p.base && have === 1 && more === 2) return sides.length === 2 && String(sides.map(s => Math.round(millimetres(s, sides) / 10)).sort((a, b) => a - b)) === String(p.base.map(n => n / 10).sort((a, b) => a - b)) ? [p, 0.05] : null
  if (!have) return more >= 2 && p.base ? [{ ...p, sides, base: more === 2 ? p.base : undefined }, 0.05] : [{ ...p, sides }, 0]
  if (have + more <= 3) {
    const axes = [...p.sides, ...sides].flatMap(s => (s.axis ? [s.axis] : []))
    // "Boy" is the height of what has two sides already.
    if (new Set(axes).size < axes.length && !(p.sides.length === 2 && sides.length === 1)) return null
    // The longer side of a pipe comes first, its section behind it.
    return [{ ...p, sides: thick(p.pack, agree(sides.length === 2 && p.sides[0].axis === 'height' ? [...sides, ...p.sides] : [...p.sides, ...sides])) }, 0]
  }
  const few = have < more ? p.sides : sides, most = have < more ? sides : p.sides
  return few.every(s => most.some(x => same(s, x))) && !(few.length === most.length && !few.every((s, i) => same(s, most[i]))) ? [{ ...p, sides: most }, 0.05] : null
}
const near = (a: number, b: number) => Math.abs(a - b) <= 0.02 * Math.max(a, b)
function weighed(p: Part, m: Phrase): [Part, number] | null {
  const one = m.net ? 'net' : 'gross', line = m.net ? 'netAll' : 'grossAll', old = p[one], sum = p[line], kg = m.n
  // "Toplam 85 kg … 200 kg" of ten cartons: the second one is of something else.
  const far = (each: number, all: number) => Math.abs(each * p.n - all) > all * 0.15
  if (m.all) {
    if (sum) return near(sum, kg) ? [p, 0.05] : null
    // "612 kg, toplam 1.836 kg"
    return !old || !p.n ? [{ ...p, [line]: kg }, 0] : near(old.kg, kg) ? [{ ...p, [one]: undefined, [line]: kg }, 0.05] : near(old.kg * p.n, kg) ? [{ ...p, [one]: { ...old, each: true }, [line]: kg }, -0.3] : [{ ...p, [line]: kg }, far(old.kg, kg) ? 3 : 1.5]
  }
  const mass: Mass = { kg, each: m.each, open: m.open }
  if (!old || old.soft) return [{ ...p, [one]: mass }, !sum || !p.n || near(kg * p.n, sum) ? 0 : far(kg, sum) ? 3.5 : 1.2]
  if (near(old.kg, kg)) return [{ ...p, [one]: { ...mass, each: old.each || m.each, open: old.open && m.open } }, 0.05]
  // "Toplam" may go without saying: "8000 kg, tanesi 1000 kg".
  return m.each && !old.each && !sum && p.n > 1 && near(kg * p.n, old.kg) ? [{ ...p, [one]: mass, [line]: old.kg }, 0] : null
}

/** `own` are the words of the name behind the phrase, `led` those of one right in front of it. */
function step(s: State, p: Phrase, i: number, words: string[], own: string[], led: string[], hope: number, next: State[]) {
  const stay = Math.max(s.join, p.join), begin = s.goods.length ? Math.min(s.fresh, p.fresh) : 0, g = s.goods[s.now] as Good | undefined
  const emit = (cost: number, owner: number, change: Partial<State> = {}) => {
    const n: State = { ...s, ...change, cost: s.cost + cost + (p.gone ? 3 : 0), join: 0, fresh: 1.6, trail: { i, owner, before: s.trail } }
    n.rank = n.cost + hope * lacks(n.goods, n.sum.gross)
    next.push(n)
  }
  const put = (k: number, x: Good) => { const goods = s.goods.slice(); goods[k] = x; return goods }
  /** Changes one part of the goods at `k` and goes on with them. */
  const change = (cost: number, k: number, part: number, to: Part, more: Partial<Good> = {}, state: Partial<State> = {}) => {
    const x = s.goods[k], parts = x.parts.slice()
    parts[part] = to
    emit(cost, x.id, { goods: put(k, good({ ...x, ...more, parts })), now: k, part, scope: 0, ...state })
  }
  const create = (cost: number, part: Part, more: Partial<Good> = {}) => emit(cost, s.made, { goods: [...s.goods, good({ id: s.made, name: '', stems: [], parts: [part], para: p.para, ...more })], made: s.made + 1, now: s.goods.length, part: 0, scope: 0 })
  const go = (cost: number, k: number, part: number) => emit(cost, s.goods[k].id, { now: k, part, scope: 0 })
  /** Which part of goods is meant by a word for a package. */
  const partOf = (x: Good, pack: Pack | undefined, now = 0) => {
    if (piece(pack)) { const k = x.parts.findIndex(q => piece(q.pack)); return k >= 0 ? k : now }
    return x.parts.findIndex(q => q.pack?.key === pack!.key)
  }
  /** The part, or a new one, or the pieces that nobody named yet. */
  const roomFor = (x: Good, pack: Pack | undefined, now: number): [number, Part, number] => {
    const k = partOf(x, pack, now)
    if (k >= 0) return [k, x.parts[k], 0]
    const loose = x.parts.findIndex(q => piece(q.pack))
    if (loose >= 0) return [loose, { ...x.parts[loose], pack }, 0.1]
    return [x.parts.length, { ...EMPTY, pack }, 0.4]
  }
  /** Gives a size or a weight to all goods that lack it. Right behind the last ones it is theirs alone. */
  const outer = (x: Good) => x.parts.reduce((a, b) => ((b.pack?.level ?? 0) > (a.pack?.level ?? 0) ? b : a)).pack
  const kinds = new Set(s.goods.map(outer).flatMap(x => (piece(x) ? [] : [x!.key]))).size
  const forAll = p.label ? 0.3 : 1 + begin * 0.2 + (begin > 1.5 ? 4.5 : 0), wideShare = forAll + (kinds > 1 ? 3 : 0)
  /** What is some of other goods has their size and weight, and "ölçüsünü bilmiyorum" waits for none. */
  const settled = (x: Good) => { const h = x.child && s.goods.find(y => y.id === x.head); return p.is === 'size' ? x.vague || (!!h && h.parts.some(q => known(q) > 2) && !x.parts.some(known)) : p.is === 'mass' && !!h && h.parts.some(heavy) }
  const share = (cost: number, add: (q: Part) => [Part, number] | null, key = s.of) => {
    if (p.gone) return
    const goods = s.goods.slice()
    // Of goods that nobody counted it is less likely.
    let n = 0, bare = 0, sides = -1
    for (let k = goods.length - 1; k >= 0; k--) {
      const x = goods[k], at = key ? x.parts.findIndex(q => q.pack?.key === key) : x.parts.reduce((b, q, j) => ((q.pack?.level ?? 0) > (x.parts[b].pack?.level ?? 0) ? j : b), 0)
      // The rows of a table wait for "alle Paletten 120x80", not for the size of what comes behind it.
      const to = at >= 0 && !(x.row && s.scope !== 1 && !p.label) && !settled(x) && (sides < 0 || p.is !== 'size' || s.scope === 1 || known(x.parts[at]) === sides) && add(x.parts[at])
      if (to && to[1] < 0.05) { sides = known(x.parts[at]); const parts = x.parts.slice(); parts[at] = to[0]; goods[k] = good({ ...x, parts }); n++; if (!many(x) && !x.child && !x.one) bare++ } else if (s.scope !== 1) break
    }
    if (n > 1 || (n && s.scope === 1)) emit(cost + (s.scope === 1 ? 0 : 0.3 * (n - 2)) + 0.5 * bare, ALL, { goods, scope: 1, of: key })
  }

  if (p.is === 'row') {
    const { sum, name, parts } = p.row!
    if (sum) emit(0, SUM, { scope: 2, sum: { ...s.sum, ...(sum.gross ? { gross: sum.gross } : {}), ...(sum.net ? { net: sum.net } : {}) } })
    else create(0, EMPTY, { name, stems: words, parts, row: p.row })
    return
  }

  // Left aside: the marks on both sides of it stay. The name of goods that are known is no idle word.
  const drop = p.gone ? 0 : p.is === 'name' && words.length && s.goods.some(x => kin(words, x.stems)) ? Math.max(p.drop, 0.8) : p.drop
  next.push({ ...s, cost: s.cost + drop, rank: s.rank + drop, join: stay, fresh: begin, trail: { i, owner: NOBODY, before: s.trail } })

  if (p.series && spread(p.series)) return
  if (p.how === 'fix' && (p.was !== undefined || p.is !== 'count') && mended()) return
  switch (p.is) {
    case 'count': count(); break
    case 'size': size(); break
    case 'mass': mass(); break
    case 'name': name(); break
    case 'about': about(); break
    case 'vague': if (g && known(g.parts[s.part]) < 3) change(stay * 0.3, s.now, s.part, g.parts[s.part], { vague: true }); break
    case 'same': {
      const others = [...s.goods.slice(0, Math.max(0, s.now)).reverse(), ...s.goods.slice(s.now + 1)], meant = words.length ? others.filter(x => kin(words, x.stems)) : []
      const from = (meant.length ? meant : others).flatMap(x => x.parts).find(q => known(q) > 1)
      if (g && from && !known(g.parts[s.part])) change(stay * 0.3 + 0.1, s.now, s.part, { ...g.parts[s.part], sides: from.sides, base: from.base, soft: true, ...(p.all && from.gross ? { gross: { ...from.gross, soft: true } } : {}) })
      break
    }
    default: number()
  }

  /** "3 sandık, 450, 380 ve 510 kg": one of them each. The goods are parted at the first figure; two goods
   *  or more that were named before get theirs in the same way. */
  function spread({ at, of }: { at: number; of: number }): boolean {
    const add = (q: Part) => (p.is === 'mass' ? weighed(q, { ...p, each: true, all: undefined }) : p.is === 'size' ? measured(q, p.sides, p.base) : null)
    let goods = s.goods, made = s.made, first = -1
    const outermost = (x: Good) => x.parts.reduce((b, q, j) => ((q.pack?.level ?? 0) > (x.parts[b].pack?.level ?? 0) ? j : b), 0)
    if (at) first = goods.findIndex(x => x.id === s.run)
    else if (g?.twin !== undefined && goods.filter(x => x.twin === g.twin).length === of) first = goods.findIndex(x => x.twin === g.twin)
    else if (g && !g.row && many(g) === of) {
      const k = outermost(g), parts = g.parts.map((q, j): Part => ({ ...q, n: j === k ? 1 : q.n % of ? 0 : q.n / of, grossAll: undefined, netAll: undefined }))
      goods = [...goods.slice(0, s.now), ...Array.from({ length: of }, (_, j) => good({ ...g, id: j ? made++ : g.id, parts, twin: g.id })), ...goods.slice(s.now + 1)]
      first = s.now
    } else if (goods.length >= of && goods.slice(-of).every(x => many(x) && !x.row && add(x.parts[outermost(x)]))) first = goods.length - of
    const x = goods[first + at], k = x && outermost(x), to = x && first >= 0 && add(x.parts[k])
    if (!to) return false
    emit(at ? 0 : 0.05 + stay * 0.2, x.id, { goods: goods.map((y, j) => (j === first + at ? good({ ...y, parts: y.parts.map((q, i) => (i === k ? to[0] : q)) }) : y)), made, now: first + at, part: k, scope: at === of - 1 ? 1 : 0, of: '', run: goods[first].id })
    return true
  }

  /** "6 değil 7": whatever was 6 is 7 now, of the goods just named or else of the last ones that had it.
   *  "Pardon, yükseklik 135" does not say what was wrong: that side, or the weight. */
  function mended(): boolean {
    const { was } = p, order = [...(g ? [s.now] : []), ...s.goods.map((_, k) => k).reverse().filter(k => k !== s.now)]
    const instead = (q: Part): Part | null => {
      if (p.is === 'count') return q.n === was ? { ...q, n: p.n } : null
      if (p.is === 'mass') { const one = q.gross ? 'gross' : 'net', m = q[one]; return m && (was === undefined || near(m.kg, was)) ? { ...q, [one]: { ...m, kg: p.n } } : null }
      if (p.sides.length > 1 || !q.sides.length) return p.sides.length > 1 && known(q) > 1 ? { ...q, sides: p.sides, base: undefined } : null
      const [x] = p.sides, at = was !== undefined ? q.sides.findLastIndex(y => y.n === was) : q.sides.findIndex(y => y.axis && y.axis === x.axis), k = at < 0 && was === undefined && x.axis === 'height' && q.sides.length === 3 ? 2 : at
      return k < 0 ? null : { ...q, sides: q.sides.map((y, j) => (j === k ? { ...y, n: x.n, text: x.text, unit: x.unit ?? y.unit } : y)) }
    }
    for (const k of order) for (const [j, q] of s.goods[k].parts.entries()) { const to = instead(q); if (to) { change(0, k, j, to); return true } }
    return false
  }

  function count() {
    if (p.lorry) return
    const { n } = p, how = p.how === 'fix' && p.was !== undefined ? undefined : p.how, title = p.name ? { name: p.name, stems: words } : {}
    // "12 palet: 7'si sandalye": pallets as well. "Diğer 3 sandık" are none of them.
    const counts = (x?: Good) => !!x && !x.child && x.parts.some(q => q.n && !piece(q.pack)), head = how === 'some' || how === 'rest' ? (counts(g) ? g : s.goods.findLast(counts)) : undefined, outer = head?.parts.reduce((a, b) => ((b.pack?.level ?? 0) > (a.pack?.level ?? 0) ? b : a)).pack
    const pack = p.pack && !(piece(p.pack) && outer) ? p.pack : outer, child = (how === 'some' || how === 'rest' || how === 'nth') && !(how === 'rest' && n && outer && outer.key !== pack!.key) ? how : undefined
    const one = n === 1 && !p.name && !how
    // "12 palet, 2 tanesi iptal"
    if (p.gone && how === 'some' && head) { const k = s.goods.indexOf(head), at = head.parts.findIndex(q => q.pack === outer); if (at >= 0 && head.parts[at].n > n) { emit(-3.5, head.id, { goods: put(k, good({ ...head, parts: head.parts.map((q, i) => (i === at ? { ...q, n: q.n - n } : q)) })), now: k, part: at, scope: 0 }); return } }
    if (how !== 'per' && (how !== 'fix' || !s.goods.length)) create(child && s.goods.length ? Math.min(begin, 0.3) : begin + (child ? 0.8 : how === 'sum' ? 0.4 : 0), { ...EMPTY, pack, n, base: p.base }, { ...title, child, head: child === 'some' ? head?.id : child && g?.child ? g.head : undefined, total: how === 'sum' || undefined })
    // Cartons of one kind and the pallets below them are two parts of the same goods.
    if (p.under && pack?.level === 2 && !child && how !== 'per' && s.goods.length > 1 && !s.goods.some(x => x.parts.some(q => q.pack?.level === 2))) create(s.scope === 1 ? 0.05 : begin + 0.3, { ...EMPTY, pack, n, base: p.base }, { ...title, holds: true })
    if (how === 'sum' || (how === 'some' && n > 1)) {
      // "Üç paletin toplam brütü": what follows is said of all of them.
      const all = s.goods.reduce((k, x) => k + (many(x) || 1), 0), strange = pack && !piece(pack) && !s.goods.some(x => x.parts.some(q => !q.pack || q.pack.key === pack.key))
      if (s.goods.length > 1 || (how === 'sum' && s.goods.length && all !== n)) emit(strange ? 2.5 : all === n ? 0 : 1.2, SUM, { scope: 2, of: '', sum: { ...s.sum, n } })
      for (let k = s.goods.length - 1; k >= 0; k--) if (s.goods[k].parts.some(q => countOf(s.goods[k], q) === n)) { emit(k === s.now ? 0.05 : 0.2, s.goods[k].id, { now: k, part: s.goods[k].parts.findIndex(q => countOf(s.goods[k], q) === n), scope: n > 1 ? 3 : 0 }); break }
    }
    // "There are four of them."
    if (how === 'some' && g && !g.parts.some(q => q.n)) change(0.1 + stay * 0.2, s.now, s.part, { ...g.parts[s.part], n })
    // "Bir palet 960 kg": each of the pallets named before; but "bir palet de zeytin".
    if (one && pack && !piece(pack) && !own.length) for (let k = s.goods.length - 1; k >= 0; k--) { const at = partOf(s.goods[k], pack); if (at >= 0 && many(s.goods[k]) > 1) { go(p.drop < 2 ? 0.15 : 0.6, k, at); break } }
    // "Pardon 15 palet": of the goods just named, or else of the last ones.
    if (how === 'fix') for (const k of [...(g ? [s.now] : []), ...s.goods.map((_, k) => k).reverse()]) { const x = s.goods[k], at = partOf(x, pack, k === s.now ? s.part : 0); if (at >= 0 && x.parts[at].n) { change(0, k, at, { ...x.parts[at], n }); break } }
    // "Havluya 2 koli daha": as many more of them.
    if (g && how === 'more') { const k = partOf(g, pack, s.part); if (k >= 0 && g.parts[k].n) change(0.3 + stay * 0.5, s.now, k, { ...g.parts[k], n: g.parts[k].n + n }) }
    if (!g || child) return
    let [at, part, cost] = roomFor(g, pack, s.part)
    // "500 pcs brake discs packed in 5 pallets"
    if (part.n && part.n !== n && !piece(pack) && piece(g.parts[at].pack)) [at, part, cost] = [g.parts.length, { ...EMPTY, pack }, 0.4]
    const counted = g.parts.some(q => q.n), base = part.base ?? p.base
    const named = p.name && !g.name ? title : {}, other = own.length && g.name && !kin(own, g.stems) ? 4 : 0
    if (how === 'per') {
      // "Her palette 31 panel": of the panels, not of the pallet.
      const inner = piece(pack) && !piece(part.pack) && (!p.of || (part.pack?.level ?? 0) >= p.of.level) ? g.parts.findIndex(q => piece(q.pack)) : at
      const held = { ...(inner === at ? part : g.parts[inner] ?? EMPTY), per: n, on: p.of?.key }
      change(0.05 + stay * 0.3, s.now, inner < 0 ? g.parts.length : inner, held)
      // "Zu je 4 auf einer Palette 120x120": what follows is said of the pallet.
      if (p.of && !piece(p.of) && inner >= 0 && partOf(g, p.of) < 0) emit(0.15 + stay * 0.3, g.id, { goods: put(s.now, good({ ...g, parts: [...g.parts.map((q, k) => (k === inner ? held : q)), { ...EMPTY, pack: p.of }] })), part: g.parts.length, scope: 0 })
      return
    }
    if (part.n === n) change(0.1 + stay * 0.6 + other + (p.join > 1 && how !== 'sum' && known(part) > 2 && heavy(part) ? 1 : 0), s.now, at, { ...part, base })
    // "Kavanoz 12 palet oldu"
    else if (part.n && p.turned) change(0.3 + stay * 0.3 + other, s.now, at, { ...part, n, base })
    else if (part.n) return
    else if (!counted) change(stay + (known(part) ? 0.1 : 0) + other + (known(part) > 2 && heavy(part) ? (p.join > 1 ? 1 : 0) + (led.length && !kin(led, g.stems) ? 1.5 : 0) : 0), s.now, at, { ...part, n, base }, named)
    else if (at === g.parts.length || !piece(part.pack)) {
      // "120 koli, 3 palet": one holds the other, if the numbers allow it.
      const of = g.parts.find(q => q.n)!, [out, inn] = (part.pack?.level ?? 0) > (of.pack?.level ?? 0) ? [n, of.n] : [of.n, n]
      // "9 takım, toplam 27 koli": every one of them in three cartons.
      const split = how === 'sum' && (part.pack?.level ?? 0) > (of.pack?.level ?? 0) && n % of.n === 0, fits = split || ((part.pack?.level ?? 0) !== (of.pack?.level ?? 0) && inn >= out)
      change(stay + cost * 0.5 + (p.on || g.parts.some(q => q.per) || split || (how === 'sum' && fits && inn % out === 0) ? 0.1 : fits && piece((part.pack?.level ?? 0) > (of.pack?.level ?? 0) ? of.pack : part.pack) && inn > 1 ? (inn % out ? 2.5 : 1.2) : fits && inn > out * 2 ? (inn % out ? 3.5 : 2) : 7) + (fits ? 0 : 3) + other, s.now, at, { ...part, n, base, tied: p.on || p.under || split || undefined }, named)
    }
  }

  function size() {
    const add = (q: Part) => measured(q, p.sides, p.base)
    if (s.scope === 1) share(0.1, add)
    else if (s.goods.length > 1) share(wideShare, add, '')
    create(begin + (p.base ? 1 : 0), { ...EMPTY, sides: p.sides, base: p.base })
    if (g) g.parts.forEach((q, k) => { const to = add(q); if (to) change(stay + to[1] + (k === s.part ? 0 : 0.5), s.now, k, to[0]) })
    for (let k = s.goods.length - 1; k >= 0; k--) if (k !== s.now) {
      const x = s.goods[k], at = x.parts.findIndex(q => !known(q) || (known(q) < 3 && p.sides.length === 1)), to = at >= 0 && add(x.parts[at])
      if (to) { change(2.5 + to[1] + ((x.para ?? 0) < (p.para ?? 0) ? 1.5 : 0), k, at, to[0]); break }
    }
  }

  /** "8 pcs 120x100x165, 3 pcs 80x120x165, GW 7.150": how much more likely one figure for several goods is
   *  the weight of one piece than that of all. Goods of different sizes seldom weigh the same. */
  function ofOne(kg: number): number {
    const of = heads(s.goods), own = s.goods.filter((x, k) => !of.includes(k) || sized(x)), n = own.reduce((k, x) => k + (many(x) || 1), 0)
    const m3 = own.flatMap(x => { const v = Math.max(...x.parts.map(volume)) / 1e9; return v > 0 ? [v] : [] })
    if (!m3.length) return 0.35
    const rare = (one: number) => m3.reduce((k, v) => k + Math.log10(one / v / 450) ** 2 + (v > 0.6 && one > 1500 ? 0.5 : 0), 0) / m3.length
    return rare(kg / n) - rare(kg) + (Math.max(...m3) - Math.min(...m3) > 0.01 ? -0.4 : 0.35)
  }

  function mass() {
    // "Palet darası 25 kg": it counts where only the goods on it were weighed.
    if (p.tare) {
      const empty = (x: Good) => { const at = x.parts.reduce((b, q, k) => ((q.pack?.level ?? 0) > (x.parts[b].pack?.level ?? 0) ? k : b), 0); return good({ ...x, parts: x.parts.map((q, k) => (k === at ? { ...q, tare: q.tare ?? p.n } : q)) }) }
      if (s.scope === 1 && s.goods.length > 1) emit(-3.05, ALL, { goods: s.goods.map(empty) })
      else if (g) emit(-3.05, g.id, { goods: put(s.now, empty(g)) })
      return
    }
    const add = (q: Part) => weighed(q, s.scope === 3 && !p.each ? { ...p, all: true } : p)
    if (p.drop === 0) return
    // "Toplam 2.400 kg:" in front of all goods.
    if (!s.goods.length && p.all && !p.each) emit(0.2, SUM, { scope: 2, sum: { ...s.sum, [p.net ? 'net' : 'gross']: p.n } })
    if (p.lead && !s.goods.some(x => own.length > 0 && kin(own, x.stems))) { create(begin, add({ ...EMPTY, pack: p.of })![0]); return }
    // "Brüt toplam 19.240 kg, net 17.500 kg": both speak of the same.
    const [mine, other] = p.net ? [s.sum.net, s.sum.gross] : [s.sum.gross, s.sum.net], twin = s.scope === 2 && !p.each && !mine && !!other && p.join <= p.fresh && (p.net ? p.n <= other && p.n > 0.6 * other : p.n >= other && 0.6 * p.n < other)
    const apart = p.all && p.join > p.fresh && p.join < 1.2 && s.goods.length === 1 && s.goods[0].parts.some(q => (q.gross ?? q.net)?.each)
    if ((s.goods.length > 1 ? p.all || s.scope === 2 : s.goods.length && (s.scope === 2 || apart)) && !p.each) {
      const of = heads(s.goods), own = s.goods.filter((x, k) => !of.includes(k) || sized(x)), each = own.map(x => { const q = x.parts.find(heavy); return q ? weights(q, countOf(x, q)).map(w => w * (countOf(x, q) || 1)) : null })
      const got = each.filter(Boolean).length, sum = (way: number) => each.reduce((k, x) => k + (x ? (x[way] ?? x[0]) : 0), 0), fits = got === own.length && (near(sum(0), p.n) || near(sum(1), p.n))
      // Where only the last goods have no weight yet, it is theirs.
      emit((s.scope ? 0 : 0.2) + (twin ? 0 : fits ? -1 : got === own.length ? 0.8 : got && got === own.length - 1 ? (p.join > p.fresh && p.n > sum(0) ? 0.2 : 1.5) : 0) + (s.scope === 2 && s.sum[p.net ? 'net' : 'gross'] && !p.all ? 2 : 0) + (g && led.length && kin(led, g.stems) ? 1.5 : 0), SUM, { scope: 2, sum: { ...s.sum, [p.net ? 'net' : 'gross']: p.n } })
    }
    if (s.goods.length > 1 && !p.all) {
      const lead = p.each ? 1 : ofOne(p.n), cost = s.scope === 1 ? 0.1 : wideShare + (p.each ? 0 : 0.3)
      share(cost + Math.max(0, -lead), add, s.scope === 1 ? s.of : '')
      // Pallets and crates seldom weigh the same, but their sum is one figure all the same.
      if (lead < 0 && s.scope !== 2 && !s.goods.some(x => x.parts.some(heavy))) emit(s.scope === 1 ? 0.1 : forAll + (p.each ? 0 : 0.3), SUM, { scope: 2, sum: { ...s.sum, [p.net ? 'net' : 'gross']: p.n } })
    } else if (s.scope === 1 && !p.all) share(0.1, add)
    if (g) {
      // "740 kg per bundle" says itself what it speaks of.
      const own = p.of && !piece(p.of) ? partOf(g, p.of) : -1
      g.parts.forEach((q, k) => { const to = add(q); if (to) change(stay + to[1] + (own >= 0 ? (k === own ? 0 : 3) : k !== s.part ? 0.5 : q.per && stay > 0 ? 0.6 : 0) + (p.all && s.scope === 1 && s.goods.length > 1 ? 1 : 0) + (twin ? 1.5 : 0), s.now, k, to[0]) })
      if (p.of && !piece(p.of) && own < 0) { const [k, part, cost] = roomFor(g, p.of, s.part), to = add(part); if (to) change(stay + to[1] + cost, s.now, k, to[0]) }
    }
    create(begin + 0.2, add({ ...EMPTY, pack: p.of })![0])
  }

  function name() {
    const sure = p.sure ?? 0, title = { name: p.name!, stems: words, one: p.one }
    if (p.gone) {
      const k = s.goods.findLastIndex(x => words.length > 0 && kin(words, x.stems)), x = s.goods[k]
      // "2 keson iptal" of eight leaves six.
      const at = x && p.n ? x.parts.findIndex(q => q.n === many(x)) : -1, less = at >= 0 && x.parts[at].n > p.n
      if (x) emit(-3.3, x.id, { goods: put(k, good(less ? { ...x, parts: x.parts.map((q, i) => (i === at ? { ...q, n: q.n - p.n } : q)) } : { ...x, off: true })) })
    }
    for (let k = s.goods.length - 1; k >= 0; k--) if (words.length && kin(words, s.goods[k].stems)) { go(0.05 + Math.min(stay, begin) * 0.2 + (s.goods.length - 1 - k) * 0.01, k, k === s.now ? s.part : 0); break }
    if (sure === 3 && s.goods.length > 1 && s.goods.every(x => !x.name)) emit(0.1, ALL, { goods: s.goods.map(x => good({ ...x, ...title })) })
    // "3 Packstücke: die Presse, …": the press is one of the three.
    // On a line below goods with size and weight it is mostly that of others.
    if (g && !g.name) change(stay + Math.max(0, 0.5 - 0.3 * sure) + (p.one && many(g) > 1 ? 1.5 : 0) + (p.join >= 0.8 && g.parts.some(q => known(q) > 2 && heavy(q)) ? 1 : 0), s.now, s.part, g.parts[s.part], title)
    create(begin + Math.max(0, 1.2 - 0.5 * sure), EMPTY, title)
  }

  function about() {
    const pack = p.pack, base = p.base
    // "Alles auf Europaletten": of all of them, not only of the last.
    if (p.all || (base && s.scope === 1 && s.goods.length > 1)) {
      if (s.goods.length > 1) {
        const goods = base ? s.goods.map(x => { const at = partOf(x, pack), to = at >= 0 && measured(x.parts[at], [], base); return to ? good({ ...x, parts: x.parts.map((q, k) => (k === at ? to[0] : q)) }) : x }) : s.goods
        emit(0.05, ALL, { goods, scope: 1, of: pack && !piece(pack) && s.goods.some(x => partOf(x, pack) >= 0) ? pack.key : '' })
      } else if (g) go(0.05, s.now, Math.max(0, pack ? partOf(g, pack, s.part) : s.part))
      return
    }
    if (!pack) return
    if (g && p.n) { const [at, part] = roomFor(g, pack, s.part); change(stay * 0.3, s.now, at, { ...part, per: 1, base: part.base ?? base }); return }
    if (g) {
      let [at, part, cost] = roomFor(g, pack, s.part)
      // "620 panels, 31 per pallet. Pallet 230x113x125": the pallet is something else than a panel.
      const held = base === undefined && g.parts.some(q => q.n && piece(q.pack) && q.per && q.on === pack.key)
      if ((p.apart || held) && part.n && piece(g.parts[at]?.pack)) [at, part, cost] = [g.parts.length, { ...EMPTY, pack }, 0.1]
      const to = base ? measured(part, [], base) : ([part, 0] as [Part, number])
      if (to) change(cost + stay * (cost > 0.3 ? 0.6 : 0.3) + (cost && p.join > 1 && g.parts.some(q => known(q) > 2 && heavy(q)) ? 1 : 0), s.now, at, to[0])
    }
    const with_ = s.goods.flatMap((x, k) => (partOf(x, pack) >= 0 && !piece(x.parts[partOf(x, pack)].pack) ? [k] : []))
    // "Yağ paletleri": those of the oil alone.
    if (p.many && with_.length > 1 && !(led.length && g && kin(led, g.stems))) emit(0.1, ALL, { scope: 1, of: pack.key })
    const last = with_.filter(k => k !== s.now).pop()
    // "IBC'lerin": there is only one kind of them.
    if (last !== undefined) go((with_.length === 1 && !piece(pack) ? 0.02 : 0.3) + begin * 0.1, last, partOf(s.goods[last], pack))
    create(begin + 0.4, { ...EMPTY, pack, base })
  }

  /** A figure alone: the height behind a base, the weight behind a size, or how many. */
  function number() {
    const side: Side = { n: p.n, text: String(p.n), guess: p.n < 4 ? 'm' : p.n > 400 ? 'mm' : 'cm' }, mm = millimetres(side)
    if (g) {
      const q = g.parts[s.part]
      // "Euro palette, 1.10, 650": what is still missing, in the usual order.
      if (known(q) === 2 && mm >= 50 && mm <= 3200) { const to = measured(q, [{ ...side, axis: 'height' }]); if (to) change(stay * 0.7 + (p.n > 0.5 && p.n < 3.1 && !Number.isInteger(p.n) ? 0.15 : 0.5), s.now, s.part, to[0]) }
      if ((known(q) === 3 || p.each) && !q.gross && p.n >= 1) change(stay * 0.7 + (p.each ? 0 : q.n && p.n >= 50 ? 0.3 : 0.5), s.now, s.part, { ...q, gross: { kg: p.n, open: true, each: p.each } })
      if (!q.n && Number.isInteger(p.n) && p.n < 5000) change(stay + 0.6, s.now, s.part, { ...q, n: p.n })
      // "Alçının paleti 1 ton, derz 800": the weight here as well.
      else if (known(q) < 2 && !q.gross && p.n >= 10 && s.goods.some(x => x !== g && x.parts.some(y => y.gross && !known(y)))) change(stay * 0.7 + 0.3, s.now, s.part, { ...q, gross: { kg: p.n, open: true, each: true } })
    }
    if (Number.isInteger(p.n) && p.n < 5000) create(begin + 0.8, { ...EMPTY, n: p.n })
  }
}

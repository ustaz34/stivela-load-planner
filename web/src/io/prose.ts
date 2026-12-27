// Goods told in words, as in an e-mail or a chat: "3 palet tekstil 80x120x145 cm, 612 kg". Every kind
// of goods becomes a row; quantity, size and weight get columns of their own next to the text itself,
// so that what was read can be compared with what was written. words.ts knows the words, phrases.ts
// puts them together, goods.ts says which of them belong to the same goods.
import { BLANKS, LIMITS, emptyGrid, separator, split, tidy } from './csv'
import { baseNamed, cares, fold, isTotalLine, kindIn, numberIn, type Column, type Grid, type Note, type Role, type SizeUnit, type Value } from './detect'
import { ALL, NOBODY, SUM, carried, countOf, everything, heads, kilosOf, known, many, search, volume, worth, type Good, type Part, type State } from './goods'
import { away, gone, kin, millimetres, phrasesOf, stems, unitOf, usual, type Phrase, type Side } from './phrases'
import { tablesIn, type Row, type Table } from './rows'
import { figures, flat, wordsOf, type Pack, type Word } from './words'

const KEYS = ['name', 'qty', 'size', 'length', 'height', 'gross', 'grossAll', 'net', 'netAll', 'care', 'stop', 'stack', 'topLoad', 'upright', 'tilt', 'floor'] as const satisfies Role[]
type Told = Record<(typeof KEYS)[number], Value>
const EMPTY = Object.fromEntries(KEYS.map(k => [k, null])) as Told
interface Line extends Told {
  at: number
  text: string
  goods: boolean
  sum?: boolean
  unsized?: boolean
  gone?: boolean
  /** Pieces and their volume in m³. */
  n?: number
  m3?: number
  pallet?: boolean
  /** Nobody said whether the weight is that of one or of all; then which one was taken, where both may be. */
  open?: boolean
  guess?: 'one' | 'all'
  /** Rows of the same table have the same answer to that. */
  table?: number
  /** A row of a table that does not say how many there are. */
  untold?: boolean
  /** What the table reader noted about it. */
  marks?: Note[]
  /** The sides of a size that has no unit of its own, with the base of the pallet where they are only its
   *  height, and the unit that they got. */
  sides?: Side[]
  base?: [number, number]
  unit?: SizeUnit
}

const HELLO = /^(merhaba|selam|sayin|iyi (gunler|aksamlar|calismalar)|kolay gelsin|tesekkur|saygi|sevgi|hi\b|hello|hey\b|dear\b|thank|regards|best\b|kind regards|cheers|hallo|guten|liebe|sehr geehrte|mit |viele |beste |gruss|danke|mfg\b|lg\b|vg\b)/
const FOR = /^(?:for|für)\s+|\s+[iİıI][çcÇC][iİıI][nN]$/iu
/** What a line of its own says when it names where the goods below it go: a few words, no figure. */
function placeName(line: string): string {
  const name = line.replace(/^[\s*_~#>=–—-]+|[\s*_~:=–—-]+$/g, '').replace(FOR, '')
  return /\p{L}/u.test(name) && !/[\d:;,.!?|]/.test(name) && name.length <= 40 && name.split(/\s+/).length <= 3 && !HELLO.test(fold(name)) && !isTotalLine(name) ? name : ''
}
/** For every row the name above it, when the list is made of such blocks: two names or more, each
 *  right above goods, and no goods above the first. Whether they are places the reader says. */
function placesAbove(rows: Line[]): string[] | null {
  let place = ''
  const names = new Set<string>(), out: string[] = []
  for (const [i, r] of rows.entries()) {
    if (!r.goods && rows[i + 1]?.goods) {
      const name = placeName(r.text)
      if (name) { place = name; names.add(fold(name)) }
    }
    if (r.goods && !place) return null
    out.push(r.goods ? place : '')
  }
  return names.size > 1 ? out : null
}

/** A cell with a size and nothing else, and one with one other figure. */
const BARE = /^\W*(?:\d[\d.,]*\s*(?:mm|cm|mt?)?\s*[x×*✕/]\s*){2}\d[\d.,]*\s*(?:mm|cm|mt?)?\W*$/i, FIGURE = /^\D{0,3}\d[\d.,]*\s*\p{L}{0,8}\.?$/u
/** Whether the lines are cut into cells, which is work for the table reader. */
function parted(text: string): boolean {
  const lines = text.split('\n').map(l => l.replace(/^\s*(?:[•·o*\uf000-\uf0ff-]|\d+[.)])\t/, '')).filter(l => l.trim()), tabs = lines.filter(l => /\S\t+\S/.test(l))
  if (tabs.length > 1 || tabs.some(l => l.split('\t').some(c => BARE.test(c)))) return true
  const sep = separator(text)
  if (!sep || sep === '\t') return false
  // The comma in "80,5" parts no cells, unless all of them do: "Havlu,72,60x40x40,16".
  return [/,(?!\d)|(?<!\d),/, /,/].slice(0, sep === ',' ? 2 : 1).some(comma => {
    const cells = lines.map(l => (sep === ',' ? l.split(comma) : split(sep === BLANKS ? l.trim().replace(/[ \u00a0]{2,}/g, '\t') : l, sep === BLANKS ? '\t' : sep)[0] ?? []).map(tidy))
    const rows = cells.filter(c => c.length > 2 && c.some(x => BARE.test(x)) && c.some(x => FIGURE.test(x))), like = (n: number) => cells.filter(c => c.length === n).length
    // Rows that all have as many cells as the heading; two may be enough.
    if (sep !== ',' && cells.length > 1 && like(cells[0].length) === cells.length && cells.slice(1).every(c => c.some(x => BARE.test(x)))) return true
    return (rows.length > 0 && like(rows[0].length) > 1) || (cells.length > 1 && cells[0].length > 2 && like(cells[0].length) >= cells.length * 0.8 && (sep !== ',' || !/\d\s*[x×*]\s*\d/i.test(lines[0])))
  })
}

/** The text as a table, or null when it is one already or tells of no goods. */
export function told(text: string, name = '', whole = false): Grid | null {
  const all = text.replace(/\r\n?/g, '\n'), t = all.slice(0, 400000).normalize('NFC')
  if (!whole && parted(t.slice(0, 60000))) return null
  // What is quoted from an older mail counts only where the new one names no goods.
  if (/^[ \t]*>/m.test(t)) { const own = told(t.replace(/^[ \t]*>.*$/gm, ''), name, whole); if (own?.rows.length) return own }
  return gridOf(t, wordsOf(t), name, all.length > t.length)
}
/** The text with the tables that it holds, once for every way to cut its lines into cells. */
export function tabled(text: string, name = ''): Grid[] {
  const t = text.replace(/\r\n?/g, '\n').normalize('NFC'), own = /^[ \t]*>/m.test(t) ? tabled(t.replace(/^[ \t]*>.*$/gm, ''), name) : []
  if (own.length) return own
  const tables = tablesIn(t.split('\n'))
  if (!tables.length) return []
  const words = wordsOf(t), told = (x: Table) => gridOf(t, laid(t, words, x), name, false)
  // A list of prices or of articles without any size says nothing about what the sentences below it tell.
  return tables.flatMap(x => [told(x), x.rows.filter(r => r.parts.some(p => p.sides.length > 1 || p.base)).length * 2 > x.rows.length ? null : told({ rows: [], quiet: x.quiet, apart: x.rows.flatMap(r => Array.from({ length: r.to - r.from + 1 }, (_, k) => r.from + k)) })]).filter(g => g !== null)
}
/** The text with rows in it that the table reader has read (blocks.ts). */
export function around(text: string, name: string, table: Table): Grid | null {
  const t = text.replace(/\r\n?/g, '\n').normalize('NFC')
  return /^[ \t]*>/m.test(t) ? null : gridOf(t, laid(t, wordsOf(t), table), name, false, table.notes)
}
/** The words with the rows of a table in place of those that they are made of. */
function laid(t: string, words: Word[], { rows, quiet, apart = [], done = [] }: Table): Word[] {
  const starts = [0]
  for (const m of t.matchAll(/\n/g)) starts.push(m.index + 1)
  const said = (from: number, to: number) => flat(t.slice(starts[from], starts[to + 1] ?? t.length)), none = new Set(rows.filter(row => {
    // "8 paket 650x50x40, 400 kg. Tır içi zaten sığar": what the vehicle holds counts only where the figures are.
    const s = said(row.from, row.to), figured = (x: string) => x.replace(/\D/g, '').length
    return away(s) && away(s.split(/[.;!?]\s+/).reduce((a, b) => (figured(b) > figured(a) ? b : a))) || gone(s)
  }))
  // "Kırkayak: 9,60 x 2,45 x 2,60 m, 22 palet": a list of vehicles and of what they hold.
  const lorry = (row: Row) => { const s = said(row.from, row.to).replace(/^[\s\d.)•*-]{0,6}(?=\D)/, ''); return /^\d+ teker/.test(s) || /^_*v_*$/.test(wordsOf(/^[^\d:|;,\t]*/.exec(s)![0]).map(w => w.is).join('')) }
  const empty = (table: number) => { const own = rows.filter(r => r.table === table && !r.sum); return own.length > 1 && own.filter(r => none.has(r) || lorry(r)).length * 2 > own.length }
  const line = (says: number) => (i: number) => ({ row: undefined, says, from: i, to: i })
  const spans = [...rows.map(row => ({ row: none.has(row) || empty(row.table) ? undefined : row, says: 0, from: row.from, to: row.to })), ...quiet.map(line(1)), ...apart.map(line(0.3)), ...done.map(line(0))].sort((a, b) => a.from - b.from), out: Word[] = []
  let k = 0, put = -1
  for (const w of words) {
    while (k < spans.length && w.at >= (starts[spans[k].to + 1] ?? t.length + 1) - 1) k++
    const x = spans[k]
    if (!x || w.at < starts[x.from]) { out.push(w); continue }
    if (put === k) { out[out.length - 1].left! += figures([w]) * x.says; continue }
    put = k
    const at = starts[x.from], end = (starts[x.to + 1] ?? t.length + 1) - 1
    out.push({ is: x.row ? 'R' : 'H', raw: t.slice(at, end), text: '', at, end, glued: false, n: x.to - x.from, row: x.row, left: figures([w]) * x.says })
  }
  return out
}

function gridOf(t: string, words: Word[], name: string, cut: boolean, notes?: Note[]): Grid | null {
  const phrases = phrasesOf(words)
  if (!phrases.some(p => p.is === 'size' || p.base || p.row?.parts.some(q => q.sides.length || q.base))) return null
  const found = search(phrases), rows = lay(t, words, phrases, found)
  if (!rows.some(r => r.goods && (r.size !== null || r.height !== null))) return null
  // Rows of a table that say nowhere how many there are: the table reader has a note for that.
  const untold = rows.filter(r => r.goods && r.untold), all = untold.length > 0 && untold.length === rows.filter(r => r.goods).length
  const used = KEYS.filter(k => !(all && k === 'qty') && rows.some(r => r[k] !== null && r[k] !== '')), guessed = (which: Line['guess']) => rows.some(r => r.guess === which) || undefined
  const column = (role: (typeof KEYS)[number]): Column => (role === 'gross' || role === 'net' ? { role, unit: 'kg', each: true, guessed: guessed('one') } : role === 'grossAll' || role === 'netAll' ? { role, unit: 'kg', guessed: guessed('all') } : { role })
  const places = used.includes('stop') ? null : placesAbove(rows), united = rows.find(r => r.unit)?.unit
  return {
    ...emptyGrid(name), rows: rows.map((r, i) => [tidy(r.text), ...used.map(k => r[k]), ...(places ? [places[i] || null] : [])]), lines: rows.map(r => r.at),
    known: [{ role: 'skip' }, ...used.map(column), ...(places ? [{ role: 'skip' as const }] : [])], cutRows: rows.length > LIMITS.rows || cut,
    unsized: rows.flatMap((r, i) => (r.unsized ? [i] : [])), gone: rows.flatMap((r, i) => (r.gone ? [i] : [])), ...(places ? { asked: used.length + 1 } : {}), left: unread(words, phrases, found), doubt: words.reduce((n, w) => n + (w.row?.doubt ?? 0), untold.length && !all ? 1 : 0), heard: heard(phrases, found), over: over(t, words, phrases, found), ...(notes || united ? { notes: [...(notes ?? []), ...(united ? [{ code: 'unitGuess' as const, a: united }] : [])], marks: rows.map(r => r.marks) } : {}),
  }
}
/** Sizes, weights and packages of the text that no goods got, as they stand there, and those of something
 *  that seems to stand in or on the goods though nobody says how many of it there are. Of a table that
 *  nobody could read, its lines: two or more below each other that are full of figures. */
function over(t: string, words: Word[], phrases: Phrase[], found: State): string[] {
  const out: string[] = [], beside = new Map<number, number[]>(), odd = new Map<number, number[]>(), got = new Set<number>(), full: [number, number][] = [], said = (from: number, to: number) => tidy(t.slice(words[from].at, words[to - 1].end)).slice(0, 60)
  for (let x = found.trail; x; x = x.before) if (x.owner !== NOBODY || phrases[x.i].gone) for (let j = phrases[x.i].from; j < phrases[x.i].to; j++) got.add(j)
  for (let a = 0, b = 0; a < words.length; a = b + 1) {
    for (b = a; b < words.length && words[b].is !== '\n';) b++
    let n = 0
    for (let j = a; j < b; j++) { if (got.has(j)) { n = 0; break } if (words[j].is === 'n' && !words[j].wrong && /\d/.test(words[j].text)) n++ }
    if (n > 2) full.push([a, b])
  }
  const lost = full.filter(([a, b], k) => full[k - 1]?.[1] === a - 1 || full[k + 1]?.[0] === b + 1)
  for (const g of everything(found)) if (!g.off && !g.row) {
    const part = chosen(g), others = g.parts.filter(q => q !== part && known(q) > 2 && (q.gross ?? q.net) && !q.per && !countOf(g, q))
    if (others.length) beside.set(g.id, others.flatMap(q => q.sides.map(s => s.n)))
    // "4 sandık …, tanesi 320 kg. Ayrıca boru demeti var, 750 kg": it does not lie in them.
    const heavy = part.gross ?? part.net, strange = heavy ? g.parts.filter(q => q !== part && !known(q) && !q.per && !countOf(g, q) && q.pack && (q.gross ?? q.net)!?.kg > heavy.kg) : []
    if (strange.length) odd.set(g.id, strange.map(q => (q.gross ?? q.net)!.kg))
  }
  for (let x = found.trail; x; x = x.before) {
    const p = phrases[x.i], says = p.is === 'mass' ? p.n >= 1 : p.is === 'size' ? p.sides.length > 1 : p.is === 'count' && p.n > 1 && !p.name && (p.pack?.level ?? 0) > 0
    if ((x.owner === NOBODY || (p.is === 'size' && p.sides.every(s => beside.get(x!.owner)?.includes(s.n))) || (p.is === 'mass' && odd.get(x.owner)?.includes(p.n))) && says && !p.gone && !words[p.from].wrong && !lost.some(([a, b]) => p.from >= a && p.from < b)) out.unshift(said(p.from, p.to))
  }
  return [...out, ...lost.map(([a, b]) => said(a, b))]
}
/** "Dolaplar iptal", "sandalye 40 değil 60" below a table: how often its rows are taken back or corrected. */
function heard(phrases: Phrase[], { goods, trail }: State): number {
  let n = goods.filter(g => g.off && g.row).length
  for (let x = trail; x; x = x.before) { const { owner } = x; if (phrases[x.i].was !== undefined && goods.some(g => g.id === owner && g.row)) n++ }
  return n
}
/** Figures that no goods got. What does not come along is explained as well. */
function unread(words: Word[], phrases: Phrase[], found: State): number {
  const open = new Set(words)
  let n = 0
  for (let x = found.trail; x; x = x.before) {
    const p = phrases[x.i]
    if (x.owner !== NOBODY || p.gone) for (let j = p.from; j < p.to; j++) open.delete(words[j])
    n += p.row?.left ?? 0
  }
  return words.reduce((n, w) => n + (w.left ?? 0), n + figures([...open]))
}

// -------------------------------------------------------------------- figures as cells

const BASES = ['euro palet', 'sanayi paleti', 'yarım palet', 'CP3 palet', 'CP5 palet'], KINDS: Record<string, string> = { pallet: 'palet', crate: 'sandık', drum: 'varil', carton: 'koli' }
const round = (n: number, to = 10) => Math.round(n * to) / to
/** The sides as a cell that reads the same everywhere: "120x80x145 cm", "Ø58x88". Sides without a unit
 *  stay without one, for all goods of the message tell together which one it is. */
function sizeCell(sides: Side[], drum: boolean): string {
  const open = sides.every(s => !s.unit), of = (s: Side) => (open ? (s.guess ?? usual(s, sides)) : unitOf(s)), unit = of(sides[0])
  const same = unit && unit !== 'm' && sides.every(s => of(s) === unit && round(s.n) === s.n)
  const at = (s: Side) => String(same ? s.n : round(millimetres(s, sides) / 10)).replace('.', ','), end = same ? (open ? '' : ` ${unit}`) : ' cm'
  const across = sides.findIndex(s => s.axis === 'across'), first = across < 0 && drum && sides.length === 2 ? 0 : across
  if (first >= 0) return `Ø${at(sides[first])}${sides.length > 1 ? `x${at(sides[first ? 0 : 1])}` : ''}${end}`
  return ordered(sides).map(at).join('x') + end
}
/** Length, width and height, where the message says which is which. */
function ordered(sides: Side[]): Side[] {
  if (!sides.some(s => s.axis)) return sides
  const out: (Side | undefined)[] = [undefined, undefined, undefined], left: Side[] = []
  for (const s of sides) {
    const k = s.axis === 'height' ? 2 : s.axis === 'length' ? 0 : s.axis === 'width' ? 1 : -1
    // "80x120, boy 145": what the third side is called does not matter.
    if (k >= 0 && !out[k] && !(sides.length === 3 && sides.filter(x => x.axis).length === 1 && s === sides[2])) out[k] = s
    else left.push(s)
  }
  for (const s of left) { const k = out.findIndex(x => !x); if (k >= 0) out[k] = s }
  return out.filter(s => s !== undefined)
}
const kilos = (n: number) => Math.round(n * 1e4) / 1e4

// -------------------------------------------------------------------- rows

const measured = (g: Good) => g.parts.some(p => known(p) > 1)
/** The part of goods that gets loaded. */
const chosen = (g: Good): Part => g.parts.reduce((a, b) => { const x = worth(g, a), y = worth(g, b); return y < x || (y === x && (b.pack?.level ?? 0) > (a.pack?.level ?? 0)) ? b : a })
const clauses = (t: string) => t.split(/[,;|\n]|\.(?!\d)/).map(c => c.trim()).filter(Boolean)
const plain = (t: string) => flat(t).split(/[^a-z\d']+/)

function lay(text: string, words: Word[], phrases: Phrase[], found: State): Line[] {
  const goods = everything(found), of = heads(goods), byId = new Map(goods.map((g, k) => [g.id, k])), owner: number[] = phrases.map(() => NOBODY)
  for (let x = found.trail; x; x = x.before) owner[x.i] = x.owner >= 0 ? byId.get(x.owner)! : x.owner
  const parts = goods.map((_, k) => goods.filter((_, j) => of[j] === k).reduce((n, g) => n + (many(g) || (g.child === 'rest' ? 0 : 1)), 0))
  // The sum of others is no goods itself.
  const sum = goods.map((g, k) => of.includes(k) && !measured(g))
  const pieces = cut(text, words, phrases, owner), on = carried(goods)

  const cells = goods.map((g, k): Line | null => {
    const mine = pieces.filter(p => p.owner === k)
    if (!mine.length) return null
    const row: Line = { ...EMPTY, at: mine[0].at, text: mine.map(p => p.text).join(' | '), goods: !sum[k], sum: sum[k] }
    if (g.off || on[k]) return { ...row, goods: false, gone: g.off }
    const head = of[k] >= 0 ? goods[of[k]] : undefined, part = chosen(g), over = head && chosen(head)
    if (sum[k]) return { ...row, qty: many(g) || null, grossAll: part.grossAll ?? part.gross?.kg ?? null, netAll: part.netAll ?? part.net?.kg ?? null }
    let n = countOf(g, part)
    if (g.child === 'nth') n = 1
    // "Biri …, diğeri …, öbürü …": one each, and the last of them is all that is left.
    else if (g.child === 'rest' && !n && head) n = goods.some((x, j) => j > k && of[j] === of[k] && x.child === 'rest' && !many(x)) ? 1 : many(head) - parts[of[k]] - goods.filter((x, j) => j < k && of[j] === of[k] && x.child === 'rest' && !many(x)).length
    // "10 palet 80x120x145, 2 tanesi 80x120x180": eight of the first.
    else if (of.includes(k)) n = goods.some((x, j) => of[j] === k && x.child === 'rest' && !many(x)) ? 0 : n - parts[k]
    if (n < 0 || (of.includes(k) && n < 1)) return { ...row, goods: false, sum: true, qty: many(g) || null }
    const own = part.pack && part.pack.level > 0, pack = own ? part.pack : over?.pack?.level ? over.pack : part.pack, from = !known(part) && over && known(over) > 1 ? over : part
    const base = from.base && from.sides.length < 2 ? from.base : undefined, sides = from.sides, drum = pack?.round === true || pack?.key === 'drum'
    // One thing goes without a number: "Kompresör 150x65x120 cm, 310 kg", but "paletler 80x120x145".
    if (!n && !g.row?.counted && (known(from) > 1 || g.one) && !(own && phrases.some((p, i) => owner[i] === k && p.is === 'about' && p.many))) { n = 1; row.untold = !!g.row }
    row.name = g.name || head?.name || (g.holds ? [...new Set(goods.filter((_, j) => on[j]).map(x => x.name).filter(Boolean))].join(', ').slice(0, 80) : '') || packed(text, words, phrases, owner, k)
    row.qty = !n ? null : base ? `${n} ${BASES.find(b => String(baseNamed(b)) === String(base)) ?? 'palet'}` : pack ? said(n, pack, phrases, owner, k, words) : n
    if (base && !sides.length) row.size = `${base[0] / 10}x${base[1] / 10} cm`
    else if (sides.length === 1 && sides[0].axis !== 'across') { row[base || sides[0].axis === 'height' ? 'height' : 'length'] = sizeCell(sides, false); if (base) { row.sides = sides; row.base = base } }
    else if (sides.length) { row.size = sizeCell(sides, drum); if (sides.every(s => !s.unit) || sides.some(s => s.lent)) row.sides = sides }
    row.n = n
    row.pallet = pack?.key === 'pallet'
    // Without a height: as high as pallets mostly are.
    row.m3 = (volume(from) || (from.base ? from.base[0] * from.base[1] * 1500 : pack?.level === 2 ? 1.44e9 : 0)) / 1e9
    weigh(row, g, part, over)
    // "40 cartons of 12 kg and 20 of 14 kg, all on 4 pallets"
    if (g.holds && row.gross === null && row.grossAll === null && row.net === null && row.netAll === null && found.sum.gross === undefined && goods.every((x, j) => !on[j] || kilosOf(x))) row.grossAll = kilos(goods.reduce((sum, x, j) => sum + (on[j] ? kilosOf(x) : 0), (part.tare ?? 0) * n))
    row.care = clauses(row.text).filter(c => cares(fold(c))).join(', ') || null
    if (g.row) { row.table = g.row.table; row.marks = g.row.marks; Object.assign(row, g.row.more); if (g.row.guess && !row.open) row.guess = g.row.guess }
    row.unsized = !known(from) && goods.slice(0, k).some((x, j) => !sum[j] && measured(x))
    return row
  })

  giveBack(cells.filter(r => r?.goods) as Line[])
  decide(cells.filter(r => r?.goods) as Line[], found.sum.gross ?? found.sum.net ?? goods.map((_, k) => cells[k]).find(r => r?.sum && r.grossAll)?.grossAll as number | undefined)
  unite(cells.filter(r => r?.goods) as Line[])
  const rows: Line[] = [], put = new Set<number>(), loaded = cells.reduce((n, r) => n + (r?.goods ? r.n ?? 0 : 0), 0)
  let title = ''
  for (const p of pieces) {
    if (p.owner >= 0) {
      const r = cells[p.owner]
      if (r && !put.has(p.owner)) { rows.push(r); if (r.goods) r.name ||= title }
      put.add(p.owner)
      continue
    }
    title = p.title ?? ''
    const row: Line = { ...EMPTY, at: p.at, text: p.text, goods: false }
    if (p.owner === SUM) for (const i of p.phrases) {
      const f = phrases[i], sum = f.row?.sum
      row.sum = true
      // "Total cartons: 500" says nothing about the ten pallets that they stand on.
      if (f.is === 'count') row.qty = f.pack && f.pack.level > 0 && on.some(Boolean) && !goods.some((g, k) => cells[k]?.goods && g.parts.some(q => q.pack?.key === f.pack!.key)) ? null : f.n
      if (f.is === 'mass') row[f.net ? 'netAll' : 'grossAll'] = kilos(f.n)
      if (sum) Object.assign(row, { qty: sum.counts.find(n => n === loaded) ?? sum.counts[0] ?? null, grossAll: sum.gross ? kilos(sum.gross) : null, netAll: sum.net ? kilos(sum.net) : null })
    }
    rows.push(row)
  }
  // What a sentence of its own says of all goods, or of those that it names.
  for (const r of rows) if (!r.goods) for (const c of clauses(r.text)) if (cares(fold(c))) {
    const about = stems(plain(c)), named = rows.filter(x => x.goods && x.name && kin(about, stems(plain(String(x.name)))))
    for (const x of named.length ? named : rows) if (x.goods) x.care ??= c
  }
  // Totals stand below the weights they add up.
  if (!rows.some(r => r.goods && r.grossAll !== null)) for (const r of rows) if (r.sum) { r.gross = r.grossAll; r.net = r.netAll; r.grossAll = r.netAll = null }
  // The sum in front of its parts goes behind them, where the table reader looks for it.
  const first = rows.findIndex(r => r.goods), ahead = rows.slice(0, Math.max(0, first)).findLastIndex(r => r.sum && r.at === rows[first]?.at)
  if (ahead >= 0) { let j = first; while (rows[j + 1]?.goods && rows[j + 1].at === rows[first].at) j++; rows.splice(j, 0, ...rows.splice(ahead, 1)) }
  return rows
}

/** "3 adet sandık", "Palet 1": what they are packed in is all that is said of them. */
function packed(text: string, words: Word[], phrases: Phrase[], owner: number[], k: number): string {
  for (const [i, p] of phrases.entries()) if (owner[i] === k && p.is === 'count') {
    if (p.how === 'nth' && p.pack) return text.slice(words[p.from].at, words[p.to - 1].end).trim()
    const own = words.slice(p.from, p.to).filter(w => w.pack)
    if (own.length > 1 && own[0].pack!.level === 0) return own[own.length - 1].raw
  }
  return ''
}

/** How many, in the words of the message where the table reader knows them. */
function said(n: number, pack: Pack, phrases: Phrase[], owner: number[], k: number, words: Word[]): string {
  const p = phrases.find((x, i) => owner[i] === k && x.is === 'count' && x.n === n && x.pack?.key === pack.key), own = p && words.slice(p.from, p.to).findLast(w => w.pack?.key === pack.key)?.raw
  for (const word of [own ?? pack.say, pack.say]) if (kindIn(fold(word)) === (pack.kind || null) && numberIn(`${n} ${word}`, ',', true)?.n === n) return `${n} ${word}`
  return `${n} ${KINDS[pack.kind] ?? 'adet'}`
}

/** The weight as it was given: of one of them, of all, or open. */
function weigh(row: Line, g: Good, part: Part, over?: Part) {
  const inner = g.parts.find(p => p !== part && (p.gross ?? p.net) && countOf(g, p)), load = inner && !g.row ? (inner.gross ?? inner.net)!.kg * countOf(g, inner) : 0, own = part.gross?.kg ?? 0
  // A pallet of 20 kg with 1,000 kg of sacks on it: that is what the empty one weighs.
  if (load && own * row.n! < load / 2 && !part.grossAll && !part.netAll && (part.pack?.level ?? 0) > (inner!.pack?.level ?? 0)) { row.grossAll = kilos(load + (own || part.tare || 0) * row.n!); return }
  if (part.net && !part.gross && part.tare && !part.grossAll) { row.gross = kilos(part.net.kg + part.tare); return }
  for (const [one, line] of [['gross', 'grossAll'], ['net', 'netAll']] as const) {
    const m = part[one], all = part[line] ?? g.parts.map(p => p[line]).find(Boolean)
    if (m) { row[one] = kilos(m.kg); if (one === 'gross' || !part.gross) row.open = !m.each && row.n! > 1 && !all } else if (all) row[line] = kilos(all)
  }
  if (row.gross !== null || row.grossAll !== null || row.net !== null || row.netAll !== null) return
  // The cartons on the pallets weigh something, and what is said of all holds for some of them.
  const m = over?.gross ?? over?.net
  if (inner) row.grossAll = kilos((inner.gross ?? inner.net)!.kg * countOf(g, inner) + (part.tare ?? 0) * row.n!)
  else if (m) { row.gross = kilos(m.kg); row.open = !m.each && row.n! > 1 }
}
/** "3 palet 80x120x100, 600 kg": of one of them or of all, whichever is more usual for its size. In 150
 *  messages three of four spoke of one. A sum that is given settles it, and the rows of a table have the
 *  same answer. */
function decide(rows: Line[], total?: number) {
  const open = rows.filter(r => r.open)
  if (!open.length) return
  // A euro pallet carries 1,500 kg at most.
  const rare = (kg: number, r: Line) => Math.log10(kg / r.m3! / 450) ** 2 + (r.pallet && kg > 1500 ? 0.5 : 0), kg = (r: Line) => Number(r.gross ?? r.net)
  const alone = open.map(r => (r.m3 ? rare(kg(r) / r.n!, r) - rare(kg(r), r) : 0.15))
  const lead = open.map((r, k) => { const own = r.table === undefined ? [alone[k]] : alone.filter((_, j) => open[j].table === r.table); return own.reduce((a, b) => a + b, 0) / own.length + 0.35 })
  // "Toplam 7.860 kg, sandıkların ağırlığı 2.400 kg": what is left has to suit the pallets.
  const bare = rows.filter(r => r.goods && !r.open && r.gross === null && r.net === null && r.grossAll === null && r.netAll === null && r.m3 && r.n), space = bare.reduce((n, r) => n + r.m3! * r.n!, 0)
  if (total && open.length === 1 && space) {
    const suits = (left: number) => (left > 0 ? Math.min(4, Math.log10(left / space / 450) ** 2) : 4)
    lead[0] += suits(total - kg(open[0])) - suits(total - kg(open[0]) * open[0].n!)
  }
  const others = rows.reduce((n, r) => (r.open ? n : n + Number(r.grossAll ?? r.netAll ?? (r.gross === null && r.net === null ? 0 : kg(r) * r.n!))), 0)
  const fits = (one: boolean[]) => !!total && Math.abs(others + open.reduce((n, r, k) => n + kg(r) * (one[k] ? r.n! : 1), 0) - total) <= total * 0.004
  const own = lead.map(x => x > 0), one = [own, own.map(() => true), own.map(() => false)].find(fits)
  open.forEach((r, k) => {
    const each = (one ?? own)[k]
    if (!each) { r.grossAll = r.gross; r.netAll = r.net; r.gross = r.net = null }
    // Beyond that the other reading would mean goods of 40 or of 5,000 kg/m³.
    if (!one && Math.abs(lead[k]) < 1.4) r.guess = each ? 'one' : 'all'
  })
}

/** Sizes without a unit among others that have one: it is theirs, unless nobody loads such goods. */
function unite(rows: Line[]) {
  const unit = (r: Line) => /(mm|cm|m|in)$/.exec(String(r.size ?? ''))?.[1] as SizeUnit | undefined, sized = rows.filter(r => r.size !== null)
  const theirs = (['mm', 'cm', 'in'] as const).find(u => sized.filter(r => unit(r) === u).length * 2 > sized.length)
  if (theirs) for (const r of sized) if (r.sides?.every(s => !s.unit)) {
    const own = r.sides.map((s): Side => ({ ...s, unit: s.guess ?? usual(s, r.sides) })), other = r.sides.map((s): Side => ({ ...s, unit: theirs }))
    if (own.every(s => s.unit === theirs)) continue
    const mine = rarity(r, own) < rarity(r, other) + 0.3
    r.unit = mine ? unitOf(own[0]) ?? 'cm' : theirs
    r.size = sizeCell(mine ? own : other, false)
  }
}
/** How unusual goods of such sides are that weigh as much. */
function rarity(r: Line, sides: Side[]): number {
  const mm = sides.map(s => millimetres(s)).sort((a, b) => b - a), base = sides.length < 2 && r.base ? r.base[0] * r.base[1] : 0
  const m3 = (base ? base * mm[0] : mm.reduce((a, b) => a * b, mm.length < 3 ? 1000 : 1)) / 1e9, n = Math.max(1, r.n ?? 1)
  const kg = Number(r.gross ?? r.net ?? 0) || Number(r.grossAll ?? r.netAll ?? 0) / n
  return (mm[0] > 13700 ? 3 : mm[1] > 2500 ? 1 : 0) + Math.min(...(r.open ? [kg, kg / n] : [kg]).map(k => Math.abs(k ? Math.log10(k / m3 / 300) : 0.5 * Math.log10(m3 / 0.3))))
}
/** "Ölçüler mm" below a table is not meant for the pallet of 145 in the sentence after it: where nobody loads
 *  such goods, sides take the unit back that they seem to have. */
function giveBack(rows: Line[]) {
  for (const r of rows) if (r.sides?.some(s => s.lent)) {
    const bare = r.sides.filter(s => s.lent).map((s): Side => ({ ...s, unit: undefined })), own = r.sides.map((s): Side => (s.lent ? { ...s, unit: usual({ ...s, unit: undefined }, bare), lent: undefined } : s))
    if (rarity(r, own) + 0.7 >= rarity(r, r.sides)) continue
    const before = r.sides.reduce((n, s) => n * millimetres(s), 1), after = own.reduce((n, s) => n * millimetres(s), 1)
    if (r.m3) r.m3 *= after / before
    r[r.size === null ? 'height' : 'size'] = sizeCell(own, false)
    r.sides = own
    r.unit = unitOf(own[0])
  }
}

interface Piece { at: number; text: string; owner: number; phrases: number[]; title?: string }
/** The text between two places without the marks around it. */
function trimmed(text: string, from: number, to: number): string {
  while (from < to && /[\s,;.|+)>•*-]/.test(text[from])) from++
  while (to > from && /[\s,;|+(]/.test(text[to - 1])) to--
  return text.slice(from, to).replace(/\s+/g, ' ')
}
/** Cuts the text into what is said of the same goods. A line about one kind of goods stays whole. */
function cut(text: string, words: Word[], phrases: Phrase[], owner: number[]): Piece[] {
  const out: Piece[] = []
  const take = (at: number, from: number, to: number, owner: number, phrases: number[], title?: string) => { const s = trimmed(text, from, to); if (s) out.push({ at, text: s, owner, phrases, title }) }
  let i = 0, line = 1
  for (let a = 0, from = 0; a <= words.length; a++) {
    let b = a
    while (b < words.length && words[b].is !== '\n') b++
    const to = b < words.length ? words[b].at : text.length, own: number[] = []
    for (; i < phrases.length && phrases[i].from < b; i++) if (owner[i] !== NOBODY) own.push(i)
    // A name on a line of its own may be a heading: it stays one.
    const title = own.length === 1 && phrases[own[0]].is === 'name' && placeName(text.slice(from, to)) ? phrases[own[0]].name : undefined
    if (!own.length || title) take(line, from, to, NOBODY, [], title)
    else for (let k = 1, first = 0; k <= own.length; k++) {
      const p = own[k], q = own[k - 1]
      if (k < own.length && owner[p] === owner[q]) continue
      let stop = to, next = to
      if (k < own.length) {
        // Behind the last mark in front of the next goods.
        let c = phrases[p].from
        for (let j = c - 1; j >= phrases[q].to; j--) if (/[,;.|•+>)i:]/.test(words[j].is)) { c = j; break }
        stop = words[c].at
        next = c < phrases[p].from ? words[c].end : stop
      }
      take(line, from, stop, owner[q] === ALL ? NOBODY : owner[q], own.slice(first, k))
      from = next
      first = k
    }
    if (b < words.length) { line += words[b].n! + (words[a]?.row ? words[a].n! : 0); from = words[b].end }
    a = b
  }
  return out
}

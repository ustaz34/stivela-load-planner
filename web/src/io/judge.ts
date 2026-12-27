// A text can be read as a table, as sentences, or as sentences with a table between them. Each way gives
// goods of its own; this finds out which of them explain the text best: what they lack, which figures of
// the text they leave out, and whether they add up to the sum that is given.
import { readText } from './csv'
import { asked, borders } from './forms'
import { passed, rowsOf, unheard } from './blocks'
import { gather, isBlank, type Good, type Grid, type Harvest, type Note, type NoteCode } from './detect'
import { lists, read } from './lists'
import { around, tabled, told } from './prose'
import type { Row, Table } from './rows'
import { wordsOf } from './words'

/** What a note on a row costs: how much less it is worth than one without. */
const ROW: Partial<Record<NoteCode, number>> = { noSize: 2.5, badSize: 3, noLength: 1, noWidth: 1, noHeight: 1, noQty: 2, badNumber: 2, noWeight: 0.7, sizeAbove: 0.8, asMm: 0.5, asCm: 0.5, light: 1.5, heavy: 1.5, sums: 2, fraction: 2, sumOff: 1.5, unsized: 1.5, netOver: 1.5, volume: 0.5 }
/** The same for one on all of them. */
const ALL: Partial<Record<NoteCode, number>> = { differs: 2, fits: -1.5, noQtyColumn: 1, noWeightColumn: 0.5, columnGuess: 0.4, besideSize: 0.3, sizeOutside: 0.7 }
/** Goods without a name, and with one that is a figure or tells how many there are: "her palette 40 koli". */
const nameless = (name: string) => (/^\W*[\d.,]*\W*$/.test(name) ? 0.3 : /n[xwd_]*p/.test(wordsOf(name).map(w => w.is).join('')) ? 0.6 : 0)
/** "Koli 1", "Koli 2": one each, and no column has to say so. */
const NTH = /^\p{L}+ (?:\d{1,3}|\p{L})$/u

/** "Tenteli tır 13,60 x 2,45 x 2,70": what a haulier offers, and no goods. */
const lorry = (g: Good) => g.size[0] >= 3500 && g.size[1] >= 1900 && /^[_n]*v[_vn]*$/.test(wordsOf(g.name).map(w => w.is).join(''))
/** As long, wide and high as a trailer or a container is inside. */
const space = ({ size: [l, w, h] }: Good) => l >= 5800 && w >= 2280 && w <= 2550 && h >= 2150 && h <= 3100
/** Whether a list holds nothing but those: how many of each somebody wants to load it does not say. */
const fleet = (h: Harvest) => { const goods = h.rows.flatMap(r => r.good ?? []); return (goods.length > 1 ? goods.every(lorry) : goods.some(space)) && h.notes.some(n => n.code === 'noQtyColumn') }

/** A text that somebody pastes here seldom tells of no goods at all. */
const NONE = 5

/** `left`: figures of the text that it does not explain; `lack`: what its goods still need. */
export interface Verdict { cost: number; goods: number; left: number; lack: number; whole: number }
/** What is wrong with a way to read a text. `heavy` when the text speaks of a weight. */
export function weigh(g: Grid, heavy = false): Verdict {
  // Several lists on one sheet that are no whole belong to it all the same, though a summary below the
  // goods may lack what it wants.
  const all = lists(g), parts = (all[0].whole ? all.slice(0, 1) : all).map(l => one(l, heavy)).sort((a, b) => Number(b.goods > 0) - Number(a.goods > 0) || a.cost - b.cost)
  return parts.slice(1).reduce((a, b) => { const share = Math.min(1, 1.5 / Math.max(1e-9, b.cost)); return { cost: a.cost + b.cost * share, goods: a.goods + b.goods, left: a.left + b.left * share, lack: a.lack + b.lack * share, whole: a.whole + b.whole * share } }, parts[0])
}
function one(l: ReturnType<typeof lists>[0], heavy: boolean): Verdict {
  const setup = read(l), h = gather(l.grid, setup), goods = h.rows.filter(r => r.good).length, single = h.rows.every(r => !r.good || NTH.test(r.good.name))
  const left = (l.grid.left ?? unheard(l.grid, setup, h).reduce((a, b) => a + b, 0)) + (l.grid.extra ?? 0), named = h.rows.reduce((n, r) => n + (r.good ? nameless(r.good.name) : 0), 0)
  const lack = (l.grid.doubt ?? 0) + (fleet(h) ? 2 * NONE : 0) + h.rows.reduce((n, r) => n + r.notes.reduce((k, x) => k + (x.code === 'badNumber' && x.role === 'qty' && /\d\s+\p{L}+$/u.test(String(x.a)) ? 0.5 : ROW[x.code] ?? 0), 0), 0) + Math.min(1.5, named)
  const whole = h.notes.reduce((n, x) => n + (x.code === 'noQtyColumn' && single ? 0 : x.code === 'noWeightColumn' && heavy ? 1.5 : ALL[x.code] ?? 0), 0) + (goods ? 0 : NONE)
  return { cost: left + lack + whole, goods, left, lack, whole }
}

/** Longer texts come out of a program, not out of somebody's hands: the table reader takes them as they are. */
const LONG = { letters: 30000, lines: 300 }

/** Cells between tabs were copied from a spreadsheet: they stay what they are unless that is clearly worse,
 *  most of all where a heading says what they mean. Sentences know nothing of headings. */
const MARGIN = { cells: 1, heading: 2.5 }
/** `least`: how many tabs a table has. "Ürün;Adet;Ölçü" above such lines is as good as tabs. */
function margin(text: string, table: Grid, least = 3): number {
  const tabs = least < 2 || (text.match(/\S\t+\S/g)?.length ?? 0) >= least
  if (!tabs && text.split('\n').filter(l => (l.match(/[;|]/g)?.length ?? 0) > 1).length < 2) return 0
  const { heading, columns } = read(lists(table)[0]), says = columns.filter(c => c.role !== 'skip' && !(c.guessed && !c.unit))
  return heading.length && (says.length > 2 || (says.some(c => c.role === 'size') && says.some(c => c.role === 'qty'))) ? MARGIN.heading : tabs ? MARGIN.cells : 0
}

/** Whoever overlooks that a line below the table takes a row back has not read the text. */
const DEAF = 3

type Way = 'table' | 'told' | 'rows' | 'form' | 'parts'
/** Goods of a table among sentences are the same as in the table, but the reader sees them better there. */
const PARTS = 0.3

/** What parts the cells of a line. */
const sign = (l: string) => (/\S *\t/.test(l) ? 't' : (l.match(/[|│¦]/g)?.length ?? 0) > 1 ? '|' : (l.match(/;/g)?.length ?? 0) > 1 ? ';' : (l.match(/\.{3,}|…+/g)?.length ?? 0) > 1 ? '.' : (l.trim().match(/ {2,}/g)?.length ?? 0) > 1 ? ' ' : (l.match(/,(?=\S)/g)?.length ?? 0) > 2 ? ',' : '')
const CELLS: Record<string, RegExp> = { t: /\t+/, '|': /[|│¦]/, ';': /;/, '.': /\.{3,}|…+/, ' ': / {2,}/, ',': /,/ }
/** Whether a line may be the heading of a table: several cells, and no figure. */
const heads = (l: string, sign: string) => { const cells = l.split(CELLS[sign]).map(c => c.trim()).filter(Boolean); return cells.length > 2 && !cells.some(c => /\d/.test(c) || c.length > 40) }
/** Paragraphs, forms, lines that are cut into cells in another way than those before them, and what begins
 *  with a heading below rows: the first and the last line of each. */
function blocks(lines: string[]): { from: number; to: number; cells: boolean }[] {
  const out: { from: number; to: number; cells: boolean }[] = []
  let from = -1, own = '', rows = false
  const forms = borders(lines)
  lines.forEach((l, i) => {
    const s = l.trim() ? sign(l) : '', cut = !l.trim() || (from >= 0 && (forms.has(i) || (s !== '' && (s !== own || (rows && heads(l, s))))))
    if (cut && from >= 0) { out.push({ from, to: i - 1, cells: !!own }); from = -1 }
    if (!l.trim()) return
    if (from < 0) { from = i; own = ''; rows = false }
    own ||= s
    rows ||= s !== '' && /\d/.test(l)
  })
  if (from >= 0) out.push({ from, to: lines.length - 1, cells: !!own })
  return out
}
/** Such parts of a text that are tables or forms, each as it reads when it stands alone. */
function apart(text: string): Table | null {
  const lines = text.split('\n'), all = blocks(lines), out = { rows: [] as Row[], quiet: [], done: [] as number[], notes: [] as Note[], fits: 0 }
  if (all.length < 2 || all.length > 40) return null
  let tables = 0
  for (const { from, to, cells } of all) {
    const t = lines.slice(from, to + 1).join('\n'), asks = to - from < 41 ? asked(t)?.grid : null, table = to > from ? readText(t) : null
    let [best] = [asks && { grid: asks, last: to }, table && margin(t, table, 1) === MARGIN.heading && { grid: table, last: lists(table)[0].grid.form ? to : undefined }].flatMap(x => { if (!x) return []; const { goods, cost, whole } = weigh(x.grid, true); return goods && cost < 2 ? [{ ...x, cost, whole }] : [] }).sort((a, b) => a.cost - b.cost)
    if (!best && cells && to > from) { const [w] = ways(t, '', null, true); if (w?.verdict.goods > 1 && w.verdict.cost < 2) best = { ...w, whole: w.verdict.whole, last: undefined } }
    const own = best && rowsOf(best.grid, from, best.last)
    if (!own) continue
    out.rows.push(...own.rows.map(r => ({ ...r, table: r.table + tables })))
    // Nobody can tell the headings of what was read as words from the rest.
    out.done.push(...(best.grid.known ? Array.from({ length: to - from + 1 }, (_, k) => from + k).filter(i => !own.rows.some(r => r.from <= i && i <= r.to)) : own.done!))
    out.notes.push(...own.notes!)
    // A list whose sums are right is no better for being cut into three.
    out.fits = Math.max(2 * ALL.fits!, out.fits + Math.min(0, best.whole))
    tables += 1 + Math.max(...own.rows.map(r => r.table))
  }
  return out.rows.length ? out : null
}

interface Read { grid: Grid; way: Way; verdict: Verdict; cost: number }
/** The ways to read a text, the one that explains most of it first. `alone` for a part of another text. */
export function ways(text: string, name = '', asks: Grid | null = null, alone = false): Read[] {
  const table = readText(text, name), heavy = wordsOf(text).some(w => /[hgtk]/.test(w.is)), more = margin(text, table)
  // Where two ways are equally good, lines that look like cells are a table, and others are sentences.
  const own = told(text, name), all: [Grid | null, Way][] = [[table, 'table'], [own ?? told(text, name, true), 'told'], ...tabled(text, name).map((g): [Grid, Way] => [g, 'rows'])]
  if (own) all.unshift(...all.splice(1, 1))
  // Sentences with commas are no table, unless there is a heading.
  const fits = new Map<Grid, number>()
  let each: Grid | null = null, few = 0
  if (!alone) {
    const whole = table.rows.length > 1 && (!own || margin(text, table, 1) === MARGIN.heading) ? rowsOf(table) : null
    if (whole) whole.fits = Math.min(0, weigh(table, heavy).whole)
    for (const t of [apart(text), whole]) { const g = t && around(text, name, t); if (g) { all.push([g, 'parts']); fits.set(g, t.fits!); if (t !== whole) { each = g; few = new Set(t.rows.map(r => r.table)).size > 1 ? 0 : t.rows.length } } }
  }
  all.unshift([asks, 'form'])
  const heard = all.some(([g]) => g?.heard), cells = more ? text.split('\n').filter(l => /\d/.test(l) && l.split(/\t+/).length > 2).length : 0
  const out = all.flatMap(([grid, way]): Read[] => { if (!grid?.rows.length) return []; const verdict = weigh(grid, heavy); return [{ grid, way, verdict, cost: verdict.cost + (way === 'table' ? (heard ? DEAF : 0) : way === 'form' ? (heard ? DEAF : 0) - 0.3 : way === 'told' ? (more === MARGIN.heading ? more + 1.5 : more * 2 + Math.min(4, Math.max(0, cells - verdict.goods))) : way === 'parts' ? PARTS + fits.get(grid)! : more) }] }).sort((a, b) => (Math.abs(a.cost - b.cost) < 1e-9 ? 0 : a.cost - b.cost))
  // Where they do not agree, what reads each part as if it stood alone knows better, if more than one of
  // them tells of goods. A table alone misses what the words below it say of it: "weight per pallet".
  const parts = out.findIndex(x => x.grid === each)
  if (parts > 0 && out[parts].verdict.goods > few && out[parts].verdict.cost < 2 && out[parts].cost <= out[0].cost + PARTS + 0.05 && goodsOf(out[parts].grid) !== goodsOf(out[0].grid)) out.unshift(...out.splice(parts, 1))
  return out
}
/** The fields of a waybill have numbers: "1 Sender: …", "6 Marks   7 Number   8 Packing   11 Gross kg". */
const FIELD = /sender|consignee|carrier|place|documents|marks|number|packing|nature|statistic|gross|volume|instruction|signature|remarks|reservation|agreement|g[oö]nder[ei]|al[iı]c[iı]|ta[sş][iı]y[iı]c[iı]|teslim|y[uü]kleme|i[sş]aret|ambalaj|cins|hacim|talimat|imza|absender|empf[aä]nger|frachtf|ort\b|kennzeichen|anzahl|verpackung|bezeichnung|gewicht|umfang|anweisung|unterschrift/i
const NUMBERED = /(^[ \t]*|\t|(?<! ) {2,})(\d{1,2})(?=[ \t]+(?:\p{L}{2}|m[3³]))/gu
function unnumbered(lines: string[]): string[] {
  return lines.map(l => {
    const of = [...l.matchAll(NUMBERED)], label = /^[ \t]*\d{1,2}[ \t]+([^:\d]{2,40}):/.exec(l)
    const heads = of.length > 2 && of.every((m, k) => !k || Number(m[2]) > Number(of[k - 1][2])) && l.replace(/\D/g, '').replace(/3$/, '').length <= of.reduce((n, m) => n + m[2].length, 0)
    return heads || (label && FIELD.test(label[1])) ? l.replace(heads ? NUMBERED : /^([ \t]*)(\d{1,2})/, (_, before: string, n: string) => before + ' '.repeat(n.length)) : l
  })
}
/** "Adet ........: 3" and "Adet ........ 3", line by line, as forms are printed. */
function undotted(text: string): string {
  const lines = unnumbered(text.split('\n')), lead = /^([^\n.:]{2,40}?(?:\.[^\n.:]{0,20}?){0,3}?)[ \t]*(?:\.[ \t]?){4,}[ \t]*:?[ \t]*(?=[^.\s]|$)/
  /** Dots on both sides of something else: several fields in one line. */
  const several = (l: string) => l.split(/\.{4,}/).slice(1, -1).some(x => /[^.\s]/.test(x))
  return lines.filter(l => lead.test(l) && !several(l)).length < 3 ? lines.join('\n') : lines.map(l => (several(l) ? l : l.replace(lead, (_, label: string) => `${label.trim()}: `))).join('\n')
}

/** The lines of a text that tells of no goods, as they stand. */
const bare = (g: Grid, text: string) => ({ ...g, rows: text.split('\n').filter(l => l.trim()).map(l => [l.trim().replace(/\t+/g, '  ')]), merged: [], known: [{ role: 'skip' as const }], goods: 0 })

/** Reads a text in every way and takes the one that explains most of it. */
export function judge(given: string, name = ''): Grid & { goods?: number } {
  const dots = undotted(given), asks = asked(dots, name), text = asks?.text ?? dots, table = readText(text, name)
  if (text.length > LONG.letters || table.rows.length > LONG.lines) return told(text, name) ?? table
  if (asks?.none) return bare(table, text)
  const [best, ...others] = ways(text, name, asks?.grid)
  if (!best) return table
  // The lines as they stand, and none of them is a row of goods.
  if (lists(best.grid).slice(0, 1).every(l => fleet(gather(l.grid, read(l))))) return bare(table, text)
  // Where a list with a heading says the same, the reader sees it as it was.
  const same = best.way !== 'table' && margin(text, table) === MARGIN.heading ? others.find(x => x.way === 'table' && goodsOf(x.grid) === goodsOf(best.grid)) ?? best : best
  return { ...same.grid, goods: same.verdict.goods, over: [...(same.grid.over ?? []), ...passed(same.grid)] }
}
/** Sentences typed into the cells of one column, or a CSV file that Excel has put into one: a message. */
export function spoken(g: Grid): Grid {
  if (g.known || !g.rows.length || g.rows.some(row => row.filter(v => !isBlank(v)).length > 1)) return g
  const text: string[] = [], of: number[] = []
  g.rows.forEach((row, r) => {
    // Rows that stood empty between them part the sentences.
    if (r && g.lines[r] - g.lines[r - 1] > 1) { text.push(''); of.push(g.lines[r] - 1) }
    text.push(String(row.find(v => !isBlank(v)) ?? '').replace(/\s+/g, ' '))
    of.push(g.lines[r])
  })
  const best = judge(text.join('\n'), g.name)
  return best.goods ? { ...best, lines: best.lines.map(l => of[l - 1] ?? l), cutRows: g.cutRows, stale: g.stale } : g
}
/** The goods of a reading, to compare it with another. */
const goodsOf = (g: Grid) => lists(g).slice(0, 1).map(l => gather(l.grid, read(l)).rows.flatMap(r => (r.good ? [[r.good.name, r.good.qty, ...r.good.size, Math.round(r.good.weight * 100)].join('|')] : [])).join('\n')).join()

// A message may hold a table with sentences around it, a form above a list, or two tables that have
// nothing in common. What reads such a part best when it stands alone reads it here as well: its goods
// become rows among the words of the rest (rows.ts), and prose.ts puts everything together.
import { SIZE_UNITS, gather, hasSize, isBlank, type Grid, type Harvest, type Note, type NoteCode, type Role, type Setup, type SizeUnit } from './detect'
import type { Part } from './goods'
import { lists, read } from './lists'
import { phrasesOf, type Side } from './phrases'
import { isCode, type Row, type Table } from './rows'
import { figures, wordsOf, type Pack } from './words'

/** What a cell of a column with such a meaning tells the table reader. */
const HEARD: [RegExp, RegExp][] = [[/^(?:size|length|width|height|across)$/, /size|count|number|mass/], [/^(?:qty|pieces|inner)$/, /count|number/], [/^(?:gross|net|single)/, /mass|number/]]
/** Figures of a cell that go unheard: the size in "12 palet 100x120x160" below "Adet". */
function spare(role: Role, text: string): number {
  const heard = HEARD.find(([of]) => of.test(role))?.[1]
  if (!heard || /^\D*\d[\d.,]*\D*$/.test(text)) return 0
  const words = wordsOf(text), open = new Set(words)
  for (const p of phrasesOf(words)) if (heard.test(p.is)) for (let i = p.from; i < p.to; i++) open.delete(words[i])
  return figures([...open])
}
/** Figures of a text, and numbers in words where there are many: "on dört tane, eni yüz yirmi beş". */
function told(text: string): number {
  const words = wordsOf(text), said = words.filter(w => w.is === 'n' && !/\d/.test(w.text)).length
  return figures(words) + (said > 2 ? Math.min(4, said * 0.6) : 0)
}
/** For every row of a table, how many of its figures say nothing about its goods. */
export function unheard(g: Grid, { columns, heading }: Setup, { rows, from, notes }: Harvest): number[] {
  // The size that a line below the goods gives for all of them, and one that a caption repeats.
  const below = notes.find(x => x.code === 'sizeOutside')?.b, sizes = new Set(rows.flatMap(r => (r.good ? [String([...r.good.size].sort())] : [])))
  const codes = columns.map((k, c) => k.role === 'skip' && heading.some(h => isCode(String(g.rows[h][c] ?? ''))))
  return g.rows.map((row, r) => {
    const x = rows[r - from]
    if (heading.includes(r) || x?.why === 'heading' || (below !== undefined && g.lines[r] === below)) return 0
    return row.reduce((n: number, v, c) => {
      const text = String(v ?? ''), role = columns[c]?.role ?? 'skip', idle = !x || x.why === 'text'
      if ((!/\d/.test(text) && !(idle && text.length > 40)) || (codes[c] && !idle)) return n
      if (idle && /\d\s*[x×*✕]\s*\d/i.test(text)) {
        const words = wordsOf(text), again = phrasesOf(words).filter(p => p.sides.length > 2 && [1, 10, 1000].some(f => sizes.has(String(p.sides.map(s => s.n * f).sort()))))
        return n + figures(words.filter((_, i) => !again.some(p => i >= p.from && i < p.to)))
      }
      // A heading that nobody understands explains its column in part.
      return n + (idle || role === 'skip' ? told(text) * (!idle && heading.some(h => !isBlank(g.rows[h][c])) ? 0.3 : 1) : spare(role, text))
    }, 0)
  })
}

/** Rows of a pasted table that are full of figures and tell of no goods all the same, as they stand there:
 *  two or more below each other. One alone may be anything, such as a number of an order and its date. */
export function passed(g: Grid): string[] {
  const [l] = lists(g), setup = read(l), h = gather(l.grid, setup)
  // Another list of the sheet is there to be chosen.
  if (l.of || l.grid.known || l.grid.form) return []
  const left = unheard(l.grid, setup, h)
  const lost = l.grid.rows.map((row, r) => {
    const x = h.rows[r - h.from], cells = row.filter(v => !isBlank(v)).map(String)
    return x?.good || x?.why === 'total' || left[r] < 2.3 || (cells.length > 1 ? cells.filter(c => /^\W*\d[\d.,]*\W*\p{L}{0,4}\.?$/u.test(c)).length < 3 : figures(wordsOf(cells[0] ?? '')) < 2.3) ? '' : cells.join(' ').replace(/\s+/g, ' ').slice(0, 60)
  })
  return lost.filter((t, r) => t && (lost[r - 1] || lost[r + 1]))
}

/** Notes that the rows bring about again, and those that hold for a part of the text only. */
const ANEW: ReadonlySet<NoteCode> = new Set<NoteCode>(['noSize', 'noLength', 'noWidth', 'noHeight', 'badSize', 'noQty', 'noWeight', 'light', 'heavy', 'asMm', 'asCm', 'noStop', 'fits', 'unitGuess', 'eachGuess', 'totalGuess', 'noQtyColumn', 'noWeightColumn', 'stops', 'over', 'cutRows', 'cutColumns'])
const PACKS = { pallet: 'palet', crate: 'sandık', drum: 'varil', carton: 'koli' }, AXES = ['length', 'width', 'height'] as const

/** The goods of a part of a text as rows for the words around them. `first` is its first line; `last`
 *  is given for a form, whose lines tell of the same goods. */
export function rowsOf(g: Grid, first = 0, last?: number): Table | null {
  const all = lists(g), out = { rows: [] as Row[], quiet: [] as number[], done: [] as number[], notes: [] as Note[] }
  let lost = false
  for (const [table, l] of (all[0].whole ? all.slice(0, 1) : all).entries()) {
    if (l.grid.form && last === undefined) return null
    const setup = read(l), h = gather(l.grid, setup), { columns, heading } = setup, left = l.grid.known ? [] : unheard(l.grid, setup, h), line = (r: number) => first + (last === undefined ? l.grid.lines[r] - 1 : 0)
    const has = (code: NoteCode) => h.notes.some(n => n.code === code), says = (r: number) => (l.grid.rows[r] ?? []).filter(v => !isBlank(v)).map(String)
    const unit = columns.find(c => hasSize(c.role) && c.guessed)?.unit as SizeUnit | undefined, guess = has('totalGuess') ? 'all' : has('eachGuess') ? 'one' : undefined
    const net = has('netOnly') || has('singleGuess'), full = columns.filter(c => c.role !== 'skip').length, counted = !has('noQtyColumn')
    const packs = (r: number): Pack[] => wordsOf(says(r).join(' ')).flatMap(w => (w.pack?.level ? [w.pack] : [])), above = heading.flatMap(packs)
    if (last === undefined) for (const r of heading) out.done.push(line(r))
    h.rows.forEach((x, i) => {
      const r = h.from + i, { good } = x, text = says(r).join(' ')
      // "Ölçüler cm, ağırlıklar kg": that was meant for this table.
      if (last === undefined && x.why === 'text' && text.length < 90 && !/\d/.test(text)) { const own = wordsOf(text); if (own.some(w => w.is === 'u' || w.is === 'k') && !own.some(w => w.is === 'n')) out.done.push(line(r)) }
      if (last === undefined && (x.why === 'total' || x.why === 'heading')) out.done.push(line(r))
      // A row that lacks something may be a sentence: then its words say more. Where only the quantity was left
      // out and every other cell is filled, they would take the weight for it.
      const uncounted = says(r).length > 2 && full - says(r).length < 2 && x.notes.some(n => n.code === 'noQty') && !x.notes.some(n => /^(bad|no(Size|Length|Width|Height))/.test(n.code))
      // "Tiner IBC | 4 | | | 1050" says all it can: the window has to ask for its size.
      const unsized = counted && !!good?.name && good.qty > 0 && x.notes.some(n => n.code === 'noSize') && says(r).length > 1 && !isBlank(l.grid.rows[r][columns.findIndex(c => c.role === 'qty')] ?? null)
      if (!good || (x.state === 'bad' && says(r).length < full && !uncounted && !unsized)) return
      if (x.state === 'bad' && x.notes.some(n => n.code === 'badSize' || n.code === 'badNumber')) lost = true
      const written = x.notes.find(n => n.code === 'asMm' || n.code === 'asCm')?.a, mm = written === undefined ? good.size : String(written).split('|').map(Number), scale = unit ?? (written === undefined ? 'mm' : 'cm')
      const sides = mm.flatMap((v, k): Side[] => { const n = Math.round((v / SIZE_UNITS[scale]) * 1e3) / 1e3; return n > 0 ? [{ n, text: String(n), axis: AXES[k], ...(unit ? { guess: unit } : { unit: scale }) }] : [] })
      const pack = [...packs(r), ...above].find(p => p.kind === good.kind) ?? (good.kind === 'carton' ? undefined : wordsOf(`1 ${PACKS[good.kind]}`)[1]?.pack), kg = good.weight
      const part: Part = { n: counted ? good.qty : 0, sides, ...(pack ? { pack } : {}), ...(kg > 0 ? (guess === 'all' ? { [net ? 'netAll' : 'grossAll']: kg * good.qty } : { [net ? 'net' : 'gross']: { kg, each: true } }) : {}) }
      const more: Row['more'] = {
        ...(good.stop ? { stop: good.stop } : {}), ...(good.topLoad === null ? {} : { topLoad: `${good.topLoad} kg` }), ...(good.floorOnly ? { floor: 'evet' } : {}),
        ...(good.turn === 'any' ? { tilt: 'evet' } : good.turn && good.kind !== 'pallet' && good.kind !== 'drum' ? { upright: 'evet' } : {}),
      }
      out.rows.push({ from: line(r), to: line(r), table, name: good.name, parts: [part], left: left[r] ?? 0, doubt: 0, counted, more, guess, marks: x.notes.filter(n => !ANEW.has(n.code)) })
    })
    out.notes.push(...h.notes.filter(n => !ANEW.has(n.code) && n.code !== 'singleGuess'))
    const own = out.rows.find(r => r.table === table)
    if (own) { own.left += (l.grid.known ? l.grid.left ?? 0 : 0) + (l.grid.extra ?? 0); own.doubt += l.grid.doubt ?? 0 }
  }
  // Cells of a row that the table reader does not understand either.
  if (lost || !out.rows.length || (last === undefined && new Set(out.rows.map(r => r.from)).size < out.rows.length)) return null
  if (last !== undefined) {
    // The goods of a form share its lines among them.
    if (out.rows.length > last - first + 1) return null
    out.rows.forEach((row, k) => { row.from = first + k; row.to = k === out.rows.length - 1 ? last : row.from })
  }
  return out
}

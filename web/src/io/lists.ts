// One sheet often holds several lists: two trucks side by side, shipments below each other, or
// a column that says which truck a row is for. This finds them, so that one can be taken alone.
// Forms, whose questions stand below each other, become a list first.
import { pack } from './csv'
import { Sheet, hasSize, hasWeight, headingScore, isBlank, isTotal, meanings, numberIn, plainHead, promise, sameHead, sizeIn, understand, type Grid, type Role, type Setup, type Value } from './detect'
import { figures as unasked, wordsOf } from './words'

export interface List {
  grid: Grid
  /** What stands above the list, or the shipment its rows are for. */
  label: string
  /** How many lists the sheet has; 0 when it is one list. */
  of: number
  /** All of them together. */
  whole: boolean
  /** The whole sheet, when this is a part of it with the same columns: more rows know better what
   *  the columns mean. */
  base?: Grid
}

/** What the columns of a list mean. `chosen` is a row picked by the user as heading, -1 for none. */
export function read({ grid, base }: List, chosen?: number): Setup {
  const own = understand(grid, chosen)
  return base && chosen === undefined ? { ...understand(base), heading: own.heading } : own
}

/** Columns that tell shipments apart, the surest first. */
const SHIPMENT = [
  /^(sevk(iyat)?|sefer|yukleme|shipment|loading|load|transport|sendung|sendungs|ladung) ?(no|nr|number|nummer|numarasi|#)$|^(sefer|shipment|sendung)$/,
  /\bplakasi?\b|^(arac|tir|truck|trailer|dorse|kamyon|lkw|fahrzeug|konteyn[ei]r|container|cntr) ?(no|nr|number|nummer|numarasi|#|id)?$|kennzeichen|licen[cs]e plate/,
  /^(yukleme|sevk(iyat)?|loading|shipping|shipment|lade|verlade|versand) ?(tarihi|gunu|date|day|datum|tag)$/,
]
/** "2. SEVKİYAT - Köln", "TIR 2", "Container 1 (40' HC)": a line above goods that says which shipment they are for. */
const NAMES_ONE = /^(?:\d{1,3} )?(?:sevk|sevkiyat|sefer|yukleme|arac|tir|kamyon|dorse|konteyn[ei]r|shipment|loading|load|truck|lorry|trailer|container|cntr|sendung|ladung|lkw|fahrzeug|auflieger|tour)(?: (?:no|nr|number|nummer|numarasi))?(?: |$)/
const MOST = 30

export function lists(g: Grid): List[] {
  const s = new Sheet(g), other = g.known ? null : form(s) ?? twice(s), one: List = { grid: other ?? g, label: '', of: 0, whole: true }
  if (g.rows.length < 3 || g.known || other) return [one]
  const beside = sideBySide(s), below = beside.length ? null : stacked(s), rows = below ? below.parts : beside.length ? [] : underOne(s)
  const parts = [...beside, ...rows].slice(0, MOST)
  if (parts.length < 2) return [one]
  const whole = !beside.length && (!below || below.alike)
  return [...(whole ? [{ ...one, of: parts.length }] : []), ...parts.map(({ grid, label }) => ({ grid, label, of: parts.length, whole: false, ...(whole ? { base: g } : {}) }))]
}

type Part = Pick<List, 'grid' | 'label'>
const texts = (s: Sheet, r: number, from = 0, to = s.width) => (s.g.rows[r] ?? []).slice(from, to).filter(v => !isBlank(v)).map(String)
const short = (t: string) => (t.length > 70 ? `${t.slice(0, 68).trim()}…` : t)
/** Rows that satisfy a condition, with their merged cells. */
const only = (g: Grid, keep: (r: number) => boolean): Grid => pack({ ...g, rows: g.rows.map((row, r) => (keep(r) ? row : [])) })

/** Numbers and sizes in a row; a line with at least two of them may describe goods. */
const figures = (s: Sheet, r: number, from = 0, to = s.width) => (s.g.rows[r] ?? []).slice(from, to).filter(v => numberIn(v, ',') || sizeIn(v, ',')).length

const UNIT = /^\W*(mm|cm|mt?|metre|kgs?|kilo|gr?|t|ton|lbs?|inch|in|adet|tane|palet|koli|paket|kap|pcs|pieces|pallets?|cartons?|ctns?|stk|stück|paletten?|kartons?|kolli)\W*$/i
/** The answers to a question; a unit in a cell of its own joins the figure in front of it. */
function answers(cells: Value[]): Value[] {
  const out: Value[] = []
  cells.forEach((v, k) => {
    const before = out[k - 1]
    out.push(v)
    if (typeof v !== 'string' || !UNIT.test(v) || isBlank(before) || !/\d\W*$/.test(String(before))) return
    // "1.125" could be read as a thousand and more, "1.1250" cannot.
    out[k - 1] = `${typeof before === 'number' ? String(before).replace(/\.\d{3}$/, '$&0') : before} ${v.trim()}`
    out[k] = null
  })
  return out
}

/** "Palet adedi | 12" below "Mal cinsi | Tekstil": a form becomes a table with one row for every
 *  column of answers, and one more where a question comes again. */
export function form(s: Sheet): Grid | null {
  const { rows } = s.g, usual = promise(s.g)
  if (s.width < 2 || s.width > 60 || rows.length > 200 || usual > 25) return null
  /** A text with an answer to its right. */
  const question = (row: Value[], c: number) => { const v = row[c]; return typeof v === 'string' && v.length < 60 && !/^\W*\d/.test(v) && row.slice(c + 1).some(x => !isBlank(x)) ? v.replace(/\s*:\s*$/, '').trim() : '' }
  const roles = new Map<string, Role | undefined>()
  const roleOf = (q: string) => { if (!roles.has(q)) roles.set(q, meanings(q)[0]?.[0]); return roles.get(q) }
  const asks = [...Array(s.width).keys()].filter(c => new Set(rows.flatMap(row => roleOf(question(row, c)) ?? [])).size > 1)
  const parts = asks.map((c, i) => {
    const blocks = [new Map<string, Value[]>()]
    for (const row of rows) {
      const q = question(row, c), last = blocks[blocks.length - 1]
      if (!q || (last.has(q) && !roleOf(q))) continue
      const own = last.has(q) ? new Map<string, Value[]>() : last
      if (own !== last) blocks.push(own)
      own.set(q, answers(row.slice(c + 1, asks[i + 1] ?? s.width)))
    }
    return blocks.flatMap(b => {
      // One answer each, in whatever column it stands: cells were merged here and there.
      const filled = [...b].map(([q, v]) => [q, v.filter(x => !isBlank(x))] as const)
      if (filled.every(([, v]) => v.length < 2)) return filled.some(([, v]) => /\d/.test(String(v[0]))) ? [new Map(filled.map(([q, v]) => [q, v[0] ?? null]))] : []
      const n = Math.max(0, ...[...b.values()].map(v => v.findLastIndex(x => !isBlank(x)) + 1))
      return Array.from({ length: n }, (_, k) => new Map([...b].map(([q, v]) => [q, v[k] ?? null]))).filter(m => [...m.values()].some(v => /\d/.test(String(v))))
    })
  })
  // Questions that stand in both halves ask about different goods, others about the same.
  const twice = parts.some((p, i) => i > 0 && [...(p[0]?.keys() ?? [])].some(q => roleOf(q) && parts[0][0]?.has(q)))
  const items = twice ? parts.flat() : Array.from({ length: Math.max(0, ...parts.map(p => p.length)) }, (_, k) => new Map(parts.flatMap(p => [...(p[k] ?? [])])))
  // "leğen büyük boy | 18 | balya | 70x70x90": rows with a size of their own are goods, whatever they are called.
  if (rows.filter(row => { const c = row.findIndex(v => (sizeIn(v, ',')?.n.length ?? 0) > 2), before = row.slice(0, Math.max(0, c)).filter(v => !isBlank(v)), asked = roleOf(String(before[before.length - 1] ?? '')); return before.length > 1 && before.some(v => numberIn(v, ',')) && !(asked && hasSize(asked)) }).length > 1) return null
  const heads = [...new Set(items.flatMap(m => [...m.keys()]))].filter(q => items.some(m => !isBlank(m.get(q)))), asked = heads.map(roleOf)
  // "Koli A" and "Koli B" are goods: one letter asks for a side only beside "L" and "H".
  const lone = new Set(asked.filter(r => r && hasSize(r))).size < 2
  if (!asked.some((r, i) => r && hasSize(r) && !(lone && /(?:^|\s)\p{L}$/u.test(heads[i]))) || !asked.some(r => r && (hasWeight(r) || r === 'qty' || r === 'pieces'))) return null
  // What stands between the questions and was not asked for.
  const extra = unasked(wordsOf(rows.filter(row => !asks.some(c => question(row, c))).map(row => row.filter(v => !isBlank(v)).join(' ')).join('\n')))
  const table: Grid = { ...s.g, extra: (s.g.extra ?? 0) + extra, rows: [heads, ...items.map(m => heads.map(q => m.get(q) ?? null))], lines: [0, ...items.map((_, k) => k + 1)], merged: [], hidden: [], hiddenColumns: [], form: true }
  return headingScore(new Sheet(table), 0) > Math.max(6, usual * 1.5) ? table : null
}

/** "Set | INDOOR UNIT: size, gross | OUTDOOR UNIT: size, gross": every row tells of several packages. The columns
 *  that repeat become rows of their own, each with what all of them share. */
function twice(s: Sheet): Grid | null {
  const { rows, lines } = s.g, deep = Math.min(rows.length, 40)
  if (s.width < 5 || s.width > 40) return null
  let at = -1, top = 9
  for (let r = 0; r < deep; r++) { const p = headingScore(s, r); if (p > top) { top = p; at = r } }
  if (at < 0) return null
  const heads = Array.from({ length: s.width }, (_, c) => plainHead(s.text(at, c)))
  // "MODEL | SETS | INDOOR UNIT | | OUTDOOR UNIT" above the headings of the two units: what stands alone in the upper row.
  const upper = (c: number) => (!heads[c] && at > 0 && s.origin(at, c) === at ? s.text(at - 1, c) : ''), role = (c: number) => meanings(heads[c] || plainHead(upper(c)))[0]?.[0]
  for (let from = 1; from < s.width - 1; from++) for (let wide = 1; from + 2 * wide <= s.width; wide++) {
    const like = (k: number) => Array.from({ length: wide }, (_, i) => heads[from + k * wide + i]).every((h, i) => h && h === heads[from + i])
    let n = 1
    while (from + (n + 1) * wide <= s.width && like(n)) n++
    const block = Array.from({ length: wide }, (_, i) => from + i), shared = [...Array(s.width).keys()].filter(c => (c < from || c >= from + n * wide) && !/^(?:grossAll|netAll|volume)$/.test(role(c) ?? '')), captions = Array.from({ length: n }, (_, k) => s.text(at - 1, from + k * wide).trim())
    const sized = block.some(c => role(c) === 'size') || (['length', 'width', 'height'] as const).every(a => block.some(c => role(c) === a))
    if (n < 2 || n > 6 || !sized || block.some(c => { const m = role(c); return m === 'qty' || m === 'pieces' || m === 'range' }) || !shared.some(c => { const m = role(c); return m === 'qty' || m === 'pieces' }) || new Set(captions).size < n || captions.some(t => !t)) continue
    const out: Value[][] = [[...shared.map(c => (isBlank(s.at(at, c)) ? upper(c) || null : s.at(at, c))), 'Variant', ...block.map(c => s.at(at, c))]], of = [lines[at]]
    for (let r = at + 1; r < rows.length; r++) {
      if (isTotal(s, r)) continue
      for (let k = 0; k < n; k++) {
        const own = block.map(c => s.at(r, c + k * wide))
        if (!own.every(isBlank)) { out.push([...shared.map(c => s.at(r, c)), captions[k], ...own]); of.push(lines[r]) }
      }
    }
    return out.length > 2 ? { ...s.g, rows: out, lines: of, merged: [], hidden: [], hiddenColumns: [], twice: captions.join(', ') } : null
  }
  return null
}

/** Two lists with the same kind of heading in one row. */
function sideBySide(s: Sheet): Part[] {
  const { rows } = s.g, deep = Math.min(rows.length, 80)
  let at = -1, top = 9
  for (let r = 0; r < deep; r++) { const p = s.width > 5 && rows[r].filter(v => typeof v === 'string').length > 5 ? headingScore(s, r) : 0; if (p > top) { top = p; at = r } }
  if (at < 0) return []
  const heads = Array.from({ length: s.width }, (_, c) => plainHead(s.text(at, c))), kinds = heads.map(h => (h ? meanings(h)[0]?.[0] : undefined))
  // The same words again start the next list; so do they after an empty column.
  const first = heads.findIndex(Boolean), starts = heads.flatMap((h, c) => (c === first || (c > first + 1 && h && h === heads[first]) ? [c] : []))
  if (starts.length < 2) return []
  const parts = starts.map((from, i) => ({ from, to: starts[i + 1] ?? s.width }))
  const counts = (k?: string) => k === 'qty' || k === 'pieces' || k === 'range' || k === 'size' || k === 'length'
  const alike = parts.every(({ from, to }) => headingScore(s, at, from, to) > 4.5 && kinds.slice(from, to).some(counts) && heads.slice(from, to).filter(h => h && heads.slice(parts[0].from, parts[0].to).includes(h)).length > 2)
  if (!alike) return []
  return parts.map(({ from, to }) => {
    let above = at - 1
    while (above >= 0 && !texts(s, above, from, to).length) above--
    const inside = (c: number) => c >= from && c < to
    return {
      label: short(above >= 0 ? texts(s, above, from, to).join(' ') : ''),
      grid: pack({ ...s.g, rows: rows.map(row => row.map((v, c) => (inside(c) ? v : null))), merged: s.g.merged.filter(m => inside(m[1])) }),
    }
  })
}

/** Lists below each other, every one with a heading of its own. `alike` when all have the same
 *  columns, so that they can also be read as one. */
function stacked(s: Sheet): { parts: Part[]; alike: boolean } | null {
  const { rows, lines } = s.g, scores = new Map<number, number>()
  let room = 400
  for (let r = 0; r < rows.length && room > 0; r++) {
    const own = rows[r].filter(v => !isBlank(v))
    if (own.length < 2 || own.some(v => typeof v !== 'string' || /^\W*\d/.test(v))) continue
    room--
    const p = headingScore(s, r)
    if (p > 4.5) scores.set(r, p)
  }
  const top = Math.max(0, ...scores.values()), heads = [...scores.keys()].filter(r => scores.get(r)! > top * 0.2 && !(scores.has(r - 1) && scores.get(r - 1)! > top * 0.2))
  if (heads.length < 2) return null
  const caption = (r: number) => { const own = texts(s, r); return own.length > 0 && own.length < 5 && !scores.has(r) && !isTotal(s, r) && !figures(s, r) }
  let found = heads.map((head, i) => {
    let from = head
    if (!i) from = 0
    else while (from - 1 > heads[i - 1] && caption(from - 1)) from--
    // Above the first list stands the letterhead; only what is right above its heading names it.
    let near = head
    while (near > from && caption(near - 1) && (i > 0 || lines[near] - lines[near - 1] === 1)) near--
    return { head, from, near }
  })
  const columns = (r: number) => Array.from({ length: s.width }, (_, c) => plainHead(s.text(r, c)))
  const like = (a: number, b: number) => { const x = columns(a), y = columns(b); return x.every((h, c) => h === y[c] || (h !== '' && y[c] !== '' && sameHead([h], y[c]))) }
  // A heading right below the goods, with no word and no total in between, begins a new page.
  found = found.filter(({ head, from }, i) => !i || from < head || isTotal(s, from - 1) || !like(found[i - 1].head, head))
  const parts = found.map((x, i) => ({ ...x, to: found[i + 1]?.from ?? rows.length })).filter(x => { for (let r = x.head + 1; r < x.to; r++) if (figures(s, r) > 1) return true; return false })
  if (parts.length < 2) return null
  return {
    alike: parts.every(p => like(parts[0].head, p.head)),
    parts: parts.map(p => ({ grid: only(s.g, r => r >= p.from && r < p.to), label: short(Array.from({ length: p.head - p.near }, (_, k) => texts(s, p.near + k).join(' ')).join(', ')) })),
  }
}

/** One heading for several shipments. */
function underOne(s: Sheet): Part[] {
  const { heading } = understand(s.g), named = titled(s, heading)
  return named.length ? named : byColumn(s, heading)
}

/** Shipments below each other under one heading, each with its name in a line above its goods. */
function titled(s: Sheet, heading: number[]): Part[] {
  const { rows } = s.g, own = rows.map((_, r) => { const t = texts(s, r); return t.length && t.length < 4 && !isTotal(s, r) ? t : null })
  const at = own.flatMap((t, r) => (t && !heading.includes(r) && NAMES_ONE.test(plainHead(t[0])) && /\d|\b[A-H]\b/.test(t.join(' ')) && !t.slice(1).some(v => sizeIn(v, ',')) ? [r] : []))
  const holds = (from: number, to: number) => { for (let r = from; r < to; r++) if (!heading.includes(r) && !own[r] && figures(s, r) > 1 && !isTotal(s, r)) return true; return false }
  // Of what stands above the heading only the last line can name the first shipment.
  const first = heading[0] ?? -1, from = at.filter((r, i) => r > first || !(at[i + 1] < first))
  if (from.length < 2 || from.length > MOST || holds(0, from[0])) return []
  const parts = from.map((r, i) => ({ r, to: from[i + 1] ?? rows.length })), names = parts.map(p => own[p.r]!.join(' ').trim())
  if (new Set(names).size < names.length || !parts.every(p => holds(p.r, p.to))) return []
  return parts.map((p, i) => ({ label: short(names[i]), grid: only(s.g, r => heading.includes(r) || (r >= p.r && r < p.to)) }))
}

/** One list whose rows say themselves which shipment they are for. */
function byColumn(s: Sheet, heading: number[]): Part[] {
  const { rows } = s.g
  if (!heading.length) return []
  const from = heading[heading.length - 1] + 1, heads = Array.from({ length: s.width }, (_, c) => plainHead([...new Set(heading.map(r => s.text(r, c)))].join(' ')))
  for (const is of SHIPMENT) for (let c = 0; c < s.width; c++) {
    if (!is.test(heads[c]) || s.g.hiddenColumns.includes(c)) continue
    // Written once it stands for the rows below as well.
    let value = ''
    const of = rows.map((_, r) => { if (r < from || isTotal(s, r) || s.across(r)) return ''; const v = s.at(r, c); if (!isBlank(v)) value = String(v).trim(); return value })
    const values = [...new Set(of)].filter(Boolean)
    if (values.length > 1 && values.length <= MOST) return values.map(v => ({ label: short(v), grid: only(s.g, r => heading.includes(r) || of[r] === v) }))
  }
  return []
}

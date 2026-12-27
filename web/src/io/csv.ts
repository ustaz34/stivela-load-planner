// Tables that come as text: CSV files and rows copied from a spreadsheet. Also the listener
// that lets such rows be pasted, or a file be dropped, anywhere on the page.
import type { Grid } from './detect'

export const LIMITS = { file: 40e6, unpacked: 120e6, rows: 20000, columns: 200, sheets: 40, cell: 500 }

export type TroubleCode = 'big' | 'bomb' | 'broken' | 'empty' | 'locked' | 'xls' | 'xlsb' | 'ods' | 'numbers' | 'word' | 'pdf' | 'unknown'
/** Why a file cannot be read. The import dialog has the words for it. */
export class Trouble extends Error {
  constructor(readonly code: TroubleCode) { super(code) }
}

export const emptyGrid = (name = ''): Grid => ({ name, rows: [], lines: [], merged: [], hidden: [], hiddenColumns: [], cutRows: false, cutColumns: false, stale: 0 })

/** Drops empty rows; merged cells and hidden rows follow. */
export function pack(g: Grid): Grid {
  const to: number[] = []
  let n = 0
  for (const r of g.rows) to.push(r.some(v => v !== null) ? n++ : -1)
  const keep = (i: number) => to[i] >= 0
  const last = (i: number) => { i = Math.min(i, to.length - 1); while (i > 0 && to[i] < 0) i--; return to[i] }
  return {
    ...g, rows: g.rows.filter((_, i) => keep(i)), lines: g.lines.filter((_, i) => keep(i)), hidden: g.hidden.filter(keep).map(i => to[i]),
    merged: g.merged.filter(m => keep(m[0])).map(m => [to[m[0]], m[1], last(m[2]), m[3]]),
  }
}

/** One line of plain text without the invisible characters spreadsheets like to carry. */
export const tidy = (s: string) => s.replace(/[\u0000-\u0020\u007f\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\ufeff]+/g, ' ').trim().slice(0, LIMITS.cell)

/** Bytes to text: the byte order mark decides, then UTF-8, then the Turkish Windows code
 *  page, which writes German letters the same way as the western one. */
export function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return new TextDecoder('windows-1254').decode(b)
  }
}

/** Cuts text into records and cells. A cell in quotes may hold separators and line breaks. */
export function split(text: string, sep: string, most = Infinity): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let i = 0
  const end = text.length
  while (i < end && rows.length < most) {
    let cell = ''
    if (text[i] === '"') {
      // The quote only counts when it is closed right before a separator or a line end.
      let from = i + 1, to = text.indexOf('"', from), s = ''
      while (to >= 0 && text[to + 1] === '"') { s += text.slice(from, to + 1); from = to + 2; to = text.indexOf('"', from) }
      const after = text[to + 1]
      if (to >= 0 && (after === undefined || after === sep || after === '\n' || after === '\r')) { cell = s + text.slice(from, to); i = to + 1 }
    }
    const from = i
    while (i < end && text[i] !== sep && text[i] !== '\n' && text[i] !== '\r') i++
    row.push(cell + text.slice(from, i))
    if (i >= end) break
    if (text[i] === sep) {
      i++
      if (i === end) row.push('')
      continue
    }
    if (text[i] === '\r' && text[i + 1] === '\n') i++
    i++
    rows.push(row)
    row = []
  }
  if (row.length && rows.length < most) rows.push(row)
  return rows
}

/** Stands for columns lined up with runs of blanks, as in a table copied out of a PDF or an e-mail. */
export const BLANKS = '  '

/** Runs of blanks as tabs. A line set a little further in than the others begins with a number
 *  under a longer one; one set in far lacks its first cell. Where it has as many as the others,
 *  the first line lost its blanks when it was copied. */
function aligned(text: string): string {
  const lines = text.split('\n'), inset = (l: string) => l.length - l.trimStart().length, cells = lines.map(l => l.trim().replace(/[ \u00a0]{2,}/g, '\t'))
  const least = lines.reduce((n, l) => (l.trim() ? Math.min(n, inset(l)) : n), Infinity), count = (c: string) => c.split('\t').length
  const full = cells.reduce((n, c, i) => (c && inset(lines[i]) <= least + 5 ? Math.max(n, count(c)) : n), 0)
  // Where cells are empty the others stand below their headings: a line goes by the places of the full ones.
  const places = (l: string) => [...l.matchAll(/\S+(?:[ \u00a0]\S+)*/g)].map(m => [m.index, m.index + m[0].length, m[0]] as const)
  const spans: [number, number][] = [], whole = lines.filter((_, i) => count(cells[i]) === full).slice(0, 200)
  if (full > 2 && full < 40 && whole.length > 1) for (const l of whole) places(l).forEach(([a, b], k) => { const s = spans[k]; spans[k] = s ? [Math.min(s[0], a), Math.max(s[1], b)] : [a, b] })
  const put = (l: string) => {
    const out: string[] = Array(full).fill('')
    let k = -1
    for (const [a, b, text] of places(l)) {
      k = spans.findIndex(([from, to], j) => j > k && a < to && b > from)
      if (k < 0 || spans.some(([from, to], j) => j > k && a < to && b > from)) return null
      out[k] = text
    }
    return out.join('\t')
  }
  return cells.map((c, i) => (spans.length === full && count(c) > 2 && count(c) < full && put(lines[i])) || (inset(lines[i]) > least + 5 && count(c) < full ? '\t' : '') + c).join('\n')
}

/** The separator that cuts most lines into the same number of cells; '' when there is none.
 *  `sure` asks for more agreement between the lines: 1 is two cells in every line. */
export function separator(text: string, sure = 0): string {
  let best = '', top = sure
  // "0,60   0,40   12,5": commas that stand between two digits everywhere part no cells where blanks do.
  const lines = text.split('\n').filter(l => l.trim()), figures = !/(?<!\d),|,(?!\d)/.test(text) && lines.filter(l => /\S[ \u00a0]{2,}\S/.test(l)).length * 2 > lines.length
  // Blanks come last: they often stand beside a separator, and the comma in "13,5" is none.
  for (const sep of text.includes('\t') ? ['\t', ';', '|', ','] : [';', '|', ...(figures ? [] : [',']), BLANKS]) {
    const widths = (sep === BLANKS ? split(aligned(text), '\t', 80) : split(text, sep, 80)).filter(r => r.some(c => c.trim())).map(r => r.length)
    const votes = new Map<number, number>()
    for (const n of widths) if (n > 1) votes.set(n, (votes.get(n) ?? 0) + 1)
    for (const [n, k] of votes) {
      const score = (k / widths.length) ** 2 * Math.log2(n)
      if (score > top + 1e-9) { top = score; best = sep }
    }
  }
  return best
}

export function readText(text: string, name = ''): Grid {
  const g = emptyGrid(name)
  const said = /^\ufeff?"?sep=(.)"?\r?\n/i.exec(text)
  if (said) text = text.slice(said[0].length)
  const start = text.slice(0, 60000)
  const sep = said?.[1] ?? separator(start)
  const rows = sep === BLANKS ? split(aligned(text), '\t') : split(text, sep || '\t')
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (r.length > LIMITS.columns) { r.length = LIMITS.columns; g.cutColumns = true }
    const cells = r.map(c => tidy(c) || null)
    while (cells.length && cells[cells.length - 1] === null) cells.pop()
    if (!cells.length) continue
    if (g.rows.length === LIMITS.rows) { g.cutRows = true; break }
    g.rows.push(cells)
    g.lines.push(i + 1)
  }
  return g
}

/** What goods come in or are weighed by, what tells their size, and numbers in words: enough of them in a
 *  text and it is worth opening. What it says is found out behind the window (prose.ts). */
const PIECES = /pal(?:l?et|\b)|pl?ts?\b|koli|kolli|kutu|paket|sand[iı][kğ]|kasa|var[iı]l|b[iı]don|rulo|makara|balya|[cç]uval|torba|adet|\btane|par[cç]a|cartons?|ctns?\b|box|cases?\b|crate|pcs|pieces?\b|pkgs?|packages?|coll?is?\b|skids?|bags?\b|sacks?|drums?\b|rolls?\b|bundles?|stillages?|st(?:k|ück|ueck)|kist|kart|f[aä]ss|s[aä]cke?|ballen|rolle|wagen|\d\s*(?:kgs?|kilo|t|to|ton\w*|lbs?)\b/i
const SIZES = /(?:\d\d|\d[.,]\d)\s*(?:[cm]?m|mt|ft|in|['"’”])?\s*(?:\(?[a-zçğıöşü]\)?\s*)?(?:[x×*✕]|by\b|['’]?[yn]?[ea]\s)\s*(?:[a-zçğıöşü]\s*)?\d|\d\s*(?:[cm]?m|metre\w*|meters?|santim\w*|ft|feet|inch\w*)\b|\d{2,4}\/\d{2,4}\/\d{2,4}(?!\d|\/)|(?:^|[^a-zçğıöşü])(?:y[uü]k(?:s|seklik|sekli[gğ]i)?|height|high|tall|h[oö]he|hoch|hohe|en[iı]?|boy[uü]?|[cç]ap[iı]?|width|wide|length|long|breite?|l[aä]nge?|durchmesser|diameter|[oö]l[cç][uü]\w*|ebat\w*|dim(?:s|ensions?)?|size|h)(?![a-zçğıöşü])|euro?s?\W{0,2}pal/i
const COUNTS = /\d+(?:[.,]\d+)*|\b(?:bir|iki|dört|dort|be[sş]|alt[ıi]|yedi|sekiz|dokuz|yirmi|otuz|k[ıi]rk|elli|altm[ıi][sş]|yetmi[sş]|seksen|doksan|y[uü]z|two|three|four|five|six|seven|eight|nine|ten|twelve|zwei|drei|vier|sechs|sieben|acht|neun|zehn)(?=[^a-zçğıöşü]|y?[ea]\b)/gi
/** Three sides in a row need no word for a package beside them: "1 Schaltschrank, B 80 x T 60 x H 210 cm". */
const FULL = /\d[\d.,]*\s*(?:[cm]?m|in|["”])?\s*[x×*]\s*(?:[a-zçğıöşü]{1,3}\.?\s*)?\d[\d.,]*\s*(?:[cm]?m|in|["”])?\s*[x×*]\s*(?:[a-zçğıöşü]{1,3}\.?\s*)?\d/i
/** Whether pasted text looks like rows of a table, or tells of goods, rather than being a word or a sentence. */
export function tabular(text: string): boolean {
  const t = text.trim().slice(0, 20000).replace(/[İı]/g, 'i')
  if (/\d/.test(t) && (t.includes('\t') || (t.includes('\n') && separator(t, 0.5) !== ''))) return true
  const n = t.match(COUNTS)?.length ?? 0
  return PIECES.test(t) && SIZES.test(t) ? n > 2 : n > 3 && FULL.test(t)
}

export interface Incoming { text?: string; html?: string; file?: File }

const typing = 'textarea, [contenteditable], input:not([type=checkbox], [type=radio], [type=file], [type=button], [type=range])'

/** Watches the page for pasted rows and dropped files and hands them on. */
export function watchTables(take: (what: Incoming) => void) {
  const files = (d: DataTransfer | null) => d?.types.includes('Files') ?? false
  document.addEventListener('paste', e => {
    const d = e.clipboardData
    if (!d || e.defaultPrevented || (e.target as HTMLElement | null)?.closest?.(typing)) return
    const text = d.getData('text/plain'), html = d.getData('text/html')
    const file = [...d.files].find(f => !f.type.startsWith('image/'))
    if ((/<t[dh]\b/i.test(html) && /\d/.test(text)) || tabular(text)) take({ text, html })
    else if (file) take({ file })
    else return
    e.preventDefault()
  })
  // Without this the browser leaves the program and opens the dropped file.
  document.addEventListener('dragover', e => { if (files(e.dataTransfer)) e.preventDefault() })
  document.addEventListener('drop', e => {
    if (e.defaultPrevented || !files(e.dataTransfer)) return
    e.preventDefault()
    const file = e.dataTransfer!.files[0]
    if (file) take({ file })
  })
}

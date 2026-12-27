// Reads and writes spreadsheets. An .xlsx file is a ZIP archive of XML parts: fflate opens
// and closes the archive, everything else is in here. Files come from outside, so every size
// is checked before anything is unpacked. Runs in a worker and under Node; knows no page.
import { strToU8, unzipSync, zipSync, type UnzipFileInfo, type Zippable } from 'fflate'
import { NAME } from '../brand'
import { LIMITS, Trouble, decode, emptyGrid, pack, tidy } from './csv'
import { Sheet, promise, type Grid, type Value } from './detect'
import { judge, spoken } from './judge'
import { form } from './lists'

// ------------------------------------------------------------------ markup

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', szlig: 'ß', times: '×', deg: '°', euro: '€', ndash: '–', mdash: '—', oslash: 'ø', Oslash: 'Ø' }
const MARKS: Record<string, string> = { uml: '\u0308', cedil: '\u0327', circ: '\u0302', acute: '\u0301', grave: '\u0300', tilde: '\u0303', ring: '\u030a' }

const plain = (s: string) => !s.includes('&') ? s : s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (all, dec, hex, name) => {
  if (name) {
    const mark = MARKS[name.slice(1)]
    return NAMED[name] ?? (mark ? (name[0] + mark).normalize('NFC') : all)
  }
  const n = dec ? Number(dec) : parseInt(hex, 16)
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
})

const patterns = new Map<string, RegExp>()

/** Steps through XML or HTML tag by tag. Prefixes are dropped, <x:row> is a row. There is no
 *  support for a DTD, so nothing in a file can expand into something larger. */
export class Markup {
  kind: 'open' | 'close' | 'text' = 'text'
  tag = ''
  /** <tag/> */
  alone = false
  text = ''
  private at = 0
  private names = 0
  private end = 0

  constructor(private s: string) {}

  next(): boolean {
    const s = this.s
    while (this.at < s.length) {
      const a = this.at
      if (s.charCodeAt(a) !== 60) {
        const e = s.indexOf('<', a)
        this.at = e < 0 ? s.length : e
        this.kind = 'text'
        this.text = plain(s.slice(a, this.at))
        return true
      }
      const c = s.charCodeAt(a + 1)
      if (c === 63) { this.skip('?>', a); continue }
      if (c === 33) {
        if (s.startsWith('<!--', a)) this.skip('-->', a + 4)
        else if (s.startsWith('<![CDATA[', a)) {
          this.skip(']]>', a)
          this.kind = 'text'
          this.text = s.slice(a + 9, this.at - 3)
          return true
        } else this.skip('>', a)
        continue
      }
      // A ">" inside quotes does not end the tag.
      let i = a + 1
      for (let quote = 0; i < s.length; i++) {
        const k = s.charCodeAt(i)
        if (quote) { if (k === quote) quote = 0 } else if (k === 62) break
        else if (k === 34 || k === 39) quote = k
      }
      this.at = i + 1
      const from = a + (c === 47 ? 2 : 1)
      let to = from
      while (to < i && s.charCodeAt(to) > 32 && s.charCodeAt(to) !== 47) to++
      const name = s.slice(from, to), colon = name.indexOf(':')
      this.tag = colon < 0 ? name : name.slice(colon + 1)
      this.kind = c === 47 ? 'close' : 'open'
      this.alone = s.charCodeAt(i - 1) === 47
      this.names = to
      this.end = i
      return true
    }
    return false
  }

  /** Value of an attribute; '' when it stands there without one. */
  attr(name: string): string | undefined {
    let p = patterns.get(name)
    if (!p) patterns.set(name, (p = new RegExp(`\\s(?:\\w+:)?${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))|(?=[\\s/]|$))`, 'i')))
    const m = p.exec(this.s.slice(this.names, this.end))
    return m ? plain(m[1] ?? m[2] ?? m[3] ?? '') : undefined
  }

  /** Goes on behind the next `mark`. */
  skip(mark: string, from = this.at) {
    const e = this.s.indexOf(mark, from)
    this.at = e < 0 ? this.s.length : e + mark.length
  }
}

// ------------------------------------------------------------------ reading

/** Opens whatever may hold a table and returns its sheets. */
export function openBook(data: Uint8Array, name = ''): Grid[] {
  if (!data.length) throw new Trouble('empty')
  if (data.length > LIMITS.file) throw new Trouble('big')
  const starts = (...b: number[]) => b.every((x, i) => data[i] === x)
  if (starts(0x50, 0x4b)) return readXlsx(data).map(spoken)
  // The container of old Excel files; Excel also wraps files with a password in it.
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new Trouble(holds(data, 'EncryptedPackage') ? 'locked' : 'xls')
  if (starts(0x25, 0x50, 0x44, 0x46)) throw new Trouble('pdf')
  if (!(starts(0xff, 0xfe) || starts(0xfe, 0xff)) && data.subarray(0, 4000).includes(0)) throw new Trouble('unknown')
  return openText(decode(data), name)
}

/** Text is CSV unless it holds a table in HTML or in Excel's XML of 2003: many programs save
 *  such files under the name .xls. */
export function openText(text: string, name = ''): Grid[] {
  const grids = /<(?:\w+:)?(html|table|workbook)\b/i.test(text.slice(0, 20000)) ? readMarkup(text).map(spoken) : [judge(text, name)]
  if (!grids.some(g => g.rows.length)) throw new Trouble('empty')
  return grids
}

/** What was copied. The HTML on the clipboard knows merged cells and exact numbers, the text does
 *  not; but the tables of an e-mail may be nothing but its layout, with the goods in a sentence. */
export function copied(text: string, html = ''): Grid[] {
  if (text.length + html.length > LIMITS.file) throw new Trouble('big')
  let tables: Grid[] = []
  if (/<t[dh]\b/i.test(html)) try { tables = openText(html) } catch { /* the text will do */ }
  const said = tables.length && !tables.some(g => promise(g) > 3 || form(new Sheet(g))) ? judge(text) : null
  return said?.goods ? [said] : tables.length ? tables : openText(text)
}

function holds(data: Uint8Array, word: string) {
  const w = [...word].flatMap(c => [c.charCodeAt(0), 0])
  for (let i = data.indexOf(w[0]); i >= 0; i = data.indexOf(w[0], i + 1)) if (w.every((b, k) => data[i + k] === b)) return true
  return false
}

export function readXlsx(data: Uint8Array): Grid[] {
  const parts = new Map<string, UnzipFileInfo>()
  const key = (path: string) => path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
  const unzip = (filter: (f: UnzipFileInfo) => boolean) => { try { return unzipSync(data, { filter }) } catch { throw new Trouble('broken') } }
  unzip(f => { parts.set(key(f.name), f); return false })

  let budget = LIMITS.unpacked
  const part = (path: string): string => {
    const f = parts.get(key(path))
    if (!f) return ''
    if ((budget -= f.originalSize) < 0) throw new Trouble('bomb')
    return decode(unzip(x => x.name === f.name)[f.name])
  }
  /** What a part refers to: id → kind and path. */
  const links = (path: string) => {
    const out = new Map<string, { type: string; path: string }>()
    const folder = path.slice(0, path.lastIndexOf('/') + 1), x = new Markup(part(`${folder}_rels/${path.slice(folder.length)}.rels`))
    while (x.next()) {
      if (x.kind !== 'open' || x.tag !== 'Relationship') continue
      const target = x.attr('Target') ?? '', steps: string[] = []
      for (const s of (target[0] === '/' ? target : folder + target).split('/')) if (s === '..') steps.pop(); else if (s && s !== '.') steps.push(s)
      out.set(x.attr('Id') ?? '', { type: (x.attr('Type') ?? '').split('/').pop()!, path: steps.join('/') })
    }
    return out
  }

  const main = [...links('').values()].find(l => l.type === 'officeDocument')?.path ?? 'xl/workbook.xml'
  if (main.endsWith('.bin')) throw new Trouble('xlsb')
  if (!parts.has(key(main)) || !/^xl\/|workbook/i.test(main)) {
    const has = (p: string) => parts.has(key(p))
    throw new Trouble(has('word/document.xml') ? 'word' : has('content.xml') ? 'ods' : has('Index/Document.iwa') || has('Index.zip') ? 'numbers' : 'unknown')
  }
  const book = links(main)
  const other = (type: string) => { const l = [...book.values()].find(v => v.type === type); return l ? part(l.path) : '' }

  const sheets: { name: string; path: string; seen: boolean }[] = []
  let days = 25569
  for (const x = new Markup(part(main)); x.next();) {
    if (x.kind !== 'open') continue
    if (x.tag === 'workbookPr' && /^(1|true)$/.test(x.attr('date1904') ?? '')) days = 24107
    if (x.tag !== 'sheet') continue
    const l = book.get(x.attr('id') ?? '')
    if (l?.type === 'worksheet' && parts.has(key(l.path))) sheets.push({ name: tidy(x.attr('name') ?? ''), path: l.path, seen: !/hidden/i.test(x.attr('state') ?? '') })
  }
  if (!sheets.length) throw new Trouble('broken')
  const strings = readStrings(other('sharedStrings')), looks = readLooks(other('styles'))
  const read = (list: typeof sheets) => list.slice(0, LIMITS.sheets).map(s => readSheet(part(s.path), s.name, strings, looks, days)).filter(g => g.rows.length)
  const grids = read(sheets.filter(s => s.seen))
  // Hidden sheets only count when there is nothing else.
  if (!grids.length) grids.push(...read(sheets.filter(s => !s.seen)))
  if (!grids.length) throw new Trouble('empty')
  return grids
}

/** Excel writes characters that XML does not allow as _x000D_. */
const clean = (s: string) => tidy(s.includes('_x') ? s.replace(/_x([\da-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : s)

function readStrings(xml: string): string[] {
  const out: string[] = [], x = new Markup(xml)
  let s = '', take = false, reading = 0
  while (x.next()) {
    if (x.kind === 'text') { if (take && !reading) s += x.text }
    else if (x.tag === 't') take = x.kind === 'open' && !x.alone
    // Pronunciation help in East Asian files is not part of the text.
    else if (x.tag === 'rPh') reading += x.kind === 'close' ? -1 : x.alone ? 0 : 1
    else if (x.tag === 'si') { if (x.kind === 'close' || x.alone) { out.push(clean(s)); s = '' } }
  }
  return out
}

/** What a number format says about its number: '%', 'date', 'month' for one without a day, or
 *  a unit such as "kg". */
export function lookOf(id: number, code?: string): string {
  if (code === undefined) return id === 9 || id === 10 ? '%' : id === 17 ? 'month' : (id >= 14 && id <= 22) || (id >= 45 && id <= 47) ? 'date' : ''
  const first = code.split(';')[0]
  const bare = first.replace(/"[^"]*"|\\.|\[[^\]]*\]|_.|\*./g, '')
  if (bare.includes('%')) return '%'
  const parts = bare.replace(/general|standard|genel/gi, '')
  if (/[ymdhs]/i.test(parts)) return /y/i.test(parts) && !/[dhs]/i.test(parts) ? 'month' : 'date'
  const tail = first.slice(Math.max(first.lastIndexOf('0'), first.lastIndexOf('#'), first.lastIndexOf('?')) + 1)
  const words = [...tail.matchAll(/"([^"]*)"|\\(.)/g)].map(m => m[1] ?? m[2]).join('').trim()
  return /^[\p{L}³²./]{1,12}$/u.test(words) ? words : ''
}

function readLooks(xml: string): string[] {
  const codes = new Map<number, string>(), out: string[] = [], x = new Markup(xml)
  let inside = false
  while (x.next()) {
    if (x.tag === 'cellXfs') inside = x.kind === 'open' && !x.alone
    else if (x.kind !== 'open') continue
    else if (x.tag === 'numFmt') codes.set(Number(x.attr('numFmtId')), x.attr('formatCode') ?? '')
    else if (x.tag === 'xf' && inside) { const id = Number(x.attr('numFmtId') ?? 0); out.push(lookOf(id, codes.get(id))) }
  }
  return out
}

/** "AB12" → column 27. */
const columnOf = (ref: string) => {
  let n = 0
  for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i) & 0xdf; if (c < 65 || c > 90) break; n = n * 26 + c - 64 }
  return n - 1
}

function valueOf(type: string | undefined, raw: string, inline: string, look: string, strings: string[], days: number): Value {
  if (type === 'inlineStr') return clean(inline) || null
  if (raw === '') return null
  if (type === 's') return strings[Number(raw)] || null
  if (type === 'b') return raw.trim() === '1' || raw.trim() === 'true'
  if (type === 'str' || type === 'e' || type === 'd') return clean(raw) || null
  const n = Number(raw)
  if (!Number.isFinite(n)) return clean(raw) || null
  if (!look) return n
  if (look === '%') return `${Number((n * 100).toPrecision(12))}%`
  if (look === 'date' || look === 'month') { const d = new Date(Math.round((n - days) * 86400000)); return Number.isNaN(d.getTime()) ? n : n < 1 ? d.toISOString().slice(11, 16) : d.toISOString().slice(0, look === 'month' ? 7 : 10) }
  return `${n} ${look}`
}

function readSheet(xml: string, name: string, strings: string[], looks: string[], days: number): Grid {
  const g = emptyGrid(name), x = new Markup(xml), index = new Map<number, number>()
  let line = 0, unseen = false, cells: Value[] = [], col = -1
  let type: string | undefined, look = '', raw = '', inline = '', formula = false, into: '' | 'v' | 't' = '', reading = 0
  const store = () => {
    if (formula && raw === '') g.stale++
    const v = valueOf(type, raw, inline, look, strings, days)
    if (v === null) return
    if (col >= LIMITS.columns) { g.cutColumns = true; return }
    while (cells.length < col) cells.push(null)
    cells[col] = v
  }
  const finish = () => {
    if (!cells.length) return true
    if (g.rows.length === LIMITS.rows) { g.cutRows = true; return false }
    index.set(line, g.rows.length)
    if (unseen) g.hidden.push(g.rows.length)
    g.rows.push(cells)
    g.lines.push(line)
    cells = []
    return true
  }
  while (x.next()) {
    if (x.kind === 'text') {
      if (into === 'v') raw += x.text
      else if (into === 't' && !reading) inline += x.text
      continue
    }
    const open = x.kind === 'open'
    switch (x.tag) {
      case 'c':
        if (open) {
          const ref = x.attr('r')
          col = ref ? columnOf(ref) : col + 1
          type = x.attr('t')
          look = looks[Number(x.attr('s') ?? 0)] ?? ''
          raw = inline = ''
          formula = false
        } else store()
        break
      case 'v': into = open && !x.alone ? 'v' : ''; break
      case 't': into = open && !x.alone ? 't' : ''; break
      case 'f': if (open) formula = true; break
      case 'rPh': reading += open ? (x.alone ? 0 : 1) : -1; break
      case 'row':
        if (open) {
          line = Number(x.attr('r')) || line + 1
          unseen = /^(1|true)$/.test(x.attr('hidden') ?? '')
          col = -1
          cells = []
        } else if (!finish()) x.skip('sheetData>')
        break
      case 'col':
        if (open && /^(1|true)$/.test(x.attr('hidden') ?? '')) for (let c = Number(x.attr('min')) - 1; c >= 0 && c < Math.min(Number(x.attr('max')), LIMITS.columns); c++) g.hiddenColumns.push(c)
        break
      case 'mergeCell':
        if (open && g.merged.length < LIMITS.rows) {
          const m = /^\$?([a-z]+)\$?(\d+):\$?([a-z]+)\$?(\d+)$/i.exec(x.attr('ref') ?? '')
          const top = m && index.get(Number(m[2]))
          if (!m || top === null || top === undefined) break
          let bottom = top
          while (bottom + 1 < g.lines.length && g.lines[bottom + 1] <= Number(m[4])) bottom++
          g.merged.push([top, columnOf(m[1]), bottom, Math.min(columnOf(m[3]), LIMITS.columns - 1)])
        }
        break
    }
  }
  // A file that was cut off ends in the middle.
  if (x.tag !== 'worksheet' || x.kind === 'open') throw new Trouble('broken')
  return g
}

/** Tables in HTML and in Excel's XML of 2003. */
export function readMarkup(text: string): Grid[] {
  interface Open { g: Grid; row: Value[] | null; line: number; unseen: boolean; col: number; busy: number[]; /** Columns described so far. */ told: number }
  const x = new Markup(text), grids: Grid[] = [], open: Open[] = []
  let cell: string | null = null, exact: string | true | undefined, name = '', wide = 1, high = 1
  const store = (t: Open) => {
    if (cell === null || !t.row) return
    // What a cell shows as a date or a percentage is read that way.
    const s = tidy(cell), n = /%|\d[./-]\d+[./-]\d/.test(s) ? NaN : Number(exact === true ? s : exact)
    cell = null
    if (t.col >= LIMITS.columns) { t.g.cutColumns = true; return }
    while (t.row.length < t.col) t.row.push(null)
    t.row[t.col] = s === '' ? null : exact !== undefined && Number.isFinite(n) ? n : s
    const at = t.g.rows.length, right = Math.min(t.col + wide, LIMITS.columns) - 1
    if (wide > 1 || high > 1) t.g.merged.push([at, t.col, at + high - 1, right])
    // Cells below a tall one move to the right.
    for (let c = t.col; c <= right; c++) t.busy[c] = Math.max(t.busy[c] ?? 0, high)
    t.col = right + 1
  }
  const finish = (t: Open) => {
    if (!t.row) return
    store(t)
    if (t.unseen) t.g.hidden.push(t.g.rows.length)
    t.g.rows.push(t.row)
    t.g.lines.push(t.line)
    t.row = null
    t.busy = t.busy.map(n => Math.max(0, n - 1))
  }
  while (x.next()) {
    if (x.kind === 'text') { if (cell !== null) cell += x.text; continue }
    const tag = x.tag.toLowerCase(), start = x.kind === 'open', t = open[open.length - 1]
    if (tag === 'worksheet') { if (start) name = tidy(x.attr('Name') ?? '') }
    else if (tag === 'table') {
      if (start) { if (t) store(t); if (open.length > 20) throw new Trouble('unknown'); open.push({ g: emptyGrid(name), row: null, line: 0, unseen: false, col: 0, busy: [], told: 0 }) }
      else if (t) { finish(t); grids.push(open.pop()!.g) }
    } else if (!t) continue
    else if (tag === 'tr' || tag === 'row') {
      finish(t)
      if (!start) continue
      if (t.g.rows.length >= LIMITS.rows) { t.g.cutRows = true; continue }
      t.row = []
      t.line = Number(x.attr('Index')) || t.line + 1
      t.col = 0
      t.unseen = /display\s*:\s*none/i.test(x.attr('style') ?? '') || x.attr('Hidden') === '1'
    } else if (tag === 'col' || tag === 'column') {
      if (!start) continue
      const from = (Number(x.attr('Index')) || t.told + 1) - 1
      t.told = Math.min(LIMITS.columns, from + (tag === 'col' ? Number(x.attr('span')) || 1 : (Number(x.attr('Span')) || 0) + 1))
      if (/display\s*:\s*none/i.test(x.attr('style') ?? '') || x.attr('width') === '0' || x.attr('Hidden') === '1') for (let c = from; c < t.told; c++) t.g.hiddenColumns.push(c)
    } else if (tag === 'td' || tag === 'th' || tag === 'cell') {
      store(t)
      if (!start || !t.row) continue
      t.col = (Number(x.attr('Index')) || t.col + 1) - 1
      while ((t.busy[t.col] ?? 0) > 0) t.col++
      const span = (html: string, xml: string) => Math.max(1, Math.min(LIMITS.rows, Number(x.attr(html)) || (Number(x.attr(xml)) || 0) + 1))
      wide = span('colspan', 'MergeAcross')
      high = span('rowspan', 'MergeDown')
      // The number behind the text, as Excel and LibreOffice write it.
      exact = x.attr('num') === '' || (x.attr('num') ?? x.attr('sdval'))
      cell = ''
    } else if (tag === 'data') { if (start && x.attr('Type') === 'Number') exact = true }
    else if (cell !== null && /^(br|p|div)$/.test(tag)) cell += ' '
  }
  for (const t of open) { finish(t); grids.push(t.g) }
  return grids.map(pack).filter(g => g.rows.length)
}

// ------------------------------------------------------------------ writing

const LOOKS = ['text', 'int', 'one', 'two', 'three', 'pct'] as const
export type Look = (typeof LOOKS)[number]
/** `bad` prints the cell in red. */
export type OutCell = string | number | null | { v: string | number; bad: true }

export interface OutSheet {
  name: string
  /** Stands above the printed page in place of the name. */
  head?: string
  columns: { title: string; look?: Look; /** Adds the column up in the last row. */ sum?: boolean }[]
  rows: OutCell[][]
  /** First cell of the last row, when a column is added up. */
  total?: string
  /** Lines of text below the table. */
  notes?: string[]
}

const escape = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const letters = (i: number): string => (i > 25 ? letters(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

/** Excel allows 31 characters, none of : \ / ? * [ ], and no name twice. */
export function sheetNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((n, i) => {
    const base = tidy(n.replace(/[:\\/?*[\]\u0000-\u001f]/g, ' ')).replace(/^'+|'+$/g, '').trim() || String(i + 1)
    let name = base.slice(0, 31).trim()
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 31 - ` (${k})`.length).trim()} (${k})`
    used.add(name.toLowerCase())
    return name
  })
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACK = 'http://schemas.openxmlformats.org/package/2006'

/** Style numbers: 0 plain, 1 heading, 2 note, then three per look: normal, total, bad. */
const style = (l: Look, kind: 0 | 1 | 2) => 3 + LOOKS.indexOf(l) * 3 + kind

function styles(): string {
  const formats: Record<Look, number> = { text: 0, int: 3, one: 164, two: 4, three: 165, pct: 166 }
  const line = (side: string, look = '', color = '') => (look ? `<${side} style="${look}"><color rgb="${color}"/></${side}>` : `<${side}/>`)
  const box = (top: string) => `<border>${line('left', 'thin', 'FFC6D0F3')}${line('right', 'thin', 'FFC6D0F3')}${top}${line('bottom', 'thin', 'FFC6D0F3')}<diagonal/></border>`
  const font = (more: string, color: string) => `<font>${more}<sz val="11"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`
  const xf = (format: number, f: number, fill: number, border: number, align: string) =>
    `<xf numFmtId="${format}" fontId="${f}" fillId="${fill}" borderId="${border}" xfId="0"${format ? ' applyNumberFormat="1"' : ''}${f ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''} applyAlignment="1">${align}</xf>`
  const cells = LOOKS.flatMap(l => {
    const align = l === 'text' ? '<alignment horizontal="left" vertical="top" wrapText="1" indent="1"/>' : '<alignment horizontal="right" vertical="top" indent="1"/>'
    return [xf(formats[l], 0, 0, 1, align), xf(formats[l], 2, 0, 2, align), xf(formats[l], 3, 0, 1, align)]
  })
  return `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="#,##0.000"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>`
    + `<fonts count="5">${font('', 'FF101C4D')}${font('<b/>', 'FFFFFFFF')}${font('<b/>', 'FF101C4D')}${font('<b/>', 'FFC2201A')}${font('', 'FF4A5688')}</fonts>`
    + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3FC8"/><bgColor indexed="64"/></patternFill></fill></fills>`
    + `<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>${box(line('top', 'thin', 'FFC6D0F3'))}${box(line('top', 'medium', 'FF1F3FC8'))}</borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${cells.length + 3}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(0, 1, 2, 1, '<alignment horizontal="left" vertical="center" wrapText="1" indent="1"/>')}${xf(0, 4, 0, 0, '<alignment horizontal="left" vertical="top" wrapText="1" indent="1"/>')}${cells.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
}

const DIGITS: Record<Look, number> = { text: 0, int: 0, one: 1, two: 2, three: 3, pct: 1 }

/** A workbook with one table per sheet: heading that stays in view and repeats on paper,
 *  real numbers, sums as formulas, landscape A4 one page wide. `firm` heads the printed pages
 *  and is the file's author, where there is one. */
export function writeXlsx(sheets: OutSheet[], title = '', now = new Date(), firm = ''): Uint8Array<ArrayBuffer> {
  const names = sheetNames(sheets.map(s => s.name))
  const texts: string[] = [], known = new Map<string, number>()
  let uses = 0
  const text = (s: string) => {
    let i = known.get(s)
    if (i === undefined) { known.set(s, (i = texts.length)); texts.push(s) }
    uses++
    return i
  }
  const cell = (ref: string, v: string | number | null, s: number, formula = '') =>
    v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v)) ? `<c r="${ref}" s="${s}"/>`
      : typeof v === 'number' ? `<c r="${ref}" s="${s}">${formula && `<f>${formula}</f>`}<v>${Number(v.toFixed(6))}</v></c>`
        : `<c r="${ref}" s="${s}" t="s"><v>${text(v)}</v></c>`

  const pages = sheets.map((sheet, at) => {
    const { columns, rows, notes = [] } = sheet
    const looks = columns.map(c => c.look ?? 'text'), last = letters(columns.length - 1)
    const plainOf = (c: OutCell) => (c !== null && typeof c === 'object' ? c.v : c)
    const sums = columns.map((c, k) => (c.sum ? rows.reduce((a, r) => { const v = plainOf(r[k] ?? null); return a + (typeof v === 'number' ? v : 0) }, 0) : null))
    const adds = rows.length > 0 && columns.some(c => c.sum)
    const widths = columns.map((c, k) => {
      const words = Math.max(...c.title.split(' ').map(w => w.length), Math.ceil(c.title.length / 2)) + 4
      const long = (v: OutCell | undefined) => { const p = plainOf(v ?? null); return p === null ? 0 : typeof p === 'number' ? Math.round(p).toString().length * 1.34 + DIGITS[looks[k]] + 2 : p.length }
      return Math.min(50, Math.max(9, words + 1, long(sums[k]) + 2, ...rows.slice(0, 3000).map(r => long(r[k]) + 3)))
    })
    let r = 1
    const out = [`<row r="1" ht="33" customHeight="1">${columns.map((c, k) => cell(letters(k) + 1, c.title, 1)).join('')}</row>`]
    for (const row of rows) {
      r++
      out.push(`<row r="${r}">${columns.map((_, k) => { const v = row[k] ?? null; return cell(letters(k) + r, plainOf(v), style(looks[k], v !== null && typeof v === 'object' ? 2 : 0)) }).join('')}</row>`)
    }
    const end = r
    if (adds) {
      r++
      out.push(`<row r="${r}">${columns.map((c, k) => cell(letters(k) + r, c.sum ? sums[k] : k === 0 ? (sheet.total ?? null) : null, style(k === 0 && !c.sum ? 'text' : looks[k], 1), c.sum ? `SUM(${letters(k)}2:${letters(k)}${end})` : '')).join('')}</row>`)
    }
    const merged: string[] = [], room = widths.reduce((a, b) => a + b, 0)
    if (notes.length) r++
    for (const n of notes) {
      r++
      merged.push(`A${r}:${last}${r}`)
      out.push(`<row r="${r}" ht="${Math.ceil(n.length / room) * 15 + 2}" customHeight="1">${cell('A' + r, n, 2)}</row>`)
    }
    // The firm and the shipment get a line each, so that neither cuts the other off. Excel takes
    // no more than 255 characters for the head of a page.
    const right = (sheet.head ?? names[at]).slice(0, 120)
    const left = firm ? `${firm.slice(0, 60)}\n${title.slice(0, Math.min(100, 180 - right.length))}` : title.slice(0, 100)
    // The order of the elements is part of the format.
    return `${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${r}"/>`
      + `<sheetViews><sheetView${at ? '' : ' tabSelected="1"'} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>`
      + `<sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w.toFixed(1)}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${out.join('')}</sheetData>${end > 1 ? `<autoFilter ref="A1:${last}${end}"/>` : ''}`
      + (merged.length ? `<mergeCells count="${merged.length}">${merged.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '')
      + '<pageMargins left="0.4" right="0.4" top="0.75" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>'
      + `<headerFooter><oddHeader>${escape(`&L${left.replace(/&/g, '&&')}&R${right.replace(/&/g, '&&')}`)}</oddHeader><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter></worksheet>`
  })

  const quoted = (n: string) => `'${n.replace(/'/g, "''")}'`
  const type = (part: string, kind: string) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-${kind}+xml"/>`
  const link = (id: number, base: string, kind: string, target: string) => `<Relationship Id="rId${id}" Type="${base}/${kind}" Target="${target}"/>`
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + type('/xl/workbook.xml', 'officedocument.spreadsheetml.sheet.main') + pages.map((_, i) => type(`/xl/worksheets/sheet${i + 1}.xml`, 'officedocument.spreadsheetml.worksheet')).join('')
      + type('/xl/styles.xml', 'officedocument.spreadsheetml.styles') + type('/xl/sharedStrings.xml', 'officedocument.spreadsheetml.sharedStrings')
      + type('/docProps/core.xml', 'package.core-properties') + type('/docProps/app.xml', 'officedocument.extended-properties') + '</Types>',
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACK}/relationships">${link(1, RELS, 'officeDocument', 'xl/workbook.xml')}${link(2, `${PACK}/relationships/metadata`, 'core-properties', 'docProps/core.xml')}${link(3, RELS, 'extended-properties', 'docProps/app.xml')}</Relationships>`,
    'docProps/app.xml': `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${escape(NAME)}</Application></Properties>`,
    'docProps/core.xml': `${HEAD}<cp:coreProperties xmlns:cp="${PACK}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escape(title)}</dc:title><dc:creator>${escape(firm || NAME)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now.toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${escape(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`
      + `<definedNames>${names.map((n, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escape(quoted(n))}!$1:$1</definedName>`).join('')}</definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACK}/relationships">${pages.map((_, i) => link(i + 1, RELS, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${link(pages.length + 1, RELS, 'styles', 'styles.xml')}${link(pages.length + 2, RELS, 'sharedStrings', 'sharedStrings.xml')}</Relationships>`,
    'xl/styles.xml': styles(),
    'xl/sharedStrings.xml': `${HEAD}<sst xmlns="${MAIN}" count="${uses}" uniqueCount="${texts.length}">${texts.map(t => `<si><t${/^\s|\s$/.test(t) ? ' xml:space="preserve"' : ''}>${escape(t).replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_')}</t></si>`).join('')}</sst>`,
  }
  pages.forEach((p, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = p })
  const zip: Zippable = {}
  for (const [path, s] of Object.entries(files)) zip[path] = strToU8(s)
  return zipSync(zip, { level: 6, mtime: now }) as Uint8Array<ArrayBuffer>
}

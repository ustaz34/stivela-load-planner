// Understands a table of goods the way a person reads a packing list: finds the heading,
// works out what every column means and which units are in use, and turns rows into goods.
// Whatever does not add up is reported with the row it belongs to. This file has no words
// for the reader; the import dialog says everything in three languages.
import type { Kind, Turn, Vec3 } from '../model'
import { LIMITS } from './csv'

export type Value = string | number | boolean | null

export interface Grid {
  name: string
  /** Rows that hold anything. */
  rows: Value[][]
  /** Their numbers in the spreadsheet. */
  lines: number[]
  /** Merged cells: first row, first column, last row, last column. Rows count in `rows`. */
  merged: [number, number, number, number][]
  /** Rows that are hidden in the spreadsheet, as positions in `rows`. */
  hidden: number[]
  hiddenColumns: number[]
  /** Rows or columns beyond the limits are missing. */
  cutRows: boolean
  cutColumns: boolean
  /** Formulas whose result is not in the file. */
  stale: number
  /** What the columns mean, when that is known without a heading (prose.ts). */
  known?: Column[]
  /** Made from a form whose questions stood below each other (lists.ts). */
  form?: boolean
  /** Made from rows with several packages each, and what these are called: "INDOOR UNIT, OUTDOOR UNIT" (lists.ts). */
  twice?: string
  /** Rows that order goods without saying their size (prose.ts). */
  unsized?: number[]
  /** Rows of goods that another line of the text takes back (prose.ts). */
  gone?: number[]
  /** Column of names that may be those of stops; the reader is asked (prose.ts). */
  asked?: number
  /** How many figures of the text this way to read it leaves out, and what it had to guess (judge.ts). */
  left?: number
  doubt?: number
  /** Figures of the text around a form (forms.ts). */
  extra?: number
  /** How many rows of a table the lines around it take back or correct (judge.ts). */
  heard?: number
  /** Sizes, weights and packages of the text that no goods got (prose.ts). */
  over?: string[]
  /** What the table reader noted about rows that now stand among sentences, and about their table (blocks.ts). */
  marks?: (Note[] | undefined)[]
  notes?: Note[]
}

export const ROLES = [
  'skip', 'name', 'more', 'size', 'length', 'width', 'height', 'across', 'qty', 'pieces', 'inner', 'parts', 'range', 'until', 'gross', 'grossAll', 'net', 'netAll', 'single',
  'volume', 'stop', 'kind', 'upright', 'tilt', 'stack', 'topLoad', 'floor', 'care',
] as const
export type Role = (typeof ROLES)[number]

export const SIZE_UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4 } as const
export const WEIGHT_UNITS = { kg: 1, g: 0.001, t: 1000, lb: 0.45359237 } as const
export type SizeUnit = keyof typeof SIZE_UNITS
export type WeightUnit = keyof typeof WEIGHT_UNITS
export const hasSize = (r: Role) => r === 'size' || r === 'length' || r === 'width' || r === 'height' || r === 'across'
export const hasWeight = (r: Role) => r === 'gross' || r === 'grossAll' || r === 'net' || r === 'netAll' || r === 'single' || r === 'topLoad'

export interface Column {
  role: Role
  /** For sizes and weights. */
  unit?: SizeUnit | WeightUnit
  /** The unit was worked out from the numbers. */
  guessed?: boolean
  /** The heading asks the opposite, such as "not stackable". */
  not?: boolean
  /** A mail tells one piece and all of them apart row by row (prose.ts). */
  each?: boolean
  /** The heading does not say it: the meaning was worked out from the numbers. */
  numbers?: boolean
  /** Two numbers in a cell are a diameter and a height. */
  round?: boolean
  /** Carton numbers like "3/12" mean the third of twelve, not three to twelve. */
  of?: boolean
  /** The diameter of a drum of cable: it stands on its rims, and its width is no height. */
  rim?: boolean
}

/** Business systems write every number with three decimals: with ',000' twelve pieces are "12,000". */
export type Decimal = ',' | '.' | ',000' | '.000'

export interface Setup {
  /** Rows of the heading; empty when the table has none. */
  heading: number[]
  columns: Column[]
  /** Sign before the decimals of numbers stored as text. */
  decimal: Decimal
  /** Some of these numbers could be read either way, like "1.250". */
  either: boolean
  /** Which of length, width and height come first, second and third in a size cell. */
  order: [number, number, number]
  /** The heading speaks of inside sizes. */
  inside: boolean
  /** Column that says what the quantity counts; -1 when there is none. */
  measure: number
}

export type NoteCode =
  // The row cannot be planned without help.
  | 'noSize' | 'noLength' | 'noWidth' | 'noHeight' | 'badSize' | 'noQty' | 'badNumber'
  // The row is fine but somebody should look at it.
  | 'noWeight' | 'rowWeight' | 'asMm' | 'asCm' | 'netOver' | 'light' | 'heavy' | 'piece' | 'volume' | 'sums' | 'fraction' | 'sizeAbove' | 'cartons' | 'noStop' | 'dated' | 'sumOff' | 'unsized'
  // About the whole table.
  | 'columnGuess' | 'noQtyColumn' | 'noWeightColumn' | 'netOnly' | 'unitGuess' | 'totalGuess' | 'eachGuess' | 'singleGuess' | 'besideSize' | 'baseNamed' | 'form' | 'inside' | 'sizeOutside' | 'legend' | 'twice' | 'loose' | 'hidden' | 'hiddenColumns' | 'cutRows' | 'cutColumns' | 'stale' | 'stops' | 'fits' | 'differs' | 'shared' | 'over'

export interface Note { code: NoteCode; role?: Role; a?: string | number; b?: string | number }

/** Goods as the table tells them; null where it says nothing. */
export interface Good {
  name: string
  size: Vec3
  weight: number
  qty: number
  kind: Kind
  turn: Turn | null
  topLoad: number | null
  floorOnly: boolean
  stop: string
  /** The same for rows that describe the same goods. */
  key: string
}

export interface Row {
  state: 'good' | 'look' | 'bad' | 'none'
  /** Why a row holds no goods. */
  why?: 'total' | 'heading' | 'text' | 'part' | 'hidden' | 'zero' | 'noSize' | 'gone'
  notes: Note[]
  good: Good | null
}

export interface Harvest {
  /** One entry per row of the grid, from `from` on. */
  rows: Row[]
  from: number
  notes: Note[]
}

const BAD: ReadonlySet<NoteCode> = new Set<NoteCode>(['noSize', 'noLength', 'noWidth', 'noHeight', 'badSize', 'noQty'])

// ------------------------------------------------------------------ single cells

/** Lower case without accents: "BRÜT AĞIRLIK" and "Brut agirlik" read the same. */
export const fold = (s: string) => !/[^\0-\x7f]/.test(s) ? s.toLowerCase() : s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/æ/g, 'ae')

/** A number written with the given decimal sign. A sign that cannot separate thousands
 *  where it stands is taken as the decimal sign anyway. */
export function readNumber(text: string, decimal: Decimal, whole = false): number {
  let s = text.replace(/[\s'’]/g, '')
  if (!/^[-+]?[\d.,]*\d[\d.,]*$/.test(s)) return NaN
  const comma = s.split(',').length - 1, dot = s.split('.').length - 1
  if (comma && dot) {
    const last = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.'
    if ((last === ',' ? comma : dot) > 1) return NaN
    s = last === ',' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (comma || dot) {
    const sign = comma ? ',' : '.', groups = /^[-+]?[1-9]\d{0,2}([.,]\d{3})+$/.test(s)
    if (comma + dot > 1) { if (!groups) return NaN; s = s.replace(/[.,]/g, '') }
    else if (groups && (sign !== decimal[0] || (whole && decimal.length === 1))) s = s.replace(/[.,]/, '')
    else s = s.replace(',', '.')
  }
  return Number(s)
}

const UNITS: Record<string, SizeUnit | WeightUnit> = {
  mm: 'mm', milimetre: 'mm', cm: 'cm', santim: 'cm', santimetre: 'cm', m: 'm', mt: 'm', metre: 'm', meter: 'm', in: 'in', inch: 'in', inches: 'in', inc: 'in', '"': 'in', '”': 'in', '″': 'in',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilogram: 'kg', g: 'g', gr: 'g', gram: 'g', gramm: 'g', t: 't', to: 't', ton: 't', tonne: 't', tonnen: 't', tons: 't', lb: 'lb', lbs: 'lb', pounds: 'lb', '#': 'lb',
}
/** Words that may stand behind a number without changing it. */
const COUNTED = /^((euro?|epal|ahsap|tahta|plastik|metal|celik|demir|sanayi|endustriyel|yarim|cp ?\d|wooden|plastic|steel|industrial|half|holz|kunststoff|stahl)[ -]*((tipi?|boy|norm|standart|size|type) )?){0,2}(adet|ad|tane|parca|koli|kutu|kap|paket|pal|palet(i|ler|leri)?|krtn?s?|istif|demet|deste|kova|teneke|bunde?l?n?|bundles?|bdls?|gitterbox(en)?|gibos?|ibcs?|eimer|kanister|stapel|stacks?|totes?|pails?|skids?|pkt|pkte|gestelle?n?|racks?|trolleys?|(cc[ -]?|roll)wagen|cuval|varil|sandik|kasa|rulo|makara|top|bidon|fici|balya|bobin|torba|teneke|pcs?|pces?|pieces?|ctns?|cartoo?ns?|box(es)?|cases?|crates?|pkgs?|packages?|pallets?|plts?|drums?|rolls?|bags?|bales?|units?|ea|stk|stck|st|stuck|kartons?|kolli|colli|packstucke?|paletten?|fass|fasser|kisten?|rollen|ballen|sacke?|cbm|m3)$/
const BLANK = /^([-–—_.*/]+|n\/?a|yok|none|keine?|nil|\?+)$/

export const isBlank = (v: Value | undefined): v is null | undefined => v === null || v === undefined || (typeof v === 'string' && BLANK.test(fold(v)))

export interface Amount { n: number; unit?: SizeUnit | WeightUnit; percent?: boolean }

/** "12,5 kg", "ca. 14", "260 adet", "%18" → a number and its unit; null when it is none. */
export function numberIn(v: Value | undefined, decimal: Decimal, whole = false): Amount | null {
  if (typeof v === 'number') return { n: v }
  if (typeof v !== 'string') return null
  const m = /^(%?)(?:[~≈±<>=]|x(?=\s?\d)|ca\b\.?|yaklasik|yakl\b\.?|approx\b\.?)*\s*([-+]?[\d.,][\d.,'’\s]*)(.*)$/.exec(fold(v).trim())
  if (!m) return null
  const n = readNumber(m[2], decimal, whole)
  if (Number.isNaN(n)) return null
  const rest = m[3].trim().replace(/^[.,-]+|\.$/g, '')
  if (m[1] || rest === '%') return { n: n / 100, percent: true }
  // "4x", "x2 pallets"
  if (!rest || (rest === 'x' && Number.isInteger(n))) return { n }
  const [word, per] = rest.split(/\s*\/\s*|\s+(?:per|je|pro)\s+/)
  const unit = UNITS[word.replace(/\.$/, '')]
  if (unit && (!per || COUNTED.test(per))) return { n, unit }
  return COUNTED.test(word) ? { n } : null
}

/** A weight, and whether the cell says itself that it is that of one piece or of all of them. */
interface Kilo extends Amount { of?: 'one' | 'all' }
const ALL_OF = /^(toplam\w*|topl?|total\w*|ttl|tot|zus|zusammen|gesamt\w*|insgesamt|ges|summe|hepsi|tumu|tamami|all|alle)$/
const ONE_OF = /^(tanesi\w*|tane|adet\w*|adedi|ad|beher\w*|her|biri|birim\w*|each|ea|per|je|pro|a|apiece|stuck|stk|st|pcs?|piece|unit|bas[iy]|basina|einheit)$/
/** Words that change nothing about it. */
const PLAIN = /^(brut\w*|gross|gr|gw|net\w*|nw|ca|circa|yaklasik|yakl|approx|about|agirlik\w*|agirligi|weight|wt|gewicht\w*|kgs?|kilo\w*|lbs?|tons?|tonne\w*|to|t|dolu|full|beladen)$/
/** "je 860 kg", "tanesi 0,8 kg", "118 kg brutto", "toplam 2.550 kg", "1,650 lb ea", "je 850 kg / zus. 2.940 kg";
 *  "800 / 825", "1.012 kg / 1.000 kg": net and gross in one cell, and the higher one is gross. */
const kiloIn = (v: Value | undefined, decimal: Decimal): Kilo | null => {
  const own = numberIn(v, decimal)
  if (own || typeof v !== 'string' || v.length > 60 || !/\d/.test(v)) return own && typeof v === 'string' && /\/|\b(?:per|je|pro)\b/i.test(v) ? { ...own, of: 'one' } : own
  const parts: Kilo[] = []
  for (const text of fold(v).split(/\s*[/|;+]\s*(?=\D{0,20}\d)|,\s+(?=\D{0,20}\d)/)) {
    const m = /^(\D*)(\d[\d.,'’]*(?: \d{3})*)(\D*)$/.exec(text), n = m ? readNumber(m[2].replace(/[.,]$/, ''), decimal) : NaN
    if (!m || !(n > 0)) return null
    const before = m[1].match(/[a-z]+/g) ?? [], behind = m[3].match(/[a-z]+|#/g) ?? [], words = [...before, ...behind]
    if (!words.every(w => ALL_OF.test(w) || ONE_OF.test(w) || PLAIN.test(w) || PACK.test(w) || w === '#')) return null
    const unit = [...behind, ...before].map(w => UNITS[w]).find(u => u && u in WEIGHT_UNITS), all = words.some(w => ALL_OF.test(w)), one = words.some(w => ONE_OF.test(w) || PACK.test(w))
    parts.push({ n, ...(unit ? { unit } : {}), ...(all !== one ? { of: all ? 'all' : 'one' } : {}) })
  }
  const shared = parts.find(p => p.unit)?.unit
  for (const p of parts) if (shared) p.unit ??= shared
  const one = parts.find(p => p.of === 'one') ?? (parts.length > 1 && parts.some(p => p.of === 'all') ? parts.find(p => !p.of) : undefined)
  if (one || parts.length < 2) return one ? { ...one, of: 'one' } : (parts[0] ?? null)
  const [a, b] = parts
  return parts.length === 2 && !a.of && !b.of && Math.max(a.n, b.n) <= Math.min(a.n, b.n) * 1.5 ? (a.n > b.n ? a : b) : null
}

const DATE = /(?<!\d)\d{1,2}[./-]\d{1,2}[./-](19|20)\d\d(?!\d)|^(19|20)\d\d[./-]\d{1,2}[./-]\d{1,2}$|^(19|20)\d\d-(0[1-9]|1[0-2])$/

export interface Size {
  n: number[]
  unit?: SizeUnit
  /** Diameter and height. */
  round?: boolean
  /** The cell says itself which number is which; `n` is length, width, height then. */
  named?: boolean
}

const UNIT_APART = /\(\s*(mm|cm|m|mt|inch(?:es)?|inc|in|["”″])\.?\s*\)/i
/** A height written apart: "80x120 h:145", "80x120 (yük. 145 cm)". */
const TALL = /[\s,;(+-]*\b(?:h|hohe|height|yuk[a-z]*)\W{0,3}(\d[\d.,]*)\s*(mm|cm|m)?\b\s*\)?/
/** A weight in the same cell: "60x40x40 / 16 kg", "… Kg:16", "16 kg, 60x40x40". */
const HEAVY = /[\s,;/|(-]*(?:\bkgs?\s*[:=]\s*(\d[\d.,]*)|\b(\d[\d.,]*)\s*(kgs?|lbs?)\b\.?(?!\W*\d))\s*\)?|^\s*(\d[\d.,]*)\s*(kgs?|lbs?)\b[\s,;:/-]*/i

/** "60x40x40", "60*40*40 cm", "600 × 400 × 400 (mm)", "60/40/40", "1,2 m x 80 cm x 1,5 m",
 *  "En 40 Boy 60 Yük. 35", "80x120 h:145", "60x40x40 / 16 kg", "60x40x40 (30 adet)". */
const FOUR = /^\s*\d{1,4}\s*[x×*✕]\s*(\d[\d.,]+\s*(?:[x×*✕]\s*\d[\d.,]+\s*){2}(?:mm|cm|m)?\s*)$/i
export function sizeIn(v: Value | undefined, decimal: Decimal, loose = false): Size | null {
  if (typeof v !== 'string' || v.length > 80 || DATE.test(v.trim())) return null
  // "4 x 135x105x95 cm" are four of them.
  if (FOUR.test(v)) v = v.replace(FOUR, '$1')
  const plain = sidesIn(v.replace(UNIT_APART, ' $1'), decimal, loose)
  if (plain || !/\d\D+\d/.test(v)) return plain
  const light = v.replace(HEAVY, ' ')
  if (light !== v) return sizeIn(light, decimal, loose)
  const s = fold(v), tall = TALL.exec(s), base = tall && sidesIn(s.replace(TALL, ' '), decimal, loose)
  if (tall && base?.n.length === 2) {
    const h = readNumber(tall[1].replace(/[.,]$/, ''), decimal), unit = tall[2] as SizeUnit | undefined
    if (!(h > 0)) return null
    return unit && base.unit && unit !== base.unit ? { n: [...base.n.map(x => x * SIZE_UNITS[base.unit!]), h * SIZE_UNITS[unit]], unit: 'mm' } : { n: [...base.n, h], unit: base.unit ?? unit }
  }
  const more = v.lastIndexOf('(')
  return more > 0 && /\d/.test(v.slice(0, more)) && /^[^()]*\)\s*$/.test(v.slice(more + 1)) ? sizeIn(v.slice(0, more), decimal, loose) : null
}

/** The weight that stands next to a size in the same cell; of net and gross the larger one. */
function weightBeside(v: Value, decimal: Decimal): Amount | null {
  let best: Amount | null = null
  if (typeof v !== 'string' || !sizeIn(v, decimal, true)) return null
  for (let s = v, m = HEAVY.exec(s); m; s = s.replace(HEAVY, ' '), m = HEAVY.exec(s)) {
    const a = numberIn(m[1] ? `${m[1]} kg` : `${m[2] ?? m[4]} ${m[3] ?? m[5]}`, decimal)
    if (a && (!best || a.n > best.n)) best = a
  }
  return best
}

function sidesIn(v: string, decimal: Decimal, loose: boolean): Size | null {
  const round = /[øØ∅⌀]|\b(cap|dia|diameter|durchmesser)\b/i.test(v)
  let s = fold(v.replace(/[øØ∅⌀]/g, ' ')).replace(/[×✕*х]/g, 'x').replace(/\bby\b/g, 'x').replace(/\s*[x/]\s*(?=\D{0,8}\d)/g, '|')
  // The g in "Çay 500 g 12 paket" is a weight; between other sides that are named it is one of them.
  const g = /\b(?:l|w|h|b|t|d|u|e|y|en|boy|yuk\w*|der\w*)\b\W{0,3}\d|\bg\s*[:=]/.test(s) ? 'g|' : ''
  if (!s.includes('|')) s = s.replace(new RegExp(`(\\d\\s*(?:mm|cm|m)?)[\\s,;]+(?=(?:(?:l|w|h|b|t|d|u|${g}e|y|en|boy|yuk\\w*|der\\w*|gen\\w*)\\b\\W{0,3}|[lwhbtduey])\\d)`, 'g'), '$1|')
  // "60-40-40", but not the shelf "R01-03".
  if (!s.includes('|') && !/[a-z]{3}/.test(s) && /^\W*\d/.test(s)) s = s.replace(/(\d\S*?)\s*-\s*(?=\d)/g, '$1|')
  if (!s.includes('|') && loose) s = s.replace(/(\d)\s+(?=\d)/g, '$1|')
  const parts = s.split('|')
  if (parts.length < 2 || parts.length > 3) return null
  const found: { text: string; unit?: SizeUnit }[] = [], axes: (Axis | undefined)[] = []
  for (const p of parts) {
    const m = /^([^\d]*)([\d][\d.,]*)([^\d]*)$/.exec(p)
    if (!m || m[1].length + m[3].length > 24) return null
    const unit = UNITS[/^\s*(mm|cm|m|mt|inch(?:es)?|inc|in|["”″])(?![a-z])/.exec(m[3])?.[1] ?? '']
    found.push({ text: m[2].replace(/[.,]$/, ''), unit: unit && unit in SIZE_UNITS ? (unit as SizeUnit) : undefined })
    axes.push((`${m[1]} ${m[3]}`.match(/[a-z]+/g) ?? []).filter(w => !(UNITS[w] in SIZE_UNITS)).map(axisOf).find(Boolean))
  }
  // "1.200 x 800 x 1.500": thousands, because one of the others has three digits as well.
  const thousands = found.some(f => /^\d{3,}$/.test(f.text)) && found.some(f => /^[1-9]\d?[.,]\d{3}$/.test(f.text))
  let n = found.map(f => readNumber(f.text, decimal, thousands))
  if (n.some(x => !(x > 0))) return null
  const units = found.map(f => f.unit)
  let unit = units[units.length - 1] ?? units.find(Boolean)
  if (units.every(Boolean) && new Set(units).size > 1) { n = n.map((x, i) => x * SIZE_UNITS[units[i]!]); unit = 'mm' }
  const at = placed(axes), named = n.length === 3 && at.every(k => k >= 0)
  return { n: named ? at.map(k => n[k]) : n, unit, round, named }
}

/** Where length, width and height stand among these axes; -1 for one that is missing. */
function placed(axes: (Axis | undefined)[], words: string[] = []): number[] {
  const list = [...axes], depth = list.indexOf('depth'), b = words.indexOf('b')
  // B is the width of LxBxH and the length of ExBxY.
  if (b >= 0 && (words.includes('e') || words.includes('en'))) list[b] = 'length'
  if (depth >= 0) list[depth] = !list.includes('length') ? 'length' : !list.includes('width') ? 'width' : 'height'
  return (['length', 'width', 'height'] as const).map(a => list.indexOf(a))
}

const YES = /^(evet|e|yes|y|ja|j|x|v|✓|✔|☑|\+|true|dogru|var|1|ok|zorunlu|must)$/
const NO = /^(hayir|h|no|n|nein|-|false|yanlis|yok|0|keine?)$/
export const yes = (v: Value | undefined): boolean | null => {
  if (typeof v === 'boolean') return v
  if (v === null || v === undefined) return null
  const s = fold(String(v)).trim()
  return YES.test(s) ? true : NO.test(s) ? false : null
}

const turnIn = (v: Value | undefined): Turn | null => {
  if (typeof v !== 'string') return null
  const s = fold(v)
  return /her yon|any way|beliebig|her tarafa/.test(s) ? 'any' : /hic donmez|not at all|gar nicht|fixed|sabit/.test(s) ? 'fixed' : /\bdik\b|upright|aufrecht|stehend|this (side|way) up|nicht kipp/.test(s) ? 'upright' : null
}

const KINDS: [Kind, RegExp][] = [
  ['pallet', /palet|pallet|\bplts?\b|\bpal\b|\bepal\b|\beup\b|\beuro?\b|\bcp ?[1-9]\b/],
  ['drum', /varil|\bfici\b|bidon|drum|barrel|\bfass|\bfasser/],
  ['crate', /sandik|\bkasa\b|crate|kisten?\b|\bklt\b|gitterbox|verschlag|wooden (box|case)/],
  ['carton', /koli|karton|carton|\bctns?\b|kutu|\bbox(es)?\b|paket|packages?\b|\bpkgs?\b|\bcases?\b/],
]
export const kindIn = (s: string): Kind | null => KINDS.find(k => k[1].test(s))?.[0] ?? null
/** "Portakal paleti (EUR, 40 koli)" is a pallet, "Palet örtüsü" is not. */
const kindOfName = (s: string): Kind | null => {
  const head = fold(s).split(/[(,;]/)[0].trim()
  return /(palet(i|ler|leri)?|pallets?|paletten?)$|^(palet|pallet|palette)( no\.?)? \w{1,3}$/.test(head) ? 'pallet' : /(varil(i|ler)?|drums?|barrels?|fass|fasser)$/.test(head) ? 'drum' : /(sandik|sandigi|crates?|kisten?)$/.test(head) ? 'crate' : null
}

/** The sort of package for telling whether two rows can be of one size: an IBC is no drum and no carton. */
const sortedAs = (kind: Kind | null, name: string) => (/\bibcs?\b/.test(fold(name)) ? 'ibc' : /\bbig ?bags?\b/.test(fold(name)) ? 'bag' : kind)

const MONTHS = ['ocak?|jan(uary?)?', 'sub(at)?|feb(ruary?)?', 'mar(t|s|ch|z)?|mrz', 'nis(an)?|apr(il)?', 'may(is)?|mai', 'haz(iran)?|jun[ei]?', 'tem(muz)?|jul[yi]?', 'agu(stos)?|aug(ust)?', 'eyl(ul)?|sept?(ember)?', 'ekim?|o[ck]t(ober)?', 'kas(im)?|nov(ember)?', 'ara(lik)?|de[cz](ember)?'].map(m => new RegExp(`^(${m})$`))

/** Excel turns the carton numbers "1-5" into the first of May and "12-20" into December 2020.
 *  Both numbers are still in the date. */
export function datedIn(v: Value | undefined): [number, number] | null {
  if (typeof v !== 'string' || v.length > 14) return null
  const s = fold(v).trim(), iso = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(s), word = /^(?:(\d{1,2})[\s./-]*)?([a-z]{3,9})\.?(?:[\s./-]*(\d\d))?$/.exec(s)
  if (!iso && (!word || !word[1] === !word[3])) return null
  const a = iso ? Number(iso[2]) : MONTHS.findIndex(m => m.test(word![2])) + 1, b = Number(iso ? (iso[3] ?? iso[1].slice(2)) : (word![1] ?? word![3]))
  return a > 0 && b > 0 ? [Math.min(a, b), Math.max(a, b)] : null
}

/** "1-50" → 50 pieces, "7" → 1, "1-10, 15-20" → 16; 0 when it is no carton number.
 *  "3/12" is ten cartons, or with `of` the third of twelve. */
export function rangeIn(v: Value | undefined, of = false): number {
  if (typeof v === 'number') return Number.isInteger(v) ? 1 : 0
  if (typeof v !== 'string' || v.length > 80) return 0
  const dated = datedIn(v)
  if (dated) return dated[1] - dated[0] + 1
  // "1 von 2", "Kiste B": one of them.
  if (/^\D{0,12}\d{1,4}\s*(?:von|of)\s*\d{1,4}\D{0,6}$|^(?:\p{L}{3,12}\W+)?\p{L}$/iu.test(v.trim())) return 1
  // "HU 340017751", "PLT-26-00117": a number of its own, not the first and the last of many.
  if (/^\s*(?:\p{L}{1,6}[\s.:#_-]*)?(?:\d{8,20}|\d{1,4}[-/]0\d{3,8})\s*$/u.test(v)) return 1
  let sum = 0
  for (const part of fold(v).split(/[,;+&]/)) {
    const m = /^[^\d]{0,12}(\d{1,7})\s*(?:(-|–|—|~|\/|\.{2,}|\bto\b|\bbis\b|\bila\b)[^\d]{0,12}(\d{1,7}))?[^\d]{0,6}$/.exec(part)
    if (!m) return 0
    const n = m[3] && !(of && m[2] === '/') ? Number(m[3]) - Number(m[1]) + 1 : 1
    if (n < 1 || n > 100000) return 0
    sum += n
  }
  return sum
}
/** "Rheinkies 16/32" is no range: only packages stand in front of one. */
const isRange = (v: Value) => typeof v === 'string' && !(/^\s*(\p{L}{4,})/u.test(v) && !PACK.test(fold(v))) && (datedIn(v) !== null || (/\d\s*(-|–|—|~|\/|\bto\b|\bbis\b|\bila\b)\s*\D{0,12}\d/i.test(v) && rangeIn(v) > 1))

// ------------------------------------------------------------------ words in headings

const PACK = /\b(hus?|europal\w*|gestelle?n?|racks?|trolleys?|cc wagen|rollwagen|rollcontainer|pkt|koli\w*|kutu\w*|kap(lar)?|paket\w*|palet\w*|cuval\w*|sandik\w*|kasa\w*|varil\w*|bidon\w*|fici\w*|balya\w*|rulo\w*|makara\w*|bobin\w*|ctns?|cartoo?ns?|karton\w*|cases?|box(es)?|pkgs?|packages?|koll[io]\w*|coll?i\w*|collos?|colet\w*|bultos?|cajas?|packstuck\w*|behalter|klt|pallets?|plts?|pal|skids?|gebinde|vpe|crates?|kisten?|bags?|sacks?|sacke|drums?|rolls?|rollen|coils?|reels?|fass|fasser|bales?|ballen|krtn?|ktns?|kts?|umkartons?|schachteln?|parcels?|verpackungseinheit\w*|bundles?|bunde?l?n?|bdls?|demet\w*|deste\w*|gitterbox\w*|gibos?|ibcs?|eimer|kanister|kova\w*|teneke\w*|torba\w*|stillages?|totes?|pails?)\b/
const COUNT = /\b(adet\w*|adedi|sayi\w*|miktar\w*|mik|qty|q ty|quantit\w*|menge\w*|anzahl\w*|anz|stk|stck|stuck\w*|pcs?|pces?|pieces?|units|count|parca\w*|cantidad|cantitate|nombre|nbr?e?)\b|(anzahl|menge|zahl)\b/
const PIECES = /\b(pcs?|pces?|pieces?|units|stk|stck|stuck\w*)\b|urun adedi/
/** "Parça No", "Parça Adı" and "Stücknummer" speak of a part, not of how many there are. */
const PART = /\b(parca|piece|stuck) ?(no|nr|num\w*|kod\w*|code|adi|ismi?|tanim\w*|cinsi?|aciklama\w*|name|description)\b/
const TOTAL = /\b(toplam\w*|topl?|total\w*|ttl|tot|ges|summe|genel|tgw|tnw)\b|gesamt|^t (?=brut|net|adet|koli|ctn|g|n|kg|agirlik|miktar|m3|hacim)/
const EACH = /\b(birim|tek|per|je|pro|each|ea|single|unit|einh|einheit|basi|basina)\b|einzel|stuckgewicht/
const ID = /\b(no|nr|nos|num|numara\w*|number|nummern?|id)\b|nummern?\b|#/
const FIRST = /\b(ilk|bas(langic|lama)?|from|von|start|first|erste[rs]?)\b/
const LAST = /\b(son|bit(is)?|to|bis|end|last|letzte[rs]?)\b/
/** "No. of cartons", "No. cartons" and "Nr. de colete" are how many, "Carton no." is which one. */
const OF = /(\b(nos?|number|num|count|qty|quantity|anzahl|menge)|#) ?(of|der|von|an)\b|\b(nos?|nr|num|numero) ((de|di) )?(ctns|cartons|pkgs|packages|cases|boxes|bags|plt|rolls|drums|pallets|plts|kolli|colli|colis|colete|bultos|cajas)\b/
/** Quantities that were ordered or lie in the warehouse, but may not be on this load. */
const APART = /siparis|\bord(er(ed)?)?\b|bestell|auftrag|\bsto[ck]k?\b|bestand|kalan|remaining|\boffen|\bsoll|ruckstand|fehl(menge|teile|stuck)|\bbalance\b|back ?order|\bshort(age)?\b|\bmissing\b|\breq(d|uired|uested)?\b|\bplan(ned|lanan)?\b|istenen|\btalep|eksik|\bacik\b/
/** And those that are on it. */
/** Beside "Yüklenen": what did not go along, as the sheets of this program have it. */
const LEFT = /^(disarida kalan|left (out|behind)|nicht verladen)$/
const DONE = /picked|shipped|\bloaded|dispatched|delivered|yuklenen|sevk edilen|toplanan|verilen|gonderilen|hazirlanan|karsilanan|kommissioniert|verladen|geliefert|versand(menge|stuck|anzahl)|liefermenge|^ist( ?(menge|stk|stuck))?$|^actual( qty| quantity)?$/
const GROSS = /brut|\bgros\b|\bbrt\b|\blordo\b|\bgross\b|\bgr ?w(t|eight)?\b|\bt?gw\b|\bg\/w\b|\bg ?wt\b/
const NET = /\bnett?\b|\bliq(uido)?\b|ladegewicht|netto|\bnet[oa]\b|\bt?nw\b|\bn\/w\b|\bnt? ?wt?\b/
const WEIGHT = /agirli[kg]|\bagr\b|\bkilo\w*|\bkgs?\b|weight|\bwt\b|\bwgt\b|gewicht|\bgew\b|\blbs?\b|\bton\w*\b|\bmass\b|\bpoids\b|\bpeso\b|\bgreutate\b/
const VOLUME = /hacim|hacmi|\bm3\b|metrekup|\bcbm\b|volum|\bvol\b|\bcubic\b|\bcu ?m\b|kubik|kubatur|rauminhalt/
const SIZE = /\bfootprint\b|grundfla(e)?che|stellfla(e)?che|taban olcu|olcu|\bebat\w*|\bebad\w*|boyut|dimension|\bdims?\b|\bsizes?\b|abmess|\babm\b|mass(e|en)?\b|\bgrosse\b|\w{4}format\b|\bformat\b|\bmeas/
/** Says what the quantity counts: pieces, kilograms or metres. */
const MEASURE = /^(birim\w*( adi| kodu)?|einheit|me|uom|units?|brm|ol br)$|olcu (birimi|brm|br)\b|unit of measure|mengeneinheit|basiseinheit|\buom\b/
const NEVER = /deposit|depozito|pfand|\bwert\b|\bvalue\b|bedel|\bkosten\b|\bcosts?\b|maliyet|iskonto|rabatt|discount|dangerous|hazard|tehlikeli|gefahrgut|gefahrlich|fiyat|price|preis|tutar|amount|betrag|\bkdv\b|\bvat\b|mwst|doviz|currency|wahrung|tarih|\bdate\b|datum|termin|barkod|barcode|\b(ean|gtin|upc|hs|gtip|desi|iban)\b|zolltarif|tarife|gumruk|irsaliye|mensei|origin|ursprung|uyari|remark|^not(e|es|lar)?$|bemerkung|hinweis|\bsira\b|^(line|row|satir|zeile|reihe|bay|lane|slot|platz|stellplatz|spur|raf|koridor|goz)( ?(no|nr|num|number|#))?$|^pos\b|position|lfd|tedarikci|supplier|lieferant|uretici|hersteller|manufacturer|gonder[ei]|shipper|absender|(teslim\w*|odeme|sevk\w*|nakliye|tasima) (sekli|turu|tipi)|incoterm|\bdara(si)?\b|\btar[ae]\b|\bbos agirli|leergewicht|empty weight|\bempty\b|\bleer\b|\b(ek|vk|uvp|usd|gbp|chf|tl)\b|gramaj|\bgsm\b|\bgr? m2\b|basis weight|flachengewicht|volumetric|volumengewicht|hacimsel|chargeable|frachtpfl|ucrete esas|taxable|lademeter|loading met|\bldm\b|(teslim|delivery|liefer)\w* (sart|term|beding)|^(no|nr|#|s no|s n|sn)$|^(siparis|order|po|lot|parti|batch|charge|fatura|invoice|rechnung)$|(siparis|order|bestell\w*|fatura|invoice|rechnung\w*|lot|parti|batch|charge\w*|delivery|liefer\w*) ?(no|nr|nummer|number|numarasi|#|kodu|code)/

/** "Pos.-Gewicht", "KG Pos.", "Total weight per line": what all pieces of a line weigh. */
const LINE = /\b(per|each|je|pro) (item )?(line|row|pos(ition)?|zeile)\b|\bpos(ition(en)?)?\b|\b(line|row|satir) (total|toplam\w*|weight|wt|agirli\w+|brut|gross)\b/
/** Litres and metres, square ones as well: "Nettomenge gesamt l" is no weight. */
const OTHER = /\b(l|lt|ltr|lit(er|re)s?|m|mt|metre|metres|meters?|m2|qm|sqm)$/
const WHO = /gonder[ei]|shipper|absender|yukleten|\bfirma\b|company|alici|consignee|musteri|customer|empfanger|\bkunde\b/

type Axis = 'length' | 'width' | 'height' | 'depth'
const AXES: [Axis, RegExp][] = [
  ['length', /\b(boy|boyu|uzunluk|uzunlugu|uz|uzn|length|len|lgth|lngth|comprimento|(?!lauf|kabel|draht|garn|faden)\w*(?:lange|laenge)|longueur|lunghezza|longitud|largo|lungime)\b/],
  ['width', /\b(en|eni|genislik|genisligi|gen|width|wid|wdth|largura|(?!spur)\w*breite|largeur|larghezza|ancho|latime)\b/],
  ['height', /\b(yukseklik|yuksekligi|yuks|yuk(?=$|\/| (x|mm|cm|mt?|en|boy|gen|uz)\b)|height|hgt|hght|ht|(?!stapel)\w*(?:hohe|hoehe)|kalinlik|kalinligi|thickness|dicke|starke|hauteur|altezza|alto|altura|inaltime)\b/],
  ['depth', /\b(derinlik|derinligi|depth|\w*tiefe)\b/],
]
/** Drums, reels and rolls have a diameter; the one of the core does not matter. */
const ACROSS = /(^|\b(dis|outer|outside|aussen|varil|fici|bobin|rulo|top|makara|drum|fass|reel|rolls?|rollen?|coils?|trommel) ?)(cap|capi|diameter|diam|dia|durchmesser|o)\b/
const LETTERS: Record<string, Axis> = { l: 'length', u: 'length', w: 'width', b: 'width', e: 'width', g: 'width', h: 'height', y: 'height', d: 'depth', t: 'depth' }
/** Sides cut short, that mean something else among other words. */
const SHORT: Record<string, Axis> = { lg: 'length', lgt: 'length', lang: 'length', comp: 'length', wd: 'width', wdt: 'width', breit: 'width', larg: 'width', hoch: 'height', alt: 'height', tief: 'depth', dp: 'depth' }
const axisOf = (word: string): Axis | undefined => (word.length === 1 ? LETTERS[word] : AXES.find(a => a[1].test(word))?.[0])

/** "VE" is a German package, and "and" in Turkish. */
const VE = /^ve$|\bve(?= (?:mass|masse|abmessung\w*|gewicht|anz|anzahl|lange|breite|hohe|typ|art|inhalt)\b)|(?<=\b(?:je|pro|anzahl|anz|stuck|stk|menge|zahl) )ve\b/g
/** Heading text made comparable: "G.W.(KGS)" → "gw kgs", "Länge × Breite" → "lange x breite", "H/cm" → "h cm". */
export const plainHead = (s: string) => fold(s.replace(/(\/\s*\p{L}[\p{L}.]{0,12})\s*[([]\s*(?:pcs?|pces?|pieces|ad|adet|stk|stück|ea|units?)\.?\s*[)\]]/giu, '$1').replace(/[*×✕]/g, 'x').replace(/(?<=\p{Ll}{2})(?<!x)(?=(?!X)\p{Lu}\p{Ll}{2})/gu, ' ')).replace(/\b([a-z])\.\s?(?=[a-z]\b)/g, '$1').replace(/[^a-z0-9#/%]+/g, ' ').replace(/ ?\/ ?(?=(?:mm|cm|mt?|inch|in) ?$)/, ' ').trim().replace(VE, 'vpe')

/** "pcs/ctn" and "koli/palet" count per load unit, "Koli Adedi / Ctn Qty" is one thing said twice. */
const per = (h: string, what: RegExp) => { const m = /^([^/]*)\/ ?(\w+)(.*)$/.exec(h); return !!m && what.test(m[2]) && (!what.test(m[1]) || levelOf(h) !== levelOf(m[2])) && !COUNT.test(m[3]) }

const STOPS: [RegExp, number][] = [
  [/durak|\bstopp?s?\b|\bdrop\b|bosaltma|unloading|entlade|ablade/, 5],
  [/teslim|varis|destinasyon|gidecegi|sevk (yeri|adresi|noktasi)|destination|deliver|ship to|zielort|\bziel\b|lieferort|liefera|bestimmungs|empfangsort/, 4.6],
  [/magaza|sube|\bstore\b|filiale|\bmarkt\b/, 4],
  [/musteri|alici|consignee|customer|receiver|empfanger|\bkunde\b/, 3.6],
  [/sehir|\bcity\b|\bstadt\b|\bort\b|\bil\b/, 3.4],
  [/\bdepo\b|warehouse|\blager\b|rota|\broute\b|\btour\b|bolge|region/, 2.4],
  [/adres|address|anschrift/, 2.2],
  [/ulke|country|\bland\b|\bfirma\b|company/, 1.6],
]

const SOLD = '(?:item|unit|piece|pc|product|set|article|sku|model|urun|takim|mamul|artikel|stuck|stk|produkt|teil|garnitur|mobel)'
const PACKED = '(?:packages?|pkgs?|cartons?|ctns?|boxes|cases|crates|parcels|koll[io]s?|coll[io]s?|packstucke?|pakete?|kartons?|kisten|paket|koli|kutu|parca)'
const PARTS = new RegExp(`\\b${PACKED}( ?(?:adedi|sayisi|count|qty|anzahl))? ?(?:\\/|\\bper\\b|\\bje\\b|\\bpro\\b) ?(?:1 )?${SOLD}\\b|\\b${SOLD} ?bas(?:i|ina)(?: dusen)? ${PACKED}\\b|\\b(?:koli|paket|kutu|kap) (?:adedi|sayisi) (?:1|bir|tek|her) ${SOLD}\\b|\\b(?:bir|1|her) (?:urun|takim)(?:deki|de|un|in)? (?:koli|paket|kutu|kap)\\b|\\b(?:takim|urun|set)d[ae]ki (?:koli|paket|kutu|kap)\\b`)

/** Heading words that people often mistype. */
const WORDS = 'adet adedi miktar olculer ebatlar boyutlar uzunluk genislik yukseklik derinlik agirlik agirligi palet quantity length width height weight dimensions description pallets cartons packages anzahl lange breite hohe gewicht abmessungen bezeichnung beschreibung menge'.split(' ')
/** Whether two words differ by no more than `most` letters that are missing, wrong, too many or swapped. */
function slips(a: string, b: string, most: number): boolean {
  let before: number[] = [], row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1))
      if (!same && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1)
    }
    before = row
    row = next
  }
  return row[b.length] <= most
}
/** "LENGHT", "HEIGTH", "YUKSEKLK", "ADETT". */
const mended = (h: string) => h.replace(/[a-z]{5,14}/g, w => (WORDS.includes(w) ? w : WORDS.find(x => x[0] === w[0] && Math.abs(x.length - w.length) < 3 && slips(w, x, w.length > 7 ? 2 : 1)) ?? w))

/** What a heading may mean, with how sure that is. */
export function meanings(text: string): [Role, number][] {
  // "Tara+Netto = Brutto/Geb. kg"
  const sum = text.length < 80 ? /=\s*(\p{L}{3}.*)$/u.exec(text) : null
  if (sum) return meanings(sum[1])
  const h = plainHead(text), said = meant(h, text), pack = said.length > 1 && said[0][0] === 'qty' && said[0][1] <= 4.1
  if ((said.length && !pack) || h.length > 40 || !/[a-z]{5}/.test(h) || NEVER.test(h)) return said
  // "PALET AGILIGI" says more than that it is about pallets.
  const other = mended(h), better = other === h ? [] : meant(other, text)
  return !better.length || (pack && better[0][0] === 'qty' && better[0][1] <= 4.1) ? said : better.map(([role, score]) => [role, score * 0.8])
}
/** "Länge cm (liegend)", "Crated H (mm)": how the goods lie or that they are packed, beside one of their sides. */
const LYING = /\b(liegend|stehend|yatik|yatay|yatirilmis|dikey|lying|standing|laid|flat|verpackt|gepackt|paketli|ambalajli|packed|crated|boxed|palletis?z?ed|beladen|loaded|yuklu|ca|approx|yaklasik)\b/g
function meant(given: string, text: string): [Role, number][] {
  if (!given || given.length > 90) return []
  const left = given.replace(LYING, ' ').replace(/ +/g, ' ').trim(), sided = left !== given && left !== '' && (SIZE.test(left) || AXES.some(a => a[1].test(left)) || /\bx\b/.test(left) || /^[a-z]( (mm|cm|mt?|in|inch))?$/.test(left)), h = sided ? left : given
  const is = (r: RegExp) => r.test(h), line = is(LINE) && (is(WEIGHT) || is(GROSS) || is(NET))
  if (NEVER.test(line ? h.replace(/\bpos(ition(en)?)?\b/g, ' ') : h) || /[€$£₺¥]/.test(text)) return []
  if (is(/ust ?yuk|ustune|uzerine|top ?load|load on top|stack(ing)? load|auflast|stapellast/)) return [['topLoad', 6]]
  if (is(/\b(tabana|zemine)\b|on (the )?floor|floor only|auf dem boden|bodenplatz/)) return [['floor', 5]]
  if (is(/\b(stack|pile|stapel|istif)\w* ?(height|hohe|yuksekli[kg]i?)/) && sizeUnitIn(h) && !is(/\bmax|azami|izin|allowed|zulassig/)) return [['height', 4.4]]
  if (is(/istif|ust uste|stack|stapel|\bkat\b|\blayers?\b|\blagen\b|\btiers?\b/)) return [['stack', 5]]
  if (is(/\bdik\b|dikey|upright|this (side|way) up|stehend|aufrecht|nicht kipp|not tilt|non tilt|yatirilamaz|yatirma|devrilmez|nasil cevril|may be turned|gedreht werden/)) return [['upright', 5]]
  if (is(/yan ?yat|yatabil|yatirilabil|yatik|\btilt|\blaid\b|\blay\b|kippbar|liegend|cevrilebilir/)) return [['tilt', 5]]
  // "Units" above figures says how many, above words what they are counted in.
  if (is(MEASURE)) return is(/^units?$/) ? [['kind', 3], ['qty', 2.6], ['more', 1]] : [['kind', 3], ['more', 1]]
  // "VOLUMES" above whole numbers are packages, as the Portuguese and the French say it.
  if (is(/^(no of |qtd |nbre? )?volumes$/)) return [['qty', 3], ['volume', 2]]
  if (is(VOLUME)) return [['volume', 5]]
  // "Kg/top" is what one roll weighs, "Top. kg" what all of them do.
  const pack = is(PACK), total = is(TOTAL) && !is(/\/ ?top$/), product = is(/\b(urun|product|item|artikel|article|parca|teil)\b/) && !pack
  const gross = is(GROSS), net = is(NET)
  if ((gross || net) && !is(/agirli[kg]|weight|gewicht/) && !weightUnitIn(h) && is(OTHER)) return []
  if (gross || net || is(WEIGHT)) {
    const all = line || (total && !is(EACH) && !per(h, PACK)), both: [Role, number][] = is(SIZE) || is(/\bx\b/) ? [['size', 4]] : []
    // Of two weights that of the package counts, not that of a piece in it, and that on the road.
    const s = (gross ? 5 : 4.5) + (is(/working|operating|einsatz|betriebs|dienst|calisma/) ? -1 : is(/shipping|transport|versand|sevk|nakliye/) || pack ? 0.2 : is(PIECES) || is(/\b(pc|piece|adet|parca)\b/) ? -0.3 : 0)
    return net && !gross ? [[all ? 'netAll' : 'net', 5], ...both] : [[all ? 'grossAll' : 'gross', s], ...both]
  }
  // "Querschnitt b/h (cm)" beside the length
  if (is(/querschnitt|\bkesit|cross ?sect|(^| )(b|w) ?\/ ?h\b/)) return [['size', 5]]
  const joined = h.split(/ ?x ?/)
  const axes = new Set(joined.length > 1 ? joined.map(w => axisOf(w.split(' ').pop()!) ?? axisOf(w.split(' ')[0])).filter(Boolean) : AXES.filter(a => a[1].test(h)).map(a => a[0]))
  const words = h.split(' ').filter(w => w.length < 2 || !(w in UNITS)), tail = words.length > 1 && is(SIZE) && !axes.size ? LETTERS[words[words.length - 1]] ?? SHORT[words[words.length - 1]] : undefined
  // The shipping carton counts more than the product in it, outside more than inside.
  const lean = (pack || is(/\bdis\b|outer|outside|aussen/) ? 0.4 : 0) - (product ? 1 : 0) - (is(/\b(ic|inner|inside|internal)\b|innen/) ? 0.6 : 0)
  if (axes.size > 1 || (is(SIZE) && !axes.size && !tail)) {
    const s = (axes.size > 1 ? 5.5 : is(/\bsize\b|\bgrosse\b/) && !pack ? 3 : is(/\bmasse?\b|\bmeas/) ? 4 : 5) + lean
    return is(/\bmasse\b|\bmass\b/) ? [['size', s], ['gross', 3]] : is(/\bmeas/) ? [['size', s], ['volume', 4]] : [['size', s], ['more', 1.5]]
  }
  if (is(ACROSS)) return axes.size ? [['size', 5.4]] : [['across', 4.9]]
  const letter = h.replace(/\b(mm|cm|m|mt|in|inch|inc|koli|koll[io]s?|coll[io]s?|karton|krtn?|ktns?|parcel|schachtel|carton|ctn|vpe|bund|bunde|bundle|bdl|packstuck|gebinde|gestell|rack|trolley|bigbag|bag|bb|le|gibo|gitterbox|cage|drum|fass|roll|rolle|case|crate|paket|package|pkg|pack|palet|pallet|palette|plt|pal|kutu|box|kasa|sandik|kiste|unit|item|outer|ext|dis|hu|inkl|incl|inklusive|including|inclusive|einschl|dahil|mit|with|ohne|without|aussen|gesamt|verpackt|packed)\b/g, '').trim()
  const axis = tail ?? (letter.length === 1 ? LETTERS[letter] : SHORT[letter] ?? AXES.find(a => a[1].test(h))?.[0])
  if (axis) {
    const s = 5 + lean
    return axis === 'depth' ? [['length', s - 1], ['width', s - 1.2], ['height', s - 1.4]] : /^yuk$/.test(h) ? [['height', s - 1], ['name', 4]] : [[axis, s]]
  }
  // "M/CARTONS" are master cartons.
  if (is(/^m ?\/? ?(ctns?|cartons?)$|\bmaster (ctns?|cartons?)$/)) return [['qty', 6]]
  const of = is(OF), many = of || (is(COUNT) && !is(PART))
  // "Packages per item", "Colli je Stück", "Paket Sayısı (1 ürün)", "Takımdaki Koli Sayısı"
  if (PARTS.test(h)) return [['parts', 5]]
  if (is(/\bici\b|icindeki|icerig|fullmenge|\b(per|on|in) (the |each |a )?(ctn|carton|case|box|pack|package|pallet|plt|bundle|bag|roll|drum|crate|skid)|\b(je|pro|auf) (der |dem )?(\w*karton|kiste|palette|pal|vpe|koll[io]|coll[io]|bund|sack|rolle|fass|gebinde|gestell|pakete?|pack|packung|packstuck|schachtel|behalter|le|hu|ladeeinheit)\b|(koli|kutu|karton|paket|palet)\w* (basi|basina|ustu|uzeri|uzerindeki)\b|\b(palet|koli|kutu)[td]eki\b|\bpaletde\b|\bpalette (adet|adedi|koli|kutu|cuval|torba|kasa|miktar\w*)\b|\b(kolide|kutuda|kasada|cuvalda|pakette|sandikta)\b|case pack|pack size/) || per(h, PACK)) return is(/icerig/) ? [['inner', 5], ['name', 3]] : [['inner', 5]]
  if (is(/^vpe$/)) return [['inner', 3], ['qty', 2.5]]
  // What a warehouse writes on every pallet: each has a number of its own.
  if (is(/\b(sscc|nve|lpn|licen[cs]e plate)\b|^(hu|le|handling unit|ladeeinheit)( ?(no|nr|nummer|number|id))?$/)) return [['range', 4.6], ['kind', 4], ['name', 3]]
  if (is(/^(nos|cts?|sets|takim|garnitur)$/)) return [['qty', 3], ['pieces', 1]]
  if (total && product && !many) return [['pieces', 4], ['qty', 2]]
  if ((pack || is(ID)) && !many && !total && is(LAST) && !is(FIRST)) return [['until', 5]]
  if ((pack && !of && is(ID)) || ((pack || is(ID)) && is(FIRST) && !many && !total) || is(/\bc\/no|marks .*(nos?|number)/)) return [['range', 5]]
  if (!is(ID) && !many && !is(/\bkod|\bcode\b/)) for (const [r, s] of STOPS) if (r.test(h)) return [['stop', s]]
  const there = is(APART) ? -1.5 : is(DONE) ? 0.5 : 0
  // "Geliefert", "Shipped" and "Ist" stand beside what was ordered.
  if (!pack && is(DONE)) return [['qty', 3.6]]
  if (pack && (many || total)) return [['qty', 6 + there]]
  if (pack && is(/\b(inhalt|contents?|icerik|icerigi)\b/)) return [['name', 4.5]]
  // "Ambalaj adedi" is how many packages there are.
  if (is(/ambalaj|paketleme|\b(kap|koli|kutu|palet) (cinsi|turu|tipi)|packaging|(package|packing|pack|pkg|carton|pallet|plt|load|carrier|unit|hu) typ(e|en)?\b|type of|verpackung|packmittel|ladungstrager|ladehilfs|lademittel|ladeeinheit|packstuckart|packart|gebindeart|\b(gestell|behalter|karton|kisten|paletten|lade|gebinde|transport)\w*(typ|art)\b|handling unit|^packing$/)) return many ? [['qty', 6]] : [['kind', 4]]
  if (pack) return [['qty', 4 + there], ['range', 3], ['kind', 2.5], ['name', 1.5]]
  if (many) {
    // "Parça" above words says what they are, "Variety & count" as well.
    const s = is(APART) ? 1.2 : 0, name: [Role, number][] = is(/\b(parca|piece|packstuck|description|variety|cesit\w*)\b|bezeichnung/) ? [['name', 3.5]] : []
    return [...(total ? [['pieces', 4 - s], ['qty', 2 - s]] : is(PIECES) ? [['pieces', 3 - s], ['qty', 2.6 - s]] : [['qty', 3 - s], ['pieces', 1]]) as [Role, number][], ...name]
  }
  if (is(/^(tur|turu|tip|tipi|type|art|typ)$/)) return [['kind', 3], ['more', 1]]
  if (is(/\bkod\w*|\bcode\b|\bsku\b|\bref\w*\b|\bp\/n\b/) || is(ID)) return [['more', 3]]
  if (is(/\b(adi|ismi?|isim|tanimi?|cinsi?|nevi|nev i|name|description|goods|commodity|emtia|benennung|beschreibung|designation|descri(zione|pcion)|denumire\w*|mercancia|merce|marchandises?)\b|bezeichnung|beschreibung|kurztext|name\b|warenart|guterart|gutart|ladegut|frachtgut|transportgut|^gut$/)) return [['name', 5]]
  if (is(/^ad$/)) return [['name', 5], ['qty', 2]]
  // "Items" above figures says how many, above words what they are; "Item" above 1, 2, 3 numbers them.
  if (is(/^items$/)) return [['name', 4], ['qty', 2.6]]
  if (is(/\b(particulars|sortiment|sorte)\b/)) return [['name', 4]]
  if (is(/\b(urun\w*|malzeme\w*|mal|mamul|artikel|article|product|produkt|item|items|material|ware|kalem|esya|cargo|yuk|makin[ae]\w*|maschinen?|machine(ry)?|equipment|ekipman\w*|cihaz\w*|gerate?|objekte?|objects?|(bau|ersatz|einzel|zubehor)teile?|komponenten?|components?|variety|cesit\w*|species|mobilya\w*|oyuncak\w*|spare( part)?s?)\b/)) return [['name', 4]]
  if (is(/aciklama|\bdesc\b|\bdetails?\b/)) return [['name', 3.4]]
  if (is(/\b(model\w*|style|stil|content|contents|inhalt|icerik)\b/)) return [['name', 2.4], ['more', 2]]
  if (is(/\b(renk|rengi|colou?r|farbe|desen|variant\w*|varyant|beden|seri|marka|brand|marke)\b/)) return [['more', 3.2]]
  return []
}

/** Warnings on a package: nothing on top, upright, on the floor. */
const ALONE = /istiflenmez|istiflenemez|istif (yapilmaz|yapilmasin|edilmez|edilmesin|yok)|istiflenmesin|ust ?uste (konmaz|konulmaz|konamaz|konmasin|konulmasin)|(ustune|uzerine) (yuk |mal |koli |bir sey |hicbir sey )?(konmaz|konulmaz|konamaz|koymay|konmasin|konulmasin|binmez|binmesin|binemez|yuklenmez|yuklenmesin)|nicht (uber)?stapel|un ?stackable|non ?stack|(not|no) (be )?(stack|top ?load)|do not (stack|load on)/
const UPRIGHT = /\bdik (tasi|dur|yukle|kon|tut)|yan (yatmaz|yatir|konmaz)|yatirilmaz|\bdevrilmez|this (side|way) up|\bupright\b|\baufrecht|\bstehend|nicht (kippen|legen|sturzen)/
const FLOOR = /\b(tabana|zemine|yere) (kon|yukle)|\ben alta\b|(on (the )?floor|floor only|bottom only)|(auf|am) (den |dem )?boden/
export const cares = (s: string) => ALONE.test(s) || UPRIGHT.test(s) || FLOOR.test(s)

/** Whether a cell of a later row repeats one of these heading cells, if in other words. */
export const sameHead = (heads: string[], v: string) => { const h = plainHead(v); return heads.includes(h) || (h !== '' && heads.some(x => x !== '' && meanings(x)[0]?.[0] === meanings(h)[0]?.[0] && meanings(h).length > 0)) }

/** Where length, width and height stand in "ExBxY", "Länge x Breite x Höhe" or "En/Boy". */
export function orderIn(text: string): [number, number, number] {
  const words: string[] = []
  for (const w of plainHead(text).split(/ ?x ?|[ /]+/)) if (axisOf(w) && words.length < 3 && !words.includes(w)) words.push(w)
  const at = placed(words.map(axisOf), words)
  if (words.length === 3 && at.every(k => k >= 0)) return at as [number, number, number]
  return words.length === 2 && at[0] === 1 && at[1] === 0 ? [1, 0, 2] : [0, 1, 2]
}
/** The same for two sides of which one is the height: "Bundle W x H" beside a column with the length. The
 *  third is -1. */
const pairIn = (text: string): [number, number, number] | null => {
  const words = plainHead(text).split(/ ?x ?|[ /]+/).filter((w, i, all) => axisOf(w) && all.indexOf(w) === i), at = placed(words.map(axisOf), words)
  return words.length === 2 && at[2] >= 0 && at.filter(k => k < 0).length === 1 ? (at as [number, number, number]) : null
}

/** Bases of pallets with a name, in mm: "pallets" in research/araclar.json. */
const BASES: [RegExp, [number, number]][] = [
  [/\bcp ?1\b/, [1200, 1000]], [/\bcp ?2\b/, [1200, 800]], [/\bcp ?[39]\b/, [1140, 1140]], [/\bcp ?5\b/, [1140, 760]],
  [/\b(yarim|half|halbe?) ?(euro?)? ?pal|\b(eur|epal) ?[67]\b/, [800, 600]],
  [/\b(sanayi|endustri(yel)?|industri(al|e)?) ?pal|^(sanayi|endustri(yel)?|industrial)$|\b(eur|epal) ?[23]\b/, [1200, 1000]],
  // "80'lik palet", "80 lik 120 lik palet"
  [/^\d* ?(80|120)[' ]*lik (80|120)[' ]*lik pal|^\d* ?80[' ]*lik pal/, [1200, 800]], [/^\d* ?(100|120)[' ]*l[iu]k (100|120)[' ]*l[iu]k pal|^\d* ?100[' ]*luk pal/, [1200, 1000]],
  [/\b(euro?|epal|eup)\b|\beuro?pal/, [1200, 800]],
]
/** Length and width of the pallet a text names: "EUR", "12 euro palet", "Sanayi paleti". */
export const baseNamed = (text: string) => { const t = fold(text).trim(); return BASES.find(b => b[0].test(t))?.[1] ?? null }

/** Which load units a heading speaks of: pallets or the cartons, crates and sacks on them. */
const levelOf = (h: string) => {
  const pallet = /\b(palet\w*|pallets?|plts?|pal)\b/.test(h), carton = /\b(koli\w*|kutu\w*|kasa\w*|cuval\w*|kova\w*|teneke\w*|torba\w*|bidon\w*|varil\w*|krtn?|umkartons?|eimer|kanister|fass|fasser|drums?|pails?|ctns?|cartons?|karton\w*|box(es)?|cases?|crates?|kisten?|bags?|sacke?)\b/.test(h)
  return pallet === carton ? '' : pallet ? 'pallet' : 'carton'
}

const sizeUnitIn = (h: string): SizeUnit | undefined =>
  /\bmm\b|milimet|millimet/.test(h) ? 'mm' : /\bcm\b|santim|centimet|zentimet/.test(h) ? 'cm' : /\binch(es)?\b|\binc\b|\bzoll\b|\bin$/.test(h) ? 'in' : /\b(m|mt|metre|meters?|metres?)\b/.test(h) ? 'm' : undefined
const weightUnitIn = (h: string): WeightUnit | undefined =>
  /\bkgs?\b|\bkilo\w*/.test(h) ? 'kg' : /\blbs?\b|\bpounds?\b/.test(h) ? 'lb' : /\bton(s|ne|nen|n?aj|nage)?\b|\bt$/.test(h) ? 't' : /\b(gr?|gram|gramm|grams)$/.test(h) ? 'g' : undefined

const SUM = '(?:toplam(?:i|lar|lari)?|yekun[iu]?|icmal|(?:sub ?)?totals?|ttl|(?:ins)?gesamt\\w*|(?:zwischen|end)?summe)'
/** "TOPLAM", "Genel toplam: 72", "HAMBURG TOPLAM", "Münih toplam 10 koli", "Grand total". */
const TOTAL_LINE = new RegExp(`^genel$|^(?:genel |ara |alt |liste |grand )?${SUM}\\b|\\b${SUM}\\s*:?$|\\b${SUM}[\\s:]*\\d|^[σς∑]|^zus(?:ammen)?\\.?\\s*(?::|\\d|$)|^(?:devreden|devir|onceki sayfa(?:dan)?(?: devir| devreden)?|ubertrag|vortrag|[bc] ?\\/ ?f)\\s*:?$|^(?:balance )?(?:carried|brought) (?:over|forward|down)\\b`)
const HELD = '(?:palet|koli|kutu|kap|paket|sandik|kasa|cuval|varil|kalem|cesit|urun|parca|arac|tir|kamyon|konteyner|sayfa|pallets?|plts?|packages?|pkgs?|cartons?|ctns?|cases|crates|boxes|lines?|items?|trucks?|pages?|containers?|paletten|packstucke?|koll[io]|coll[io]|kartons?|kisten|positionen|lkw|seiten)'
/** "PALET SAYISI | 6", "No. of packages | 14", "Anzahl Paletten | 4" below a list. */
const COUNT_LINE = new RegExp(`^(?:toplam |kullanilan )?${HELD} (?:sayisi|adedi|adeti)\\s*:?$|^(?:total )?(?:no\\.?|nos\\.?|number|count|qty|quantity|anzahl|zahl)(?: of| der)? (?:the )?${HELD}\\s*:?$|^(?:pallet|carton|package|item|line|truck|crate) (?:count|qty|quantity)\\s*:?$|^(?:paletten|karton|packstuck|kolli|positions)(?:an)?zahl\\s*:?$`)
/** "İPTAL", "storniert", "DO NOT SHIP", "sonraki araçta": the row is not on this load. */
const OFF = /^\W*(iptal|cancel+ed|storno|storniert\w*|annulliert|gestrichen|entfallt|entfallen)\b(?! ?(edilemez|edilmez|degil|:))|^\W*(iptal|cancel+ed|storniert|annulliert|gestrichen) ?[:–-] ?[a-z]{2}|\((iptal|cancel+ed|storniert|annulliert|gestrichen|entfallt)\)\s*$|\w ?[–-] ?(iptal|cancel+ed|storniert|gestrichen|entfallt)\s*$|\biptal (edildi|edilmistir|edilmis|oldu)\b|\b(gonderil|yuklen|sevk edil)m(eyecek|esin|iyor|ez)\b|\bdo ?n.?o?t (ship|send|deliver|dispatch)\b|\b(not|won.t) (to )?(be )?(shipped|shipping|sent)\b|\bwill not ship\b|\bnicht (verladen|versenden|versandt|liefern|geliefert|mitnehmen|mitgeben)\b|\b(sonraki|bir sonraki|siradaki) (arac|sefer|sevk|yukleme|tir)\w*|\bnext (truck|shipment|load|delivery)\b|\bnachste[rnm]? (lkw|lieferung|tour|ladung)\b|\b(bu|su) (yuk|sevk|sevkiyat|sefer|parti|arac|kamyon|tir|konteyner)\w{0,9} (yok|degil)\b|\b(git|gel)m(eyecek|iyor|ez)\b|\bnot (in|on|part of|with|for) this (load|shipment|truck|lorry|delivery|trip|container|trailer)\b|\bnicht (dabei|(in|auf|mit|bei) (dieser|diesem) (ladung|lieferung|sendung|tour|lkw|container|transport))\b/
/** The same in a line of its own beside the table. */
const CALLS = /\biptal\b|\bcancel+(ed)?\b|\bstorn(o|iert\w*|ieren)\b|\bentfallt\b|\b(yukle|gonder|alma)(me)?yin\b|\b(yuklen|gonderil)mey?(ecek|esin)|\bcikar(in|iniz|ilacak)\b|\bdo ?n.?o?t (ship|send|deliver)\b|\bnicht (verladen|laden|liefern|mitnehmen|versenden)\b|\bstreichen\b/
const OFF_HEAD = /^(iptal|cancel+ed|storno|storniert)( ?(mi|edildi|durumu|\?))?$/

// ------------------------------------------------------------------ understanding a table

/** Reads cells through merged ones: every cell of a merged block has its value. */
export class Sheet {
  private from = new Map<number, number>()
  private until = new Map<number, number>()
  readonly width: number
  constructor(readonly g: Grid) {
    this.width = g.rows.reduce((n, r) => Math.max(n, r.length), 0)
    let room = 400000
    for (const [r0, c0, r1, c1] of g.merged) {
      if ((room -= (r1 - r0 + 1) * (c1 - c0 + 1)) < 0) break
      this.until.set(r0 * 256 + c0, r1)
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r > r0 || c > c0) this.from.set(r * 256 + c, r0 * 256 + c0)
    }
  }
  at(r: number, c: number): Value {
    const own = this.g.rows[r]?.[c] ?? null
    if (own !== null || !this.from.size) return own
    const o = this.from.get(r * 256 + c)
    return o === undefined ? null : (this.g.rows[o >> 8]?.[o & 255] ?? null)
  }
  /** Row the value comes from. */
  origin(r: number, c: number) { const o = this.from.get(r * 256 + c); return o === undefined ? r : o >> 8 }
  /** First and last row of the merged cell that covers this one. */
  span(r: number, c: number): [number, number] {
    const o = this.from.get(r * 256 + c) ?? r * 256 + c
    return [o >> 8, this.until.get(o) ?? r]
  }
  text(r: number, c: number) { const v = this.at(r, c); return typeof v === 'string' ? v : '' }
  private calls = new Map<number, boolean>()
  /** Whether a cell says that the row was cancelled or waits for another lorry. */
  off(r: number): boolean {
    const known = this.calls.get(r)
    if (known !== undefined) return known
    const own = (this.g.rows[r] ?? []).filter(v => !isBlank(v)), out = own.length > 1 && own.some(v => typeof v === 'string' && v.length < 90 && OFF.test(fold(v).trim()))
    this.calls.set(r, out)
    return out
  }
  private closing?: Set<number>
  /** Whether a row holds no goods but the sums of the rows above it, without a word for that. */
  closes(r: number, decimal: Decimal): boolean { return (this.closing ??= closings(this, decimal)).has(r) }
  /** Nothing in the row but one text written across several columns: a remark or a caption. */
  across(r: number) {
    const own = this.from.size ? this.g.rows[r].flatMap((v, c) => (isBlank(v) ? [] : [c])) : []
    if (own.length !== 1 || typeof this.g.rows[r][own[0]] !== 'string') return false
    const covered = [...Array(this.width).keys()].filter(c => c !== own[0] && this.at(r, c) !== null)
    return covered.length > 0 && covered.every(c => this.origin(r, c) === r)
  }
  /** One cell of words, and nothing beside it: "Yükleme tarihi: 12.03.2026" below a table. */
  aside(r: number) {
    const own = this.width > 1 ? Array.from({ length: this.width }, (_, c) => this.at(r, c)).filter(v => !isBlank(v)) : []
    return own.length === 1 && typeof own[0] === 'string' && /\p{L}{3}/u.test(own[0]) && !sizeIn(own[0], ',')
  }
  /** The next column, leaving out those that only hold the sign in "60 | x | 40 | x | 40". */
  next(c: number, rows: number[]) {
    const sign = (k: number) => { let n = 0; return rows.every(r => { const v = this.at(r, k); return isBlank(v) || (typeof v === 'string' && /^\s*[x×*✕]\s*$/i.test(v) && ++n > 0) }) && n > 0 }
    do c++; while (c < this.width && sign(c))
    return c
  }
}

/** What may stand in such a row beside its figures: "Paletten:", "Pallet count: 5", "ölçüler cm", "KG". */
const NAMED = (v: string) => /:\s*$|\b(ges|gesamt|tot|total|top|toplam|summe)\b/.test(fold(v))
const BESIDE = (v: string) => { const f = fold(v).trim(); return /^[^a-z]*$|^\d[\d.,]* ?(m3|cbm|ldm)$/.test(f) || (NAMED(v) && f.length < 24) || isTotalLine(v) || UNITS[f] !== undefined || (SIZE.test(f) && !/\d/.test(f)) || (/^[^:\d]{2,24}: ?\d[\d.,]*\W*$/.test(f) && PACK.test(f)) }
/** "5 Pal. | | 5590 | | 2892", "Paletten: | 10 | Sendung kg: | 4939": at least one figure is the sum of all numbers
 *  above it, the others are as well or have a word of their own, and there is neither a name nor a size. */
function closings(s: Sheet, decimal: Decimal): Set<number> {
  const out = new Set<number>(), wide = Math.min(s.width, 64), zeros = () => Array.from({ length: wide }, () => ({ n: 0, sum: 0 })), all = zeros(), fills: number[] = []
  let group = zeros(), rows = 0, sized = 0
  s.g.rows.slice(0, 3000).forEach((row, r) => {
    const own = row.slice(0, wide).flatMap((v, c) => (isBlank(v) ? [] : [{ v, c, a: numberIn(v, decimal, true) }])), figures = own.filter(x => x.a && !x.a.percent), words = own.filter(x => typeof x.v === 'string' && !x.a)
    const usual = [...fills].sort((a, b) => a - b)[fills.length >> 1] ?? 0
    const adds = (x: { n: number; sum: number }, n: number) => x.n > 1 && Math.abs(x.sum - n) <= Math.max(0.011, x.sum * 0.0005)
    if (own.length < 2) { if (rows > 1 && usual > 2 && figures.length && (adds(all[own[0].c], figures[0].a!.n) || adds(group[own[0].c], figures[0].a!.n))) { out.add(r); group = zeros() } return }
    // "20 koli | | 1154" below names and sizes: how many packages, and how many pieces are in them.
    if (sized > 1 && own.length < usual - 1 && !words.length && figures.some(x => typeof x.v === 'string' && /^\d+ *\p{L}{2,}/u.test(x.v) && PACK.test(fold(x.v)))) { out.add(r); group = zeros(); return }
    if (rows > 1 && figures.length && own.length < usual && words.every(x => BESIDE(x.v as string)) && !own.some(x => sizeIn(x.v, decimal))) {
      const hits = figures.filter(x => adds(all[x.c], x.a!.n) || adds(group[x.c], x.a!.n)), counts = figures.filter(x => !hits.includes(x) && x.a!.n === rows && typeof x.v === 'string')
      if (hits.length && figures.length - hits.length - counts.length <= words.filter(x => NAMED(x.v as string)).length) { out.add(r); group = zeros(); return }
    }
    if (isTotal(s, r)) { group = zeros(); return }
    if (!figures.length) return
    if (own.some(x => sizeIn(x.v, decimal)?.n.length === 3)) sized++
    for (const x of figures) for (const to of [all[x.c], group[x.c]]) if (x.a!.n > 0) { to.n++; to.sum += x.a!.n }
    if (fills.length < 200) fills.push(own.length)
    rows++
  })
  return out
}

/** Turkish and German write 12,5 and English writes 12.5; the numbers themselves show it. */
function decimalOf(rows: Value[][], texts: string[]): { decimal: Decimal; either: boolean; milli?: boolean } {
  let comma = 0, dot = 0, open = 0, loose = 0, close = 0
  /** By column: the signs in "1.375", whole numbers such as 925, and whether there is any other figure. */
  const mixed = new Map<number, { sign: string; whole: number; other: boolean; zeros: boolean }>()
  const vote = (sign: string) => { if (sign === ',') comma++; else dot++ }
  // Article numbers such as "152.01" prove nothing.
  const roles = texts.map(t => (t ? meanings(t)[0]?.[0] : 'qty')), figures = roles.map(m => !!m && m !== 'name' && m !== 'more' && m !== 'range' && m !== 'stop')
  for (const r of rows.slice(0, 600)) for (let c = 0; c < r.length; c++) {
    const v = r[c]
    if (!figures[c]) continue
    if (typeof v === 'number' || /^\s*\d+\s*$/.test(String(v))) loose++
    if (typeof v === 'string' && /^\s*\d/.test(v)) {
      const own = mixed.get(c) ?? { sign: '', whole: 0, other: false, zeros: true }, sign = (/^\s*[1-9]\d{0,2}([.,])\d{3}(?![\d.,])/.exec(v) ?? /^\s*[1-9]\d{0,2}(?:([.,])\d{3})(?:(?!\1)([.,])000)(?!\d)/.exec(v)?.slice(1))?.[1]
      if (sign) own.other ||= !!own.sign && own.sign !== sign
      if (sign) { own.sign = sign; own.zeros &&= /^\s*[\d.,]+[.,]000(?!\d)/.test(v) || /^\s*\d+[.,]000(?!\d)/.test(v) }
      else if (/^\s*[1-9]\d\d(?![\d.,])/.test(v)) own.whole++
      else if (/^\s*\d+[.,]/.test(v)) own.other = true
      mixed.set(c, own)
    }
    if (typeof v !== 'string' || v.length > 40 || !/\d[.,]\d/.test(v)) continue
    for (const m of v.matchAll(/(?<![\d.,])\d+(?:[.,]\d+)+(?![\d.,])/g)) {
      const s = m[0], signs = s.replace(/\d/g, ''), last = signs[signs.length - 1], tail = s.length - s.lastIndexOf(last) - 1
      if (tail !== 3) loose++
      else if (roles[c] === 'volume' || hasSize(roles[c]!)) close++
      if (new Set(signs).size > 1) vote(last)
      else if (signs.length > 1) { if (tail === 3) vote(last === ',' ? '.' : ',') }
      else if (tail !== 3 || /^0|^\d{4,}/.test(s)) vote(last)
      else open++
    }
  }
  // "1.375, 1.030, 925": no decimals anywhere, so these are thousands.
  for (const { sign, whole, other } of mixed.values()) if (sign && whole && !other) vote(sign === ',' ? '.' : ',')
  // Nothing certain in the numbers: the language of the heading decides, or that of the cells.
  const spoken = texts.some(Boolean) ? texts.join(' ') : rows.slice(0, 40).flat().filter(v => typeof v === 'string').join(' ').replace(/\b(?:crates|boxes|each|ea|lbs?)\b/gi, 'item')
  const english = /\b(qty|quantity|weight|length|width|height|description|cartons?|ctns?|goods|size|item|pcs|pieces|pallets?|plts?|dims?|dimensions?|product|commodity|cargo|packages?|pkgs?|gross)\b/i.test(spoken) && !/gewicht|\bkolli|\bware|\bmenge|\banzahl|\bagirli[kg]|\badet|\bmiktar|\bpaletten|\bkisten/.test(fold(spoken))
  const decimal: Decimal = comma !== dot ? (comma > dot ? ',' : '.') : english ? '.' : ','
  // Nobody writes 80.000 for the length of a carton: here three decimals stand everywhere.
  if (close > 2 && !loose) return { decimal: `${decimal}000`, either: false }
  // "24,000" pieces beside "12,5 kg": who writes a comma before the decimals does not part thousands with it.
  const milli = [...mixed].some(([c, m]) => /^(qty|pieces|inner|parts)$/.test(roles[c] ?? '') && m.sign === decimal && m.zeros && !m.whole && !m.other)
  if (milli && decimal === ',' && !english) return { decimal: ',000', either: false }
  return { decimal, either: open > 0 && Math.min(comma, dot) * 4 >= Math.max(comma, dot), milli }
}

/** How unusual a piece of this size and weight is; 0 is an everyday carton. The middle is
 *  the median of 42 goods with published packing data: edge 430 mm, 232 kg/m³. Crates and machines
 *  have an edge of 1.4 m. */
const odd = (mm3: number, kg: number, usual = 232) => {
  const edge = Math.log10(mm3) / 3, mass = kg > 0 ? Math.log10((kg / mm3) * 1e9 / usual) : 0
  return Math.min(((edge - 2.634) / 0.5) ** 2, ((edge - 3.15) / 0.3) ** 2 + 0.6) + mass * mass
}
/** What a list costs in the guessing whose goods would fill several trailers. The middle one of its
 *  lines, in m³, stands for all: one with a slip of the pen must not decide. */
const huge = (lines: number[]) => { const m3 = lines.length ? lines.sort((a, b) => a - b)[(lines.length - 1) >> 1] * lines.length : 0; return m3 > 100 ? 3 * Math.log10(m3 / 100) ** 2 : 0 }

/** 80 × 120, 100 × 120 or 114 × 114 cm, in mm: the base of a pallet. */
const palletBase = (d: number[], f = 1) => { const [a, b] = d.slice(0, 2).sort((x, y) => x - y); return a * f >= 750 && a * f <= 1250 && b * f >= 950 && b * f <= 1300 }
/** Loaded pallets are heavier for their size than cartons: 333 kg/m³ is where road freight sees
 *  them as neither light nor heavy. */
const PALLET_MASS = 333
/** What a package weighs at most, in kg/m³. "Ağırlık" beside a number of packages is what one of them
 *  weighs, unless none could be that heavy: 12 cartons of 60x50x40 with 216 kg are 18 kg each. Stone
 *  and metal are heavier than anything else that travels in packages. */
const DENSE: [RegExp, number][] = [
  [/celik|demir\b|metal\b|kalip|\bmil(i|ler)?\b|\bflans|\bdisli|kulce|\bshafts?\b|\bgears?\b|\bmou?lds?\b|ingot|\bsac\b|bakir|rulman|civata|somun|dokum|kursun|\bsteel|\biron\b|copper|brass|bearing|\bbolts?\b|casting|stahl|eisen|kupfer|messing|\bguss|walzlager|schrauben/, 8000],
  [/beton|prefabrik|mermer|granit|\btas(i|lari)?\b|\bkaro|seramik|fayans|traverten|andezit|bazalt|marble|granite|\bstones?\b|concrete|\btiles?\b|precast|marmor|naturstein|fliesen|akü|\baku|batter/, 3000],
]
const heaviest = (name: string, pallet: boolean) => DENSE.find(d => d[0].test(fold(name)))?.[1] ?? (pallet ? 1500 : 1900)
/** What nobody loads, whatever it is: a pallet of eight tonnes, a carton heavier than iron. */
const absurd = (kg: number, density: number, name: string, pallet: boolean) => { const dense = DENSE.find(d => d[0].test(fold(name)))?.[1] ?? 0; return density > 12850 || (pallet ? kg > (dense ? 6000 : 3000) : !dense && density > 5000) }

/** How much a row looks like a heading, or the part of it between two columns. */
export const headingScore = (s: Sheet, r: number, from = 0, to = s.width) => {
  const best = new Map<Role, number>()
  let numbers = 0
  for (let c = from; c < to; c++) {
    const v = s.at(r, c)
    if (typeof v === 'number') { numbers++; continue }
    if (typeof v !== 'string' || v.length > 60) continue
    // "72 koli", "16 kg" and "je 28 kg" are figures, not words of a heading.
    if (/\d/.test(v) && ((/^\W*\d/.test(v) && (numberIn(v, ',') || sizeIn(v, ','))) || kiloIn(v, ',')?.unit)) { numbers++; continue }
    if (/\d{3,}|:\s*\S/.test(v) || ALONE.test(fold(v))) continue
    const m = meanings(v)[0]
    if (m) best.set(m[0], Math.max(best.get(m[0]) ?? 0, Math.min(5, m[1])))
  }
  const goods = [...best.keys()].some(k => k === 'qty' || k === 'pieces' || k === 'inner' || k === 'range' || k === 'volume' || hasSize(k) || hasWeight(k))
  return goods && best.size > 1 ? [...best.values()].reduce((a, b) => a + b, 0) - numbers * 4 : 0
}

/** The rows of the heading: the best one and its neighbours when it is written in several. */
function findHeading(s: Sheet, chosen?: number): number[] {
  const rows = s.g.rows, deep = Math.min(rows.length, 80)
  let base = chosen ?? -1
  if (chosen === undefined) {
    // Of several headings that are about as good the first one counts.
    const scores = Array.from({ length: deep }, (_, r) => headingScore(s, r)), top = Math.max(0, ...scores)
    if (top > 4.5) base = scores.findIndex(p => p > Math.max(4.5, top * 0.8))
    if (base < 0) {
      // Unknown words: a row of text above columns of numbers is a heading all the same.
      const isNumber = (r: number, c: number) => numberIn(s.at(r, c), ',') !== null
      for (let r = 0; r + 1 < deep && base < 0; r++) {
        const below = [...Array(s.width).keys()].filter(c => isNumber(r + 1, c) && (r + 2 >= rows.length || isNumber(r + 2, c)))
        if (below.length > 1 && below.every(c => { const v = s.at(r, c); return typeof v === 'string' && !isNumber(r, c) && !sizeIn(v, ',') && !/^\W*\d/.test(v) && !kiloIn(v, ',') }) && !rows.slice(0, r).some(row => row.some(v => sizeIn(v, ',')?.n.length === 3))) base = r
      }
      return base < 0 ? [] : [base]
    }
  }
  // A second row with units, the axes of a size or the other language belongs to it. A single
  // text such as "HAMBURG DEPO" or "KOLİLER" is the caption of the rows below.
  const part = (r: number) => {
    let words = 0
    const units = /^\W*(mm|cm|mt?|in|inch(es)?|inc|zoll|kg|kgs|lbs?|g|gr|t|ton|adet|pcs|ctns?|cbm|m3|stk|koli)\W*$/, own = (rows[r] ?? []).filter(v => v !== null), only = own.length === 1 ? String(own[0]) : ''
    if (only && !units.test(fold(only)) && (/\d/.test(only) || !meanings(only).some(([k]) => hasSize(k) || hasWeight(k)))) return false
    for (let c = 0; c < s.width; c++) {
      const v = rows[r]?.[c] ?? null
      if (v === null) continue
      if (typeof v !== 'string' || numberIn(v, ',') || sizeIn(v, ',') || v.length > 60 || /:\s*\S/.test(v)) return false
      if (meanings(v).length || units.test(fold(v))) words++
    }
    return words >= Math.max(1, own.length * 0.6)
  }
  const heading = [base]
  if (chosen === undefined && base > 0 && s.g.lines[base] - s.g.lines[base - 1] === 1 && rows[base - 1].filter(v => v !== null).length > 1 && !rows[base - 1].some(v => typeof v === 'string' && /:\s*$/.test(v)) && part(base - 1)) heading.unshift(base - 1)
  while (heading.length < 3 && part(heading[heading.length - 1] + 1)) heading.push(heading[heading.length - 1] + 1)
  return heading
}

interface Stat {
  n: number; num: number; whole: number; size: number; pair: number; range: number; kind: number; flag: number; words: number; distinct: number; run: boolean
  /** Shares of "480 koli", of "koli" alone, of warnings and of document numbers. */
  counted: number; bare: number; named: number; care: number; long: number
  /** Share of cells with sides in them, whether they can be read or not. */
  sides: number
  /** And of those with two weights in them. */
  both: number
  /** Share of "Profil 40x40": a word beside the sides. */
  called: number
  /** Share of texts with two figures or more that are neither a number nor a size. */
  several: number
  /** Share of "K-01", "HU 340017751", "SVP260441". */
  code: number
  /** Share of "Ø 59 x 89 cm", which leaves no side open. */
  round: number
  /** Share of "Palette 1", "Kiste 4", as long as no such value comes back further down. */
  which: number
}

/** The number of one package, one letter or two and figures. */
const CODE = /^\s*(?:\p{L}{1,3}[\s._/#-]*|\p{L}{4,6}[_/#-]+)\d[\d._/-]*\p{L}?\s*$|^\s*\d{8,20}\s*$/u
function statOf(s: Sheet, rows: number[], c: number, decimal: Decimal): Stat {
  const t = { n: 0, num: 0, whole: 0, size: 0, pair: 0, range: 0, kind: 0, flag: 0, words: 0, counted: 0, bare: 0, named: 0, care: 0, long: 0, sides: 0, both: 0, called: 0, several: 0, code: 0, round: 0, which: 0 }, seen = new Set<string>()
  let run = true, before = NaN, prior: Value = null, back = false
  for (const r of rows) {
    const v = s.at(r, c)
    if (isBlank(v)) continue
    t.n++
    if (v !== prior && seen.has(String(v))) back = true
    prior = v
    if (seen.size < 400) seen.add(String(v))
    const a = numberIn(v, decimal), d = a ? null : sizeIn(v, decimal)
    if (a && !a.percent) {
      t.num++
      if (Number.isInteger(a.n)) t.whole++
      if (!Number.isNaN(before) && a.n !== before + 1) run = false
      before = a.n
    } else run = false
    if (d) { if (d.n.length === 3) t.size++; else t.pair++; if (d.round && d.n.length === 2) t.round++ }
    if (isRange(v)) t.range++
    if (!a && kiloIn(v, decimal)) t.both++
    if (yes(v) !== null || turnIn(v)) t.flag++
    if (/^\d{6,}$/.test(String(v))) t.long++
    if (/\d\s*[x×*]\s*\d/i.test(String(v))) t.sides++
    if (d && /\p{L}{3}/u.test(String(v).replace(/\b(?:inch(?:es)?|zoll|inç)(?!\p{L})/giu, ''))) t.called++
    if (typeof v !== 'string' || d) continue
    if (!a && /\d\D+\d/.test(v)) t.several++
    const f = fold(v).trim(), pack = PACK.test(f)
    // "KLT 6428" is a kind of box, "HU 340017751" one of them.
    if (CODE.test(v) && !isRange(v) && !kindIn(f)) t.code++
    if (a) { if ((pack && !(a.unit && a.unit in WEIGHT_UNITS)) || /^\d+ ?x$|^x ?\d+$/.test(f)) t.counted++; continue }
    if (pack && /^\D{2,20}?(nr|no|#)?[ .:#-]*\d{1,3}$/.test(f)) t.which++
    else if (kindIn(f) && v.length < 24) t.kind++
    const rest = pack ? f.replace(PACK, '').replace(/\b(euro?|epal|ahsap|tahta|plastik|metal|celik|bos|dolu)\b|\W/g, ' ').trim() : ''
    if (pack && !rest) t.bare++
    // "Kiste Fräszentrum" is a name rather than a kind of package, "33 euro" and "Kiste 4" are not.
    if (/^[a-z]/.test(f) && /[a-z]{4}/.test(rest)) t.named++
    if (cares(f)) t.care++
    if (/\p{L}{2}/u.test(v)) t.words++
  }
  const k = Math.max(1, t.n), share = Object.fromEntries(Object.entries(t).map(([what, n]) => [what, n / k])) as typeof t
  if (back) { share.kind += share.which; share.which = 0 }
  return { ...share, n: t.n, whole: t.whole / Math.max(1, t.num), distinct: seen.size, run: run && t.n > 2 }
}

/** How well the cells of a column agree with a meaning, 0 to 1. */
function fit(role: Role, t: Stat): number {
  if (!t.n) return hasSize(role) || hasWeight(role) || role === 'qty' ? 0.5 : 0
  const numeric = t.num >= 0.4 ? 1 : t.num
  switch (role) {
    case 'name': return t.bare > 0.7 || t.care > 0.5 ? 0.15 : t.words + t.called >= 0.5 ? 1 : t.num > 0.8 ? 0.15 : 0.5
    case 'more': return 1
    case 'size': return Math.min(1, Math.max(t.size + t.pair * 0.7, t.sides * 0.3, t.several * 0.25))
    case 'qty': case 'pieces': case 'inner': case 'parts': return numeric * (t.whole > 0.8 ? 1 : 0.5)
    case 'range': return t.size > 0.5 ? 0 : t.which > 0.8 && t.n > 1 ? 1.4 : t.range > 0.2 ? 1.2 : t.pair > 0.5 ? 0 : t.run ? 0.9 : t.code > 0.8 && t.distinct >= Math.min(400, t.n * 0.95) ? 0.85 : t.num > 0.8 ? 0.5 : 0.3
    case 'stop': return t.long > 0.5 ? 0 : t.distinct <= 20 ? 1 : 0.4
    case 'kind': return t.kind * (t.named > 0.5 ? 0.5 : 1)
    case 'upright': case 'tilt': case 'floor': return t.flag > 0.5 ? 1 : 0.2
    case 'stack': return Math.max(t.flag, t.num) > 0.5 || t.words > 0 ? 1 : 0.2
    default: return hasWeight(role) && t.both >= 0.4 ? 1 : numeric
  }
}

const isAxis = (r: Role) => r === 'length' || r === 'width' || r === 'height'
const axisCount = (t: string) => AXES.filter(a => a[1].test(plainHead(t))).length

/** Works out the whole table. `chosen` is a row picked by the user as heading, -1 for none. */
export function understand(g: Grid, chosen?: number): Setup {
  const s = new Sheet(g), known = chosen === undefined ? g.known : undefined, heading = chosen === -1 || known ? [] : findHeading(s, chosen)
  const from = heading.length ? heading[heading.length - 1] + 1 : 0
  // "in" alone or in brackets is the unit, and no "in" as in "size in cm".
  // "Package size: length / width / height (cm)" above "Lg | Wd | Ht": the lower one names the column.
  const lines = (c: number) => { const all = [...new Set(heading.map(r => s.text(r, c)).filter(Boolean))], [first, second] = all; return all.length === 2 && axisCount(first) > 1 && axisOf(plainHead(second)) ? [second, /\b(mm|cm|m|inch(es)?|zoll)\b/i.exec(first)?.[0] ?? ''].filter(Boolean) : all }
  const texts = [...Array(s.width).keys()].map(c => lines(c).join(' | ').replace(/([([|/]\s*|^\s*)in\.?(?=\s*(?:[)\]|]|$))/gi, '$1inch').replaceAll(' | ', ' '))
  const above = g.rows.slice(0, heading[0] ?? 0).flat().filter(v => typeof v === 'string').map(v => fold(v as string)).join(' | ')
  /** What stands alone in a row of its own below the table. */
  const under = g.rows.slice(from + 1).flatMap(row => { const own = row.filter(v => !isBlank(v)); return own.length === 1 && typeof own[0] === 'string' && own[0].length < 160 ? [fold(own[0])] : [] }).slice(-12).join(' | ')
  // "Top kg" is the sum, but beside "Top çapı" and "Top sayısı" the weight of one roll of cloth.
  if (texts.some(t => /\btop (sayi|aded|eni?\b|cap|boy)/.test(plainHead(t)))) texts.forEach((t, c) => { texts[c] = t.replace(/\btop\b/i, 'rulo') })
  // In "E, B, Y" and "B, En, Yük" the B is the length (boy), in "L, B, H" the width (Breite).
  const letters = texts.map(t => plainHead(t).split(' ').filter(w => !(w in UNITS && w.length > 1)).pop() ?? '')
  if (letters.some(l => /^(e|g|en|eni|genislik)$/.test(l))) letters.forEach((l, c) => { if (l === 'b') texts[c] = texts[c].replace(/\bb\b/i, 'boy') })
  const { decimal, either, milli } = known ? { decimal: ',' as const, either: false, milli: false } : decimalOf(g.rows.slice(from), texts)
  /** "Ölçüler cm, ağırlıklar kg.": a line without a single figure tells nothing about the columns. */
  const figured = (r: number) => Array.from({ length: s.width }, (_, c) => s.at(r, c)).some(v => typeof v === 'number' || /\d/.test(String(v ?? '')))
  const goods: number[] = [], sized = known?.flatMap((c, k) => (hasSize(c.role) ? [k] : [])) ?? []
  for (let r = from; r < g.rows.length && goods.length < 300; r++) if (known ? sized.some(c => s.at(r, c) !== null) : !isTotal(s, r) && !s.closes(r, decimal) && !s.across(r) && !s.off(r) && figured(r) && (!heading.length || !s.aside(r))) goods.push(r)
  if (known) {
    const setup: Setup = { heading, columns: known.map((c, i) => (hasSize(c.role) ? { ...c, unit: commonUnit(s, goods, i, decimal, SIZE_UNITS) } : { ...c })), decimal, either, order: [0, 1, 2], inside: false, measure: -1 }
    settle(s, goods, setup, texts)
    return setup
  }
  const stats = texts.map((_, c) => statOf(s, goods, c, decimal))
  // "120 | 80 | 85 | CM | 740 | KG": these hold nothing but the unit of what stands in front of them.
  const own = texts.map((_, c) => {
    const unit = c ? unitColumn(s, goods, c) : undefined, role = unit && meanings(texts[c - 1])[0]?.[0]
    return role && (unit in SIZE_UNITS ? hasSize(role) : hasWeight(role)) ? unit : undefined
  })
  own.forEach((unit, c) => { if (unit) stats[c] = { ...stats[c], n: 0, care: 0, words: 0, kind: 0 } })
  const columns: Column[] = texts.map(() => ({ role: 'skip' }))
  const taken = (r: Role) => columns.some(c => c.role === r), where = (r: Role) => columns.findIndex(c => c.role === r)

  // A heading "Koli Ölçüsü" over three columns of numbers names all three.
  // "En-Boy-Yükseklik" says in which order.
  texts.forEach((t, c) => {
    if (!t || meanings(t)[0]?.[0] !== 'size' || stats[c].num < 0.6 || c + 2 >= s.width || ![0, 3].includes(axisCount(t)) || taken('length')) return
    // "SIZE / PCS PER CTN" above S, M, L, XL beside a column with 58x40x30.
    if (texts.some((u, k) => stats[k].size >= 0.8 && meanings(u)[0]?.[0] === 'size')) return
    const second = s.next(c, goods), three = [c, second, s.next(second, goods)], order = axisCount(t) ? orderIn(t) : [0, 1, 2]
    if (three.every(k => stats[k]?.num >= 0.6 && (texts[k] === '' || texts[k] === t))) (['length', 'width', 'height'] as const).forEach((role, k) => { columns[three[order[k]]] = { role } })
  })
  const heads = texts.map(plainHead), levels = heads.map(levelOf)
  let claims: [number, number, Role][] = []
  const sideOf = (h: string) => AXES.filter(a => a[1].test(h)).map(a => a[0]), THICK = /\b(kalinli[kg]i?|thickness|dicke|starke)\b/
  texts.forEach((t, c) => {
    if (!t || own[c] || columns[c].role !== 'skip') return
    let said = meanings(t)
    // "Dicke" beside "Höhe" is the width; "Kalınlık / En", "Depth/Height" and "Ø / B" above plain numbers
    // are the side that no other column has.
    const names = stats[c].num > 0.6 ? [...sideOf(heads[c]), ...(/(^| )o (?=\/)/.test(heads[c]) ? ['across'] : [])] : [], thick = names.length === 1 && THICK.test(heads[c])
    if (names.length > 1 || thick || (names.length === 1 && /^o \/ \w/.test(heads[c]))) {
      const others = heads.flatMap((h, k) => (k === c || !(stats[k].num > 0.6) || THICK.test(h) ? [] : meanings(texts[k])[0]?.[0] ?? [])), open = (['width', 'height', 'length'] as const).filter(a => !others.includes(a))
      const mine = open.find(a => !thick && names.includes(a)) ?? (others.includes('height') || !thick ? open[0] : undefined)
      if (mine && (open.length === 1 || !thick)) said = [[mine, 5]]
    }
    // "Palet" above 1, 2, 3 at the beginning of the rows says which pallet it is, not how many, and
    // above 1, 2, 3, 4 it does so anywhere.
    const first = goods.filter(r => s.origin(r, c) === r && !isBlank(s.at(r, c))), of = first.length < goods.length && first.length > 1 ? first : goods
    const running = of.filter((r, i) => numberIn(s.at(r, c), decimal)?.n === i + 1).length
    const which = said.some(([r]) => r === 'range') && of.length > 1 && (running === of.length || (running > 3 && running === of.length - 1)) && (running > 3 || of !== goods || stats.slice(0, c).every(x => x.words < 0.5 && x.size < 0.5))
    if (which && running === of.length) stats[c].run = true
    for (const [role, score] of said) claims.push([score * (which ? (role === 'qty' ? 0.5 : role === 'range' ? 2 : 1) : 1) * fit(role, stats[c]) - c * 0.001, c, role])
    // The cells can say more than the heading: "480 koli" under "Ambalaj", "PALET" under "Cinsi".
    if (stats[c].counted > 0.6 && !['inner', 'pieces'].includes(said[0]?.[0])) claims.push([5, c, 'qty'])
    if (stats[c].bare > 0.7) claims.push([4, c, 'kind'])
    // "No." above 1, 2, 9, 1, 6 counts, above 1, 2, 3 it numbers.
    if (/^(no|nr|num|number|#)$/.test(heads[c]) && stats[c].num > 0.9 && stats[c].whole > 0.95 && goods.map(r => numberIn(s.at(r, c), decimal)?.n ?? 0).filter(n => n > 0).some((n, i, all) => i > 0 && n <= all[i - 1])) claims.push([2.6, c, 'qty'])
  })
  // "Adet | Yüklenen | Dışarıda kalan": how many there are, not how many went along.
  if (heads.some(h => LEFT.test(h))) for (const k of claims) if (k[2] === 'qty' && (DONE.test(heads[k[1]]) || LEFT.test(heads[k[1]]))) k[0] *= 0.5
  // "Oyuncak | … | Açıklama": beside a column of names a remark is no name.
  const names = (c: number) => heads[c] !== '' && stats[c].words + stats[c].called >= 0.6 && stats[c].bare < 0.5 && stats[c].kind < 0.5 && stats[c].code < 0.5 && !NEVER.test(heads[c]) && !meanings(texts[c]).length
  for (const k of claims) if (k[2] === 'name' && /aciklama|\bdesc\b|\bdetails?\b/.test(heads[k[1]]) && heads.some((_, c) => c < k[1] && names(c) && stats[c].distinct >= stats[k[1]].distinct)) k[0] = 0
  // Hidden columns are only asked where the visible ones are silent.
  const away = new Set(g.hiddenColumns), needed: ((r: Role) => boolean)[] = [hasSize, hasWeight, r => r === 'qty' || r === 'pieces' || r === 'range', r => r === 'name']
  const silent = needed.filter(is => !claims.some(k => k[0] > 0.8 && is(k[2]) && !away.has(k[1])))
  claims = claims.filter(k => !away.has(k[1]) || silent.some(is => is(k[2])))
  // One letter alone is a side only next to another side: S, M, L, XL are sizes of clothes.
  const sides = new Set(claims.filter(k => isAxis(k[2])).map(k => k[2])).size
  if (sides < 2) for (const k of claims) if (isAxis(k[2]) && /^[a-z]$/.test(heads[k[1]])) k[0] = 0
  const level = levelIn(s, goods, claims, heads, levels, decimal)
  for (const k of claims) if (levels[k[1]] && level && k[2] !== 'kind') k[0] += levels[k[1]] === level ? 0.5 : -6
  prove(s, from, goods, claims, decimal)
  claims.sort((a, b) => b[0] - a[0])
  const three = taken('length') || (['length', 'width', 'height'] as const).every(a => claims.some(k => k[2] === a && k[0] > 2))
  // "Länge" beside "Bund B x H"
  const flat = claims.find(k => k[2] === 'size' && k[0] > 0.8)?.[1], pair = flat !== undefined && stats[flat].pair > 0.6 ? pairIn(texts[flat]) : null
  for (const [score, c, role] of claims) {
    if (score < 0.8 || role === 'more' || columns[c].role !== 'skip' || taken(role)) continue
    // Three separate columns say more than one cell with some of the sizes.
    if (role === 'size' && (three || (taken('length') && taken('across'))) && stats[c].size < 0.9) continue
    if (role === 'across' && taken('size')) continue
    if (isAxis(role) && role !== 'height' && taken('size') && !three && !(pair && pair[role === 'length' ? 0 : 1] < 0)) continue
    columns[c] = { role }
  }
  if (taken('size') && three) for (const c of columns) if (isAxis(c.role)) c.role = 'skip'

  // "Läge | Breit | Hoch", "Lg. | Br. | Hö.": of three columns side by side one or two are understood.
  const SIDES = ['length', 'width', 'height'] as const, unknown = (c: number) => columns[c].role === 'skip' && !own[c] && stats[c].num >= 0.8 && heads[c] !== '' && !meanings(texts[c]).length && !NEVER.test(heads[c]) && !/[€$£₺¥]/.test(texts[c])
  if (!taken('size') && !taken('across')) for (let c = 0; c + 2 < s.width; c++) {
    const second = s.next(c, goods), group = [c, second, s.next(second, goods)], left = SIDES.filter(a => !taken(a))
    if (!group.every(k => k < s.width && (isAxis(columns[k].role) || unknown(k))) || !left.length || left.length > 2 || group.filter(unknown).length !== left.length) continue
    group.filter(unknown).forEach((k, i) => { columns[k] = { role: left[i] } })
    break
  }
  // A body with a diameter has one more side: "Cable length (m)" is what is wound on it.
  if (taken('across') && taken('length') && (taken('width') || taken('height')) && goods.filter(r => (['across', 'length'] as const).every(k => (numberIn(s.at(r, where(k)), decimal)?.n ?? 0) > 0)).length > goods.length * 0.6) columns[where('length')] = { role: 'skip' }
  // What an empty crate weighs is its weight where nothing else is said: a list of empties.
  if (!columns.some(c => hasWeight(c.role))) {
    const c = heads.findIndex((h, k) => columns[k].role === 'skip' && stats[k].num >= 0.8 && /leergewicht|\btar[ae]\b|\bdara(si)?\b|\bbos agirli|empty weight/.test(h))
    if (c >= 0) columns[c] = { role: 'gross' }
  }

  for (const c of away) if (columns[c]?.role === 'skip') stats[c] = { ...stats[c], n: 0, care: 0 }
  guessColumns(s, goods, columns, stats, texts, decimal)

  const count = (r: number, c: number) => numberIn(s.at(r, c), decimal, true)?.n ?? 0
  let range = where('range')
  if (range >= 0) {
    const of = goods.flatMap(r => { const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(s.at(r, range) ?? '')); return m ? [[Number(m[1]), Number(m[2])]] : [] })
    const begins = of.filter(([n]) => n === 1).length, sets = begins > 0 && of.length > goods.length * 0.6 && of.every(([n, all], i) => n <= all && (n === 1 || (n === of[i - 1]?.[0] + 1 && all === of[i - 1][1])))
    // "1/4, 2/4, 3/4, 4/4, 1/1": the packages of a set. The quantity counts the sets.
    if (sets && (begins > 1 || !ID.test(heads[range])) && taken('qty')) { columns[range] = { role: 'more' }; range = -1 }
    else if (of.length > 1 && new Set(of.map(m => m[1])).size === 1) columns[range].of = true
    // First and last carton number in two columns under one heading.
    else if (!taken('until') && stats[range].num >= 0.6) {
      const c = [range + 1, range + 2].find(k => columns[k]?.role === 'skip' && (!texts[k] || texts[k] === texts[range]) && stats[k].num >= 0.6 && goods.every(r => !count(r, k) || count(r, k) >= count(r, range)))
      if (c !== undefined) columns[c] = { role: 'until' }
    }
  }
  const qty = where('qty'), inner = where('inner'), pieces = where('pieces')
  const ids = range < 0 ? [] : goods.filter(r => s.origin(r, range) === r && !isBlank(s.at(r, range))).map(r => s.at(r, range)), alone = ids.length > 1 && new Set(ids).size === ids.length && ids.every(v => rangeIn(v) === 1)
  // "B-1", "B-2", "GB 0412": every row is a package of its own. So is what one pallet number, one size
  // and one weight stand beside in merged cells.
  // "PLT 1 | 48 ctns | 45x35x25" with another line of cartons below: these are not the sizes of the pallets.
  const within = range >= 0 && goods.some(r => (isBlank(s.at(r, range)) || s.origin(r, range) < r) && columns.some((c, k) => hasSize(c.role) && !isBlank(s.g.rows[r][k])))
  const numbers = alone && !within && ids.length >= goods.length * 0.6 && ids.every(v => typeof v === 'string' && (/[a-z]/i.test(v) || v.length > 7))
  const joined = alone && goods.some(r => s.origin(r, range) < r) && goods.every(r => s.origin(r, range) === r || columns.every((c, k) => !hasSize(c.role) || s.origin(r, k) < r))
  /** What the sum below the weights adds up: the rows as they stand, or each as often as this column says. */
  const adds = (n: number): 'rows' | 'pieces' | undefined => {
    const w = (['gross', 'net'] as const).map(where).find(c => c >= 0) ?? -1, value = (r: number) => numberIn(s.at(r, w), decimal)?.n ?? 0
    if (w < 0) return undefined
    const own = goods.filter(r => s.origin(r, w) === r), once = own.reduce((a, r) => a + value(r), 0), often = own.reduce((a, r) => a + value(r) * count(r, n), 0), said = g.rows.flatMap((_, r) => (r > (goods[0] ?? 0) && (isTotal(s, r) || s.closes(r, decimal)) ? [value(r)] : []))
    const is = (sum: number) => said.some(v => v > 0 && Math.abs(v - sum) < sum * 0.002)
    return Math.abs(once - often) < once * 0.01 ? undefined : is(often) ? 'pieces' : is(once) ? 'rows' : undefined
  }
  // "Adet | Paket/ürün": the quantity counts wardrobes, unless it is what both come to.
  if (taken('parts') && qty >= 0 && !taken('pieces') && !PACK.test(heads[qty])) columns[qty].role = 'pieces'
  const level2 = (c: number) => levels[c] || (/\b(sscc|nve|hu|lpn|le|handling unit|ladeeinheit|licen[cs]e plate)\b/.test(heads[c]) ? 'pallet' : '')
  const apart = range >= 0 && qty >= 0 && level2(range) !== '' && levels[qty] !== '' && level2(range) !== levels[qty]
  // "Kiste K-04 | Stk 2": there are two of it if the sum below says so.
  if (qty < 0 && pieces >= 0 && inner < 0 && numbers && adds(pieces) === 'pieces') { columns[pieces].role = 'qty'; columns[range].role = 'more' }
  if (qty >= 0 && !taken('pieces') && !taken('parts') && (!PACK.test(heads[qty]) || (apart && (numbers || joined))) && !(numbers && adds(qty) === 'pieces')) {
    // "Adet" next to carton numbers or next to pieces per carton counts the products.
    const cartons = goods.filter(r => count(r, qty) > 0 && s.origin(r, qty) === r), counted = stats[qty].counted > 0.6
    const byRange = !counted && range >= 0 && (stats[range].range > 0.2 || stats[range].run || taken('until') || numbers || joined) && cartons.some(r => count(r, qty) !== numbered(s, r, { columns, decimal }))
    const pairs = inner >= 0 ? cartons.filter(r => count(r, inner) > 0) : []
    const byInner = pairs.some(r => count(r, inner) > 1) && pairs.every(r => count(r, qty) >= count(r, inner)) && pairs.filter(r => count(r, qty) % count(r, inner) === 0).length >= pairs.length * 0.9
    if (byRange || byInner) columns[qty].role = 'pieces'
  }
  // Codes and colours join the name when the names alone repeat.
  const name = where('name')
  if (name >= 0) {
    const key = (list: number[]) => new Set(goods.map(r => list.map(c => s.at(r, c)).join('|'))).size
    const list = [name]
    for (const [score, c, role] of claims) {
      if (role !== 'more' || score <= 1 || columns[c].role !== 'skip' || stats[c].size + stats[c].pair >= 0.5) continue
      if (key(list) < goods.length * 0.9 && key([...list, c]) > key(list) * 1.1) { columns[c] = { role }; list.push(c) }
    }
  }

  if (!taken('care')) { const c = stats.findIndex((t, k) => t.care > 0 && columns[k].role === 'skip'); if (c >= 0) columns[c] = { role: 'care' } }

  const size = where('size')
  const setup: Setup = {
    heading, columns, decimal, either, order: size < 0 ? [0, 1, 2] : (stats[size].pair > 0.6 ? pairIn(texts[size]) : null) ?? orderIn(texts[size]),
    inside: columns.some((c, i) => hasSize(c.role) && /\b(ic|inner|inside|internal)\b|innen/.test(heads[i])),
    // "Menge | ME | Kolli": 150 m of pipe in three packages.
    measure: heads.findIndex((h, c) => MEASURE.test(h) && !own[c] && !(where('qty') >= 0 && where('qty') !== c - 1 && PACK.test(heads[where('qty')]))),
  }
  /** The unit in the next column but two, if it is one of these. */
  const next = (c: number, all: object) => own.slice(c + 1, c + 4).find(u => u && u in all)
  // "Ölçüler cm cinsindendir" in the lines above the table, "Dimensions in inches" below it. "Plaka
  // ölçüsü 1500 x 3000 mm" speaks of other goods.
  const spoken = sizeUnitIn(/(olcu|ebat|boyut|dimension|\bdims\b|masse|abmess|sizes?)[^|\d]{0,40}?\b(mm|cm|m|inch(?:es)?|zoll|inc)\b/.exec(`${above} | ${under}`)?.[2] ?? '')
  // "All weights in lbs", "Weight unit: LBS", "Units: IN, LB", but not "Total weight (tons): 5"
  const weighed = weightUnitIn(/\b(?:all weights?|weights? (?:are )?(?:in|unit)|agirlik(?:lar)?(?: birimi)?|gewichte?(?: in|seinheit)?|units?|birim(?:ler|i)?|einheiten)\b[^|\d]{0,24}?(?:\| ?)?\b(kgs?|lbs?|pounds?|gramm?|tons?|tonnen|tonnes)\b(?! ?\)? ?[:=]| ?\|? ?\d)/.exec(`${above} | ${under}`)?.[1] ?? '')
  columns.forEach((c, i) => {
    const h = heads[i]
    if (c.role === 'size' && ACROSS.test(h)) c.round = true
    if (c.role === 'across' && /makara|\bkablo|\bcables?\b|\bkabel|trommel|\bspools?\b/.test(`${heads.join(' | ')} | ${above}`)) c.rim = true
    if (hasSize(c.role)) c.unit = sizeUnitIn(h) ?? commonUnit(s, goods, i, decimal, SIZE_UNITS) ?? (next(i, SIZE_UNITS) as SizeUnit | undefined) ?? spoken
    else if (hasWeight(c.role)) c.unit = weightUnitIn(h) ?? commonUnit(s, goods, i, decimal, WEIGHT_UNITS) ?? (next(i, WEIGHT_UNITS) as WeightUnit | undefined) ?? weighed
    else if (c.role === 'stack' && /istiflenmez|istiflenemez|nicht stapel|non ?stack|not stack/.test(h)) c.not = true
  })
  const sizes = columns.filter(c => hasSize(c.role)), shared = new Set(sizes.map(c => c.unit).filter(Boolean))
  if (shared.size === 1) for (const c of sizes) c.unit ??= [...shared][0]
  shareWeightUnit(s, goods, setup)
  // "Weight per pallet" beside the table answers what the heading leaves open.
  if (/(?:agirlik\w*|weights?|gewichte?)\b[^|.]{0,30}?(?:(?:palet|koli|kasa|sandik|adet|parca|birim|kap|varil|rulo) ?bas|\bbirim\b|\bper (?:pallet|plt|carton|ctn|case|crate|piece|pc|unit|package|item|drum|roll)|\beach\b|\b(?:je|pro) (?:palette|karton|kiste|stuck|packstuck|kolli|einheit|rolle|fass))/.test(`${above} | ${under}`)) for (const c of columns) if (c.role === 'gross' || c.role === 'net') c.each = true
  const plain = columns.map(c => ({ ...c }))
  settle(s, goods, setup, texts)
  balance(s, goods, setup)
  // "24.000" from an English system is 24, from a Turkish hand 24 thousand: nobody asks about a hundred lorries.
  const room = (x: Setup) => goods.reduce((sum, r) => { const d = sizeOf((r, c) => s.at(r, c), r, x); return sum + (d ? (d[0] * d[1] * d[2] * quantity(s, r, x)) / 1e9 : 0) }, 0)
  if (milli && room(setup) > 100) {
    const other: Setup = { ...setup, columns: plain, decimal: `${decimal[0] as ',' | '.'}000`, either: true }
    settle(s, goods, other, texts)
    balance(s, goods, other)
    return other
  }
  return setup
}

/** The unit that every cell of a column names, and nothing else. */
function unitColumn(s: Sheet, rows: number[], c: number): SizeUnit | WeightUnit | undefined {
  let unit: SizeUnit | WeightUnit | undefined, n = 0
  for (const r of rows) {
    const v = s.at(r, c)
    if (isBlank(v)) continue
    const own = typeof v === 'string' ? UNITS[fold(v).trim().replace(/\.$/, '')] : undefined
    if (!own || (unit && own !== unit)) return undefined
    unit = own; n++
  }
  return n && n * 2 >= rows.length ? unit : undefined
}

/** A unit named at one weight column holds for those that name none, as far as the figures
 *  allow: a total in tonnes beside cartons in kilograms stays that, and so do cartons in grams
 *  beside a total in kilograms. */
function shareWeightUnit(s: Sheet, rows: number[], setup: Setup) {
  const { columns, decimal } = setup
  const named = new Set(columns.flatMap(c => (hasWeight(c.role) && c.role !== 'topLoad' && c.unit ? [c.unit as WeightUnit] : [])))
  if (named.size !== 1) return
  const [unit] = named
  const units = [...new Set<WeightUnit>([unit, 'kg', 'g', 't'])]
  columns.forEach((c, i) => {
    if (!hasWeight(c.role) || c.unit) return
    // A load on top is never told in grams, and hardly ever in tonnes.
    if (c.role === 'topLoad') { if (unit === 'lb') c.unit = unit; return }
    const line = c.role === 'grossAll' || c.role === 'netAll', net = c.role === 'net' || c.role === 'netAll'
    // What the figures can be held against: one carton against the whole line, and where there
    // is no such column, gross against net. Gross with gross first.
    const others: Role[] = line ? ['gross', 'net'] : ['grossAll', 'netAll']
    if (net) others.reverse()
    if (!line) others.push(net ? 'gross' : 'net')
    const beside = others.map(r => columns.findIndex(k => k.role === r && k.unit)).find(k => k >= 0)
    const pair = !line && beside !== undefined && (columns[beside].role === 'gross' || columns[beside].role === 'net')
    const hits = units.map(() => 0)
    let compared = 0
    for (const r of beside === undefined ? [] : rows.slice(0, 200)) {
      const q = pair ? 1 : quantity(s, r, setup), mine = numberIn(s.at(r, i), decimal), theirs = numberIn(s.at(r, beside!), decimal)
      if (!(q > 0 && mine && mine.n > 0 && theirs && theirs.n > 0)) continue
      const known = theirs.n * WEIGHT_UNITS[(theirs.unit ?? columns[beside!].unit) as WeightUnit]
      compared++
      units.forEach((u, k) => {
        const kg = mine.n * WEIGHT_UNITS[u]
        // A packed carton weighs from about its contents to a few times that. One times the
        // number is the line, whichever of the two this column holds.
        const gross = net ? known / kg : kg / known
        if (pair ? gross > 0.9 && gross < 3 : Math.abs(Math.log(line ? (known * q) / kg : (kg * q) / known)) < 0.3) hits[k]++
      })
    }
    const most = Math.max(...hits)
    if (most) c.unit = units[hits.indexOf(most)]
    // Where the figures fit no unit, one carton is left to the guess of `settle`, unless the
    // list is in pounds. With nothing to hold them against they are taken on trust, but never
    // one carton in tonnes.
    else if (line || (compared ? unit === 'lb' : unit !== 't')) c.unit = unit
  })
}

/** Where several columns could be the quantity, such as "Koli Adet" and "Koli Sayısı", the total
 *  lines and the carton numbers show which one counts the cartons. */
function prove(s: Sheet, from: number, rows: number[], claims: [number, number, Role][], decimal: Decimal) {
  const rivals = claims.filter(k => k[2] === 'qty' && k[0] > 2.5)
  if (rivals.length < 2) return
  const best = (r: Role) => claims.filter(k => k[2] === r && k[0] > 0.8).sort((a, b) => b[0] - a[0])[0]?.[1] ?? -1
  const range = best('range'), until = best('until'), columns = Array.from({ length: s.width }, (_, c): Column => ({ role: c === range ? 'range' : c === until ? 'until' : 'skip' }))
  for (const k of rivals) {
    const count = (r: number) => numberIn(s.g.rows[r][k[1]] ?? null, decimal, true)?.n ?? 0
    let group = 0, all = 0, sums = 0
    for (let r = from; r < Math.min(s.g.rows.length, from + 2000); r++) {
      const n = count(r)
      if (!n) continue
      if (isTotal(s, r)) { sums += n === group || n === all ? 1 : -1; group = 0 } else { group += n; all += n }
    }
    if (sums > 0) k[0] += 1.5
    if (range >= 0 && rows.filter(r => count(r) > 0 && count(r) === numbered(s, r, { columns, decimal })).length > rows.length * 0.6) k[0] += 1.5
  }
}

/** A list may describe pallets and the cartons on them. The level that has both a size and a
 *  number is the one to load; without words for it the base of the pieces tells pallets. */
function levelIn(s: Sheet, rows: number[], claims: [number, number, Role][], heads: string[], levels: string[], decimal: Decimal): string {
  const said = (is: (r: Role) => boolean) => new Set(claims.filter(k => k[0] > 1.5 && is(k[2])).map(k => levels[k[1]]))
  const sizes = said(hasSize), counts = said(r => r === 'qty' || r === 'range')
  // "Kolli" beside "Paletten" are the packages on them.
  if (counts.has('pallet') && !counts.has('carton')) for (const [score, c, role] of claims) if (role === 'qty' && score > 1.5 && !levels[c] && /\b(kolli|coll?i|kap(lar)?|packstucke?|packages?|pkgs?)\b/.test(heads[c])) { levels[c] = 'carton'; counts.add('carton') }
  const both = ['pallet', 'carton'].find(l => sizes.has(l) && counts.has(l)) ?? ['pallet', 'carton'].find(l => sizes.has(l))
  if (both || !counts.has('pallet') || !counts.has('carton')) return both ?? ''
  const best = (r: Role) => claims.filter(k => k[2] === r && k[0] > 0.8).sort((a, b) => b[0] - a[0])[0]?.[1] ?? -1
  const size = best('size'), length = best('length'), width = best('width')
  const bases = rows.slice(0, 60).map(r => (size >= 0 ? (sizeIn(s.at(r, size), decimal)?.n ?? []) : [numberIn(s.at(r, length), decimal)?.n ?? 0, numberIn(s.at(r, width), decimal)?.n ?? 0]).slice(0, 2).sort((a, b) => a - b))
  const pallets = bases.filter(b => [1, 10, 1000, 25.4].some(f => palletBase(b, f))).length
  return pallets * 2 > bases.length ? 'pallet' : 'carton'
}

/** The unit most cells of a column carry themselves. */
function commonUnit<U extends string>(s: Sheet, rows: number[], c: number, decimal: Decimal, all: Record<U, number>): U | undefined {
  const votes = new Map<string, number>()
  let n = 0
  for (const r of rows) {
    const v = s.at(r, c)
    if (isBlank(v)) continue
    n++
    const unit = numberIn(v, decimal)?.unit ?? sizeIn(v, decimal)?.unit ?? kiloIn(v, decimal)?.unit
    if (unit && unit in all) votes.set(unit, (votes.get(unit) ?? 0) + 1)
  }
  for (const [u, k] of votes) if (k * 2 > n) return u as U
  return undefined
}

// What a number may be where no heading says so: every figure below is minus the logarithm of how
// likely it is, so that they add up. Lists made up of ordinary goods in test/table-guess.test.ts
// show how often the sum is right.
/** A number that scatters around a middle, both in decades. */
const rare = (x: number, middle: number, spread: number) => ((Math.log10(x) - middle) / spread) ** 2 / 2 + Math.log(spread)
const five = (x: number) => Math.abs(x / 5 - Math.round(x / 5)) < 1e-6
/** Three sides, written in a unit of f mm: cartons, pallets, then crates, machines and furniture. Most
 *  sides are multiples of five, the longer one of the base comes first, and hardly any has
 *  decimals but in metres. */
const asSize = (d: number[], f: number, m3: number) => {
  const edge = Math.cbrt(m3) * 1000, base = palletBase(d, f), long = Math.max(...d) / Math.min(...d)
  return Math.min(rare(edge, 2.63, 0.2), rare(edge, 3.15, 0.3) + 1, base && d[2] * f >= 500 && d[2] * f <= 2700 ? -1 : Infinity) + Math.min(2, 1.5 * Math.log10(long) ** 2)
    + (d[0] < d[1] && !base ? 0.3 : 0) + d.reduce((sum, e) => sum + (five(f === 1000 ? e * 100 : e) ? 0.36 : 1.2) + (f < 1000 && e % 1 ? 2.7 : 0), 0)
}
/** A quantity: the smaller the piece the more of them, some 5 m³ to a line. */
const asCount = (n: number, m3: number) => (n > 0 ? rare(n, m3 ? Math.min(2.2, Math.max(0.2, 0.7 - Math.log10(m3))) : 1.3, 0.7) + (five(n) ? 0.8 : 0.6) : 1.5)
/** The weight of one piece in kg, written as the number v: that of cartons, or of a loaded pallet. */
const asWeight = (kg: number, v: number, m3: number, pallet: boolean) =>
  (kg > 0 ? (m3 ? Math.min(rare(kg / m3, 2.365, 0.35), pallet ? rare(kg / m3, 2.52, 0.3) : Infinity) : rare(kg, 1.6, 0.9)) + (v % 1 ? 1 : five(v) ? 1.5 : 0.9) : 1.5)

/** Fills in what the heading left open, going by the numbers alone. */
function guessColumns(s: Sheet, rows: number[], columns: Column[], stats: Stat[], texts: string[], decimal: Decimal) {
  const has = (...r: Role[]) => columns.some(c => r.includes(c.role))
  const free = (c: number) => columns[c].role === 'skip' && stats[c].n > 0 && !(texts[c] && (NEVER.test(plainHead(texts[c])) || meanings(texts[c]).length))
  const every = columns.map((_, c) => c)
  if (!has('name', 'more')) {
    // Without a known heading the column with the most different words is the name.
    // "KK-1, KK-2" and "MM, CM" are none beside real ones.
    const plain = (c: number) => (stats[c].code > 0.5 ? 1 : 0), units = (c: number) => rows.every(r => { const v = s.at(r, c); return isBlank(v) || UNITS[fold(String(v)).trim()] !== undefined })
    const names = every.filter(c => free(c) && stats[c].words + stats[c].called >= 0.6 && stats[c].bare < 0.7 && !units(c)).sort((a, b) => plain(a) - plain(b) || stats[b].distinct - stats[a].distinct || a - b)
    // Colours or codes are names when there is nothing else; a groupage list only has senders.
    const idle = every.filter(c => columns[c].role === 'skip' && stats[c].n > 0), said = (c: number) => meanings(texts[c])[0]
    const c = names[0] ?? idle.find(c => said(c)?.[0] === 'more' && said(c)[1] > 2) ?? idle.find(c => stats[c].words + stats[c].called >= 0.6 && stats[c].bare < 0.5 && stats[c].kind < 0.5 && stats[c].distinct > 1 && ['kind', 'more', 'size'].includes(said(c)?.[0]) && !units(c)) ?? idle.find(c => stats[c].words >= 0.6 && WHO.test(plainHead(texts[c]))) ?? every.find(c => columns[c].role === 'kind' && said(c)?.[0] === 'name')
    if (c !== undefined) columns[c].role = 'name'
  }
  if (!has('size', 'length', 'width', 'across')) {
    // All three sides, or "80x120" next to a column with the height. The heading may speak of
    // something else, such as "Koli Bilgisi" or "Palet Tipi".
    const what = has('height') ? 'pair' : 'size', whole = (k: number) => (what === 'size' ? stats[k].size + stats[k].round : stats[k].pair)
    const sized = every.filter(k => columns[k].role === 'skip' && whole(k) >= 0.5 && (what === 'size' || free(k) || stats[k].sides >= 0.5) && !NEVER.test(plainHead(texts[k])))
    const c = sized.find(free) ?? sized[0]
    if (c !== undefined) columns[c] = { role: 'size', ...(free(c) ? {} : { numbers: true }) }
    // "120x80 | 135 | 540": the base, the height and something else behind them.
    else if (what === 'size') {
      const tall = (r: number, k: number) => {
        const base = sizeIn(s.at(r, k), decimal)?.n ?? [], h = numberIn(s.at(r, k + 1), decimal)?.n ?? 0, f = Math.max(...base) < 400 ? 1 : 10
        return base.length === 2 && Math.min(...base) >= 20 * f && Math.max(...base) <= 1360 * f && h >= 10 * f && h <= 270 * f
      }
      const k = every.find(k => k + 2 < columns.length && free(k) && free(k + 1) && stats[k].pair >= 0.8 && stats[k + 1].num >= 0.8 && every.some(c => c > k + 1 && free(c) && stats[c].num >= 0.8) && rows.filter(r => tall(r, k)).length > rows.length * 0.7)
      if (k !== undefined) { columns[k] = { role: 'size' }; columns[k + 1] = { role: 'height', numbers: true } }
    }
  }
  // "je 860 kg", "toplam 2.550 kg": such cells say themselves what they are.
  if (!has('gross', 'grossAll', 'net', 'netAll')) {
    const c = every.find(c => free(c) && stats[c].both > 0 && stats[c].num + stats[c].both >= 0.7 && commonUnit(s, rows, c, decimal, WEIGHT_UNITS))
    if (c !== undefined) columns[c] = { role: 'gross' }
  }
  // "35 | koli", "2 | Palette": how many of them there are.
  if (!has('qty', 'pieces', 'range')) {
    const c = every.find(c => free(c) && !stats[c].run && stats[c].num > 0.8 && stats[c].whole > 0.95 && columns[c + 1] && columns[c + 1].role !== 'name' && stats[c + 1].bare >= 0.6)
    if (c !== undefined) columns[c] = { role: 'qty' }
  }
  // A running number at the beginning of the rows is not a quantity. Ten columns are enough
  // to try all combinations.
  // Nor is "4000000000007" anything that could be loaded.
  const numbers = every.filter(c => free(c) && stats[c].num >= 0.7 && stats[c].long < 0.5 && !(stats[c].run && c < 2)).slice(0, 10)
  const value = (r: number, c: number) => numberIn(s.at(r, c), decimal)?.n ?? 0
  // "12 kg" is no quantity, and "72 koli" neither a weight nor a side.
  const units = new Map(numbers.map(c => [c, stats[c].counted > 0.6 ? 'qty' : commonUnit(s, rows, c, decimal, { ...SIZE_UNITS, ...WEIGHT_UNITS })]))
  const may = (c: number, what: object | 'qty') => { const u = units.get(c); return !u || (what === 'qty' ? u === what : u in (what as object)) }
  const sample = rows.slice(0, 60), dims = !has('size', 'length', 'width', 'height', 'across'), known = columns.findIndex(c => c.role === 'size')
  const needQty = !has('qty', 'pieces', 'range'), needWeight = !has('gross', 'grossAll', 'net', 'netAll')
  const cells = columns.map((_, c) => (numbers.includes(c) ? sample.map(r => value(r, c)) : []))
  // "1, 2" in front of two rows may number them.
  const lines = numbers.filter(c => c < 2 && sample.length > 1 && cells[c].every((v, i) => v === i + 1))
  let best = Infinity, pick: [Role, number][] = []
  /** The sides of a size in one cell; "120x80" has its height in a column of its own, "Ø 59 x 89" is a drum. */
  const height = columns.findIndex(c => c.role === 'height'), sizeOf = (r: number) => { const d = sizeIn(s.at(r, known), decimal); return !d ? [] : d.n.length > 2 ? d.n : height >= 0 ? [...d.n, value(r, height)] : d.round ? [d.n[0], ...d.n] : [] }
  for (const l of dims ? numbers : [-1]) {
    const second = dims ? s.next(l, sample) : 0, three = dims ? [l, second, s.next(second, sample)] : []
    if (!three.every(c => numbers.includes(c) && may(c, SIZE_UNITS))) continue
    const rest = numbers.filter(c => !three.includes(c)), counts = needQty ? rest.filter(c => may(c, 'qty') && stats[c].whole >= 0.95) : [], heavy = needWeight ? rest.filter(c => may(c, WEIGHT_UNITS)) : []
    const sides = sample.map((r, i) => (dims ? three.map(c => cells[c][i]) : known >= 0 ? sizeOf(r) : []))
    for (const f of dims || known >= 0 ? [10, 1, 1000] : [1]) {
      // The volume in m³, 0 where a side is missing, and what the sizes alone say.
      const m3 = sides.map(d => (d.length > 2 && d.every(e => e > 0) ? (d[0] * d[1] * d[2] * f ** 3) / 1e9 : 0)), pallet = sides.map(d => palletBase(d, f))
      const size = sides.map((d, i) => (m3[i] ? asSize(d, f, m3[i]) : dims ? 2 : 0))
      for (const q of [-1, ...counts]) for (const w of [-1, ...heavy.filter(c => c !== q)]) for (const all of q >= 0 && w >= 0 ? [false, true] : [false]) {
        const left = rest.filter(c => c !== q && c !== w && !lines.includes(c)), load: number[] = []
        let cost = 0
        for (let i = 0; i < sample.length; i++) {
          const n = q < 0 ? 1 : cells[q][i]
          cost += size[i] + (q < 0 ? 0 : asCount(n, m3[i])) + (w < 0 ? 0 : asWeight(cells[w][i] / (all ? Math.max(1, n) : 1), cells[w][i], m3[i], pallet[i]))
          for (const c of left) cost += rare(Math.max(0.1, cells[c][i]), 1.5, 1) + 0.8
          load.push(n * m3[i])
        }
        // The rows of a list are alike: ten of them prove less than ten times as much as one. Most
        // lists are in centimetres and hold both, the weight of one piece behind size and quantity.
        cost = cost / Math.sqrt(sample.length) + (f === 10 ? 0 : 0.8) + (q < 0 && needQty ? 1.2 : 0) + (w < 0 && needWeight ? 1.2 : 0) + (all ? 1 : 0) + left.length
          + (dims && q >= 0 && q < l ? 0.3 : 0) + (dims && w >= 0 && w < l ? 1.5 : 0) + (w >= 0 && w < q ? 0.7 : 0) + (q < 0 ? 0 : huge(load))
        if (cost >= best) continue
        best = cost
        pick = three.map((c, k) => [(['length', 'width', 'height'] as const)[k], c])
        if (q >= 0) pick.push(['qty', q])
        if (w >= 0) pick.push([all ? 'grossAll' : 'gross', w])
      }
    }
  }
  // "72 koli" and "16 kg" need no guessing.
  for (const [role, c] of pick) columns[c] = { role, ...(stats[c].counted > 0.6 || commonUnit(s, rows, c, decimal, { ...SIZE_UNITS, ...WEIGHT_UNITS }) ? {} : { numbers: true }), ...(role === 'grossAll' ? { guessed: true } : {}) }
}

/** Settles units and "each or total" together: the reading that gives the most ordinary
 *  cartons wins. A total line at the end of the list is even better evidence. */
function settle(s: Sheet, rows: number[], setup: Setup, texts: string[]) {
  const { columns, decimal } = setup, col = (r: Role) => columns.findIndex(c => c.role === r)
  const open = columns.filter(c => hasSize(c.role) && !c.unit), all = col('grossAll')
  // A net weight beside the total says little: it may be that of the whole line as well (`balance`).
  const gross = col('gross') >= 0 ? col('gross') : all >= 0 ? -1 : col('net')
  const w = gross >= 0 ? gross : all, volume = col('volume'), head = gross >= 0 ? plainHead(texts[gross]) : ''
  // "Brüt" alone may mean one carton or the whole line, "per piece" one of the products in it.
  const single = EACH.test(head) || per(head, COUNT), inner = gross >= 0 && all < 0 && !PACK.test(head) ? col('inner') : -1
  let vague = gross >= 0 && all < 0 && col('netAll') < 0 && !single && !PACK.test(head) && !columns[gross].each, summed = gross < 0
  // "Tonaj" and "gross tons" are said of a load, "Ağırlık (ton)" of a column of concrete as well.
  const tonnage = /\bton(n?aj|nage|n?es|nen|s)?\b/.test(head) && !/agirli[kg]|weight|\bwt\b|gewicht/.test(head)
  // "je 28 kg", "toplam 2.550 kg": where the cells say it themselves nothing is left open.
  const told = (r: number) => (gross < 0 ? undefined : kiloIn(s.at(r, gross), decimal)?.of)
  if (vague && rows.some(told) && rows.every(r => told(r) || quantity(s, r, setup) < 2)) vague = false
  // Without a heading `guessColumns` may have taken the weight for that of the row.
  const taken = all >= 0 && !!columns[all].guessed
  if ((vague || taken) && rows.length < 300) {
    let one = 0, line = 0
    for (const r of rows) { const n = kiloIn(s.at(r, w), decimal)?.n ?? 0; one += n; line += n * quantity(s, r, setup) }
    // In a mail the total may stand above the goods.
    for (let r = s.g.rows.length - 1; r >= 0 && (s.g.known || (r > (rows[0] ?? 0) && r > s.g.rows.length - 12)); r--) {
      // "33 palet 80x120x150 600 kg, toplam 2 tır" speaks of a sum and is no line of sums.
      const said = !rows.includes(r) && (isTotal(s, r) || s.closes(r, decimal)) ? numberIn(s.at(r, w), decimal)?.n : 0
      if (!said || Math.abs(one - line) < one * 0.02) continue
      if (Math.abs(said - one) < one * 0.004) { toTotal(columns, w); vague = false; summed = true; delete columns[w].guessed }
      else if (Math.abs(said - line) < line * 0.004) { vague = false; if (taken) { columns[w] = { ...columns[w], role: 'gross', guessed: undefined }; summed = false } }
      break
    }
  }
  // Who weighs in pounds measures in inches.
  const pounds = w >= 0 && columns[w].unit === 'lb'
  const units: (SizeUnit | undefined)[] = !open.length ? [undefined] : pounds ? ['in', 'cm', 'mm'] : ['cm', 'mm', 'm']
  const weights: (WeightUnit | undefined)[] = w >= 0 && !columns[w].unit ? ['kg', 'g', 't'] : [undefined]
  type Way = 'one' | 'line' | 'product'
  const ways: Way[] = ['one', ...(vague ? ['line' as const] : []), ...(inner >= 0 ? ['product' as const] : [])]
  let best = Infinity, choice: [SizeUnit | undefined, WeightUnit | undefined, Way] = ['cm', 'kg', 'one']
  const names = columns.flatMap((c, i) => (c.role === 'name' || c.role === 'more' ? [i] : []))
  const least: Record<Way, number> = { one: Infinity, line: Infinity, product: Infinity }
  for (const unit of units) for (const weight of weights) for (const way of ways) {
    for (const c of open) c.unit = unit
    const load: number[] = []
    let cost = 0, n = 0, heavy = 0, some = 0
    for (const r of rows.slice(0, 200)) {
      const d = sizeOf((a, b) => s.at(a, b), r, setup)
      if (!d || d.some(e => !(e > 0))) continue
      const q = Math.max(1, quantity(s, r, setup)), mm3 = d[0] * d[1] * d[2]
      const own = w >= 0 ? kiloIn(s.at(r, w), decimal) : null
      const kg = own ? (own.n * WEIGHT_UNITS[weight ?? (columns[w].unit as WeightUnit)] * (way === 'product' ? Math.max(1, numberIn(s.at(r, inner), decimal, true)?.n ?? 1) : 1)) / ((own.of ? own.of === 'all' : way === 'line' || summed) ? q : 1) : 0
      n++
      load.push((q * mm3) / 1e9)
      if (way === 'line' && q > 1 && kg > 0) { some++; if ((kg * q * 1e9) / mm3 > heaviest(names.map(i => String(s.at(r, i) ?? '')).join(' '), palletBase(d) && d[2] <= 3000)) heavy++ }
      // What is taller than a trailer is no loaded pallet.
      cost += Math.min(6, odd(mm3, kg, palletBase(d) && d[2] <= 3000 ? PALLET_MASS : undefined))
      // A column with the volume settles it.
      const m3 = volume >= 0 ? (numberIn(s.at(r, volume), decimal)?.n ?? 0) : 0
      if (m3 > 0) cost += 4 * Math.min(Math.abs(Math.log10(m3 / (mm3 / 1e9))), Math.abs(Math.log10(m3 / ((mm3 / 1e9) * q)))) ** 2
    }
    // Freight is written in centimetres and kilograms: "290x220x190 | 4090" is a machine.
    cost = (n ? cost / n : 0) + Math.min(1.5, huge(load)) + (unit === 'm' ? 0.3 : unit === 'mm' ? 0.9 : 0) + (pounds && unit !== 'in' ? 1.5 : 0) + (weight === 'g' ? 2.5 : weight === 't' ? 1 : 0) + (way === 'product' && !single ? 1.5 : 0) + (way === 'one' && single && inner >= 0 ? 0.5 : 0)
    least[way] = Math.min(least[way], cost)
    if (some && !heavy && !tonnage) cost += 3
    if (cost < best - 1e-9) { best = cost; choice = [unit, weight, way] }
  }
  for (const c of open) { c.unit = choice[0]; c.guessed = true }
  for (const c of columns) if (hasWeight(c.role) && !c.unit) c.unit = choice[1] ?? 'kg'
  // The weight of the load hangs on this: where both readings are possible, the reader is told.
  const many = rows.slice(0, 200).map(r => quantity(s, r, setup)).sort((a, b) => b - a)
  if (choice[2] === 'one' && vague && many[0] > 1 && (least.line - best < 0.5 || many[0] < 4)) columns[gross].guessed = true
  if (choice[2] === 'line') { toTotal(columns, gross); columns[gross].guessed = true }
  if (choice[2] === 'product') columns[gross] = { ...columns[gross], role: 'single', guessed: true }
}

/** When one weight is the total of the line, the net weight next to it is as well. */
const toTotal = (columns: Column[], c: number) => {
  columns[c].role = columns[c].role === 'net' ? 'netAll' : 'grossAll'
  for (const k of columns) if (k.role === 'net') k.role = 'netAll'
}

/** Headings say "Net" both for one carton and for the whole line. Held against the gross weight the
 *  figures tell which: what is in a carton weighs no more than the packed carton. In the same way
 *  "Einzelgewicht" beside the weight of the line turns out to be that of one product. */
function balance(s: Sheet, rows: number[], setup: Setup) {
  const { columns, decimal } = setup, at = (r: Role) => columns.findIndex(c => c.role === r), line = at('grossAll')
  const kg = (r: number, c: number) => (numberIn(s.at(r, c), decimal)?.n ?? 0) * WEIGHT_UNITS[(columns[c].unit as WeightUnit) ?? 'kg']
  let each = 0, all = 0
  for (const [a, b] of [[at('gross'), line], [at('net'), at('netAll')]]) {
    if (a < 0 || b < 0) continue
    let carton = 0, product = 0
    for (const r of rows.slice(0, 200)) {
      const share = (kg(r, a) * quantity(s, r, setup)) / kg(r, b)
      if (share > 0.9 && share < 1.1) carton++
      else if (share > 0 && share < 0.6) product++
    }
    if (product > carton) columns[a] = { role: 'skip' }
  }
  const net = at('net'), one = at('gross')
  if (net < 0 || (one < 0 && line < 0)) return
  for (const r of rows.slice(0, 200)) {
    const q = quantity(s, r, setup), n = kg(r, net)
    const packed = one >= 0 ? kg(r, one) : kg(r, line) / Math.max(1, q)
    if (!(q > 1 && n > 0 && packed > 0)) continue
    if (n <= packed * 1.0005) each++
    else if (n <= packed * q * 1.0005) all++
  }
  if (all > each) columns[net].role = 'netAll'
}

/** Cartons in a row, going by their numbers. */
function numbered(s: Sheet, r: number, { columns, decimal }: Pick<Setup, 'columns' | 'decimal'>): number {
  const at = columns.findIndex(c => c.role === 'range'), end = columns.findIndex(c => c.role === 'until')
  const first = numberIn(s.at(r, at), decimal, true)?.n, last = end >= 0 ? numberIn(s.at(r, end), decimal, true)?.n : undefined
  return first && last && last >= first && last - first < 100000 ? last - first + 1 : rangeIn(s.at(r, at), columns[at]?.of)
}

/** Pieces in a row, going by whatever the table offers. */
function quantity(s: Sheet, r: number, { columns, decimal }: Setup): number {
  const col = (role: Role) => columns.findIndex(k => k.role === role), count = (c: number) => numberIn(s.at(r, c), decimal, true)?.n ?? 0
  const q = col('qty'), p = col('pieces'), i = col('inner'), range = col('range'), parts = col('parts')
  if (q >= 0) return count(q)
  if (parts >= 0) return count(parts) * (p >= 0 ? count(p) : 1)
  if (p >= 0 && i >= 0) return count(i) > 0 ? Math.ceil(count(p) / count(i) - 1e-9) : 0
  if (range >= 0) return numbered(s, r, { columns, decimal })
  return p >= 0 ? count(p) : 1
}

/** A drum or a reel stands on its round side; what is much longer than thick, such as a roll of cloth, lies. */
const rounded = (across: number, tall: number) => (tall > 3 * across ? [tall, across, across] : [across, across, tall])

/** Millimetres; 0 where a side is missing, null when there is nothing. */
function sizeOf(at: (r: number, c: number) => Value, r: number, { columns, decimal, order }: Setup): number[] | null {
  let out = [0, 0, 0], any = false, across = 0
  columns.forEach((c, k) => {
    if (!hasSize(c.role)) return
    const v = at(r, k), f = SIZE_UNITS[(c.unit as SizeUnit) ?? 'cm']
    if (c.role === 'size') {
      const d = sizeIn(v, decimal, true)
      if (!d) return
      any = true
      const u = d.unit ? SIZE_UNITS[d.unit] : f
      if ((d.round || c.round) && d.n.length === 2) out = rounded(d.n[0] * u, d.n[1] * u)
      else if (d.named) d.n.forEach((n, axis) => { out[axis] = n * u })
      else order.forEach((place, axis) => { if (place >= 0 && place < d.n.length) out[axis] = d.n[place] * u })
    } else {
      const a = numberIn(v, decimal)
      if (!a || a.percent || (a.unit && a.unit in WEIGHT_UNITS)) return
      any = true
      const mm = a.n * (a.unit && a.unit in SIZE_UNITS ? SIZE_UNITS[a.unit as SizeUnit] : f)
      if (c.role === 'across') across = mm
      else out[c.role === 'length' ? 0 : c.role === 'width' ? 1 : 2] = mm
    }
  })
  // A drum has a height next to its diameter, a reel of paper a width. A roll with a length lies.
  if (across && !out[0] && out[1] && out[2]) return [across, out[1], out[2]]
  if (across && !out.every(Boolean)) return out[0] && !out[1] && !out[2] ? [out[0], across, across] : out[1] && !out[0] && !out[2] && columns.some(c => c.rim) ? [across, out[1], across] : rounded(across, out[2] || out[0] || out[1])
  return any ? out : null
}

export const isTotalLine = (t: string) => t.length < 80 && TOTAL_LINE.test(fold(t).trim())
/** A row that adds up others says so in one of its cells. */
export const isTotal = (s: Sheet, r: number) => s.g.rows[r]?.some(v => typeof v === 'string' && isTotalLine(v)) ?? false

// ------------------------------------------------------------------ rows to goods

export interface Wishes {
  /** Take rows that are hidden in the spreadsheet as well. */
  hidden: boolean
  /** Rows whose size only makes sense in another unit are read in that unit. */
  mend: boolean
}

/** Units of a quantity that cannot be counted as pieces. */
const BULK = /^(kgs?|kilo\w*|gr?|gram\w*|to?|ton\w*|lbs?|mm|cm|mt?|metres?|meters?|metre|yds?|yards?|m2|qm|sqm|m3|cbm|lt|l|ltr|litres?|liters?|litre)$/
const DITTO = /^("|''|”|“|„|〃|,,|-\s*["”“]\s*-|ayni|dito|dto|idem|ditto|same)$/

/** A caption that is a place by itself: "HAMBURG DEPO", "2. DURAK". */
const PLACE = /\b(depo|deposu|magaza|magazasi|sube|subesi|durak|store|warehouse|filiale|lager|stopp?)\b/
/** "Varış: Hamburg" above some of the rows names the stop of all of them. One place for the whole
 *  sheet says nothing about an order. */
function placesIn(s: Sheet, from: number): string[] {
  let place = ''
  const places = s.g.rows.map((row, r) => {
    const own = row.filter(v => !isBlank(v)), text = own.length < 3 && typeof own[0] === 'string' ? own[0].trim() : '', m = /^([^:]{2,40}):\s*(.*)$/.exec(text)
    if (m) { if (meanings(m[1])[0]?.[0] === 'stop') place = (m[2] || String(own[1] ?? '')).trim() }
    else if (r >= from && own.length === 1 && text.length < 50 && PLACE.test(fold(text)) && !isTotalLine(text)) place = text
    return place
  })
  return new Set(places.filter(Boolean)).size > 1 ? places : []
}

/** "Alle Gitterboxen: 124 x 83,5 x 97 cm (LxBxH)" */
const FOR_ALL = new RegExp(`${SIZE.source}|\\b[lbwhe] ?x ?[lbwhey] ?x ?[lbwhey]\\b|\\b(alle[rns]?|all|hepsi|tumu|butun|tum|jeweils)\\b`)
/** "CARTON SIZE: 60 X 40 X 35 CM" above or below a list without sizes, when there is only one. */
function sizeOutside(s: Sheet, decimal: Decimal): { size: number[]; line: number } | null {
  const found = new Map<string, { size: number[]; line: number }>()
  s.g.rows.forEach((row, r) => {
    for (const v of row) for (const m of typeof v === 'string' && FOR_ALL.test(plainHead(v)) ? v.matchAll(/\d[\d.,]*\s*(?:mm|cm|m)?(?:\s*[x×*✕]\s*\d[\d.,]*\s*(?:mm|cm|m)?){2}/gi) : []) {
      const d = sizeIn(m[0], decimal), units = d?.unit ? [d.unit] : (['cm', 'mm', 'm'] as const)
      if (d?.n.length !== 3) continue
      const [size] = units.map(u => d.n.map(n => n * SIZE_UNITS[u])).sort((x, y) => odd(x[0] * x[1] * x[2], 0) - odd(y[0] * y[1] * y[2], 0))
      found.set(size.join(), { size, line: s.g.lines[r] })
    }
  })
  return found.size === 1 ? [...found.values()][0] : null
}

/** "E2 = 60 x 40 x 20 cm" beside a list whose rows name the kind of box: E1, E2, E3. */
function legend(s: Sheet, decimal: Decimal): Map<string, { size: number[]; line: number }> {
  const out = new Map<string, { size: number[]; line: number }>()
  s.g.rows.forEach((row, r) => {
    const own = row.filter(v => !isBlank(v)), m = own.length === 1 && typeof own[0] === 'string' && own[0].length < 90 ? /^\s*(.{1,24}?)\s*[=:]\s*(\S*\d.*)$/.exec(own[0]) : null
    const d = m && sizeIn(m[2], decimal)
    if (d?.n.length === 3) out.set(fold(m![1]).trim(), { size: d.n.map(n => n * SIZE_UNITS[d.unit ?? 'cm']), line: s.g.lines[r] })
  })
  return out
}

interface Sum { rows: number; pieces: number; weight: number }
/** A total line with what stands above it. */
interface Said { r: number; pieces?: number; weight?: number; /** "Genel toplam" */ whole: boolean; /** Since the line before it, and in all. */ group: Sum; all: Sum }

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.005)
const agrees = (x: Said, y: Sum) => y.rows > 0 && (x.pieces ?? y.pieces) === y.pieces && near(x.weight ?? y.weight, y.weight)

/** "Alles Europaletten", "Paletler 80x120" beside a list that tells nothing but heights. */
function baseOutside(s: Sheet, decimal: Decimal): [number, number] | null {
  const found = new Map<string, [number, number]>()
  for (const row of s.g.rows) {
    const own = row.filter(v => !isBlank(v)), t = own.length === 1 && typeof own[0] === 'string' && own[0].length < 120 ? fold(own[0]) : ''
    if (!/pal|\bplt|grundmass|grundfla|stellfla|\btaban|\bbase\b|footprint|\bcc\b|rollcontainer|rollwagen|trolley/.test(t)) continue
    const m = /\d[\d.,]*\s*(?:mm|cm|m)?\s*[x*]\s*\d[\d.,]*(?!\s*(?:mm|cm|m)?\s*[x*]|[\d.,]*\d)/.exec(t), base = (m && flatBase(m[0], decimal)) ?? baseNamed(t)
    if (base) found.set(base.join(), base)
  }
  return found.size === 1 ? [...found.values()][0] : null
}
/** The base of a pallet in figures: "100x120", "1200 x 800". */
function flatBase(v: Value, decimal: Decimal): [number, number] | null {
  // "Industrie (120x100)"
  const inner = typeof v === 'string' && v.length < 80 ? /\(([^()]*\d[^()]*)\)\s*$/.exec(v)?.[1] : undefined
  if (inner) return flatBase(inner, decimal)
  const z = sizeIn(v, decimal)?.n, f = z?.length === 2 ? [10, 1, 1000].find(f => z.every(x => x * f >= 400 && x * f <= 1400)) : undefined
  return f ? [z![0] * f, z![1] * f] : null
}

/** Reads every row below the heading. */
export function gather(g: Grid, setup: Setup, wish: Wishes = { hidden: false, mend: true }): Harvest {
  const s = new Sheet(g), { columns, decimal } = setup, hidden = new Set(wish.hidden ? [] : g.hidden)
  const from = setup.heading.length ? setup.heading[setup.heading.length - 1] + 1 : 0
  const at = Object.fromEntries(ROLES.map(r => [r, columns.findIndex(c => c.role === r)])) as Record<Role, number>
  /** Value of a cell; a ditto mark repeats the one above. */
  const cell = (r: number, c: number): Value => {
    if (c < 0) return null
    let v = s.at(r, c)
    for (let k = r; typeof v === 'string' && k > from && r - k < 500 && DITTO.test(fold(v).trim());) v = s.at(--k, c)
    return isBlank(v) ? null : v
  }
  const more = columns.flatMap((c, k) => (c.role === 'more' ? [k] : [])), sizes = columns.flatMap((c, k) => (hasSize(c.role) ? [k] : []))
  /** Headings repeat at the top of every printed page and of every list on the sheet. */
  const heads = columns.map((c, k) => (c.role === 'skip' ? [] : setup.heading.map(h => plainHead(s.text(h, k)))))
  const repeated = (r: number) => {
    const own = heads.flatMap((h, c) => { const v = s.at(r, c); return h.length && !isBlank(v) ? [[h, v] as const] : [] })
    return own.length > 1 && own.every(([h, v]) => typeof v === 'string' && v.length < 60 && !numberIn(v, decimal) && sameHead(h, v))
  }
  // "Palet Adedi" or "Palet Ölçüsü" says what the pieces are.
  const usual = [at.qty, at.size, at.range].map(c => (c >= 0 ? kindIn(plainHead(setup.heading.map(h => s.text(h, c)).join(' '))) : null)).find(Boolean) ?? 'carton'
  // Without a weight only the other rows tell whether a size is ten times off.
  const edges = at.length < 0 && at.size < 0 ? [] : g.rows.slice(from, from + 2000).flatMap((_, i) => { const d = sizeOf(cell, from + i, setup), v = d ? d[0] * d[1] * d[2] : 0; return v > 0 ? [Math.log10(v) / 3] : [] }).sort((a, b) => a - b)
  const middle = edges[edges.length >> 1] ?? 0
  const heavier: Role = (['gross', 'grossAll', 'net', 'netAll', 'single'] as const).find(k => at[k] >= 0) ?? 'gross'
  const places = at.stop < 0 ? placesIn(s, from) : [], outside = sizes.length ? null : sizeOutside(s, decimal), kinds = sizes.length || outside ? null : legend(s, decimal)
  const below = at.height >= 0 && at.length < 0 && at.width < 0 && at.size < 0 ? baseOutside(s, decimal) : null
  const beside = at[heavier] < 0 && at.size >= 0 && g.rows.slice(from).some((_, i) => weightBeside(cell(from + i, at.size), decimal))
  const rows: Row[] = []

  const kilos = (role: Role, a: Amount) => a.n * WEIGHT_UNITS[a.unit && a.unit in WEIGHT_UNITS ? (a.unit as WeightUnit) : ((columns[at[role]].unit as WeightUnit) ?? 'kg')]
  // Ones and zeros in the stacking column mean yes and no, larger numbers count layers.
  const flags = at.stack >= 0 && g.rows.slice(from).every((_, i) => { const v = numberIn(cell(from + i, at.stack), decimal); return !v || v.n <= 1 })
  // One merged weight for several rows belongs to all their pieces.
  const shared = new Map<string, number>()
  const sharing = (r: number, c: number, qty: number) => {
    const [r0, r1] = s.span(r, c), key = `${r0} ${c}`
    if (r1 === r0) return qty
    let n = shared.get(key)
    if (n === undefined) { n = 0; for (let k = r0; k <= r1; k++) n += quantity(s, k, setup); shared.set(key, n) }
    return n
  }

  const all: Sum = { rows: 0, pieces: 0, weight: 0 }, said: Said[] = []
  let group = { ...all }
  // Totals stand below the weights of the lines, where there are any.
  const under = (['grossAll', 'gross', 'netAll', 'net'] as const).find(k => at[k] >= 0 && (k !== 'netAll' || at.gross < 0))
  const totals = (r: number) => {
    const read = (c: number, whole: boolean) => (c >= 0 ? numberIn(g.rows[r][c] ?? null, decimal, whole) : null)
    const q = read(at.qty, true), w = under ? read(at[under], false) : null
    return { pieces: q?.n || undefined, weight: w?.n ? kilos(under!, w) : undefined }
  }
  const total = (r: number) => {
    const { pieces, weight } = totals(r)
    if (pieces !== undefined || weight !== undefined) said.push({ r, pieces, weight, whole: /genel|grand|gesamt/.test(fold(g.rows[r].filter(v => typeof v === 'string').join(' '))), group, all: { ...all } })
    group = { rows: 0, pieces: 0, weight: 0 }
  }

  // Without any name "KISTE-SPEZ" in the column of the packages says something, and so does "G-014".
  const unnamed = (r: number): Value => {
    if (at.name >= 0 || more.length || g.known) return null
    const kind = cell(r, at.kind), id = cell(r, at.range), f = typeof kind === 'string' ? fold(kind).trim() : ''
    return f.length > 2 && f.replace(PACK, '').replace(/\b(euro?|epal|ahsap|tahta|plastik|metal|celik|holz|wooden|plastic|steel)\b|[^a-z]/g, '') ? kind : typeof id === 'string' && CODE.test(id) && rangeIn(id) === 1 ? id : null
  }
  const done = at.qty >= 0 && setup.heading.some(h => DONE.test(plainHead(s.text(h, at.qty))))
  /** "İptal" above a cross. */
  const struck = setup.heading.length ? columns.findIndex((c, k) => c.role === 'skip' && setup.heading.some(h => OFF_HEAD.test(plainHead(s.text(h, k))))) : -1
  // "Not: keson iptal, yüklemeyin" below the list takes the row with that name back.
  const calls = g.known ? [] : g.rows.flatMap((row, r) => {
    const own = row.filter(v => !isBlank(v)), t = own.length && own.length < 3 && own.every(v => typeof v === 'string') && !setup.heading.includes(r) ? own.join(' ') : ''
    return t.length > 5 && t.length < 160 && CALLS.test(fold(t)) ? [{ r, t, f: fold(t), used: false }] : []
  }).slice(0, 20)
  const taken = calls.length ? g.rows.slice(from).map((_, i) => fold(String(cell(from + i, at.name) ?? '')).trim()) : []
  const recalled = (name: Value) => {
    const f = typeof name === 'string' ? fold(name).trim() : ''
    if (f.length < 3 || taken.filter(x => x === f).length !== 1) return false
    const hit = calls.find(x => !/\d/.test(x.f.replace(f, '')) && new RegExp(`(^|[^a-z0-9])${f.replace(/[^a-z0-9]+/g, '\\W+')}\\p{L}{0,5}(?![a-z0-9])`, 'u').test(x.f))
    if (hit) hit.used = true
    return !!hit
  }
  /** How many layers of goods the table allows. */
  const piled = new Map<Good, number>()
  let last = null as Good | null, lastSort = '' as string | null, called = '', lastRange = '', measured = false, borrowed = 0, told = 0, named = 0

  for (let r = from; r < g.rows.length; r++) {
    const none = (why: Row['why']) => { rows.push({ state: 'none', why, notes: [], good: null }) }
    if (hidden.has(r)) { none('hidden'); continue }
    if (repeated(r)) { none('heading'); continue }
    if (g.gone?.includes(r) || (!g.known && (s.off(r) || (struck >= 0 && yes(s.at(r, struck)) === true)))) { none('gone'); continue }
    if (g.unsized?.includes(r)) { rows.push({ state: 'look', why: 'noSize', notes: [{ code: 'unsized' }], good: null }); continue }
    const notes: Note[] = [], note = (code: NoteCode, role?: Role, a?: Note['a'], b?: Note['b']) => { notes.push({ code, role, a, b }) }
    const amount = (role: Role, whole = false): Kilo | null => {
      const v = cell(r, at[role])
      if (v === null) return null
      const a = hasWeight(role) ? kiloIn(v, decimal) : numberIn(v, decimal, whole)
      if (!a || a.percent || a.n < 0) { note('badNumber', role, String(v)); return null }
      return a
    }
    if (calls.length) { if (calls.some(x => x.r === r)) { none('text'); continue } else if (recalled(cell(r, at.name))) { none('gone'); continue } }
    const size = sizeOf(cell, r, setup), sized = sizes.map(c => cell(r, c)).filter(v => v !== null)
    const own = cell(r, at.name) ?? unnamed(r), added = more.map(c => cell(r, c)), name = [own, ...added].filter(v => v !== null && typeof v !== 'boolean').join(' ')
    if (!size && (isTotal(s, r) || s.closes(r, decimal))) {
      if (g.rows[r].some(v => numberIn(v, decimal))) { total(r); none('total') } else none('text')
      continue
    }
    // "PALET SAYISI | 6" below the list
    if (!size && COUNT_LINE.test(fold(String(g.rows[r].find(v => !isBlank(v)) ?? '')).trim())) { none('text'); continue }
    // "CHARGEABLE WEIGHT: | | 318.5"
    if (!size && setup.heading.length && s.g.rows[r].filter(v => !isBlank(v)).length === 2 && /:\s*$/.test(String(s.g.rows[r].find(v => !isBlank(v))))) { none('text'); continue }
    if (s.across(r) || (!size && setup.heading.length && s.aside(r)) || !columns.some((_, c) => /\d/.test(String(s.at(r, c) ?? '')))) { none('text'); continue }

    // ---- quantity
    let qty = 0, zero = false
    const counted = at.qty >= 0 ? cell(r, setup.measure) : null
    if (typeof counted === 'string' && BULK.test(fold(counted).replace(/\W+$/, '').replace('²', '2').replace('³', '3'))) note('badNumber', 'qty', `${cell(r, at.qty) ?? ''} ${counted}`.trim())
    else if (at.qty >= 0) {
      // One quantity merged over several rows: the same carton, unless a row has a size of its own.
      if (s.origin(r, at.qty) < r && !(size && last && sizes.some(c => s.origin(r, c) === r) && size.some((d, k) => Math.ceil(d - 0.05) !== last!.size[k]))) { none('part'); continue }
      const a = amount('qty', true)
      qty = a?.n ?? 0
      // Nothing under "Geliefert" is nothing delivered.
      zero = a?.n === 0 || (!a && done && cell(r, at.qty) === null)
      // "Wechselrichter (Karton) | 3 Stk | no pallet | 58x28x52": three of that size.
      if (!a && !zero && at.pieces >= 0 && size && size.every(d => d > 0) && cell(r, at.qty) === null) { const p = numberIn(cell(r, at.pieces), decimal, true); if (p && p.n > 0 && Number.isInteger(p.n)) { const i = at.inner >= 0 ? numberIn(cell(r, at.inner), decimal, true)?.n ?? 0 : 0; qty = i > 1 ? Math.ceil(p.n / i - 1e-9) : p.n; note('loose', 'qty', p.n, i > 1 ? i : undefined) } }
    } else if (at.parts >= 0) {
      // A wardrobe in three cartons: ten of them are thirty.
      const p = at.pieces >= 0 ? amount('pieces', true) : { n: 1 }, k = amount('parts', true)
      zero = p?.n === 0
      qty = p && k ? p.n * k.n : 0
    } else if (at.pieces >= 0 && at.inner >= 0) {
      const p = amount('pieces', true), i = amount('inner', true)
      if (p && i && i.n > 0) { qty = Math.ceil(p.n / i.n - 1e-9); if (p.n % i.n) note('cartons', 'pieces', p.n, i.n) }
    } else if (at.range >= 0) {
      // The same carton number again: something else in the same carton.
      const v = cell(r, at.range), key = [v, cell(r, at.until)].join(' ').trim(), dated = datedIn(v)
      if (s.origin(r, at.range) < r || (key && key === lastRange)) { none('part'); continue }
      qty = numbered(s, r, setup)
      if (dated) note('dated', 'range', String(v), dated.join('–'))
      lastRange = key
    } else if (at.pieces >= 0) qty = amount('pieces', true)?.n ?? 0
    else if (size) qty = 1
    if (qty && !Number.isInteger(qty)) { note('fraction', 'qty', qty, Math.ceil(qty)); qty = Math.ceil(qty) }

    // ---- rows that hold no goods
    if (!size && !sized.length) {
      const weighed = (['gross', 'grossAll', 'net', 'netAll', 'single'] as const).some(k => numberIn(cell(r, at[k]), decimal))
      // Without a word for it the numbers give a total away.
      const adds = () => { const x = { r, whole: false, group, all, ...totals(r) }; return x.pieces !== undefined && group.rows > 1 && (agrees(x, group) || agrees(x, all)) }
      if (!name && (sizes.length || at.name >= 0) ? qty || weighed : adds()) { total(r); none('total'); continue }
      // "Actuator | 4" with nothing under "Crate": it lies in the crate above.
      if (!qty) { none(zero ? 'zero' : at.range >= 0 && last && name && !weighed && cell(r, at.range) === null && numberIn(cell(r, at.pieces), decimal) ? 'part' : 'text'); continue }
    }
    if (zero) { none('zero'); continue }

    // ---- size
    const inCell = (c: number) => { const v = cell(r, c); return typeof v === 'string' ? kindIn(fold(v)) : null }, inCells = inCell(at.kind) ?? inCell(at.qty), sort = inCells ?? kindOfName(name)
    let dims = [...(size ?? [0, 0, 0])]
    const like = sortedAs(sort, `${cell(r, at.kind) ?? ''} ${name}`)
    if (!size && sized.length) note('badSize', at.size >= 0 ? 'size' : columns[sizes[0]].role, sized.map(String).join(' '))
    else if (!size) {
      // Written once for several rows, as when merged cells were pasted as text; but cartons are not as
      // large as the pallets above them.
      if (last && sizes.length && last.size.every(e => e > 0) && (!like || like === lastSort)) { dims = [...last.size]; note('sizeAbove', columns[sizes[0]].role) }
      else if (outside) { dims = [...outside.size]; borrowed = outside.line } else {
        const own = kinds?.size ? g.rows[r].map(v => (isBlank(v) ? undefined : kinds.get(fold(String(v)).trim()))).find(Boolean) : undefined
        if (own) { dims = [...own.size]; told++ } else note('noSize', 'size')
      }
    } else {
      if (dims[2] > 0 && !dims[0] && !dims[1]) {
        // "EUR" next to a height: the base goes without saying.
        const said = (k: Role) => baseNamed(`${cell(r, at[k]) ?? ''}`) ?? (k === 'qty' && at.qty >= 0 ? baseNamed(setup.heading.map(h => s.text(h, at.qty)).join(' ')) : null)
        // "Sanayi 100x120" says it in figures.
        const flat = (k: Role) => flatBase(cell(r, at[k]), decimal)
        const base = flat('kind') ?? flat('qty') ?? said('kind') ?? said('qty') ?? said('name') ?? (/\([^()]*\d[^()]*\)\s*$/.test(String(cell(r, at.name) ?? '')) ? flat('name') : null) ?? below
        if (base) { dims = [...base, dims[2]]; named++ }
      }
      const missing = (['length', 'width', 'height'] as const).filter((_, k) => !(dims[k] > 0))
      const wrong = missing.find(a => at[a] >= 0 && cell(r, at[a]) !== null)
      if (wrong) note('badNumber', wrong, String(cell(r, at[wrong])))
      if (missing.length === 3) note('noSize', 'size')
      else for (const a of missing) note(a === 'length' ? 'noLength' : a === 'width' ? 'noWidth' : 'noHeight', at[a] >= 0 ? a : 'size')
    }
    if (!qty) note('noQty', at.qty >= 0 ? 'qty' : at.pieces >= 0 ? 'pieces' : 'range')

    // ---- weight of one piece
    let ofRow = false
    const each = (one: 'gross' | 'net', line: 'grossAll' | 'netAll'): number | null => {
      const a = amount(one), b = amount(line), own = a && kilos(one, a) / (a.of === 'all' ? Math.max(1, qty) : 1), row = b && b.of !== 'one' && !qty, share = b && !row ? kilos(line, b) / (b.of === 'one' ? 1 : Math.max(1, sharing(r, at[line], qty))) : null
      if (row && own === null && b.n > 0) { note('rowWeight', line, kilos(line, b)); ofRow = true }
      if (own !== null && share !== null && qty && Math.abs(own - share) > Math.max(0.02 * share, 0.6 / qty)) note('sums', line, own * qty, share * qty)
      return own ?? share
    }
    const gross = each('gross', 'grossAll'), net = each('net', 'netAll')
    let weight = gross ?? net ?? 0
    if (at.single >= 0) {
      // The weight of one product times the products in a carton.
      const a = amount('single'), i = at.inner >= 0 ? numberIn(cell(r, at.inner), decimal, true)?.n : 0
      if (a) weight = kilos('single', a) * (i || 1)
    }
    if (gross !== null && net !== null && net > gross * 1.0005) { note('netOver', heavier, net, gross); weight = net }
    if (beside) { const a = weightBeside(cell(r, at.size), decimal); if (a) weight = kilos('gross', a) }
    if (!(weight > 0) && !ofRow && (at[heavier] >= 0 || beside)) note('noWeight', beside ? 'size' : heavier)

    // ---- does it add up?
    let mm3 = dims[0] * dims[1] * dims[2]
    if (mm3 > 0) {
      measured = true
      const plain = odd(mm3, weight), smaller = odd(mm3 / 1000, weight), larger = odd(mm3 * 1000, weight), other = Math.min(smaller, larger)
      const off = Math.log10(mm3) / 3 - middle
      if (size && (weight > 0 ? plain - other > 2.5 && other < 2 : Math.abs(off) > 0.75 && Math.abs(off) < 1.25 && (off > 0) === (smaller < larger))) {
        const f = smaller < larger ? 0.1 : 10
        note(f < 1 ? 'asMm' : 'asCm', at.size >= 0 ? 'size' : 'length', dims.map(d => Math.round(d)).join('|'))
        if (wish.mend) { dims = dims.map(d => d * f); mm3 *= f ** 3 }
      }
      const density = (weight / mm3) * 1e9
      // Ten times beyond the lightest and the heaviest of those 42 goods.
      if (density > 0 && density < 8.5) note('light', heavier, density)
      else if (absurd(weight, density, name, dims[2] <= 3000 && (sort === 'pallet' || palletBase(dims)))) note('heavy', heavier, density)
      const v = at.volume >= 0 ? numberIn(cell(r, at.volume), decimal)?.n : undefined
      if (v && qty) {
        const one = mm3 / 1e9, line = one * qty, near = (x: number) => Math.abs(v - x) <= Math.max(0.006, x * 0.06)
        if (!near(one) && !near(line)) note('volume', 'volume', Math.abs(v - one) < Math.abs(v - line) ? one : line, v)
      }
    }

    for (const n of g.marks?.[r] ?? []) if (!notes.some(x => x.code === n.code)) notes.push(n)

    // ---- everything else
    const round = at.size >= 0 ? columns[at.size].round || sizeIn(cell(r, at.size), decimal, true)?.round : at.across >= 0 && cell(r, at.across) !== null
    // "Boya varili 120x100x110": what is counted there is the pallet with the drums on it.
    const onPallet = !inCells && sort === 'drum' && Math.max(dims[0], dims[1]) > 750 && (usual === 'pallet' || Math.abs(dims[0] - dims[1]) > 20)
    const kind: Kind = onPallet ? (palletBase(dims) ? 'pallet' : usual) : sort ?? (round && dims[0] === dims[1] ? 'drum' : usual)
    const care = fold(`${name} ${cell(r, at.care) ?? ''}`), up = cell(r, at.upright), flat = yes(cell(r, at.tilt))
    const turn: Turn | null = turnIn(up) ?? (yes(up) === true || flat === false ? 'upright' : yes(up) === false || flat ? 'any' : kind === 'pallet' || kind === 'drum' || UPRIGHT.test(care) ? 'upright' : null)
    let topLoad: number | null = ALONE.test(care) ? 0 : null, layers = 0
    const top = at.topLoad >= 0 ? amount('topLoad') : null, pile = cell(r, at.stack)
    if (top) topLoad = kilos('topLoad', top)
    else if (pile !== null) {
      const plus = /^(\d)\s*\+\s*(\d)$/.exec(String(pile)), n = plus ? Number(plus[1]) + Number(plus[2]) : numberIn(pile, decimal, true)?.n
      const may = flags || n === undefined ? (yes(pile) ?? (/istiflenmez|\bnicht\b|\bnot\b|\bnon\b/.test(fold(String(pile))) ? false : null)) : null
      if (may !== null) { if (may === !!columns[at.stack].not) topLoad = 0 }
      // "Three layers" means two more on top of this one.
      else if (n !== undefined && n >= 1 && n < 50) { topLoad = (n - 1) * weight; layers = n }
    }
    // A name written once stands for the rows below it as well.
    if (own !== null && typeof own !== 'boolean') called = String(own)
    const title = own !== null || at.name < 0 ? name : `${called} ${name}`.trim()
    const stop = String(cell(r, at.stop) ?? places[r] ?? ''), floorOnly = yes(cell(r, at.floor)) === true || FLOOR.test(care)
    const edge = dims.map(d => Math.ceil(d - 0.05)) as Vec3
    last = {
      // "HAMBURG" above the goods is where they go, not what they are.
      name: stop && fold(stop) === fold(title) ? '' : title, size: edge, weight: Number(weight.toFixed(4)), qty, kind, turn, topLoad: topLoad === null ? null : Number(topLoad.toFixed(2)), floorOnly, stop,
      key: [fold(title), edge, kind, turn, topLoad ? 1 : topLoad, floorOnly, fold(stop)].join('|'),
    }
    if (size || like) lastSort = like ?? kind
    if (layers) piled.set(last, layers)
    for (const x of [all, group]) { x.rows++; x.pieces += qty; x.weight += qty * weight }
    rows.push({ state: notes.some(n => BAD.has(n.code)) ? 'bad' : notes.length ? 'look' : 'good', notes, good: last })
  }

  const flag = (x: Row, n: Note) => { x.notes.push(n); if (x.state === 'good' || x.state === 'none') x.state = 'look' }
  // Captions that all goods stand below name the whole shipment.
  if (places.length && new Set(rows.flatMap(x => (x.good ? [x.good.stop] : []))).size < 2) for (const x of rows) if (x.good) x.good.stop = ''
  if (rows.some(x => x.good?.stop)) for (const x of rows) if (x.good && !x.good.stop) flag(x, { code: 'noStop', role: 'stop' })

  // ---- the weight of a carton in some rows and of a single piece in others
  if (at.inner >= 0 && at.single < 0) {
    const density = (x: Row) => (x.good && x.good.weight > 0 && x.good.size.every(e => e > 0) ? (x.good.weight / (x.good.size[0] * x.good.size[1] * x.good.size[2])) * 1e9 : 0)
    const sorted = rows.map(density).filter(Boolean).sort((a, b) => a - b), usually = sorted[sorted.length >> 1]
    rows.forEach((x, i) => {
      const d = density(x), n = numberIn(cell(from + i, at.inner), decimal, true)?.n ?? 0
      if (!(x.good && d && n > 1 && d < usually / 4 && d * n < usually * 4)) return
      flag(x, { code: 'piece', role: heavier, a: x.good.weight, b: n })
    })
  }

  // ---- the table as a whole
  const notes: Note[] = [], add = (code: NoteCode, a?: Note['a'], b?: Note['b'], role?: Role) => { notes.push({ code, a, b, role }) }
  if (all.rows) {
    if (g.form) add('form')
    if (g.twice) add('twice', g.twice)
    const vague = columns.flatMap((c, k) => (c.numbers ? [k] : []))
    if (vague.length) add('columnGuess', vague.join('|'))
    if (at.qty < 0 && at.range < 0 && at.pieces < 0) add('noQtyColumn')
    if (beside) add('besideSize')
    else if (at.gross < 0 && at.grossAll < 0) add(at.single >= 0 ? 'singleGuess' : at.net < 0 && at.netAll < 0 ? 'noWeightColumn' : 'netOnly')
    const guess = columns.find(c => hasSize(c.role) && c.guessed)
    if (guess && measured) add('unitGuess', guess.unit)
    if (columns.some(c => (c.role === 'grossAll' || c.role === 'netAll') && c.guessed)) add('totalGuess')
    if (columns.some(c => (c.role === 'gross' || c.role === 'net') && c.guessed)) add('eachGuess')
    if (named) add('baseNamed', named)
    if (setup.inside) add('inside')
    if (borrowed) add('sizeOutside', outside!.size.map(d => Math.round(d)).join('|'), borrowed)
    if (told) add('legend', told)
    // The last total line against everything that was read. Lines in between belong to the rows
    // right above them; where they do not agree, they say so themselves.
    const ends = said.filter(x => x.all.rows === all.rows), final = ends.find(x => agrees(x, x.all)) ?? ends.filter(x => x.whole).pop() ?? ends.find(x => !agrees(x, x.group)) ?? (g.known && !ends.length ? said.find(x => !x.all.rows) : undefined)
    const parts = said.filter(x => x !== final && x.group.rows), odds = parts.filter(x => !agrees(x, x.group) && !agrees(x, x.all))
    for (const x of odds) {
      const byPieces = x.pieces !== undefined && x.pieces !== x.group.pieces
      flag(rows[x.r - from], { code: 'sumOff', role: byPieces ? 'qty' : 'gross', a: byPieces ? x.pieces : x.weight, b: byPieces ? x.group.pieces : x.group.weight })
    }
    const covered = !final && !odds.length && parts.reduce((n, x) => n + x.group.rows, 0) === all.rows
    // The number may stand in one line and the weight in another: "5 palet: …, toplam 2,4 ton".
    const last = (k: 'pieces' | 'weight') => final?.[k] ?? ends.find(x => x[k] !== undefined)?.[k]
    const pieces = covered && parts.every(x => x.pieces !== undefined) ? all.pieces : last('pieces'), weight = covered && parts.every(x => x.weight !== undefined) ? all.weight : last('weight')
    if (pieces !== undefined && all.pieces > 0) add(pieces === all.pieces ? 'fits' : 'differs', pieces, all.pieces, 'qty')
    // "3 palet …, 2 palet …, toplam 2,4 ton": what is left of the sum belongs to the pieces without a weight.
    const bare = rows.filter(x => x.good && !(x.good.weight > 0)), rest = share(bare.map(x => x.good!), (weight ?? 0) - all.weight)
    if (rest) for (const x of bare) {
      if (piled.has(x.good!)) x.good!.topLoad = Number(((piled.get(x.good!)! - 1) * x.good!.weight).toFixed(2))
      x.notes = x.notes.filter(n => n.code !== 'noWeight')
      if (x.state === 'look' && !x.notes.length) x.state = 'good'
    }
    if (rest) { const left = Number(((weight ?? 0) - all.weight).toFixed(2)); add('shared', all.weight > 0 ? `${left}|${weight}` : left, rest, under) }
    else if (weight !== undefined && all.weight > 0) add(near(weight, all.weight) ? 'fits' : 'differs', weight, all.weight, under)
  }
  const used = g.hiddenColumns.filter(c => columns[c] && columns[c].role !== 'skip')
  if (used.length) add('hiddenColumns', used.join('|'))
  if (g.hidden.length) add('hidden', g.hidden.length)
  if (g.stale) add('stale', g.stale)
  const missed = [...(g.over ?? []), ...calls.filter(x => !x.used).map(x => x.t)]
  if (all.rows && missed.length) add('over', missed.join('\n'))
  if (g.cutRows) add('cutRows', LIMITS.rows)
  if (g.cutColumns) add('cutColumns', LIMITS.columns)
  const stops = new Set(rows.flatMap(x => (x.good?.stop ? [fold(x.good.stop)] : []))).size
  if (stops > 20) add('stops', stops)
  for (const n of g.notes ?? []) if (!notes.some(x => x.code === n.code)) notes.push(n)
  return { rows, from, notes }
}

/** Shares a weight among goods without one: evenly among pieces of the same kind, by their volume among
 *  others. Says among how many pieces, or 0 where that would make goods as nobody loads them. */
function share(goods: Good[], kg: number): number {
  const m3 = (g: Good) => (g.size[0] * g.size[1] * g.size[2]) / 1e9, pieces = goods.reduce((n, g) => n + g.qty, 0), space = goods.reduce((n, g) => n + g.qty * m3(g), 0)
  if (!pieces || !(kg > 0) || goods.some(g => !g.qty)) return 0
  const even = goods.every(g => g.kind === goods[0].kind) || !goods.every(m3), one = (g: Good) => (even ? kg / pieces : (kg * m3(g)) / space)
  if (goods.some(g => m3(g) > 0 && (one(g) / m3(g) < 8.5 || one(g) / m3(g) > 12850))) return 0
  for (const g of goods) g.weight = Number(one(g).toFixed(4))
  return pieces
}

/** Gives a column another meaning. A meaning belongs to one column only, except additions to
 *  the name; one cell with all sizes and separate columns exclude each other. */
export function assign(setup: Setup, column: number, role: Role): Setup {
  const plane = (r: Role) => r === 'length' || r === 'width' || r === 'across'
  const units = setup.columns.filter(c => hasSize(c.role) && c.unit).map(c => c.unit)
  return {
    ...setup, columns: setup.columns.map((c, i): Column => {
      if (i === column) {
        const old = hasSize(role) ? hasSize(c.role) : hasWeight(role) && hasWeight(c.role)
        return { role, ...(role === 'size' && c.round ? { round: true } : {}), ...(hasSize(role) ? { unit: old ? c.unit : (units[0] ?? 'cm') } : hasWeight(role) ? { unit: old ? c.unit : 'kg' } : {}) }
      }
      const clash = (c.role === role && role !== 'more') || (role === 'size' && plane(c.role)) || (plane(role) && c.role === 'size')
      return clash && role !== 'skip' ? { role: 'skip' } : c
    }),
  }
}

/** Sets the unit of a column; for sizes also of the others whose unit was only guessed. */
export const measure = (setup: Setup, column: number, unit: SizeUnit | WeightUnit): Setup => ({
  ...setup, columns: setup.columns.map((c, i) => (i === column || (c.guessed && hasSize(c.role) && hasSize(setup.columns[column].role)) ? { ...c, unit, guessed: undefined } : c)),
})

/** Rows that say the same are one kind of goods. Weights may differ by a tenth; the mean
 *  keeps the total. */
export function combine(goods: Good[]): Good[] {
  const out: Good[] = [], known = new Map<string, number[]>()
  for (const g of goods) {
    const like = known.get(g.key), k = like?.find(i => Math.abs(out[i].weight - g.weight) <= 0.1 * Math.max(out[i].weight, g.weight))
    if (k === undefined) {
      if (like) like.push(out.length)
      else known.set(g.key, [out.length])
      out.push(g)
      continue
    }
    const x = out[k], qty = x.qty + g.qty
    out[k] = {
      ...x, qty, weight: qty ? Number(((x.weight * x.qty + g.weight * g.qty) / qty).toFixed(4)) : x.weight,
      topLoad: x.topLoad !== null && g.topLoad !== null ? Math.min(x.topLoad, g.topLoad) : x.topLoad,
    }
  }
  return out
}

/** The rows with the values of merged cells in every cell they cover, for showing them. A
 *  text across the table stands there once. */
export function unfold(g: Grid): Value[][] {
  const s = new Sheet(g)
  return g.merged.length ? g.rows.map((own, r) => (s.across(r) ? own : Array.from({ length: s.width }, (_, c) => s.at(r, c)))) : g.rows
}

/** How much a sheet looks like a list of goods; the best one is shown first. */
export function promise(g: Grid): number {
  const s = new Sheet(g)
  let best = 0
  for (let r = 0; r < Math.min(g.rows.length, 80); r++) best = Math.max(best, headingScore(s, r))
  return best * Math.min(1, g.rows.length / 3) + Math.min(1, g.rows.length / 1000)
}

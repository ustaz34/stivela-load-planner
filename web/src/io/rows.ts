// Tables inside a text: rows whose cells are lined up with blanks, tabs, bars or dots, as they come out
// of a PDF or an e-mail. The heading says what a column means, and the cells say the rest themselves:
// "5,8 ton", "22 /koli", "2 wooden crates". Every row becomes goods; what stands around the table is
// read as words (prose.ts), so that "alle Paletten 120x80" below it still reaches the rows.
import { fold, isBlank, isTotalLine, meanings, orderIn, plainHead, rangeIn, readNumber, type Note, type Role } from './detect'
import type { Part } from './goods'
import { PLAINLY, phrasesOf, type Phrase, type Side, type Unit } from './phrases'
import { figures as tally, wordsOf, type Axis, type Pack, type Word } from './words'

/** One row, or the line below the rows that adds them up. */
export interface Row {
  /** Its lines, the last one included. */
  from: number
  to: number
  /** Rows of the same table say whether their weights are of one piece or of all. */
  table: number
  name: string
  parts: Part[]
  /** What a total line says: how many of each package, and kilograms. */
  sum?: { counts: number[]; gross?: number; net?: number }
  /** Cells that the table reader understands as they are: stop, stacking and the like. */
  more?: Partial<Record<Role, string>>
  /** Figures in cells that nothing explains. */
  left: number
  /** What speaks against it: cells that do not fit their column, and columns without a heading. */
  doubt: number
  /** There is a column that says how many. */
  counted?: boolean
  /** The table reader read it (blocks.ts): what it had to guess about the weight, and what it notes. */
  guess?: 'one' | 'all'
  marks?: Note[]
}
export interface Table {
  rows: Row[]
  /** Lines of headings, which say nothing about goods. */
  quiet: number[]
  /** Lines of a list of articles or prices, where others tell what is loaded. */
  apart?: number[]
  /** Lines that are understood and say nothing more, and what the table reader notes about all rows. */
  done?: number[]
  notes?: Note[]
  /** What its sums are worth that add up (judge.ts), 0 or less. */
  fits?: number
}

interface Cell { text: string; from: number; to: number }
/** `exact` when cells are counted, so that an empty one is one too; blanks only line them up. */
interface Cut { exact: boolean; /** Signs that sentences have as well. */ weak: boolean; cells: (line: string) => Cell[] }

const cutAt = (sep: RegExp, exact = true, weak = false): Cut => ({
  exact, weak,
  cells(line) {
    const out: Cell[] = []
    let from = 0
    const put = (to: number) => {
      const text = line.slice(from, to), start = from + text.length - text.trimStart().length
      if (exact) out.push({ text: text.trim(), from: out.length, to: out.length })
      else if (text.trim()) out.push({ text: text.trim(), from: start, to: start + text.trim().length })
    }
    for (const m of line.matchAll(sep)) { put(m.index); from = m.index + m[0].length }
    put(line.length)
    return out
  },
})
// A cell is trimmed anyway: a rule that begins with blanks takes ages over a long run of them.
const CUTS: Cut[] = [
  cutAt(/\t/g), cutAt(/[|│¦]/g), cutAt(/;/g), cutAt(/\.{3,}|…+|_{3,}|(?<=\s)\.{2}(?=\s)/g),
  // "550 x  500 x 600" is one size.
  cutAt(/(?<![x×*✕] ?)[ \u00a0]{2,}(?![x×*✕] ?\d)|\t+/g, false),
  cutAt(/(?<=\s)\/(?=\s)/g, true, true), cutAt(/(?<=\s)[—–-]+(?=\s)/g, true, true), cutAt(/→|->|=>/g), cutAt(/,(?!\d)|(?<!\d),/g, true, true),
]

// -------------------------------------------------------------------- cells

/** What a cell says by itself. */
interface Said {
  text: string
  /** All sides that it names, and the pallet that it names. */
  sides: Side[]
  base?: [number, number]
  mass?: Phrase
  count?: Phrase
  nums: number[]
  pack?: Pack
  /** Nothing but a word for a package: "wooden case", "6'lı palet". */
  just: boolean
  /** "6'lı palet": so many in each. */
  per?: number
  /** "255/palet", "her biri 680": of one of them. */
  each: boolean
  all: boolean
  /** How many packages carton numbers stand for: "1-12", "Pallet 5 and 6". */
  range: number
  unit?: Unit
  /** A unit and nothing else, such as "KG" below "Birim". */
  alone?: Word
  words: boolean
  /** "Koli 2", "Palet A": which one of them, and a name as long as its neighbours are the next ones. */
  nth: string
  money: boolean
  figures: number
}
const PACKS: [RegExp, string][] = [
  [/^pa?l{1,2}[ae]?t?s?$/, 'palet'], [/^ko?l[iı]?$|^kt$|^krt$|^crt$|^ctn$/, 'koli'], [/^sa?nd[iı]?k?$|^ks[an]?$/, 'sandık'], [/^va?r[iı]?l$/, 'varil'],
  [/^bi?do?n$/, 'bidon'], [/^[cç]u?v[ae]?l$/, 'çuval'], [/^ma?ka?r[ae]?$/, 'makara'], [/^ru?lo?$/, 'rulo'], [/^b[ao]?b[iı]?n$/, 'bobin'], [/^ba?ly[ae]?$/, 'balya'], [/^to?rb[ae]?$/, 'torba'],
]
/** "KT", "snd", "mkr": words for packages without their vowels. They count only where one is expected. */
const short = (word: string): Pack | undefined => { const w = fold(word).replace(/\W/g, ''), hit = w.length > 1 && w.length < 5 ? PACKS.find(p => p[0].test(w)) : undefined; return hit && wordsOf(`1 ${hit[1]}`)[1]?.pack }
const real = (p?: Pack) => (p && p.level > 0 ? p : undefined)

const heard = new Map<string, Said>()
function say(raw: string): Said {
  let s = heard.get(raw)
  if (s) return s
  // "1 450 kg"
  const text = isBlank(raw) ? '' : raw.replace(/^(\D*\d{1,3})((?: \d{3})+)(?=(?:[.,]\d+)?\s*(?:kgs?|lbs?|kilo)\b)/i, (_, a: string, b: string) => a + b.replace(/ /g, ''))
  // "tek koli" is how each of them is packed, and does not count them.
  const w = wordsOf(text).map((x): Word => (x.text === 'tek' ? { ...x, is: 'w', n: undefined } : x)), K = w.map(x => x.is).join(''), p = phrasesOf(w), packs = w.filter(x => x.pack), last = /^c?n\w$/.test(K) ? w[w.length - 1] : K === 'w' ? w[0] : undefined, brief = last && !packs.length ? short(last.text) : undefined
  const per = w.map(x => /^(\d+)'?l[iu]/.exec(x.text)?.[1]).find(Boolean), sizes = p.filter(x => x.is === 'size'), sides = sizes.flatMap(x => x.sides), long = w.length > 12
  const count = p.find(x => x.is === 'count' && x.n > 0 && x.how !== 'nth' && x.how !== 'per' && !x.on)
  s = {
    text: raw, sides: sides.length < 5 ? sides : [], base: sizes.find(x => x.base)?.base, mass: p.find(x => x.is === 'mass'),
    count: count ?? (brief && K !== 'w' ? p.find(x => x.is === 'number' && Number.isInteger(x.n)) : undefined),
    // Numbers in words count only in short cells: "bir şey konmaz" is no quantity.
    nums: long ? [] : w.flatMap((x, k) => (x.is === 'n' && w[k + 1]?.is !== 'y' && (/\d/.test(x.text) || x.n !== undefined && w.length < 4) ? [x.n ?? readNumber(x.text, ',', true)] : [])).filter(n => !Number.isNaN(n)),
    pack: (packs.find(x => x.pack!.level > 0) ?? packs[0])?.pack ?? brief, just: (packs.length > 0 || !!brief) && !sides.length && !w.some(x => x.is === 'n' && /\d/.test(x.text) && !per) && w.every(x => /[p_()'e]/.test(x.is) || PLAINLY.test(x.text) || x === last || /^\d+'?l[iu]/.test(x.text)),
    per: per ? Number(per) : undefined, each: /e|n[/(]p/.test(K), all: K.includes('s'), range: text && !/[.,]\d/.test(text) ? rangeIn(text.replace(/\s+(?:and|und|ve)\s+/i, ' & ')) : 0,
    unit: w.find(x => x.is === 'u')?.unit as Unit | undefined, alone: /^[kuy]\.?$/.test(K) ? w[0] : undefined, words: w.some(x => (x.is === 'w' || x.is === 'd' || x.is === '_' || x.is === 'v') && /[a-z]{2}/.test(x.text)), money: K.includes('z') && !sides.length, figures: tally(w), nth: /^p[.:]?[nwa]$/.test(K) && w[0].pack!.level > 0 && /^(?:\d{1,3}|[a-z])$/.test(w[w.length - 1].text) ? w[w.length - 1].text : '',
  }
  if (heard.size > 20000) heard.clear()
  heard.set(raw, s)
  return s
}
const blank = (s?: Said | null): s is null | undefined => !s || !s.text || isBlank(s.text)
/** "Toplam 6 palet", but not "toplam 5.400 kg" behind the name of the goods. */
const sums = (cells: (Said | null)[]) => { const own = cells.filter(s => !blank(s)) as Said[], k = own.findIndex(s => isTotalLine(s.text)); return k >= 0 && (k === 0 || !own[k].nums.length) && !own.some(s => s.sides.length > 1) }

/** "Koli 1", "Koli 2": the names of what stands in the rows. */
const oneByOne = (cells: Said[]) => cells.length > 1 && cells.every((s, i) => s.nth && (!i || (/\d/.test(s.nth) ? Number(s.nth) === Number(cells[i - 1].nth) + 1 : s.nth.charCodeAt(0) === cells[i - 1].nth.charCodeAt(0) + 1)))

/** What it costs to take a cell for this meaning: 0 fits, 3 does not. */
function odd(role: Role | '', s?: Said | null): number {
  if (blank(s)) return 0
  const { nums, sides } = s, one = nums.length === 1
  switch (role) {
    case 'name': case 'more': case 'care': case 'stop': return s.words || s.pack ? 0 : sides.length > 1 ? 1 : 1.5
    case 'qty': case 'pieces': case 'inner': return sides.length > 1 && s.count?.pack ? 0.3 : sides.length || s.mass || s.money ? 3 : s.count || (one && Number.isInteger(nums[0])) ? 0 : 3
    case 'range': case 'until': return s.range ? 0 : 3
    case 'size': return sides.length > 1 || s.base ? 0 : nums.length > 1 && !s.words ? 0.4 : sides.length || one ? 1.6 : 3
    case 'length': case 'width': case 'height': case 'across': return sides.length > 1 ? 1.5 : sides.length || (one && !s.mass) ? 0 : 3
    case 'gross': case 'grossAll': case 'net': case 'netAll': case 'single': return sides.length || s.money ? 3 : s.mass || (one && !s.count?.pack) ? 0 : 3
    case 'kind': return s.just || s.alone ? 0 : s.pack ? 0.4 : s.words ? 1 : 2
    default: return 0.4
  }
}

// -------------------------------------------------------------------- columns

interface Column {
  from: number
  to: number
  head: string
  role: Role | ''
  pack?: Pack
  unit?: Unit
  kilo?: string
  each: boolean
  /** The heading speaks of the product, not of what it is packed in. */
  inner: boolean
  /** "1/3", "2/3", "3/3": every row is one of so many, and not what lies between two numbers. */
  nth?: boolean
}
/** Words above the numbers of rows, and above what never tells of goods. */
const NUMBERED = /^(?:s ?no|no|nr|sira|sira no|pos|item|item no|line|sn|sr|sr no|s\/n|#|kod\w*|code|\w+ (?:no|nr|kod\w*|code)|ref\w*|sku|material|artikelnummer|kalem)$/
/** Whether a column holds the numbers of its rows, or codes. */
export const isCode = (head: string) => NUMBERED.test(plainHead(head))
const numbered = (k: Column) => isCode(k.head)
/** What a heading may mean; the table reader knows most of them. */
function meant(head: string): [Role, number][] {
  const h = plainHead(head)
  if (/^(?:nos|kac|kac tane|hu qty|set|sets|takim|adt|stk|kap adet)$/.test(h)) return [['qty', 3.2]]
  if (/^(?:tonaj|tonnage|kantar)$/.test(h)) return [['gross', 3]]
  if (/^(?:ne|malin cinsi|mal cinsi|icerik)$/.test(h)) return [['name', 3.5]]
  // "Palete dizilim", "Paletteki koli", "ctns / pallet": how many go on one.
  if (/^palet ?(?:basi|basina|ici)\b|^palet(?:e|te|teki) (?:dizil|koli|kutu|adet|adedi|kac|sigan|cuval|torba|varil)|\b(?:per|je|pro|auf) (?:pallet|palette|plt)\b/.test(h)) return [['inner', 5]]
  return meanings(head)
}
function columnOf(c: Cell): Column {
  const w = wordsOf(`${c.text}: 1`), h = plainHead(c.text), of = (is: string) => w.find(x => x.is === is), pack = real(w.find(x => real(x.pack))?.pack), piece = w.some(x => x.pack?.level === 0)
  return {
    from: c.from, to: c.to, head: c.text, role: meant(c.text)[0]?.[0] ?? '', pack: pack ?? real(short(h)), unit: of('u')?.unit as Unit | undefined,
    kilo: of('k')?.unit ?? (/\bton/.test(h) ? 't' : undefined), each: !!of('e') || /\b(?:birim|unit|tek)\b|\/\s*\w/.test(fold(c.text)) || ((!!pack || piece) && !of('s')), inner: !pack && (piece || /\b(?:urun|product|artikel|item|parca|net)\b/.test(h)),
  }
}

/** How much a line looks like the heading of a list of goods. */
function headed(cells: Cell[]): number {
  const best = new Map<Role, number>()
  let figures = 0
  for (const { text } of cells) {
    if (!text) continue
    if (text.length > 60 || /:\s*\S/.test(text)) { figures++; continue }
    if (/\d/.test(text.replace(/\([^)]*\)|\bm[23]\b/gi, ''))) { figures++; continue }
    const m = meant(text)[0]
    if (m) best.set(m[0], Math.max(best.get(m[0]) ?? 0, Math.min(5, m[1])))
  }
  const says = [...best.keys()].some(k => /^(?:qty|pieces|size|length|width|height|gross|grossAll|net|netAll|single)$/.test(k))
  return says && best.size > 1 ? [...best.values()].reduce((a, b) => a + b, 0) - figures * 4 : 0
}
/** A second line of the heading: "(cm)", "(kgs)", or words where the first line has a gap or half a name. */
const goesOn = (cells: Cell[], columns: Column[], exact: boolean) => cells.length > 0 && cells.every(({ text }) => text.length < 30 && !/\d|:/.test(text.replace(/\([^)]*\)/g, '')))
  && (cells.every(({ text }) => /^\(.{1,24}\)$/.test(text) || /^(?:mm|cm|mt?|in|inch(?:es)?|zoll|kgs?|lbs?|gr?|t|ton|m[3³]|cbm|adet|pcs|stk|ctns?|koli|palet)\.?$/i.test(text)) || (!exact && cells.length > 1 && cells.filter(c => columns.some(k => k.from < c.to && c.from < k.to)).length >= cells.length * 0.6))

/** The columns of a heading of one line or two. */
function join(columns: Column[], cells: Cell[], exact: boolean): Column[] {
  const out = columns.slice()
  for (const c of cells) {
    const k = exact ? c.from : out.findIndex(k => k.from < c.to + 1 && c.from < k.to + 1)
    if (k >= 0 && out[k]) out[k] = columnOf({ text: `${out[k].head} ${c.text}`, from: exact ? k : Math.min(out[k].from, c.from), to: exact ? k : Math.max(out[k].to, c.to) })
    else if (!exact) out.push(columnOf(c))
  }
  return exact ? out : out.sort((a, b) => a.from - b.from)
}

/** Puts the cells of a line below the columns: in their order, and where they stand if they are lined up. */
function placed(cells: Cell[], columns: Column[], exact: boolean): (Said | null)[] {
  const out: (Said | null)[] = columns.map(() => null)
  if (exact) { cells.forEach((c, k) => { if (k < out.length && c.text) out[k] = say(c.text) }); return out }
  const own = cells.filter(c => c.text), said = own.map(c => say(c.text)), n = own.length, m = columns.length
  // As many cells as columns: one each, wherever they stand.
  if (n === m && said.reduce((sum, s, k) => sum + Math.min(1.5, odd(columns[k].role, s)), 0) < 1.6) return said
  const apart = (c: Cell, k: Column) => Math.min(1.5, Math.max(0, k.from - c.to + 1, c.from - k.to + 1) / 8)
  // The cheapest way to hand them out from left to right. A column may stay empty, a cell may not.
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)), way = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1))
  cost[0].fill(0)
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const put = cost[i - 1][j - 1] + apart(own[i - 1], columns[j - 1]) + odd(columns[j - 1].role, said[i - 1]) * 0.6, skip = cost[i][j - 1] + 0.1, join = cost[i - 1][j] + 2.5
    const least = Math.min(put, skip, join)
    cost[i][j] = least
    way[i][j] = least === put ? 1 : least === skip ? 2 : 3
  }
  const held: number[][] = columns.map(() => [])
  for (let i = n, j = m; i > 0 && j > 0;) if (way[i][j] === 2) j--; else held[way[i][j] === 1 ? --j : j - 1].push(--i)
  // Cells that share a column are read once they are all together: a line may hold thousands of them.
  held.forEach((all, at) => { if (all.length) out[at] = all.length > 1 ? say(all.reverse().map(i => own[i].text).join(' ')) : said[all[0]] })
  return out
}

const share = (cells: (Said | null)[], is: (s: Said) => unknown) => { const own = cells.filter(s => !blank(s)) as Said[]; return own.length ? own.filter(is).length / own.length : 0 }
const middle = (n: number[]) => [...n].sort((a, b) => a - b)[n.length >> 1] ?? 0

/** Decides what every column means, by its heading and by what stands in it. */
function settle(columns: Column[], body: (Said | null)[][]) {
  const of = (c: number) => body.map(r => r[c]), taken = (r: Role) => columns.some(c => c.role === r)
  let claims: [number, number, Role][] = []
  columns.forEach((k, c) => {
    const own = of(c).flatMap(s => (blank(s) ? [] : [/^\D{0,16}(\d{1,3}) ?(?:\/|of|von) ?(\d{1,3})$/i.exec(s.text.trim())]))
    k.nth = own.length > 1 && own.every(m => m && Number(m[1]) <= Number(m[2]) && m[2] === own[0]![2]) && new Set(own.map(m => m![1])).size === own.length
  })
  columns.forEach((k, c) => {
    const cells = of(c), fit = (r: Role) => share(cells, s => odd(r, s) < 0.5), said = meant(k.head), full = cells.filter(s => !blank(s)) as Said[]
    const run = full.length > 1 && full.every((s, i) => s.nums.length === 1 && (!i || s.nums[0] === full[i - 1].nums[0] + 1))
    k.role = ''
    if (!full.length) return
    if (oneByOne(full)) { claims.push([5, c, 'name']); return }
    for (const [r, p] of said) claims.push([p * (r === 'range' && !run && !share(cells, s => s.range > 1 || s.words) ? 0.3 : 1) * fit(r) * (r === 'qty' && run && k.pack && full.length > 2 ? 0.5 : 1), c, r])
    // "Set", "Plt", "Ctns" above whole numbers.
    if (!said.length && /^[a-z]+$/.test(plainHead(k.head)) && columnOf({ text: k.head, from: 0, to: 0 }).inner && fit('qty') > 0.8) claims.push([3, c, 'qty'])
    // What the cells say themselves: "480 koli", "PALET", "5,8 ton", "en 80".
    const three = share(cells, s => s.sides.length > 2 || s.base), two = share(cells, s => s.sides.length === 2), weighed = share(cells, s => s.mass), sides = share(cells, s => s.sides.length === 1 && s.sides[0].axis)
    const counted = share(cells, s => s.count?.pack), whole = share(cells, s => (s.count || (s.nums.length === 1 && Number.isInteger(s.nums[0]) && !s.words)) && !s.mass && !s.sides.length)
    if (three + two > 0.6) claims.push([4.4 * three + 3.4 * two, c, 'size'])
    if (weighed > 0.6 && !said.some(([r]) => /^(?:gross|net|single)/.test(r))) claims.push([4.4 * weighed, c, share(cells, s => s.mass?.net) > 0.5 ? 'net' : 'gross'])
    if (sides > 0.6) { const axis = full.find(s => s.sides[0]?.axis)!.sides[0].axis!; claims.push([4.6, c, axis === 'depth' ? 'length' : axis]) }
    if (counted > 0.3 && counted + whole > 0.9 && share(cells, s => s.count && !s.mass) + (counted < 1 ? whole : 0) > 0.8) claims.push([5, c, 'qty'])
    if (share(cells, s => s.just) > 0.6) claims.push([4.2, c, 'kind'])
    // "Pal. 1, 2, 3" beside "Kartons 24, 24, 18": the numbers of the pallets, one in each row.
    if (run && full.length === body.length && full[0].nums[0] === 1 && (k.pack?.level ?? 0) > 1 && columns.some((x, j) => j !== c && x.pack && x.pack.level === 1 && meant(x.head)[0]?.[0] === 'qty')) claims.push([5, c, 'range'])
    if (share(cells, s => s.range > 1 || (s.range && s.pack && !s.count && s.nums.length)) > 0.4 && !three && !two && !counted) claims.push([4.1, c, 'range'])
    if (share(cells, s => s.words && !s.just && !s.mass && s.sides.length < 2 && !s.money) > 0.4 && !said.length && !counted) claims.push([1.5 + share(cells, s => /\p{L}{3}/u.test(s.text) && !/^\S*\d\S*$/.test(s.text)), c, 'name'])
  })
  // One letter alone is a side only next to another side: S, M, L, XL are sizes of clothes.
  const axes = new Set(claims.filter(k => AXES[k[2]]).map(k => k[2])).size
  if (axes < 2) claims = claims.filter(k => !AXES[k[2]] || !/^[a-z]$/.test(plainHead(columns[k[1]].head)))
  claims.sort((a, b) => b[0] - a[0])
  // "Halı ebadı 160x230 | Rulo boyu 165 | Rulo çapı 38": a carpet that is rolled up has the size of the roll.
  const rolled = claims.some(([p, c, r]) => r === 'length' && p > 2 && claims.some(([q, d, s]) => s === 'across' && q > 2 && d !== c))
  for (const [score, c, role] of claims) {
    const k = columns[c], twin = columns.find(x => x.role === role)
    if (score < 0.9 || k.role || role === 'more') continue
    // Two columns may count or measure: the products, and what they are packed in.
    if (twin && !(/^(?:qty|size|gross|net)$/.test(role) && k.head && (twin.pack?.key !== k.pack?.key || twin.inner !== k.inner))) continue
    if (role === 'size' && ((taken('length') && taken('width')) || (rolled && share(of(c), s => s.sides.length > 2 || s.base) < 0.1))) continue
    if (/^(?:length|width)$/.test(role) && columns.some(x => x.role === 'size' && x.pack?.key === k.pack?.key && !x.inner)) continue
    k.role = role
  }
  figures(columns, body)
  // "Palettenmaße (in)" may stand above the first of three columns only.
  const sides = columns.filter(k => /^(?:length|width|height)$/.test(k.role)), units = new Set(sides.flatMap(k => k.unit ?? []))
  if (units.size === 1) for (const k of sides) k.unit ??= [...units][0]
  if (!taken('name')) { const c = columns.findIndex((k, c) => !k.role && !numbered(k) && share(of(c), s => s.words && !s.money) > 0.5); if (c >= 0) columns[c].role = 'name' }
  // "Seramik | 60x60": what comes with the name tells goods of the same name apart.
  const name = columns.findIndex(k => k.role === 'name'), names = body.map(r => r[name]?.text).filter(Boolean)
  if (name >= 0 && new Set(names).size < body.length) columns.forEach((k, c) => { if (!k.role && !numbered(k) && share(of(c), s => (s.words || s.sides.length) && !s.money) > 0.7) k.role = 'more' })
}
const AXES: Partial<Record<Role, Axis>> = { length: 'length', width: 'width', height: 'height', across: 'across' }

/** "Kg | Toplam": of all pieces, whatever it is. */
const SUM = /^(?:toplam|topl?|total|gesamt|summe)$/
/** Columns of bare figures that no heading explains: how many, three sides and a weight, in this order. */
function figures(columns: Column[], body: (Said | null)[][]) {
  const of = (c: number) => body.map(r => r[c]).filter(s => !blank(s)) as Said[], has = (r: RegExp) => columns.some((k, c) => r.test(k.role) || (r === counts && k.role === 'name' && oneByOne(of(c)))), counts = /^(?:qty|pieces|range)$/, heavy = /^(?:gross|net|single)/
  const nums = (c: number) => of(c).map(s => s.nums[0])
  const bare = columns.flatMap((k, c) => {
    const own = of(c), known = k.head && (!meant(k.head).length || numbered(k)) && !SUM.test(plainHead(k.head))
    return !k.role && !known && own.length >= body.length * 0.6 && own.every(s => s.nums.length === 1 && !s.words && !s.money) && !(c === 0 && own.length > 1 && nums(c).every((n, i) => n === i + 1)) ? [c] : []
  })
  const whole = (c: number) => nums(c).every(Number.isInteger)
  // "2 | 1450 | 2900" above "4 | 120 | 480": how many, what one weighs and what all of them do.
  if (!has(counts) && !has(heavy) && bare.length > 2 && bare.length < 9) for (const all of bare) {
    const [n, one] = bare.flatMap((a, i) => bare.slice(i + 1).map(b => [a, b])).find(([a, b]) => a !== all && b !== all && whole(a) && nums(a).some(x => x > 1) && of(all).length === of(a).length && of(b).length === of(a).length && nums(all).every((x, i) => x > 0 && Math.abs(x - nums(a)[i] * nums(b)[i]) <= Math.max(0.011, x * 0.002))) ?? []
    if (n === undefined || one === undefined) continue
    columns[n].role = 'qty'
    columns[one].role = 'gross'
    columns[all].role = 'grossAll'
    for (const c of [n, one, all]) bare.splice(bare.indexOf(c), 1)
    break
  }
  if (!has(/^(?:size|length|width|height)$/) && bare.length > 2) {
    const first = bare.length > 4 || (bare.length === 4 && !has(counts) && whole(bare[0]) && middle(nums(bare[0])) < Math.min(...bare.slice(1, 4).map(c => middle(nums(c)))) * 0.6) ? 1 : 0
    const three = bare.slice(first, first + 3)
    if (three.length === 3) { (['length', 'width', 'height'] as const).forEach((r, i) => { columns[three[i]].role = r }); bare.splice(first, 3) }
  }
  // "5 | 120x80 | 145 | 720": a base, and how high the pallets are in a column of its own.
  const flat = has(/^height$/) ? -1 : columns.findIndex((k, c) => k.role === 'size' && !k.head && share(of(c), s => s.sides.length === 2 || (s.base && !s.sides.length)) > 0.6)
  if (flat >= 0) {
    const long = middle(of(flat).map(s => (s.base ? 120 : Math.max(...s.sides.map(x => x.n))))), scale = long > 300 ? 10 : long < 10 ? 0.01 : 1, usual = long / scale >= 80 ? 150 : (long / scale) * 0.6
    const far = (c: number) => Math.abs(Math.log(middle(of(c).map(s => s.nums[0] ?? s.sides[0]?.n ?? 0)) / scale / usual)), sole = columns.flatMap((k, c) => (!k.role && !k.head && c > flat && (bare.includes(c) || share(of(c), s => s.sides.length === 1) > 0.6) ? [c] : []))
    // Alone behind the base it may be the weight as well.
    const tall = sole.filter(c => far(c) < (sole.length > 1 || has(heavy) ? 1.2 : 0.7)).sort((a, b) => far(a) - far(b))[0]
    if (tall !== undefined) { columns[tall].role = 'height'; if (bare.includes(tall)) bare.splice(bare.indexOf(tall), 1) }
  }
  const sized = columns.findIndex(k => /^(?:size|length)$/.test(k.role))
  for (const c of bare) if (!columns[c].role) {
    if (!has(counts) && whole(c) && (c < sized || has(heavy) || bare.length > 1)) columns[c].role = 'qty'
    else if (!has(heavy) && has(counts)) columns[c].role = 'gross'
  }
}

// -------------------------------------------------------------------- rows

const KILOS: Record<string, number> = { kg: 1, g: 0.001, t: 1000, lb: 0.45359237 }

/** Puts together what the cells of a row say about the goods and what they are packed in. */
function goodsOf(cells: (Said | null)[], columns: Column[]): Pick<Row, 'parts' | 'name' | 'more'> {
  const parts: Part[] = [], own = columns.flatMap((k, c) => (blank(cells[c]) || !k.role ? [] : [[k, cells[c]!] as const])), all = (r: RegExp) => own.filter(([k]) => r.test(k.role))
  const key = (p?: Pack) => real(p)?.key ?? '', find = (p?: Pack) => parts.find(x => key(x.pack) === key(p))
  const part = (p?: Pack): Part => { let x = find(p); if (!x) parts.push(x = { n: 0, sides: [], ...(p ? { pack: p } : {}) }); return x }
  const set = (p: Part, what: Partial<Part>) => { Object.assign(p, what) }

  const kind = all(/^kind$/)[0]?.[1], names = all(/^(?:name|more)$/).map(([, s]) => s)
  for (const [k, s] of all(/^(?:qty|pieces)$/)) {
    // "1250 | KG" weighs that much, and how many pieces it is nobody says.
    if (kind?.alone && !s.count) { if (kind.alone.is === 'k' && s.nums[0] > 0) set(part(k.pack), { grossAll: s.nums[0] * KILOS[kind.alone.unit!] }); continue }
    const n = s.count?.n ?? s.nums[0], pack = real(s.count?.pack) ?? (s.nums.length ? real(s.pack) : undefined) ?? k.pack
    if (n > 0) set(part(k.role === 'pieces' ? undefined : pack), { n })
  }
  if (real(kind?.pack)) {
    const n = kind!.count?.n ?? (kind!.per ? undefined : kind!.nums[0]), loose = find()
    if (kind!.per && loose?.n) { set(loose, { per: kind!.per }); part(kind!.pack) }
    else if (n) set(part(kind!.pack), { n })
    // "5 | PALLET" counts the pallets.
    else if (loose?.n && !find(kind!.pack)) loose.pack = kind!.pack
  }
  for (const [k, s] of all(/^inner$/)) { const n = s.count?.n ?? s.nums[0]; if (n > 0) { const p = part(); p.per = n; const out = k.pack ?? real(s.pack); if (out) part(out) } }
  for (const [k, s] of all(/^range$/)) if (s.range) { const p = part(real(s.pack) ?? k.pack ?? kind?.pack); if (!p.n) p.n = k.nth ? 1 : s.range }
  // "10 pallets 100x100x80 cm" in one cell.
  if (!parts.some(p => p.n)) for (const [, s] of own) if (s.count && s.sides.length > 1) { set(part(s.count.pack), { n: s.count.n }); break }
  if (!parts.length) part(kind?.pack ?? columns.find(k => k.role === 'size')?.pack)
  // "Akü paleti", "Civata kolisi": what the name calls them.
  const called = names.map(s => s.pack).find(real)
  if (called && parts.length === 1 && !real(parts[0].pack)) parts[0].pack = called

  /** Whose size or weight it is, where the heading does not say it: that of the outermost goods. */
  const whose = (k: Column, s: Said, p?: Pack): Part => {
    const pack = real(p) ?? (s.count ? undefined : real(s.pack)) ?? k.pack
    if (pack) { const at = find(pack), loose = find(); if (at || !loose || parts.length > 1) return part(pack); loose.pack = pack; return loose }
    return (k.inner && parts.length > 1 ? find() : undefined) ?? parts.reduce((a, b) => ((b.pack?.level ?? 0) > (a.pack?.level ?? 0) ? b : a))
  }
  for (const [k, s] of all(/^(?:size|length|width|height|across)$/)) {
    const p = whose(k, s), axis = AXES[k.role as Role]
    if (axis && s.sides.length < 2) {
      const side = s.sides[0], n = side?.n ?? s.nums[0], unit = side?.unit ?? s.unit ?? k.unit
      if (n > 0) p.sides = [...p.sides, { n, text: String(n), ...(unit ? { unit } : {}), axis }]
      continue
    }
    const sides = s.sides.length ? s.sides : s.nums.length > 1 && s.nums.length < 4 ? s.nums.map((n): Side => ({ n, text: String(n) })) : []
    if (s.base && !sides.length) { set(p, { base: s.base }); continue }
    const at = orderIn(k.head), named = sides.length === 3 && at.some((x, i) => x !== i) && !sides.some(x => x.axis)
    set(p, { sides: sides.map((x, i) => ({ ...x, ...(x.unit || !k.unit ? {} : { unit: k.unit, guess: undefined }), ...(named ? { axis: (['length', 'width', 'height'] as const)[at.indexOf(i)] } : {}) })), base: s.base })
  }
  for (const [k, s] of all(/^(?:gross|grossAll|net|netAll|single)$/)) {
    const m = s.mass, kg = m ? (m.open && k.kilo ? m.n * KILOS[k.kilo] : m.n) : s.nums[0] * KILOS[k.kilo ?? 'kg'], net = /^net/.test(k.role)
    if (!(kg > 0)) continue
    const lines = m?.all || s.all || (/All$/.test(k.role) && !s.each), p = whose(k, s, m?.of)
    if (lines) p[net ? 'netAll' : 'grossAll'] = kg
    else p[net ? 'net' : 'gross'] = { kg, each: s.each || m?.each || k.each || undefined }
  }
  // "Ø 125 | L 125 | B 125 | H 102": the reel fills a box, and its diameter says nothing new.
  for (const p of parts) if ((['length', 'width', 'height'] as const).every(a => p.sides.some(s => s.axis === a))) p.sides = p.sides.filter(s => s.axis !== 'across')
  const more = Object.fromEntries(own.filter(([k]) => /^(?:stop|stack|topLoad|upright|tilt|floor|care)$/.test(k.role)).map(([k, s]) => [k.role, s.text]))
  const name = names.map(s => s.text).join(' ') || (kind && !kind.just && !kind.alone ? kind.text : '') || rest(all(/^qty$/).map(([, s]) => s)[0])
  return { parts, name: name.replace(/^\(?\d{1,3}[.)]\s+/, ''), ...(Object.keys(more).length ? { more } : {}) }
}
/** Sides that find no place in a size: three make one, and a diameter stands for two of them. */
const over = (parts: Part[]) => parts.reduce((n, p) => n + Math.max(0, p.sides.reduce((k, s) => k + (s.axis === 'across' ? 2 : 1), 0) - 3), 0)
/** "2 Paletten Gussteile": the name in the cell with the quantity. */
const rest = (s?: Said) => s?.count?.name ?? ''

/** Finds the tables that this way of cutting the lines gives. */
function cutBy(lines: string[], cut: Cut): Table | null {
  const cells = lines.map(l => cut.cells(l)), full = cells.map(c => c.filter(x => x.text)), rows: Row[] = [], quiet: number[] = []
  const scores = full.map(c => (c.length > 1 && c.length < 40 ? headed(c) : 0)), top = Math.max(0, ...scores), good = (i: number) => scores[i] > Math.max(4.5, top * 0.6)
  let at = 0, table = 0
  while (at < lines.length && table < 20) {
    let head = -1
    for (let i = at; i < lines.length && head < 0; i++) if (good(i)) head = i
    // Of two lines of a heading the second one may say more.
    if (head >= 0 && good(head + 1) && scores[head + 1] > scores[head] && !cut.exact) head++
    let columns: Column[], from: number, end = lines.length
    if (head >= 0) {
      columns = cells[head].map(columnOf)
      from = head + 1
      quiet.push(head)
      const above = head > at && full[head - 1].length > 1 && goesOn(full[head - 1], columns, cut.exact) ? full[head - 1] : null
      if (above) { columns = join(above.map(columnOf), full[head], cut.exact); quiet.push(head - 1) }
      while (from < lines.length && from < head + 3 && goesOn(full[from], columns, cut.exact)) { columns = join(columns, full[from], cut.exact); quiet.push(from++) }
      for (let i = from + 1; i < lines.length; i++) if (good(i)) { end = i; break }
      if (!cut.exact) columns = parted(columns, full.slice(from, end))
    } else {
      if (table) break
      // Without a heading the fullest line shows the columns.
      const telling = full.map(c => (c.length > 2 && c.some(x => { const s = say(x.text); return s.sides.length || s.nums.length }) ? c.length : 0)), most = Math.max(...telling)
      if (most < 3 || (telling.filter(n => n >= most - 1).length < (cut.weak ? Math.max(2, lines.filter(l => l.trim()).length * 0.5) : 2) && cut !== CUTS[0])) return null
      columns = cells[telling.indexOf(most)].map(c => ({ ...columnOf({ ...c, text: '' }), role: '' }))
      from = 0
    }
    rows.push(...body(lines, cells, full, columns, from, end, cut.exact, table))
    at = end
    table++
    if (head < 0) break
  }
  // A sentence with commas is no table.
  return rows.filter(r => !r.sum).length > (cut.weak ? 1 : 0) ? { rows, quiet } : null
}

/** "S.No Cinsi" above "1    Havlu": one blank between two headings. */
function parted(columns: Column[], body: Cell[][]): Column[] {
  body = body.filter(r => r.length > columns.length)
  return columns.flatMap(k => {
    if (!/\S \S/.test(k.head)) return [k]
    const over = body.map(r => r.filter(c => c.from < k.to && c.to > k.from)).filter(r => r.length), two = over.filter(r => r.length === 2)
    if (two.length < 1 || two.length < over.length * 0.6) return [k]
    const start = middle(two.map(r => r[1].from)) - k.from, blanks = [...k.head.matchAll(/ /g)].map(m => m.index), cut = blanks.reduce((a, b) => (Math.abs(b + 1 - start) < Math.abs(a + 1 - start) ? b : a))
    return Math.abs(cut + 1 - start) > 4 ? [k] : [columnOf({ text: k.head.slice(0, cut), from: k.from, to: k.from + cut }), columnOf({ text: k.head.slice(cut + 1), from: k.from + cut + 1, to: k.to })]
  })
}

/** Figures of a cell that say nothing. A heading that nobody understands explains them in part. */
function idle(k: Column, s: Said | null): number {
  if (blank(s) || /^(?:name|more|care|stop|kind|range|until)$/.test(k.role) || (!k.role && numbered(k))) return 0
  if (!k.role || odd(k.role, s) >= 2) return s.figures * (k.head ? 0.3 : 1)
  // "12 palet 100x120x160" below "Adet": nobody hears the size.
  return Math.max(0, s.figures - (/^(?:size|length|width|height|across)$/.test(k.role) ? (s.sides.length || Math.min(3, s.nums.length)) + (s.count ? 1 : 0) : 1))
}

const TELLS = /^(?:qty|pieces|inner|size|length|width|height|across|gross|grossAll|net|netAll|single)$/, WEIGHS = /^(?:gross|grossAll|net|netAll|single)$/
function body(lines: string[], cells: Cell[][], full: Cell[][], columns: Column[], from: number, end: number, exact: boolean, table: number): Row[] {
  const many = Math.max(2, Math.min(3, columns.length)), like = (i: number) => full[i].length >= many || (columns.length < 3 && full[i].length > 1)
  let set = Array.from({ length: end - from }, (_, k) => (like(from + k) ? placed(cells[from + k], columns, exact) : null))
  // Lines that are none of the rows would confuse the columns: those with figures go first.
  const telling = set.filter(r => r && r.filter(s => !blank(s) && (s.nums.length || s.sides.length)).length > 1 && !sums(r)) as (Said | null)[][]
  if (!telling.length) return []
  settle(columns, telling.slice(0, 200))
  if (!columns.some(k => /^(?:qty|pieces|range|size|length|gross|grossAll)$/.test(k.role))) return []
  set = Array.from({ length: end - from }, (_, k) => (full[from + k].length > 1 || (!exact && full[from + k].length) ? placed(cells[from + k], columns, exact) : null))

  const rows: Row[] = [], first = (r: (Said | null)[]) => r.findIndex(s => !blank(s))
  const counted = columns.some(k => /^(?:qty|pieces|range)$/.test(k.role))
  // What the table reader says of its own guesses counts here as well.
  const guessed = (columns.some(k => k.head) ? 0 : 0.4)
  let open: { row: Row; cells: (Said | null)[] } | null = null, name = '', empty = 0, off = 0
  const close = () => { if (open) { const { row, cells } = open; Object.assign(row, goodsOf(cells, columns)); row.left = cells.reduce((n, s, j) => n + idle(columns[j], s), over(row.parts)); row.counted = counted; row.doubt = cells.reduce((n, s, j) => n + (!blank(s) && columns[j].role && odd(columns[j].role, s) >= 2 ? 2 : 0), rows.length ? 0 : guessed); if (row.name && !blank(cells[columns.findIndex(k => k.role === 'name')])) name = row.name; else row.name = `${name} ${row.name}`.trim(); rows.push(row) } open = null }
  for (let k = 0; k < set.length; k++) {
    const i = from + k, r = set[k]
    if (!lines[i].trim()) { empty++; continue }
    const told = r ? columns.flatMap((c, j) => (blank(r[j]) || !c.role ? [] : [{ c, s: r[j]!, odd: odd(c.role, r[j]) }])) : []
    const figures = told.filter(t => TELLS.test(t.c.role) && t.odd < 1 && (t.s.nums.length || t.s.sides.length)), wrong = told.filter(t => t.odd >= 2 && t.c.role !== 'range').length
    const named = told.some(t => t.c.role === 'name' && t.s.words), before = open as { row: Row; cells: (Said | null)[] } | null
    if (r && (sums(r) || (figures.length > 0 && !r.some(s => s?.words) && figures.every(t => t.c.role === 'qty' || t.c.role === 'pieces' || WEIGHS.test(t.c.role)) && rows.length + (open ? 1 : 0) > 1 && !columns.some((c, j) => c.role === 'range' && !blank(r[j]))))) {
      close()
      const total: Row = { from: i, to: i, table, name: '', parts: [], sum: { counts: [] }, left: 0, doubt: 0 }
      for (const s of r) if (s?.count && !told.some(t => t.s === s)) total.sum!.counts.push(s.count.n)
      for (const t of figures) {
        const n = t.s.count?.n ?? t.s.nums[0]
        if (!WEIGHS.test(t.c.role)) { if (t.c.role !== 'inner') total.sum!.counts.push(n) } else if (t.c.role !== 'single') total.sum![/^net/.test(t.c.role) ? 'net' : 'gross'] = t.s.mass ? t.s.mass.n : n * KILOS[t.c.kilo ?? 'kg']
      }
      if (total.sum!.counts.length || total.sum!.gross || total.sum!.net) rows.push(total)
      continue
    }
    // A name or a package that goes on in the next line, below the cell where it began.
    if (r && before && !empty && before.row.to === i - 1 && !wrong) {
      // "18 | Masa tablası, meşe" above "| kaplama | 185x95x12 | 38".
      const says = (s: Said | null, j: number) => !blank(s) && TELLS.test(columns[j].role) && (s.nums.length || s.sides.length), counts = (j: number) => /^(?:qty|pieces|inner)$/.test(columns[j].role)
      const waits = !before.cells.some((s, j) => says(s, j) && !(counts(j) && blank(r[j]) && !r.some((s, j) => says(s, j) && counts(j)))), later = first(r) > first(before.cells) && (exact || full[i][0].from >= columns[first(r)].from - 2)
      if ((waits && figures.length > 0 && (later || (first(r) === 0 && columns[0].role === 'name'))) || (!figures.length && told.length > 0 && later && told.every(t => /^(?:name|kind|more)$/.test(t.c.role)))) {
        r.forEach((s, j) => { if (!blank(s)) { const x = before.cells[j]; before.cells[j] = blank(x) ? s : say(`${x.text} ${s.text}`) } })
        before.row.to = i
        continue
      }
    }
    const waiting = !!r && named && !figures.length && !wrong && !!full[i + 1]?.length && full[i].length < columns.length && head(k)
    if (r && ((figures.length > 0 && !wrong && (figures.length > 1 || told.length > 1)) || waiting)) {
      close()
      open = { row: { from: i, to: i, table, name: '', parts: [], left: 0, doubt: 0 }, cells: r }
      empty = off = 0
      continue
    }
    close()
    // Words between the rows are a caption; a few lines of them end the table.
    if (++off > 3) break
  }
  close()
  return rows.filter(r => r.sum || r.parts.some(p => p.n || p.sides.length || p.base || p.gross || p.grossAll || p.net || p.netAll))

  /** Whether the next line has the figures that this one lacks. */
  function head(k: number) { const next = set[k + 1]; return !!next && columns.some((c, j) => TELLS.test(c.role) && !blank(next[j]) && odd(c.role, next[j]) < 1) && first(next) > first(set[k]!) }
}

const WORD = /\d[\d.,]*(?: ?[x×*✕] ?\d[\d.,]*){1,2}(?: ?(?:mm|cm|m)\b)?|\d[\d.,]* ?(?:kgs?|mm|cm|m|ton|lbs?)\b|\S+/gi
/** "Adet Cinsi Boy En Yük Kg" above "2 Transfer panosu 80 60 180 145": columns with one blank between
 *  them, as many PDFs give them. Only names have several words, so the first words of a row belong to
 *  the columns left of the name and the last ones to those right of it. Gives the lines with tabs. */
function spaced(lines: string[]): string[] | null {
  const out = lines.slice()
  let found = 0
  for (let i = 0; i < lines.length && found < 20; i++) {
    const line = lines[i].trim(), heads = line.replace(/ (?=\()/g, '\u0001').split(' ').map(x => x.replace(/\u0001/g, ' '))
    if (/\s{2,}|[\t|;:\d]/.test(line) || heads.length < 3 || heads.length > 16) continue
    const rows: [number, string[]][] = []
    for (let j = i + 1; j < lines.length && rows.length < 300 && lines[j].trim(); j++) if (!/\s{2,}|\t/.test(lines[j].trim()) && !isTotalLine(lines[j])) rows.push([j, lines[j].match(WORD) ?? []])
    if (!rows.length) continue
    // The best ways to part the heading into so many columns: "Kap adedi" is one, "Adet Cinsi" are two.
    const best: { score: number; heads: string[]; roles: (Role | '')[] }[][] = Array.from({ length: heads.length + 1 }, () => [])
    best[heads.length] = [{ score: 0, heads: [], roles: [] }]
    for (let k = heads.length - 1; k >= 0; k--) {
      const all = [1, 2, 3].flatMap(n => {
        const head = heads.slice(k, k + n).join(' '), number = NUMBERED.test(plainHead(head)), first = meant(head)[0]
        // "Item Description": the number of the row, and its name.
        const may: [Role | '', number][] = [...(first ? [[first[0], Math.min(5, first[1])] as [Role, number]] : []), ...(number || !first ? [['', number ? n : n > 1 ? -9 : -1] as ['', number]] : [])]
        return k + n > heads.length ? [] : may.flatMap(([role, score]) => best[k + n].filter(x => !role || !x.roles.includes(role)).map(x => ({ score: x.score + score - 0.1, heads: [head, ...x.heads], roles: [role, ...x.roles] })))
      }).sort((x, y) => y.score - x.score)
      best[k] = all.filter((x, i) => all.slice(0, i).filter(y => y.heads.length === x.heads.length).length < 3)
    }
    let most: { share: number; score: number; heads: string[]; cells: Map<number, string[]> } | null = null
    for (const x of best[0]) if (x.heads.length > 2 && headed(x.heads.map((text, k) => ({ text, from: k, to: k }))) > 4.5) {
      const { roles } = x, m = roles.length, cells = new Map<number, string[]>(), number = (k: number) => NUMBERED.test(plainHead(x.heads[k]))
      const names = roles.flatMap((r, k) => (/^(?:name|more|care|stop)$/.test(r) || (!r && !number(k) && !SUM.test(plainHead(x.heads[k]))) ? [k] : []))
      if (names.length > 1) continue
      for (const [j, words] of rows) {
        const [t = -1] = names, over = words.length - m
        if (t < 0 ? over : over < 0) continue
        const own = t < 0 ? words : [...words.slice(0, t), words.slice(t, t + over + 1).join(' '), ...words.slice(t + over + 1)]
        if (own.every((text, k) => (k === t ? /\p{L}{2}/u.test(text) : !roles[k] ? /\d/.test(text) : (TELLS.test(roles[k]) ? odd(roles[k], say(text)) < 1 : odd(roles[k], say(text)) < 2)))) cells.set(j, own)
      }
      const share = cells.size / rows.length
      if (share >= 0.6 && (!most || share > most.share + 1e-9 || (share > most.share - 1e-9 && x.score > most.score))) most = { share, score: x.score, heads: x.heads, cells }
    }
    if (!most) continue
    out[i] = most.heads.join('\t')
    for (const [j, own] of most.cells) out[j] = own.join('\t')
    found++
    i = rows[rows.length - 1][0]
  }
  return found ? out : null
}

/** "1 Jeneratör 2 220x110x150 1450", "2 Pano 4 80x40x180 120": numbered rows without a heading, every one with as
 *  many figures behind the name; or rows without a number whose last figure is that of all pieces, "2 220x110x150
 *  1450 2900". Gives the lines with tabs. */
function ordered(lines: string[]): string[] | null {
  const out = lines.slice()
  let found = 0
  for (let i = 0; i < lines.length; i++) {
    const rows: { at: number; no: string; words: string[]; tail: number }[] = []
    for (let j = i; j < lines.length && rows.length < 300; j++) {
      const l = lines[j].trim(), m = /^(\d{1,3})[.)]? (?=\p{L})/u.exec(l)
      if (!l || /\s{2,}|[|;]/.test(l) || isTotalLine(l) || (rows.length ? (m ? Number(m[1]) !== Number(rows[0].no) + rows.length : rows[0].no) : m && m[1] !== '1')) break
      const words = l.slice(m?.[0].length ?? 0).match(WORD) ?? []
      // "1 palet seramik": how many, and no number.
      if (m && wordsOf(words[0] ?? '')[0]?.is === 'p') break
      let tail = 0
      while (tail < words.length && /^\d/.test(words[words.length - 1 - tail]) && !/\p{L}{3}/u.test(words[words.length - 1 - tail])) tail++
      rows.push({ at: j, no: m?.[1] ?? '', words, tail })
    }
    const tail = Math.min(...rows.map(r => r.tail))
    // How many, a size and at least a weight; and a name before them.
    if (rows.length > 1 && tail > 2 && rows.every(r => r.words.length > tail && /\p{L}{2}/u.test(r.words.slice(0, -tail).join(' ')) && r.words.slice(-tail).some(x => /\d ?[x×*✕] ?\d/.test(x)))) {
      const side = (r: typeof rows[0]) => r.words.slice(-tail).findIndex(x => /\d ?[x×*✕] ?\d/.test(x))
      const figure = (r: typeof rows[0], k: number) => { const s = say(r.words[r.words.length - tail + k]); return s.nums.length === 1 && !s.sides.length ? s.nums[0] : NaN }
      const proven = Array.from({ length: tail }, (_, a) => a).some(a => rows.some(r => figure(r, a) > 1) && Array.from({ length: tail }, (_, b) => b).some(b => b > a && rows.every(r => { const all = figure(r, tail - 1), n = figure(r, a) * figure(r, b); return Number.isInteger(figure(r, a)) && b < tail - 1 && Math.abs(all - n) <= Math.max(0.011, n * 0.002) })))
      if ((proven || rows[0].no) && rows.every(r => side(r) === side(rows[0]))) { for (const r of rows) out[r.at] = [...(r.no ? [r.no] : []), r.words.slice(0, -tail).join(' '), ...r.words.slice(-tail)].join('\t'); found++ }
    }
    if (rows.length > 1) i = rows[rows.length - 1].at
  }
  return found ? out : null
}

/** The tables of a text, for every way to cut its lines that gives one. */
export function tablesIn(lines: string[]): Table[] {
  const tabs = lines.some(l => l.includes('\t')), single = tabs ? null : spaced(lines) ?? ordered(lines)
  return [...(single ? [cutBy(single, CUTS[0]) ?? []].flat() : []), ...CUTS.flatMap(cut => {
    if (tabs ? cut !== CUTS[0] : cut === CUTS[0]) return []
    if (!lines.some(l => cut.cells(l).length > 2)) return []
    return cutBy(lines, cut) ?? []
  })]
}

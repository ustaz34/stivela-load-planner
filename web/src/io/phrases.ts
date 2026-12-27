// Puts the words of a message together to what they say about goods: "12 palet" is a quantity,
// "80x120x145 cm" a size, "brüt 612 kg/palet" a weight of each of them, "seramik" a name. Which of
// them belong to the same goods prose.ts decides; the marks between them say how likely that is.
import { baseNamed, readNumber, type SizeUnit } from './detect'
import type { Row } from './rows'
import { article, idle, wordsOf, type Axis, type Pack, type Word } from './words'

export type Unit = SizeUnit | 'ft'
/** `guess` is the unit it seems to have, going by the figures that stand with it; `lent` when the unit was said
 *  somewhere else: "ölçüler cm". */
export interface Side { n: number; text: string; unit?: Unit; guess?: Unit; lent?: boolean; axis?: Axis }

export interface Phrase {
  /** number: a figure that does not say of what it is. about: a word for goods named before. same: "aynı
   *  ölçü". vague: "ölçmedim". row: one of a table, already put together. */
  is: 'count' | 'size' | 'mass' | 'number' | 'name' | 'about' | 'same' | 'vague' | 'row'
  /** Words, the last one not included. */
  from: number
  to: number
  /** How many blank lines there are before it. */
  para?: number
  /** Says how many vehicles are wanted: "2 TIR lık yük". */
  lorry?: boolean
  /** What it costs to go on with the same goods here, and to begin others. */
  join: number
  fresh: number
  /** What it costs to leave it aside. */
  drop: number
  /** How many, or kilograms. */
  n: number
  pack?: Pack
  /** some: "3'ü", "davon 4"; rest: "kalanı"; nth: "Sandık 2:"; per: what one of the others holds, "24 per
   *  pallet"; sum: all together; fix: "pardon 10 oldu"; more: "2 koli daha". */
  how?: 'some' | 'rest' | 'nth' | 'per' | 'sum' | 'fix' | 'more'
  /** With `fix`: the figure that this one takes the place of, "6 değil 7". */
  was?: number
  /** "450, 380 ve 510 kg": the first, second and third of three goods. */
  series?: { at: number; of: number }
  /** "12 palet oldu": goods that had another number have this one now. */
  turned?: boolean
  /** What the pieces of a "per" are in. */
  of?: Pack
  /** The words themselves say that one thing is on or in another: "palete dizildi", "mit 40 Kartons". */
  on?: boolean
  /** These are the ones below: "palete dizildi", "auf 10 Paletten", but not "mit 40 Kartons". */
  under?: boolean
  /** The package holds what was counted before, and is none of it. */
  apart?: boolean
  sides: Side[]
  /** A pallet with a name, "euro": length and width in mm. */
  base?: [number, number]
  each?: boolean
  all?: boolean
  /** The weight of all goods that are named behind it: "24 ton un" in the middle of a text. */
  lead?: boolean
  net?: boolean
  /** The weight of the empty pallet or crate. */
  tare?: boolean
  /** A weight without its unit. */
  open?: boolean
  many?: boolean
  /** Words that may name the goods, and how surely; behind "the" or "der" there is one of it. */
  name?: string
  sure?: number
  one?: boolean
  /** Behind the word for it: "ölçü 80x120x125", or a line "GW: 1,350 kgs". */
  label?: boolean
  /** Its sentence says that these goods do not come along. */
  gone?: boolean
  row?: Row
}

const PLAIN = 'mm|cm|m|in'.split('|')
const FEET = 30.48
/** Millimetres; without a unit going by what is usual: decimals are metres, hundreds millimetres. */
export function millimetres(s: Side, all: Side[] = [s]): number {
  const unit = s.unit ?? s.guess ?? usual(s, all)
  return unit === 'ft' ? s.n * FEET * 10 : s.n * { mm: 1, cm: 10, m: 1000, in: 25.4 }[unit]
}
export function usual(s: Side, all: Side[] = [s]): SizeUnit {
  const n = all.filter(x => !x.unit).map(x => x.n), top = Math.max(...n), second = [...n].sort((a, b) => b - a)[1] ?? 0
  if (top < 20 && (n.some(x => !Number.isInteger(x)) || top <= 3)) return 'm'
  return top >= 1500 || second > 270 || (all.length < 2 && top > 400) ? 'mm' : 'cm'
}

const at = (r: RegExp, s: string, i: number) => { r.lastIndex = i; return r.exec(s) }
/** One side: "120", "L 120 cm", "(H) ca. 95", "1.6 wide", and the sign between two of them. */
const TAG = '\\(?a\\)?', UNIT = '(?:\\(?u\\)?)?', PART = `(?:${TAG}[:=]*)?c?\\(?c?n${UNIT}(?:${TAG}(?![:=]*c?n))?${UNIT}`
const CHAIN = new RegExp(`${PART}(?:\\)?x+${PART}){1,3}`, 'y'), SLASHES = /n\/n\/n(?!\/)u?/y, STROKE = /n\/n(?![/x])u?/y, ORDER = /a[x/-]a(?:[x/-]a)?/y
/** The bases of pallets in centimetres or millimetres, as "120/80" says them. */
const FLAT = /^(?:(80|100)(0?)\/120\2|120(0?)\/(?:80|100)\3|60(0?)\/80\4|80(0?)\/60\5)$/
/** What ends a clause, and a sentence. */
/** "Satıcının kâğıdında", "depolarda": where something stands, no goods. */
const PLACE = /[a-z]{3}(?:[iu]nd[ae]|l[ae]rd[ae])$/
/** What a machine or a tin holds or does. */
const RATED = /^(?:lt|ltr|litre\w*|liter\w*|l|ml|cl|kva|kw|hp|watt|w|volt|v|btu)$/
const CLAUSE = /[,;.\n|)(•>\t+]/, SENTENCE = /[;.\n|•>]/

/** Adjectives of a package, which name no goods. */
export const PLAINLY = /^(?:ahsap|tahta|plastik|metal|celik|demir|mukavva|wooden|wood|plastic|steel|cardboard|holz\w*|kunststoff\w*|stahl\w*|big|blue|red|black|white|green|mavi|siyah|beyaz|buyuk|kucuk|ufak|small|large|little|gros\w*|klein\w*|euros?|eur|epal|sanayi|endustriyel|industrial|industrie|half|yarim|cp\d|chep|standar[td]|normal\w*|dolu|bos|full|empty|new|used|yeni|kapali|acik|adet|tek|cift|streclenmis|streclifilm|uzeri|ustu|icinde|kabinli|same|ayri|blaue?n?|flight|hard|road|leere?n?|volle?n?|weitere?n?|andere?n?|further|more|heavy|agir|tane|boy|tip|tipi|size|type|norm)$/
/** What stands in front of the name of the goods in a form. */
const LABEL = /^(?:urun(?:u|ler)?|mal(?:lar|i|in)?|malzeme(?:ler)?|cinsi?|esya(?:lar)?|emtia|icerik|icerigi|yuk(?:u)?|goods|items?|commodity|description|contents?|cargo|product|ware|artikel|inhalt|bezeichnung|ladung|gegenstand|konu|(?:yuklen|gonderil)ecek(?:ler)?|tasinacak(?:lar)?|what|was)$/
/** Words of senders and addresses. */
const FIRM = /^(?:ltd|sti|gmbh|inc|llc|bv|srl|spa|plc|kg|co|corp|san|tic|sanayi|ticaret|lojistik|logistics?|spedition|osb|mah|mahallesi|cad|caddesi|sok|sokak|blok|bulvari|street|road|strase|yolu|limani|gumruk|musavirligi|departman\w*|mudur\w*|uzmani|sorumlusu|saygilar\w*|sevgiler|tesekkurler|kolay|gelsin|hayirli|yetkili|ilgili|musteri\w*|kunde|customer|depo\w*|warehouse|lager|adres\w*|address|adresse|plaka\w*|sofor\w*|driver|fahrer|forklift|vinc|crane|kran|rampa\w*|adr|cmr|msds|gtip|incoterms?|fca|exw|dap|fob|cif|frigo|parsiyel|komple|navlun|kargo|istif\w*|stapel\w*|stack\w*|paletsiz|dokme|loose|lose)$/
/** Goods that are not loaded after all. */
const GONE = /\biptal|\bcancel(?:l?ed)?\b|\bstornier|\bstreich(?:en|t|e)\b|\bcikar(?:in|iniz|alim|ilsin|ilacak|iyoruz|ir misin\w*)\b|\bremove\b|\btake out\b|\b\d{1,5} ?(?:'?[a-z]{1,3} )?(?:tanesi|paleti|kolisi|kasasi|sandigi|of them|davon) (?:\w+ ){0,3}?(?:hazir (?:degil|olmayacak|olmadi)|not (?:be )?ready|nicht (?:fertig|bereit))|\bentf[aä]l+t|hesaba kat(?:ma|il?ma)|\balready (?:gone|left|shipped)|\bschon weg\b|\bgitti\b(?! m[iu]\b)|\bsatildi\b|\bteslim edildi\b|\bbu (?:sevkiyat|sefer|yuk|parti|arac|kamyon|tir)\w{0,9} yok\b|\bnot (?:in|on|part of) this (?:load|shipment|truck|delivery|trip)|\bnicht (?:dabei|in dieser (?:lieferung|ladung|sendung))|\bnot (?:be )?com(?:ing|e) along|\bgeh(?:t|en) nicht mit|\bholt?\b.{0,30}\bselbst ab|\bselbst abgeholt|almiyor\b|gitmeyecek|gelmeyecek|yuklenmeyecek|gonderilmeyecek|yetismiyor|yetismedi|yetismez|\bleave (?:it|them) out|\bdoes(?: not|n't) (?:go|come)|\bwon'?t (?:go|come|be ready)/
const PALLET = wordsOf('1 palet')[1].pack!
/** "Euroformat", "palet tipi EPAL", "standard euro base", "sanayi tipi": the base of a pallet by its name. */
const NORM = /^(?:(?:normal|standar[dt]|std|pal)\w* ){0,2}(?:(?:typ|type|tip|tipi|cinsi|turu) )?(?:(euros?|epal|eup|eur)(?:[ -]?(?:pal|format|mas|norm|size|base|footprint|olcu|ebat|taban|tip|typ|standar[dt])\w*)?|(sanayi|endustri\w*|industri\w*)[ -]?(?:format|mas|norm|size|base|footprint|olcu|ebat|taban|tip|typ|standar[dt])\w*)$/
/** Behind a weight: it is that of everything. */
const WHOLE = /^(?:in (?:total|all|sum)|im ganzen|all (?:in|told|up|together)|as a whole|for (?:all(?! [a-z])|everything|the whole)|fur alles?|(?:hepsi|tumu|tamami|alles|overall)(?= [,;.\n)]|$))(?![a-z])/
/** What a vehicle or a warehouse holds. */
const HOLDS = /\btasir\b|\bpayload|\binside (?:\w+ )?(?:dim|size|height|length|width|meas|\d)|\bic (?:olcu|yukseklik|en|boy|hacim)|\b(?:dorse|arac|kasa|konteyner|tir|kamyon|romork)\w* ici?\b|\btakes?\b|(?<!\b(?:can|could|will|would|to) (?:(?:u|you|we|it|they|i|this|that|these|those) )?)\bfits? (?:\d+|only|up)|\balir(?:iz)?\b(?! mi)|\bsig(?:ar|iyor)\b(?! ?m[iu]\b)|yukleyebilir|kapasite|\bcapacity|\bistiap|\bladeflache|\bstellplatz|\bkira(?:si|lik)?\b|\bzuladung|\bfiyatlar|\bfiyat listesi|\b(?:forklift|stapler|crane|kran|vinc)\w* (?!.{0,120}\d ?x ?\d)[^.,;]{0,25}\d[\d.,]* ?(?:t|to|tons?|tonluk|tonne|kg)\b|\bprice ?list|\bprices\b|\bpreisliste|\bpreise\b|\bstandar[dt] palet\w* [^.]{0,40}(?:en fazla|azami|max)/
const LAST = /\b(?:gecen (?:sefer|hafta|ay|yil|yuk|kez|parti)|last (?:week|time|month|year|load|shipment|delivery)|letzte\w? (?:woche|mal|monat|lieferung|sendung|ladung))/, LIKE = /\b(?:gibi|ayni|konus|yaz|soyle|iste|bahset|same|like|as|wie|gleich)/
const DID = /\b(?:yolla|gonder|yukle|al|gel|git|ver|tasi|sevk|teslim|cik)\w{0,8}(?:mis|[dt][iu])|\b(?:arrived|came|went|received|got|delivered|sent|shipped|were|was|had|angekommen|gekommen|kam|kamen|erhalten|geliefert|waren|hatten)\b/
/** "Geçen sefer 40 koli yollamıştınız", "last week's 26 pallets arrived fine": a load that is over. Not
 *  "geçen seferki gibi 14 palet", nor "geçen hafta konuştuğumuz 14 palet". */
const over = (said: string) => LAST.test(said) && !LIKE.test(said) && DID.test(said)
/** Whether a text, in small letters without accents, speaks of goods that stay behind, or of no goods. */
export const gone = (said: string) => GONE.test(said)
export const away = (said: string) => gone(said) || HOLDS.test(said)
/** "Ölçüsünü bilmiyorum", "Maße folgen": a size that nobody knows yet. */
const VAGUE = /\b(?:bilmiyor\w*|belli degil|belirsiz|unbekannt|unknown|kenne? ich nicht|wei[s]+ ich nicht|folgen|tbc|tba|tbd|to follow|not sure|do(?: not|n't) (?:know|have)|no idea|olcmedi[mk]|not measured|(?:atacak|iletecek|yazacak|bildirecek|gonderecek)(?:ler|im|iz|sin)?)\b/
/** Words at the end of an address: "22 Dock Road". */
const ROAD = /^(?:road|street|lane|avenue|drive|close|quay|wharf|estate|way|court|park|strasse|strase|weg|allee|platz)$/
/** "Aynı ölçü", "same footprint": the size of the goods before. */
const SAME = /^(?:ayni(?!yat)\w*|same|gleiche?[nrs]?|identical|identische?[nr]?|dito|ditto|dto|idem)$/, DITTO = /^d\w*to$|^idem$/

const ONLY = /\b(?:sadece|yalniz(?:ca)?|only|just|nur|bloss|lediglich)\b/
const LOADED = /\b(?:yukle(?:n(?:ecek|sin|iyor)|yecegiz|yelim|yin)|gidecek|gonder(?:ilecek|ecegiz|iyoruz)|gelecek|sevk edilecek|loaded|shipped|sent|going|ready|geladen|verladen|geliefert|verschickt|fertig|mit)\b/
/** "3 paleti", "2 tanesi": so many of them. */
const OF = /^(?:paleti|kolisi|tanesi|adedi|kasasi|sandigi|parcasi|topu|rulosu|varili|cuvali|bidonu|bobini|makarasi|balyasi|kutusu|paketi|torbasi)$/
/** "Koliye", "kolide": into or in one of them. "Palette" may be German. */
const INTO = /^(?:(?:palet|paket|varil|cuval|sandig|karton|bidon)[ae]|(?:koli|kutu|kasa|fici|torba)[yd][ae]|(?:varil|cuval|karton|bidon)d[ae]|(?:sandik|paket)t[ae]|(?:palet|koli|kutu|kasa|sandik|cuval|varil)l[ae]r(?:d[ae]|[ae]))$/

interface Mark { from: number; s?: boolean; e?: boolean; g?: boolean; t?: boolean; r?: boolean; h?: boolean; q?: boolean; m?: boolean; f?: boolean; fix?: boolean; was?: number; pack?: Pack; kilo?: string; unit?: Unit; order?: Axis[]; on?: boolean; under?: boolean; colon?: boolean; per?: boolean; ones?: boolean }
const KILOS: Record<string, number> = { kg: 1, g: 0.001, t: 1000, lb: 0.45359237 }

export function phrasesOf(w: Word[]): Phrase[] {
  const K = w.map(x => x.is).join(''), out: Phrase[] = [], end = w.length
  let mark: Mark = { from: -1 }, shared: Unit | undefined, single = false, i = 0, taring = 0
  const add = (is: Phrase['is'], from: number, to: number, more: Partial<Phrase>) => {
    if (is === 'count') single = false
    out.push({ is, from: mark.from >= 0 ? Math.min(mark.from, from) : from, to, join: 0, fresh: 0, drop: 1, n: 0, sides: [], ...(mark.fix && (is === 'size' || is === 'mass') ? { how: 'fix' as const, was: mark.was } : {}), ...more })
    mark = { from: -1 }
    return to
  }
  /** "1/3", "2 of 3": which one, and how many there are. */
  const ofAll = (j: number): [number, number] | null => {
    if (K[j] !== 'n' || K[j + 2] !== 'n' || !/^(?:\/|of|von)$/.test(w[j + 1].text) || /[/x]/.test(K[j - 1] ?? '') || /[/xuk]/.test(K[j + 3] ?? '')) return null
    const [a, b] = [value(w[j]), value(w[j + 2])]
    return Number.isInteger(a) && Number.isInteger(b) && a > 0 && a <= b && b < 200 ? [a, b] : null
  }
  // Two of them with the same number behind the stroke: "Crate 1/3", "Crate 2/3". "Palet 80/120" and "100/120" are bases.
  const told = new Map<number, Set<number>>()
  for (let j = 0; j + 2 < end; j++) { const m = ofAll(j); if (m && !(m[1] >= 40 && m[0] % 5 === 0 && m[1] % 5 === 0)) told.set(m[1], (told.get(m[1]) ?? new Set()).add(m[0])) }
  const oneOf = (j: number, alone = false) => { const m = ofAll(j); return !!m && ((told.get(m[1])?.size ?? 0) > 1 || (alone && m[0] > 1 && m[1] <= 20)) }
  const set = (what: Partial<Mark>, j = i) => { mark = { ...mark, ...what, from: mark.from < 0 ? j : mark.from } }

  while (i < end) {
    const c = K[i], x = w[i]
    if (c === 'n') i = number(i)
    else if (c === 'a') i = side(i)
    else if (c === 'p') i = pack(i)
    else if (c === 'H') { mark = { from: -1 }; i++ }
    else if (c === 'R') { mark = { from: -1 }; i = add('row', i, i + 1, { row: x.row, name: x.row!.name, sure: 3 }) }
    else if (c === '•') {
      // "(22) skids": the number of a list may be how many.
      if (x.n && /^\s*\(\d+\)/.test(x.raw) && /^p|^[wd]p/.test(K.slice(i + 1, i + 3))) i = counted(i, x.n, i + 1)
      // "1. palet 120x80x145"
      else if (x.n && /^\s*\d+\s*\.\s*$/.test(x.raw) && K[i + 1] === 'p' && w[i + 1].pack!.level > 0 && at(CHAIN, K, K[i + 2] === ':' ? i + 3 : i + 2)) i = add('count', i, i + 2, { n: 1, how: 'nth', pack: w[i + 1].pack, drop: 0.3 })
      else { if (x.unit !== 'star') mark = { from: -1 }; i++ }
    } else if (c === 'N') { const to = i + 1, p = K[to] === 'p' ? w[to].pack : undefined; i = add('count', i, p ? to + 1 : to, { n: 1, how: 'nth', pack: p, drop: 0.3 }) }
    else if (c === 'o') i = rest(i)
    else if (c === 'l') {
      const j = K[i + 1] === 'w' && K[i + 2] === 'p' && baseNamed(`${w[i + 1].text} palet`) ? i + 2 : i + 1, p = K[j] === 'p' ? w[j].pack : undefined
      i = add('about', i, p ? j + 1 : i + 1, { all: true, many: true, pack: p, base: p?.key === 'pallet' ? baseNamed(w.slice(i + 1, j + 1).map(x => x.text).join(' ')) ?? undefined : undefined, drop: 0.2 })
    }
    // "her biri", "her birinde", "each one"
    else if (c === 'e' && (article(w[i + 1] ?? x) || /^bir(?:isi|inde|ine|inin|inden)$/.test(w[i + 1]?.text ?? ''))) { set({ e: true }); i += K[i + 2] === 'f' ? 3 : 2 }
    // "Brüt ağırlıkları 1.250 kg": of each of them.
    else if (title(i)) i++
    else if ((c === 'm' || x.text.startsWith('olcmedi')) && vague(i)) i = add('vague', i, vague(i), { drop: 2 })
    // "Palet darası: cam paleti 65 kg, tekne paleti 22 kg"
    else if (c === 'r' && K[i + 1] === ':') { for (taring = i; taring < end && !/[.\n]/.test(K[taring]);) taring++; i += 2 }
    else if (/[seghtrqmf]/.test(c)) { set({ [c]: true, ...((c === 'h' && /l[ae]ri$|^weights$|gewichte$/.test(x.text)) || /^(?:dolu|voll|full)|^(?:palett\w*|kart\w*|kisten?|stuck|fass|collo|koll?i|sack|einzel)gewicht/.test(x.text) ? { ones: true } : {}) }); i++ }
    else if (c === '!') { set({ fix: true }); i++ }
    // "Tonluk paletler": 1,000 kg each.
    else if (c === 'k' && x.unit === 't' && x.ending === 'li' && K[i - 1] !== 'n' && K[i + 1] === 'p' && w[i + 1].pack!.level > 0) i = add('mass', i, i + 1, { n: 1000, each: true, drop: 2.5 })
    // "Kg: 410", "cm 220x110x135", "ölçüler cm"
    else if (c === 'k') { const per = /^k[/(]p\)?[:=]*n/.test(K.slice(i, i + 6)); set({ kilo: x.unit, ...(per ? { e: true } : {}) }); i += per ? 3 : 1 }
    // "Metreye metre"
    else if (K.startsWith('uxu', i)) i = add('size', i, i + 3, { sides: [0, 2].map(k => ({ n: 1, text: '1', unit: w[i + k].unit as Unit })), drop: 2.5 })
    else if (x.text === 'of' && /^(?:which|them|these|those)$/.test(w[i + 1]?.text ?? '')) { set({ f: true }); i += 2 }
    else if (c === 'u') { if (mark.m || /\(/.test(K[i - 1] ?? '')) shared ??= x.unit as Unit; set({ unit: x.unit as Unit }); i++ }
    else if (c === ')' && mark.fix) { mark.fix = undefined; i++ }
    else if ((c === '_' || c === 'w') && SAME.test(x.text) && !w[i].ending) i = same(i)
    else {
      if (/^(?:on|auf|in|onto|into|with|mit|containing|je|yani|ustunde\w*|uzerinde\w*|icinde\w*)$/.test(x.text)) set({ on: true, under: !/^(?:with|mit|containing|je|yani)$/.test(x.text) })
      else if (c === ':') { if (mark.from >= 0) mark.colon = true } else if (/^(?:ortalama|average|avg|durchschnittlich)$/.test(x.text)) { set({ ones: true }) } else if (SENTENCE.test(c)) { mark = { from: -1 }; single = false }
      else if (mark.on && ((c === 'w' && !PLAINLY.test(x.text)) || /^(?:for|to|from|until|by|fur|nach|ab|bis|von|vom|zum|zur)$/.test(x.text))) mark.on = mark.under = false
      // "Pardon, un 12 palet", "Brüt ağırlık: un toplam 9.000 kg": the name stands apart from the figure.
      if (c === 'w' && mark.from >= 0 && !PLAINLY.test(x.text)) mark.from = i + 1
      i++
    }
  }
  if (shared) for (const p of out) if (p.is === 'size' && !p.base && p.sides.every(s => !s.unit)) for (const s of p.sides) { s.unit = shared; s.lent = true }
  if (shared) for (const p of out) if (p.row) p.row = { ...p.row, parts: p.row.parts.map(q => (q.sides.some(s => s.unit) ? q : { ...q, sides: q.sides.map(s => ({ ...s, unit: shared })) })) }
  if (w.some(x => x.unit === 'lb')) mixed()
  for (const p of out) if (p.is === 'size') for (const s of p.sides) if (!s.unit) s.guess = usual(s, p.sides)
  const all = rated([...out, ...named()].sort((a, b) => a.from - b.from || a.to - b.to))
  let para = 0, seen = 0
  all.forEach((p, k) => {
    for (; seen < p.from; seen++) if (K[seen] === '\n' && w[seen].n! > 1) para++
    p.para = para
    gap(p, k ? all[k - 1].to : -1)
  })
  cancelled(all)
  return all

  /** "3 koli Plus Havlu", "Plus Size Mont": words of ours in the name of the goods. */
  function title(j: number): boolean {
    return j > 0 && j < end && (w[j].text === 'plus' || K[j] === 'm') && /^\p{Lu}/u.test(w[j].raw) && /[wm]/.test(K[j + 1] ?? '') && (K[j - 1] === 'p' || title(j - 1))
  }

  /** "Ölçü domatesle aynı", "same size as the tomatoes": with the name of those that are meant. */
  function same(i: number): number {
    const a = w[i - 1]?.text === 'ile' ? i - 2 : i - 1, named = K[a] === 'w' && !out.some(p => p.to > a) && (a < i - 1 || /(?:l[ae]|[iu]n)$/.test(w[a].text))
    let b = i + 1
    while (b < i + 6 && /^(?:sizes?|dims?|dimensions?|weights?|masse|as|wie|mit|the|den|der|die|das|bei|for)$/.test(w[b]?.text ?? '')) b++
    const like = !named && K[b] === 'w' && /^(?:as|wie|mit|bei)$/.test(w.slice(i + 1, b).find(x => /^(?:as|wie|mit|bei)$/.test(x.text))?.text ?? '')
    return add('same', named ? a : i, like ? b + 1 : i + 1, { drop: 0.1, all: DITTO.test(w[i].text) || undefined, name: named ? w[a].raw : like ? w[b].raw : undefined })
  }

  /** Where the clause ends that says nobody knows the size, or 0. */
  function vague(j: number): number {
    let a = j, b = j
    // "Altı koli var ölçüsünü bilmiyorum": what was counted before is no figure of the size.
    while (a > 0 && j - a < 5 && !CLAUSE.test(K[a - 1]) && !/[np]/.test(K[a - 1])) a--
    while (b < end && b - j < 7 && !CLAUSE.test(K[b])) b++
    return !K.slice(a, b).includes('n') && VAGUE.test(w.slice(a, b).map(x => x.text).join(' ')) ? b : 0
  }

  // ---------------------------------------------------------------- figures

  function value(x: Word, parts = false): number {
    if (x.n !== undefined && x.is === 'n') return x.n
    return parts && /^\d+[.,]\d+$/.test(x.text) ? Number(x.text.replace(',', '.')) : readNumber(x.text, ',', true)
  }

  /** What a figure says, going by what stands around it. */
  function number(i: number): number {
    const next = K[i + 1] ?? '', x = w[i]
    if (Number.isNaN(value(x))) return i + 1
    const other = at(CHAIN, K, i), behind = other ? i + other[0].length : i
    if (other && (/^(?:degil|yerine)$/.test(w[behind]?.text ?? '') || /^(?:nicht|not|statt)$/.test(w[i - 1]?.text ?? ''))) { const then = /^[_i,]*(?=n)/.exec(K.slice(behind, behind + 6)); if (then?.[0] && at(CHAIN, K, behind + then[0].length)) { set({ fix: true }, i); return behind + then[0].length } }
    const sized = series(i) || chain(i)
    if (sized) return sized
    // "1/3 palet:", "2/3 palet:", "3/3 palet:"
    if (next === '/' && K[i + 3] === 'p' && oneOf(i) && (K[i + 4] === ':' || told.get(value(w[i + 2]))!.has(value(w[i + 2])))) return add('count', i, i + 4, { n: 1, how: 'nth', pack: w[i + 3].pack, drop: 0.3 })
    // "1. kasa 100x80x60": the first of several.
    if (next === '.' && w[i + 1].glued && K[i + 2] === 'p' && w[i + 2].pack!.level > 0 && (value(x) === 1 || out.some(p => p.is === 'count' && p.n >= value(x) && p.pack?.key === w[i + 2].pack!.key)) && /^[:=]?(?:c?n|\n|$)/.test(K.slice(i + 3, i + 6))) return add('count', i, i + 3, { n: 1, how: 'nth', pack: w[i + 2].pack, drop: 0.3 })
    // "Blok 118: 210x130x120": one of several.
    if (next === ':' && K[i - 1] === 'w' && (i < 2 || /[\n•]/.test(K[i - 2])) && at(CHAIN, K, i + 2)) return add('count', i - 1, i + 1, { n: 1, how: 'nth', name: rawOf(w[i - 1], x), sure: 2, drop: 0.3 })
    // "400 - 500 palet", "8 ila 10 kg": the larger one.
    if (/^n[-c_]n[pku]/.test(K.slice(i, i + 4)) && (next === '-' ? w[i + 1].glued === w[i + 2].glued : /^(?:to|bis|ila|ile|and|or|veya)$/.test(w[i + 1].text)) && value(w[i + 2]) > value(x)) { set({}, i); return i + 2 }
    // "14-18 C", "2 bis 8 Grad"
    if (/^n[-_c]n[y°]/.test(K.slice(i, i + 4))) { mark = { from: -1 }; return i + 4 }
    const right = corrected(i)
    if (right) return right
    // "7 8 kilo", "5 6 palet": the larger one as well.
    if (next === 'n' && K[i + 2] !== 'n' && K[i + 2] !== 'x' && K[i - 1] !== 'n' && K[i - 1] !== 'x' && value(x) < 20 && value(w[i + 1]) === value(x) + 1 && /^\d+$/.test(x.text) && !x.unit) { set({}, i); return i + 1 }
    // "120x100x120 cm (2), 120x80x90 cm (1)"
    if (next === ')' && K[i - 1] === '(' && out[out.length - 1]?.is === 'size' && out[out.length - 1].to === i - 1 && Number.isInteger(value(x)) && value(x) < 1000) return add('count', i, i + 1, { n: value(x), drop: 1 }) + 1
    if (/^nxnk/.test(K.slice(i, i + 4)) && Number.isInteger(value(x))) { add('count', i, i + 2, { n: value(x), drop: 1 }); set({ e: true }, i + 2); return i + 2 }
    // "2 metre 10 santim", "1m80", "3'er metre"
    if (next === 'u' || x.unit || (next === 'e' && w[i + 1].ending === 'er' && K[i + 2] === 'u')) return length(i, 0)
    if (next === 'y' || next === '°') { mark = { from: -1 }; return i + 2 }
    if (next === '_' && w[i + 1].ending === 'li') return i + 2
    // "33 Euro mit Tierfutter": pallets that go by the name of their base.
    if (next === 'w' && K[i + 2] !== 'p' && !/palet/.test(w[i + 2]?.text ?? '') && /^(?:euros?|epals?)$/.test(w[i + 1].text) && Number.isInteger(value(x)) && value(x) < 100) return add('count', i, i + 2, { n: value(x), pack: PALLET, base: [1200, 800], drop: 1 })
    if ((next === 'k' && !ahead(i + 1)) || (next === 'e' && (K[i + 2] === 'k' || (w[i + 1].ending === 'er' && !/[pw]/.test(K[i + 2] ?? ''))))) return weighed(i)
    if (next === '(' && K[i + 2] === 'k' && K[i + 3] === ')') return weighed(i)
    if (next === 'e' && w[i + 1].ending !== 'er' && /^e(?:[^pnuxa]|$)/.test(K.slice(i + 1, i + 3))) return add('number', i, i + 2, { n: value(x), each: true, drop: 1 })
    // "1 long crate": the word belongs to the crate.
    if (next === 'a' && K[i + 2] === 'p' && w[i + 2].pack!.level > 0 && !w[i + 1].glued && /^(?:long|wide|tall|high|deep|lange?|breite?|hohe?|yuksek)$/.test(w[i + 1].text) && value(x) < 1000) return counted(i, value(x), i + 2)
    if (next === 'a' && trails(i + 1, /[ua]*(?:n[^kpyx]|n$)/)) return length(i, 0)
    // "65 45 35" behind "ölçü"
    if (next === 'n' && K[i + 2] === 'n' && K[i + 3] !== 'n' && K[i + 3] !== 'u' && mark.m) return add('size', i, i + 3, { sides: [0, 1, 2].map(k => sideAt(w[i + k])), drop: 5 })
    // "12,5 kg net 13,2 brüt"
    if (/[gt]/.test(next) && trails(i + 1, /n[k,;.\n)]|n$/) && K[i - 1] !== 'x') return weighed(i)
    if (mark.g || mark.t || mark.h || mark.kilo) if (next !== 'p' && next !== 'x' && next !== 'f' && !(next === 'w' && !mark.colon && !mark.kilo)) return weighed(i)
    return counted(i, value(x), i + 1)
  }

  /** "Yük. 1,75 kg/plt 480", "Yük:35 Kg:16": the unit belongs to the figure behind it. */
  function ahead(j: number): boolean { return /^k(?:\/p[:=]*n(?!k)|[:=]c?n(?![kpuxfwd]))/.test(K.slice(j, j + 7)) }

  function sideAt(x: Word, more: Partial<Side> = {}): Side {
    return { n: value(x, more.unit === 'm' || x.unit === 'm'), text: x.n === undefined ? x.text : String(x.n), ...(x.unit ? { unit: x.unit as Unit } : {}), ...more }
  }

  /** "450, 380 ve 510 kg", "120x80x100, 150x100x120 und 200x120x140 cm": one for each of the goods. */
  function series(i: number, axis?: Axis): number {
    if (/[nx/]/.test(K[i - 1] ?? '') || mark.q) return 0
    const parts: [number, number][] = []
    let sizes = false, units = false, and = false
    for (let j = i; parts.length < 40;) {
      const m = at(CHAIN, K, j), to = m ? j + m[0].length : K[j] === 'n' && !w[j].unit && !Number.isNaN(value(w[j])) ? j + 1 : 0
      if (!to || (parts.length && !!m !== sizes)) break
      const next = !m && K[to] === (axis ? 'u' : 'k') ? to + 1 : to, own = m ? m[0].endsWith('u') : next > to
      if (!parts.length) { sizes = !!m; units = own } else if (units && !own) break
      parts.push([j, next])
      // The last one has the unit for all of them, or every one has its own.
      const sep = /^(?:,?i|,|\/)(?=n)/.exec(K.slice(next, next + 3))
      if (!sep || own !== units || (sep[0].endsWith('i') && w[next + sep[0].length - 1].unit)) break
      and ||= sep[0].endsWith('i')
      j = next + sep[0].length
    }
    const of = parts.length, last = parts[of - 1], behind = last ? K[last[1]] ?? '' : ''
    if (of < 2 || /[xp/]/.test(behind) || (axis && behind === 'e') || (of < 3 && !sizes && !and && !axis && !mark.h && !mark.g && !mark.t)) return 0
    const unit = !sizes && last[1] - last[0] === 2 ? w[last[1] - 1].unit : undefined
    // Figures alone say what they are if a label does.
    if (!sizes && !unit && !((axis || mark.h || mark.g || mark.t || mark.kilo) && !/[kuwdv]/.test(behind))) return 0
    const keep = mark, from = out.length
    let to = i
    for (const [k, [a]] of parts.entries()) {
      mark = { ...keep, from: k ? -1 : keep.from, ...(unit ? (axis ? { unit: unit as Unit } : { kilo: unit }) : {}) }
      to = sizes ? chain(a) : axis ? length(a, a, axis) : weighed(a)
      // Something else than a value of each: what was made of it goes again.
      if (out.length !== from + k + 1 || (k < of - 1 && to !== parts[k][1])) { out.length = from; mark = keep; return 0 }
      out[out.length - 1].series = { at: k, of }
    }
    const all = out.slice(from).flatMap(p => p.sides), own = all.findLast(x => x.unit)?.unit
    if (own) for (const x of all) x.unit ??= own
    return to
  }

  /** "120x80x145 cm", "L 120 x B 80 x H 95", "3 x 80x120x145", "80/120/145". */
  function chain(i: number): number {
    const m = at(SLASHES, K, i) ?? at(CHAIN, K, i) ?? (K[i - 1] === '/' ? null : at(STROKE, K, i))
    if (!m || (m[0].includes('/') && (m[0].length > 4 ? !/^\d{2,4}\/\d{2,4}\/\d{2,4}$/.test([0, 2, 4].map(k => w[i + k].text).join('/')) : !FLAT.test(`${w[i].text}/${w[i + 2].text}`)))) return 0
    let to = i + m[0].length, from = i
    const nums: number[] = []
    for (let j = i; j < to; j++) if (K[j] === 'n') nums.push(j)
    // "4 x 5 lt" is what the cartons hold.
    if (nums.length === 2 && K[to] === 'y') { mark = { from: -1 }; return to + 1 }
    // "14 x 985 kg"
    if (nums.length === 2 && !m[0].includes('u') && !m[0].includes('a') && /^k(?![:=(/]*n)/.test(K.slice(to))) return 0
    const whole = (j: number) => Number.isInteger(value(w[j])) && K[j + 1] !== 'u' && K[j + 1] !== 'a' && !w[j].unit, bare = (j: number, all: number[]) => whole(j) && value(w[j]) > 0 && all.every(k => k === j || value(w[j]) * 4 <= value(w[k], w[k].text.length < 5))
    // "210x280x28 paketi 1150": what each of them weighs, and no 28 of them.
    const weighs = /^p[:=]?c?n(?![xua])/.test(K.slice(to)) && /(?:[^aeiou][iu]|s[iu])$/.test(w[to].text) && !w[to].many
    const packed = /^(?:\)?[wd]{0,1}p)/.test(K.slice(to)) && !weighs, last = nums[nums.length - 1], first = nums[0]
    let times = 0, seen = 0
    // One number more than there are sides, or one set apart from them, is how many.
    if (nums.length > 2 && whole(last) && (packed || nums.length > 3) && (nums.length > 3 ? packed || !bare(first, nums) || value(w[last]) <= value(w[first]) : bare(last, nums)) && (nums.length > 3 || bare(last, nums))) {
      times = value(w[last])
      to = nums[nums.length - 2] + 1
      while (K[to] === 'u' || K[to] === 'a' || K[to] === ')') to++
      seen = last
      nums.pop()
    } else if (nums.length > 2 && whole(first) && (nums.length > 3 || (bare(first, nums) && (K[first + 2] === '(' || (w[nums[1]].glued !== w[nums[2]].glued) || (!!w[first + 1].raw && w[first + 1].glued && !w[nums[1]].glued))))) {
      times = value(w[first])
      nums.shift()
      from = nums[0]
    }
    if (nums.length > 3) return 0
    const parts = nums.some(j => /^0?[.,]\d|^\d{1,2}[.,]\d{1,2}$|^0[.,]/.test(w[j].text)), sides: Side[] = []
    let axis: Axis | undefined
    for (let j = from; j < to; j++) {
      const x = w[j]
      if (K[j] === 'n') { const unit = K[j + 1] === 'u' ? w[j + 1].unit : K[j + 1] === '(' && K[j + 2] === 'u' ? w[j + 2].unit : undefined; sides.push({ ...sideAt(x), n: value(x, parts || unit === 'm'), ...(unit ? { unit: unit as Unit } : {}), axis }); axis = undefined }
      else if (K[j] === 'a') { if (sides.length && sides.length < 4 && !/^\)?[:=]*c?n/.test(K.slice(j + 1, j + 5))) sides[sides.length - 1].axis ??= x.axis; else axis = x.axis }
    }
    const order = mark.order, unit = sides[sides.length - 1].unit ?? sides.find(s => s.unit)?.unit ?? mark.unit
    if (order && order.length === sides.length && sides.every(s => !s.axis)) sides.forEach((s, k) => { s.axis = order[k] })
    // One unit goes for all, unless that would make a side longer than a lorry.
    if (unit) for (const s of sides) if (!s.unit && millimetres({ ...s, unit }) <= 20000 && millimetres({ ...s, unit }) >= 10) s.unit = unit
    if (sides.length < 2 || sides.some(s => !(s.n > 0))) return 0
    if (times && !seen) add('count', i, from, { n: times, drop: 1.5 })
    single ||= !!mark.e
    const next = add('size', from, to, { sides, drop: sides.length > 2 ? 5 : 2.5, label: mark.m })
    return times && seen ? counted(seen, times, seen + 1) : next
  }

  /** "Boy: 110", "yükseklik en fazla 1,20 m", "çapı yaklaşık 30 cm", "En x Boy x Yük". */
  function side(i: number): number {
    const order = at(ORDER, K, i)
    if (order) { set({ m: true, order: [...order[0]].flatMap((c, k) => (c === 'a' ? [w[i + k].axis!] : [])) }); return i + order[0].length }
    const sized = chain(i)
    if (sized) return sized
    let j = i + 1
    while (j < i + 7 && /[:=.c_w()pimhu,s]/.test(K[j] ?? '') && !(K[j] === ',' && K[j + 1] !== 'n')) { if (K[j] === 'u') mark.unit ??= w[j].unit as Unit; j++ }
    // "yükseklik 100x120": the size begins there.
    if (K[j] !== 'n' || at(CHAIN, K, j) || (/^n[kpyzf]/.test(K.slice(j, j + 2)) && !ahead(j + 1) && !/^np[:=]?nk/.test(K.slice(j, j + 5))) || w[j + 1]?.ending === 'er' || (j > i + 3 && K.slice(i, j).includes('w') && !K.slice(i, j).includes('c'))) return i + 1
    const run = series(j, w[i].axis)
    if (run) return run
    // "yükseklik 160 değil 135"
    const right = corrected(j), then = right ? K.indexOf('n', right) : j
    if (right && then >= 0 && /^[_:=,c]*$/.test(K.slice(right, then))) { set({}, i); j = then }
    // "Height rice 150 cm, lentils 180 cm": the names stay names, and the label holds for both.
    let from = i
    for (let k = i + 1; k < j; k++) if (K[k] === 'w' && !PLAINLY.test(w[k].text)) from = k + 1
    let next = length(j, from, w[i].axis)
    for (let m = from > i ? /^[,;i]_*[wd]{1,3}[:=]?n(?![xkpy])/.exec(K.slice(next, next + 9)) : null; m; m = /^[,;i]_*[wd]{1,3}[:=]?n(?![xkpy])/.exec(K.slice(next, next + 9))) {
      const k = next + m[0].length - 1
      if (at(CHAIN, K, k)) break
      next = length(k, k, w[i].axis)
    }
    return next
  }

  /** One side: "yükseklik 1,45 m", "6 metrelik", "88 cm high". */
  function length(i: number, from: number, axis?: Axis): number {
    let j = i + 1, unit = (w[i].unit ?? undefined) as Unit | undefined
    if (K[j] === 'e' && w[j].ending === 'er') j++
    if (K[j] === '(' && K[j + 1] === 'u') j++
    if (K[j] === 'u') { unit = w[j].unit as Unit; j++ }
    let s = sideAt(w[i], { unit })
    if (unit === undefined) delete s.unit
    if (K[j] === ')' && K[j - 2] === '(') j++
    // "2 metre 10 santim", "1m80", "5 ft 6 in"
    if (K[j] === 'n' && Number.isInteger(s.n) && Number.isInteger(value(w[j])) && ((unit === 'm' && (w[j].glued || w[j + 1]?.unit === 'cm' || (value(w[j]) > 4 && value(w[j]) < 100 && (!K[j + 1] || /[,.;\n)i]/.test(K[j + 1]))))) || (unit === 'ft' && w[j + 1]?.unit === 'in'))) {
      const small = value(w[j]) * (unit === 'ft' ? 1 / 12 : w[j].text.length === 1 && w[j + 1]?.unit !== 'cm' ? 0.1 : 0.01)
      s = { ...s, n: s.n + small, text: String(Number((s.n + small).toFixed(4))) }
      j += K[j + 1] === 'u' ? 2 : 1
    }
    // "40 ft" is a container.
    if (unit === 'ft' && /^(?:20|40|45)$/.test(s.text) && !axis) { mark = { from: -1 }; return j }
    const tag = K[j] === '(' && K[j + 1] === 'a' && K[j + 2] === ')' ? j + 1 : j
    if (!axis && K[tag] === 'a' && trails(tag, /[ua]*(?:n[^kpyx]|n$)/)) { axis = w[tag].axis; j = tag === j ? tag + 1 : tag + 2 }
    if (!(s.n > 0)) return j
    if (!s.unit && shared === undefined && mark.unit && millimetres({ ...s, unit: mark.unit }) <= 13600) s.unit = mark.unit
    return add('size', from || i, j, { sides: [{ ...s, axis }], drop: axis ? 1.5 : 0.8 })
  }

  /** Whether the label at `j` belongs to the figure before it: "80 en 120 boy", but "180 boyu 120". */
  function trails(j: number, like: RegExp): boolean {
    let k = j + 1, label = j
    for (; k < end && !CLAUSE.test(K[k]) && K[k] !== 'i'; k++) {
      if (K[k] === K[j]) label = k
      if (K[k] === 'n' && new RegExp(`^${like.source.replace(/^\[ua\]\*/, '')}`).test(K.slice(k, k + 3))) {
        // A clause that begins with a figure and ends with a label has every label behind its figure.
        let last = k
        for (let m = k + 1; m < end && !CLAUSE.test(K[m]) && !/[kpf]/.test(K[m]); m++) { if (K[m] === 'n' && !/[kpyf]/.test(K[m + 1] ?? '')) last = m; if (K[m] === K[j]) label = m }
        return label > last
      }
    }
    return !/^[:=]/.test(K[j + 1] ?? '')
  }

  /** "612 kg", "brüt 8400", "18'er kg", "2 ton 300 kilo", "11,5 kg / ctn". */
  function weighed(i: number): number {
    const x = w[i]
    let j = i + 1, { e, s, t, r, ones } = mark, of: Pack | undefined, all = s
    r ||= i < taring
    if (K[j] === 'e') { e = true; j++ }
    if (K[j] === '(') j++
    const unit = K[j] === 'k' ? w[j].unit! : (mark.kilo ?? ''), own = K[j] === 'k'
    if (own && w[j].ending === 'li') e = true
    // "Bunun 2.400 kg'ı sandıklar": a share of the sum.
    if (own && /['’]\p{L}$/u.test(w[j].raw)) all = true
    let n = value(x, unit === 't') * (KILOS[unit] ?? 1)
    if (own) j++
    if (K[j] === ')' && K[i + 1] === '(') j++
    if (unit === 't' && K[j] === 'n' && K[j + 1] === 'k' && w[j + 1].unit === 'kg') { n += value(w[j]); j += 2 }
    // "5 ton 400"
    else if (unit === 't' && own && K[j] === 'n' && Number.isInteger(n / 1000) && /^\d00$|^\d50$/.test(w[j].text) && !/^n[xuapkefwd/]/.test(K.slice(j, j + 2))) { n += value(w[j]); j++ }
    // What stands behind the figure: "/palet", "each", "her biri", "toplam", "brüt".
    for (let more = true; more && j < end;) {
      const c = K[j]
      more = false
      if ((c === '/' || c === '(') && K[j + 1] === 'p') { e = true; of = w[j + 1].pack; j += 2; more = true }
      else if ((c === '/' || c === '(') && /[es]/.test(K[j + 1] ?? '')) { if (K[j + 1] === 'e') e = true; else all = true; j += 2; more = true }
      else if (c === 'e' && trails(j, /n[k,;.\n)]|n$/)) { e = true; j++; if (K[j] === 'p') { of = w[j].pack; j++ } more = true }
      else if (c === 'p' && K[j + 1] === 'e' && trails(j + 1, /n[k,;.\n)]|n$/)) { e = true; of = w[j].pack; j += 2; more = true }
      else if (/[gtrsh]/.test(c) && trails(j, /n[k,;.\n)]|n$/)) { if (c === 't') t = true; else if (c === 'r') r = true; else if (c === 's') all = true; j++; more = true }
      else if (c === 'c') { j++; more = true }
      else if (/^_?_?l/.test(K.slice(j, j + 3)) && w[K.indexOf('l', j)].text === 'lot') { all = true; j = K.indexOf('l', j) + 1 }
      // "240 kg in total", "240 kg all in", "1.250 kg hepsi"
      else if (!all && !e) { const m = WHOLE.exec(w.slice(j, j + 3).map(k => k.text).join(' ')); if (m) { all = true; j += m[0].split(' ').length; more = true } }
      // "300 kiloyu geçmez her biri"
      else if (/^[w_]{1,2}e(?:nf?)?(?:[,;.\n]|$)/.test(K.slice(j, j + 6))) { e = true; j = K.indexOf('e', j) + 1 }
    }
    if (!(n > 0)) return j
    // "Toplam brüt 19,8 ton, net 18,9 ton"; "24 ton granül, 16 palete dizili"
    const before = out[out.length - 1]
    if (!e && !all && before?.is === 'mass' && before.all && !before.net === !!(t && !mark.g) && !/[.;\n]/.test(K.slice(before.to, i))) all = true
    // "10 koli havlu … 24 ton un, 50 kiloluk çuvallar": so much flour, whatever was said before it.
    const led = !e && !all && unit === 't' && K[j] === 'w' && !single, lead = led && out.some(p => p.is === 'count')
    if (led && (!lead || SENTENCE.test(K.slice(0, mark.from >= 0 ? Math.min(mark.from, i) : i).replace(/_+$/, '').slice(-1)))) all = true
    if ((ones || single) && !all) e = true
    return add('mass', i, j, { n, each: e || undefined, all: all && !e ? true : undefined, lead: (lead && all) || undefined, net: t && !mark.g, of, open: !own && !mark.kilo, drop: r ? 0 : e ? 5 : 2.5, ...(r ? { gone: true, tare: true } : {}) })
  }

  /** "nicht 8, sondern 11", "6 değil 8", "14 palet yerine 11", "11 dedi ama 13 yazıyor": the wrong one of two
   *  figures says nothing but what the other one stands for. Where the words behind it begin, or 0. */
  function corrected(i: number): number {
    const near = (from: number, to: number) => w.slice(Math.max(0, from), Math.min(end, to)).map(x => x.text).join(' ')
    // The word for what it counts goes with it.
    const at = /^[_wd]{0,2}?p/.exec(K.slice(i + 1, i + 4)), to = at ? i + 1 + at[0].length : i + 1, behind = near(to, to + 9)
    let stop = to, more = false
    while (stop < Math.min(end, to + 20) && !SENTENCE.test(K[stop])) stop++
    /** Whether the right one comes behind `from`, and how it is counted. */
    const follows = (from: number, reach: number) => { for (let j = from; j < Math.min(stop, from + reach); j++) if (K[j] === 'n' && !article(w[j])) { if (/^(?:\S+ )?(?:tanesi|of them|davon) (?:\S+ ){0,3}?(?:hazir degil|yok|iptal|not ready|nicht fertig)/.test(near(j + 1, j + 7))) continue; more = K[j + 1] === 'f' || OF.test(w[j + 1]?.text ?? '') || /\b(?:daha|more|extra|noch|ekstra|ilave)\b/.test(`${w[j - 1].text} ${near(j + 1, j + 3)}`); return !more } return false }
    const wrong = (from: number) => { set({ fix: true, was: value(w[i]), pack: at ? w[to - 1].pack : undefined }, i); return from }
    if (/(?:^| )(?:nicht|not|statt|anstatt|instead of|rather than|scrap|forget|vergiss)(?: the| die| den| das)?$/.test(near(i - 3, i))) {
      if (follows(to, 14)) return wrong(to)
      // "9 palette nicht 7"
      if (/^(?:$|[,.;!\n])/.test(near(to, to + 4))) for (let j = i - 2; j >= Math.max(0, i - 5); j--) if (K[j] === 'n') { w[i].wrong = true; return to }
    }
    // "The tiles are 12, not 10": the right one stands first.
    const ahead = /^,? ?(?:not|nicht|statt|anstatt|instead of|rather than)(?: the| die| den| das)? (?=\d)/.exec(behind)
    if (ahead) { const j = to + ahead[0].trim().replace(/^, ?/, '').split(' ').length + (K[to] === ',' ? 1 : 0); if (K[j] === 'n' && !Number.isNaN(value(w[j]))) { w[j].wrong = true; set({ fix: true, was: value(w[j]), pack: at ? w[to - 1].pack : undefined }, i) } }
    const not = /^(?:(?!hazir|tamam|belli|kesin|uygun|mevcut|net |yeterli|onemli|sart|dahil)[^\s\d,]+ )?(?:degil|yerine)\b/.exec(behind)
    if (not && follows(to + not[0].split(' ').length, 5)) return wrong(to + not[0].split(' ').length)
    // "12 palet olacak, 10 değil": the right one stood in front of it.
    const last = out[out.length - 1]
    if (not && last && /^(?:count|mass|size)$/.test(last.is) && last.to >= i - 4 && last.n !== value(w[i]) && !K.slice(last.to, i).includes('n') && (last.is === 'size' ? last.sides.length === 1 : !last.how || last.how === 'fix')) {
      w[i].wrong = true
      Object.assign(last, { how: 'fix', was: value(w[i]) })
      return to + not[0].split(' ').length
    }
    // "Ich hatte 14 Paletten gemeldet, es sind aber nur 12", "I said 14 pallets but only 12 will be loaded"
    if (/^(?:gemeldet|angemeldet|gesagt|geschrieben|angegeben|angekundigt|avisiert|bestellt)\b[^.\n]{0,40}\b(?:aber|jedoch|doch|nur|jetzt)\b/.test(behind) || (/^,? ?(?:but|however|now)\b/.test(behind) && /\b(?:said|told you|wrote|mentioned|announced|booked|advised|reported)(?: \w+)?$/.test(near(i - 3, i)))) { if (follows(to + 1, 14)) return wrong(to) }
    // "sabah 150 demiştim", "telefonda 11 palet dedi ama irsaliyede 13 yazıyor"
    const said = /^(?:[^\s\d,]+ )?(?:(?:de|yaz|soyle|gir)\w*mis[dt]i\w*|(?:dedi|soyledi|yazdi)\w*,? (?:ama|fakat|ancak|lakin))\b/.exec(behind)
    if (said) return follows(to + 1, 14) ? wrong(to + said[0].split(' ').length) : /mis[dt]i/.test(said[0]) && !more && !/^s/.test(K.slice(to + 1)) && stop >= to + 20 ? i + 1 : 0
    return 0
  }

  // ---------------------------------------------------------------- quantities

  /** "Only 12 pallets will be loaded", "sadece 12 palet yüklenecek": fewer than were told of before. */
  function onlySo(i: number, to: number): boolean {
    if (!ONLY.test(w.slice(Math.max(0, i - 3), i).map(x => x.text).join(' '))) return false
    let a = i, b = to
    while (a > i - 6 && a > 0 && !CLAUSE.test(K[a - 1])) a--
    while (b < to + 9 && b < end && !CLAUSE.test(K[b])) b++
    return LOADED.test([...w.slice(a, i), ...w.slice(to, b)].map(x => x.text).join(' '))
  }
  /** A figure and what it counts: "6 blue plastic drums", "24 adet", "3'ü", "9 buzdolabı". */
  function counted(i: number, n: number, to: number): number {
    if (!(n > 0 && n <= 1e6) || !Number.isInteger(n)) return add('number', i, to, { n, each: mark.e, drop: 0.3 })
    // "Paletlerde 80'er koli"
    if (mark.per && K[to] === 'e' && w[to].ending === 'er') to++
    const { s, e, f, q, fix, was, on, per } = mark, single = article(w[i]), turned = (j: number) => /^(?:oldu|olmus|olacak|olsun|cikti|yapalim|yaptik)$/.test(w[j]?.text ?? '') || undefined
    // "350 civarı arşiv kolisi"
    if (K[to] === 'c' && /^c_?[wd]*p/.test(K.slice(to, to + 6))) to++
    if (K[to] === 'x' && K[to + 1] !== 'n') to++
    if (K[to] === 'f') {
      // "İkisi toplam 1.100 kg": all of them.
      if (/^f_?[s]/.test(K.slice(to, to + 3))) { set({ s: true }); return to + (K[to + 1] === '_' ? 2 : 1) }
      add('count', i, to + 1, { n, how: fix ? 'fix' : 'some', drop: n === 1 ? 0.2 : 0.8 })
      // "İkisi de 300 kg": each of them.
      if (/^d[ae]$/.test(w[to + 1]?.text ?? '')) { set({ e: true }, to + 2); return to + 2 }
      return to + 1
    }
    if (K[to] === 'y') { mark = { from: -1 }; return to + 1 }
    // "1 tır": a vehicle, unless it has a size itself; "12 tır lastiği" are tyres.
    const lorry = (j: number) => K[j] === 'v' && !/[wd]/.test(K[j + 1] ?? '')
    if (lorry(to)) return add('count', i, to + 1, { n, drop: 0.02, name: w[to].raw, sure: 0.5, lorry: !/^[_wam,:(•]{0,6}c?n[u)]?x/.test(K.slice(to + 1, to + 12)) || undefined })
    // "24 per pallet"
    if (K[to] === 'e' && K[to + 1] === 'p' && w[to].ending !== 'er') return add('count', i, to + 2, { n, how: 'per', of: w[to + 1].pack, drop: 0.4 })
    // "Zu je 4 auf einer Palette", "31 pcs on each pallet"
    const bed = /^p?_[en_][wd]?p/.exec(K.slice(to, to + 5)), prep = bed ? to + bed[0].indexOf('_') : 0
    if (bed && /^(?:on|auf|in|to)$/.test(w[prep].text) && (K[prep + 1] === 'e' || article(w[prep + 1]) || /^(?:an?|eine[rnm]?|jede[rnm]?)$/.test(w[prep + 1].text))) {
      const of = w[to + bed[0].length - 1].pack!, own = K[to] === 'p' ? w[to].pack : undefined
      if (of.level > 0 && n > 1 && of.key !== own?.key) return add('count', i, to + bed[0].length, { n, pack: own, how: 'per', of, drop: 0.4 })
    }
    let j = to
    while (j < to + 4 && (K[j] === 'w' || K[j] === 'd' || (K[j] === 'v' && !lorry(j)) || (K[j] === '-' && w[j].glued) || (K[j] === '_' && /^(?:new|used|single|full|empty|of|half|halbe|yarim)$/.test(w[j].text)))) j++
    let p = K[j] === 'p' ? w[j].pack! : undefined, words = w.slice(to, j)
    if (!p) {
      // "Only 12 will be loaded"
      if (!/[wd]/.test(K[to] ?? '') && onlySo(i, to) && out.some(x => x.is === 'count' && x.n > n && !x.how)) return add('count', i, to, { n, how: 'fix', drop: 1 })
      // "31 panels per pallet", "her palette 31 panel"
      if (j > to && /^[e/]p/.test(K.slice(j, j + 2)) && w[j].ending !== 'er') return add('count', i, j + 2, { n, how: 'per', of: w[j + 1].pack, drop: 0.4 })
      if (per && j > to) return add('count', i, to, { n, how: 'per', drop: 0.4 })
      // "One weighs 850 kg, the other 620"
      if (single && K[to] === 'h' && out.some(x => x.is === 'count' && x.n > 1)) return add('count', i, to, { n, how: 'some', drop: 0.3 })
      if (/^(?:of|von)$/.test(w[to]?.text ?? '') && /^(?:them|these|those|which|denen|ihnen)$/.test(w[to + 1]?.text ?? '')) return add('count', i, to + 2, { n, how: 'some', drop: 0.8 })
      // "There are 3, boxed"
      const linked = /^(?:are|is|sind|ist|with|mit|adedi)$/.test(w[to]?.text ?? '') || (/^(?:there|es|das) (?:are|is|sind)$/.test(w.slice(Math.max(0, i - 2), i).map(x => x.text).join(' ')) && !/[wdv]/.test(K[to] ?? ''))
      if (f || linked) return add('count', i, to, { n, how: 'some', drop: 0.6 })
      if (words.length > 1 && ROAD.test(words[words.length - 1].text) && words.every(x => /^\p{Lu}/u.test(x.raw))) { mark = { from: -1 }; return j }
      if (fix || q) return add('count', i, to, { n, how: fix ? 'fix' : undefined, was, pack: fix ? mark.pack : undefined, drop: 1 })
      if (s && K[to] !== 'w') return add('count', i, to, { n, how: 'sum', drop: 0.3 })
      // "9 buzdolabı": the name follows. "Masa - 10 - 160x80x75"
      const named = /[wdv]/.test(K[to] ?? '')
      return add(named ? 'count' : 'number', i, to, { n, each: e, drop: single ? 0.05 : named && n < 1000 ? (/\d/.test(w[i].text) ? 1.5 : 0.7) : named ? 0.3 : 0.4 })
    }
    to = j + 1
    // "2 adet konteyner 6058x2438x2591 mm", but "1 adet 40 HC konteyner".
    if (p.level === 0 && /^z?v/.test(K.slice(to))) {
      const k = K.indexOf('v', to) + 1
      if (at(CHAIN, K, k)) return add('count', i, k, { n, pack: p, name: w[k - 1].raw, sure: 2, many: true, drop: 6 })
      if (lorry(k - 1)) return add('count', i, k, { n, drop: 0.02 })
    }
    // "3 tane ahşap sandık", "4 adet IBC tank": the word behind says what they are.
    if (p.level === 0) {
      let k = to
      while (k < to + 3 && (K[k] === 'w' || K[k] === 'd')) k++
      if (K[k] === 'p' && (w[k].pack!.level > 0 || k === to) && (K[k + 1] !== 'n' || at(CHAIN, K, k + 1)) && !(K[to - 1] === 'p' && K[to] === '/')) { words = [...words, ...w.slice(to, k)]; p = w[k].pack!; j = k; to = k + 1 }
    }
    while (K[to] === 'p' && w[to].pack!.key === p.key && K[to + 1] !== 'n') { j = to; to++ }
    const own = words.filter(x => x.is !== '_' && x.is !== '-' && !PLAINLY.test(x.text)), named = own.length ? rawOf(own[0], own[own.length - 1]) : undefined
    const base = p.key === 'pallet' ? baseNamed(w.slice(i, to).map(x => x.text).join(' ')) ?? undefined : undefined
    const said = { n, pack: p, name: named, sure: named ? 2 : 0, base }
    // "4 pcs / ctn", "40 cartons per pallet", "je 40 Sack", "bir palete 32 bidon"
    if ((K[to] === '/' || (K[to] === 'e' && w[to].text !== 'ea' && w[to].text !== 'each')) && K[to + 1] === 'p') return add('count', i, to + 2, { ...said, how: 'per', of: w[to + 1].pack, drop: 0.4 })
    // "Bir palete 32 bidon", "bir kolinin içinde 1000 adet", and of cartons that were counted "1 kolide 12 adet".
    const held = n === 1 && p.level > 0 ? /^_{0,2}n[wd]{0,2}p/.exec(K.slice(to, to + 7)) : null, inside = held ? w[to + held[0].length - 1].pack! : p
    if (inside.level < 2 && inside.key !== p.key && inside.level <= p.level && ((/[iu]n$/.test(w[j].text) && /^ic/.test(w[to]?.text ?? '')) || ((INTO.test(w[j].text) || (w[j].text === 'palette' && w[i].text === 'bir')) && ((single && !/[dt][ae]$/.test(w[j].text)) || w.some((x, k) => x.pack?.key === p.key && K[k - 1] === 'n' && value(w[k - 1]) > 1))))) { set({ per: true }, i); return to }
    // "Palete", "kolilere", but "a bundle", "eine Rolle".
    const bent = w[j].text, onto = /^(?:palet|koli|sandık|varil|rulo|çuval|kap|adet)$/.test(p.say) && /(?:l[ae]r)?(?:[dt][ae]|e|a)$/.test(bent) && !/^(?:palette|kasa|kova|torba|tane|makara|damacana|sehpa|parca|kiste|rolle|tonne|package|crate|pallette|case|cage|trommel)$/.test(bent) && !/^\w*(?:palette|kiste)$/.test(bent)
    // "14 paletin toplam brütü": what all of them weigh.
    if (/^s/.test(K.slice(to)) && (/(?:in|un|nin)$/.test(bent) || w[to].text === 'toplami') && /^s[gthm:=]*c?nk/.test(K.slice(to, to + 7))) return add('count', i, to, { ...said, how: 'sum', drop: 0.1 })
    const total = s || (/^_?s/.test(K.slice(to, to + 2)) && !/^_?s[gthm:=]*c?nk?/.test(K.slice(to, to + 7)))
    if (total && !s) to += K[to] === '_' ? 2 : 1
    // "2 paleti", but "2 sanayi paleti".
    const some = f || (OF.test(bent) && n < 1000 && !words.length)
    // "Çay 500 g 12 paket 40x30x20 cm 25 koli": twelve packets make a carton.
    const shelf = K[i - 1] === 'd' && /\d\s?(?:g|gr|gram|ml|cl|cc)$/.test(w[i - 1].text)
    const next = w[i - 1]?.text === 'with' || w[i - 1]?.text === 'mit' ? i - 2 : i - 1
    if (per || (e && !single && (K[next] === 'e' || (K[next] === 'f' && K[next - 1] === 'e')))) return add('count', i, to, { ...said, how: 'per', drop: 0.4 })
    // "Sadece 12 palet yüklenecek", "nur 12 Paletten werden geladen": fewer than were told of.
    if (!own.length && p.level > 0 && onlySo(i, to) && out.some(x => x.is === 'count' && x.pack?.key === p.key && x.n > n && !x.how)) return add('count', i, to, { ...said, how: 'fix', many: true, drop: 6 })
    const more = /^(?:daha|more|extra|ekstra|ilave|additional)$/.test(w[to]?.text ?? '') || words.some(x => /^(?:more|further|additional|weitere[nrs]?|zusatzliche[nrs]?|extra|ek|ilave)$/.test(x.text)) || /^(?:another|ek|ilave)$/.test(w[i - 1]?.text ?? '')
    // "3 palet (120 koli)": what stands in brackets behind a quantity is on it.
    // "dört varil üstünde", "5 palet halinde"
    const upon = /^(?:ustunde|uzerinde|icinde|halinde|seklinde|olarak|inside|darauf|darin)$/.test(w[to]?.text ?? '')
    return add('count', i, to, { ...said, on: on || onto || upon || (K[i - 1] === '(' && out[out.length - 1]?.is === 'count'), under: mark.under || onto || upon, many: true, how: fix ? 'fix' : total ? 'sum' : some ? 'some' : more ? 'more' : undefined, was, turned: turned(to), drop: shelf ? 0.5 : single ? 1.5 : total ? 3 : some ? 1.5 : p.level ? 7.5 : 6 })
  }

  /** "Kalan 4'ü", "öbür ikisi", "the rest": all but the others. */
  function rest(i: number): number {
    let j = i + 1
    if (/^(?:diger|obur|oteki|other|others|andere)/.test(w[i].text) && !/^_?[np]/.test(K.slice(j, j + 2))) { mark = { from: -1 }; return j }
    if (K[j] === '_') j++
    if (K[j] === 'n' && !at(CHAIN, K, j) && !/^n[kuy]/.test(K.slice(j, j + 2))) {
      const n = value(w[j]), to = /^n[wd]?p/.test(K.slice(j, j + 3)) ? K.indexOf('p', j) + 1 : K[j + 1] === 'f' ? j + 2 : j + 1
      if (Number.isInteger(n) && n > 0) return add('count', i, to, { n, how: 'rest', pack: K[to - 1] === 'p' ? w[to - 1].pack : undefined, drop: 0.8 })
    }
    const p = K[i + 1] === 'p'
    return add('count', i, p ? i + 2 : i + 1, { n: 0, how: 'rest', pack: p ? w[i + 1].pack : undefined, drop: 0.3 })
  }

  /** A word for a package without a figure in front: "Adet: 3", "Sandık 2:", "palet ölçüsü". */
  function pack(i: number): number {
    const x = w[i], p = x.pack!, rest = K.slice(i + 1, i + 7)
    // "Palet sayısı: 7", "Adet 3", "Pieces: 4"
    const asked = /^(q?[:=]{1,2}|q)c?n(?![xkua])/.exec(rest) ?? (p.level === 0 && !/^(?:unit|piece)$/.test(x.text) ? /^()n(?=[,;.\n|)]|$)/.exec(rest) : null)
    if (asked && !at(CHAIN, K, i + asked[0].length)) {
      let k = i + asked[0].length
      if (/^(?:degil|yerine)$/.test(w[k + 1]?.text ?? '') && K[k + 2] === 'n' && !at(CHAIN, K, k + 2)) k += 2
      const n = value(w[k])
      if (Number.isInteger(n) && n > 0) {
        // "Kap adedi: 22 palet"
        if (/^n[wd]?p/.test(K.slice(k, k + 3))) { set({ q: true }); return counted(k, n, k + 1) }
        return add('count', i, k + 1, { n, pack: p, drop: 1.5, how: mark.s ? 'sum' : undefined, many: true })
      }
    }
    // "Crate 1/3: 98x71x88", "Package 2 of 3"
    if (oneOf(i + 1, p.level > 0)) return add('count', i, i + 4, { n: 1, how: 'nth', pack: p, drop: 0.3 })
    // "Sandık 2: 210x80x60", "Colli 1 is": one of several.
    if (/^n(?:[:)=-]|_|a|m|\n|,)/.test(rest) && w[i + 1].n === undefined && value(w[i + 1]) < 1000 && Number.isInteger(value(w[i + 1])) && !/^(?:degil|yerine)$/.test(w[i + 2]?.text ?? '') && (/^n[:)=-]/.test(rest) || /^(?:is|ist|olcu\w*)$/.test(w[i + 2]?.text ?? '') || SAME.test(w[i + 2]?.text ?? '') || (p.level > 0 && K.slice(i + 2, i + 5).includes('n')))) return add('count', i, i + 2, { n: 1, how: 'nth', pack: p, drop: 0.3 })
    if (p.level > 0 && K[i + 1] === 'z' && /^(?:no|nr|#)\W*\d+$/.test(w[i + 1].text)) return add('count', i, i + 2, { n: 1, how: 'nth', pack: p, drop: 0.3 })
    if (p.level > 0 && /^[A-Z]$/.test(w[i + 1]?.raw ?? '') && /^[:)-]/.test(K.slice(i + 2))) { add('name', i, i + 1, { name: `${x.raw} ${w[i + 1].raw}`, sure: 2, drop: 0.35 }); return add('about', i + 1, i + 2, { pack: p, drop: 0.1 }) }
    if (K[i - 1] === 'w' && /^:n[wd]{0,2}p/.test(K.slice(i + 1, i + 6)) && w[K.indexOf('p', i + 1)].pack!.key !== p.key) return i + 1
    const each = mark.e || K[i + 1] === 'e'
    if (p.level === 0) { if (each || mark.g || mark.t) set({ e: each }); else if (x.text === 'tanesi') set({ e: true }); return i + (K[i + 1] === 'e' ? 2 : 1) }
    // "Her big bag bir euro palet üstünde", "each drum on a pallet"
    const under = /^_?n[wd]{0,2}p/.exec(K.slice(i + 1, i + 7))
    if (mark.e && under && article(w[i + 1 + (K[i + 1] === '_' ? 1 : 0)])) {
      const k = i + under[0].length, q = w[k].pack!
      if (q.level > 0 && q.key !== p.key && (/ust|uzer/.test(w[k + 1]?.text ?? '') || /^(?:on|auf|in)$/.test(w[i + 1].text))) { add('about', i, i + 1, { pack: p, each: true, drop: 0.15 }); return add('about', i + 1, k + 1, { pack: q, n: 1, base: q.key === 'pallet' ? baseNamed(w.slice(i + 2, k + 1).map(x => x.text).join(' ')) ?? undefined : undefined, drop: 1 }) }
    }
    // "Palete koymadık": there is none.
    if (/^(?:koy|kon|konul|diz|dizil|yukle|yuklen|al|istif\w*|sar|saril|bagla|baglan)m[ae](?:di|yacak|yecek|z|n)\w*$|^(?:yok|degil|istemi\w*|olma\w*)$/.test(w[i + 1]?.text ?? '') && !each && !x.many) { mark = { from: -1 }; return i + 2 }
    const to = K[i + 1] === 'e' && w[i + 1].text !== 'je' ? i + 2 : i + 1, keep = mark, euro = K[i - 1] === 'w' && !!baseNamed(`${w[i - 1].text} palet`)
    // "80'lik 120'lik palet"
    const by = [w[i - 2], w[i - 1]].map(x => Number(/^(\d{2,3}) ?'?l[iu]k$/.exec(x?.text ?? '')?.[1]))
    const base = p.key !== 'pallet' ? undefined : by.every(n => n >= 60 && n <= 130) ? [Math.max(...by) * 10, Math.min(...by) * 10] as [number, number] : baseNamed(euro ? `${w[i - 1].text} palet` : x.text) ?? undefined
    if (each) single = true
    add('about', euro ? i - 1 : i, to, { pack: p, each: each || undefined, many: x.many, base, drop: 0.15, on: mark.on })
    // "Paletlerin toplam brütü": the marks go on to the figure.
    // "24 palet, palette 40 torba"
    const into = each || ((INTO.test(x.text) || x.text === 'palette') && out.some(c => c.is === 'count' && c.pack?.key === p.key && c.n > 1))
    // "620 panel, her palette 31 panel": the pallet is something else than what was counted.
    const verb = K[to] === '_' && /^(?:has|have|holds?|contains?|carries|carry|hat|haben|enthalt|enthalten|tragt|tragen|is|are|ist|sind|liegen|stehen|kommen|with|mit|da|de)$/.test(w[to].text) ? 1 : 0
    const load: boolean = (into && ((/^[:=]?ne?[wd]{0,2}p/.test(K.slice(to + verb, to + verb + 7)) && w[K.indexOf('p', to)].pack!.key !== p.key) || /^[:=]?n[wd]{1,2}[^pxua]/.test(`${K.slice(to, to + 5)}.`)))
    if (load) out[out.length - 1].apart = true
    mark = { ...keep, from: -1, f: undefined, per: load || undefined, e: (!keep.s && !x.many && /^[:=(gthc_]*nk/.test(K.slice(to, to + 7))) || (each && /^[:=(gthc_]*n(?:[kc,;.\n)|]|$)/.test(K.slice(to, to + 7))) || undefined, on: undefined }
    if (keep.g || keep.t || keep.h || keep.s || keep.m) mark.from = to
    return to
  }

  // ---------------------------------------------------------------- words

  function rawOf(a: Word, b: Word): string {
    const from = w.indexOf(a), to = w.indexOf(b)
    let s = ''
    for (let j = from; j <= to; j++) s += (j > from && w[j].at > w[j - 1].end ? ' ' : '') + w[j].raw
    return s.trim()
  }

  /** Runs of words that may name goods, with how surely they do. */
  function named(): Phrase[] {
    const taken = new Map<number, Phrase>(), found: Phrase[] = [], ends = new Map(out.map(p => [p.to, p])), begins = new Map(out.map(p => [p.from, p]))
    for (const p of out) for (let j = p.from; j < p.to; j++) taken.set(j, p)
    const word = (j: number) => !taken.has(j) && (K[j] === 'w' || K[j] === 'd' || (K[j] === 'v' && K[j + 1] === 'w' && !taken.has(j + 1)) || (K[j] === 'p' && (w[j].pack!.level === 0 || (K[j - 1] === 'w' && K[j + 1] === ':'))) || title(j)), link = (j: number) => !taken.has(j) && ((K[j] === 'i' && !w[j].unit) || (K[j] === '-' && w[j].glued && w[j + 1]?.glued) || (K[j] === '_' && /^(?:of|for|fur|with|mit|and)$/.test(w[j].text)))
    for (let j = 0; j < end; j++) {
      if (!word(j)) continue
      let to = j + 1
      while (to < end && to < j + 9 && (word(to) || (link(to) && word(to + 1)))) to++
      if (to === j + 1 && K[j] === 'd' && /^\d+'?l/.test(w[j].text) && K[to] === 'p') { found.push({ is: 'name', from: j, to, join: 0, fresh: 0, drop: 0.35, n: 0, sides: [], name: rawOf(w[j], w[to]), sure: 1.8 }); continue }
      const norm = to < j + 5 ? NORM.exec(w.slice(j, to).map(x => x.text).join(' ')) : null
      if (norm) { found.push({ is: 'size', from: j, to, join: 0, fresh: 0, drop: 0.3, n: 0, sides: [], base: /^e/.test(norm[1] ?? norm[2]) && !/^end/.test(norm[1] ?? norm[2]) ? [1200, 800] : [1200, 1000] }); j = to; continue }
      // "from Bolton", "nach Köln"
      if (/^(?:to|from|nach|ab|via|near)$/.test(w[j - 1]?.text ?? '') && /^\p{Lu}/u.test(w[j].raw)) continue
      const words = w.slice(j, to), content = words.filter(x => (x.is === 'w' || x.is === 'd') && x.text.replace(/\W/g, '').length > 1)
      if (content.some(x => x.is === 'w' && !PLAINLY.test(x.text)) && !content.some(x => FIRM.test(x.text)) && !PLACE.test(content[content.length - 1].text)) {
        // Idle words between the name and the figure do not part them: "seramik karo var".
        // "Buzdolabı 450 lt", "Jeneratör 100 kVA"
        const last = K[to] === 'n' && K[to + 1] === 'y' && !taken.has(to) && RATED.test(w[to + 1].text) ? to + 1 : to - 1
        let a = j - 1, b = last + 1
        while (a >= 0 && !taken.has(a) && /[_:(c)]/.test(K[a])) {
          // "4 IBC (1000 lt) yüzey aktif"
          if (K[a] !== ')') { a--; continue }
          let o = a - 1
          while (o > 0 && K[o] !== '(' && K[o] !== '\n' && !taken.has(o)) o--
          if (K[o] !== '(') break
          a = o - 1
        }
        while (b < end && !taken.has(b) && /[_:(,c\t|/-]/.test(K[b])) b++
        const before = ends.get(a + 1), after = begins.get(b) ?? (taken.has(b) ? taken.get(b) : undefined), label = LABEL.test(w[/[:]/.test(K[j - 1] ?? '') || /^(?:is|are|ist|sind)$/.test(w[j - 1]?.text ?? '') ? j - 2 : j - 1]?.text ?? ''), first = a < 0 || K[a] === '\n' || K[a] === '•', alone = first && (b >= end || K[b] === '\n')
        let sure = label ? 3 : before?.is === 'count' && !(before.how === 'sum') ? 2.5 : after?.is === 'count' && after.from >= b - 1 ? 2 : first && after && after.from === b ? 1.8 : alone ? 1 : before || after ? 0.7 : 0.2
        // "The motor", "das Aggregat (auf Palette …)", "die Presse"
        const the = w[j - 1]?.text ?? '', noun = words[words.length - 1].text, one = the === 'the' ? !/[^s]s$/.test(noun) : /^(?:der|das|den)$/.test(the) || (the === 'die' && /e$/.test(noun))
        if (one && (after || K[to] === '(')) sure = Math.max(sure, 1.8)
        found.push({ is: 'name', from: j, to: last + 1, join: 0, fresh: 0, drop: sure > 1.5 ? 0.35 : 0.05, n: 0, sides: [], name: rawOf(words[0], w[last]).slice(0, 80), sure, ...(one ? { one } : {}) })
        to = last + 1
      }
      j = to - 1
    }
    return found
  }

  /** "Çamaşır makinesi 9 kg, 50 adet, 65x65x90, 71 kg": what a machine holds is part of its name where its weight follows. */
  function rated(all: Phrase[]): Phrase[] {
    const plainly = (p: Phrase) => p.is === 'mass' && !p.all && !p.net && !p.of && !p.gone
    return all.filter((p, k) => {
      if (!plainly(p) || p.each) return true
      const behind = all[k - 1]?.is === 'name' && all[k - 1].to === p.from, name = all[behind ? k - 1 : k + 1], next = behind ? k + 1 : k + 2, count = all[next]
      if (name?.is !== 'name' || (!behind && (name.from !== p.to || !/^[\n•.]?$/.test(K[p.from - 1] ?? ''))) || count?.is !== 'count' || count.how || !/^[,;\t|-]*$/.test(K.slice(all[next - 1].to, count.from))) return true
      for (let j = next + 1; j < all.length && j < next + 5; j++) {
        const q = all[j]
        if (/[\n•]/.test(K.slice(all[j - 1].to, q.from)) || q.is === 'count' || q.is === 'name') return true
        if (q.is !== 'mass') continue
        if (!plainly(q) || q.n === p.n) return true
        const [from, to] = behind ? [name.from, p.to] : [p.from, name.to]
        Object.assign(name, { from, to, name: rawOf(w[from], w[to - 1]).slice(0, 80) })
        return false
      }
      return true
    })
  }

  /** What stands between a phrase and the one before it. */
  function gap(p: Phrase, from: number) {
    if (from < 0) return
    let join = 0, fresh = 1.6
    const mark = (j: number, f: number) => { join = Math.max(join, j); fresh = Math.min(fresh, f) }
    // "Adet: 3" below "Ürün: Masa"
    const form = p.sure === 3 || (/^[aqmghtrspukc_(]{1,4}\)?[:=]/.test(K.slice(p.from, p.to)) && !(p.is === 'count' && K[p.from] === 's'))
    for (let j = from; j < p.from; j++) {
      switch (K[j]) {
        case ',': mark(0.15, 0.7); break
        case 'i': if (w[j].unit) mark(1.2, 0.05); else mark(0.5, 0.3); break
        case '.': mark(0.45, 0.3); break
        case ';': case '|': mark(0.5, 0.1); break
        case '\n': if (w[j].n! > 1) mark(1.8, 0); else mark(form ? 0.25 : 0.8, 0.2); break
        case '•': if (form && p.is !== 'name') mark(0.3, 0.2); else mark(2.2, 0); break
        case '-': mark(0.1, 1.2); break
        case '(': mark(0, 1.2); break
        case ')': mark(0.1, 1); break
        case ':': mark(0, 0.4); break
        case '+': mark(1.5, 0); break
        case '/': case '\t': case '>': mark(0.25, 0.6); break
      }
    }
    p.join = join
    p.fresh = fresh
    if (p.is === 'mass' && form && K.slice(from, p.from).includes('\n')) p.label = true
  }

  /** Pounds go with inches. Where the lines of others speak of kilograms, each line goes by its own weight. */
  function mixed() {
    const line = (p: Phrase) => { const from = K.lastIndexOf('\n', p.from) + 1, to = K.indexOf('\n', p.from), own = w.slice(from, to < 0 ? end : to).filter(x => x.is === 'k'); return own.some(x => x.unit === 'lb') ? (own.some(x => x.unit !== 'lb') ? 'both' : 'lb') : own.length ? 'kg' : '' }
    const all = out.filter(p => p.is === 'size' && !p.base), open = all.filter(p => p.sides.every(s => !s.unit)), inches = all.filter(p => p.sides.some(s => s.unit === 'in'))
    if (open.length === all.length && !open.some(p => line(p) === 'kg')) { for (const p of out) for (const s of p.sides) s.unit = 'in'; return }
    for (const p of open) { const says = line(p); if (says === 'lb') for (const s of p.sides) s.unit = 'in'; else if (says === 'kg' && inches.every(q => line(q) === 'lb')) { const unit = usual(p.sides[0], p.sides); for (const s of p.sides) s.unit = unit } }
  }

  /** Marks what stands in a sentence that takes goods back. */
  function cancelled(all: Phrase[]) {
    let from = 0
    for (let j = 0; j <= end; j++) {
      if (j < end && !SENTENCE.test(K[j])) continue
      const words = (a: number, b: number) => w.slice(a, b).map(x => x.text).join(' '), said = j > from ? words(from, j) : '', c = K.slice(from, j)
      let a = from, b = j
      // "12 palet seramik, 2 tanesi iptal": the clause alone, if it says itself what is cancelled.
      if (GONE.test(said) && !HOLDS.test(said)) for (let k = from, start = from; k <= j; k++) if (k === j || CLAUSE.test(K[k])) { if (GONE.test(words(start, k)) && all.some(p => p.from >= start && p.to <= k && (p.is === 'count' || (p.is === 'name' && p.sure! > 1)))) { a = start; b = k; break } start = k + 1 }
      if (away(said) || /^[^n]*v[^np]{0,3}n(?:u?a?x)/.test(c)) {
        const own = all.filter(p => p.from >= a && p.to <= b), counts = own.filter(p => p.is === 'count')
        for (const p of own) p.gone = true
        // "2 keson iptal", "Sabun 3 palet iptal": so many of them, if there are more.
        const names = own.filter(p => p.is === 'name' && p.sure! > 1)
        if (counts.length === 1 && names.length === 1 && !counts[0].how && counts[0].n > 0 && !own.some(p => p.is === 'size')) names[0].n = counts[0].n
        // "14 palet …. 2 palet iptal.": two of them.
        if (gone(said) && counts.length === 1 && !counts[0].how && !counts[0].name && !own.some(p => p.is === 'size' || p.is === 'mass' || (p.is === 'name' && p.sure! > 1)) && all.some(p => p.is === 'count' && p.to <= a && p.n > counts[0].n && (!p.pack || !counts[0].pack || p.pack.key === counts[0].pack.key))) counts[0].how = 'some'
      }
      from = j + 1
    }
    // What is over ends with its clause: "Geçen sefer 40 koli yollamıştınız, bu sefer daha çok".
    for (let j = from = 0; j <= end; j++) {
      if (j < end && !CLAUSE.test(K[j])) continue
      if (j > from && over(w.slice(from, j).map(x => x.text).join(' '))) for (const p of all) if (p.from >= from && p.to <= j) p.gone = true
      from = j + 1
    }
  }
}

/** Whether two names speak of the same goods: "Yağ paletleri" of "zeytinyağı", "dolaplar" of "buzdolabı". */
export function kin(a: string[], b: string[]): boolean {
  const like = (x: string, y: string) => { const [s, l] = x.length <= y.length ? [x, y] : [y, x]; return s === l || (s.length > 2 && ((s.length > 3 && (l.startsWith(s.slice(0, Math.max(4, s.length - 2))) || l.includes(s))) || (s.length === 3 && l.endsWith(s)))) }
  const both = a.filter(x => b.some(y => like(x, y))).length
  // "LED panel" and "LED tube" are two: the last word says what it is.
  return both > 1 || (both > 0 && (a.length < 2 || b.length < 2 || b.some(y => like(a[a.length - 1], y)) || a.some(x => like(x, b[b.length - 1]))))
}
/** The stems of the words of a name, endings and voiced ends aside: "makineler" and "makinesi" are "makine". */
export function stems(words: string[]): string[] {
  return words.filter(t => t.length > 1 && !idle(t) && !PLAINLY.test(t)).map(t => t.replace(/'.*$/, '').replace(/(?:l[ae]r(?:i|in|ini|inin|imiz)?|(?:imiz|umuz)(?:in|i|u)?|s[iu]n?(?:i|in|un)?|n[iu]n|y[iu])$/, '').replace(/[iu]$/, '').replace(/b$/, 'p').replace(/c$/, 'c').replace(/d$/, 't').replace(/g$/, 'k')).filter(t => t.length > 1)
}
export const unitOf = (s: Side) => (s.unit && PLAIN.includes(s.unit) ? (s.unit as SizeUnit) : undefined)

// "Palet adedi: 12", "Size - 180 x 110 x 95 cm each", "NO. OF PIECES" above "7": a form that came as text.
// Its questions are what the headings of a table are, and the table reader knows those in three languages.
// So the text is put in order, one question with its answer on every line, and handed on as a sheet.
import { hasSize, hasWeight, isBlank, meanings, plainHead, type Grid, type Role } from './detect'
import { figures, wordsOf } from './words'

/** Whoever fills in more than this has made a table of it. */
const MOST = { lines: 200, letters: 12000, label: 46 }

/** "1. yük cinsi", "B) Cinsi", "Line 2 - Description", "Item 2:": which of the goods is asked about. */
const NTH = /^(?:line|item|pos|position|kalem|satır|zeile|artikel|ürün|product|cargo|yük)\s*#?\d{1,2}\s*[-–—.)/]\s*(?=\p{L})|^\(?(?:\d{1,2}[.)]|[a-h]\)|[a-h]\.(?=\s+\p{L}{3}))\s*(?=\p{L})|(?<=\p{L})\s*#?\d{1,2}$/giu
const BULLET = /^\s*(?:[•·*▪◦‣›»]+\s*|[-–—]\s+)/
/** A question without its number, its bullet and the dots behind it. */
const plain = (s: string) => s.replace(BULLET, '').replace(/[\s.…_]+$/, '').trim().replace(NTH, '').trim()

const known = new Map<string, Role | undefined>()
/** What a question asks for, if it asks for anything about goods. */
function roleOf(label: string): Role | undefined {
  const l = plain(label), h = plainHead(l)
  if (!h || l.length > MOST.label || /\d\s*[x×*]\s*\d|\d{3}/.test(l) || h.split(' ').length > 7) return undefined
  if (!known.has(h)) {
    if (known.size > 500) known.clear()
    // The name of who writes, and yes or no: neither is asked about goods.
    known.set(h, /^(?:name|isim|ad|adi|adiniz|ad soyad|adi soyadi|adiniz soyadiniz|vorname|nachname|your name|contact name)$/.test(h) || ELSE.test(h) ? undefined : /^(?:istif|stack\w*|stapel) ?(?:yuksekligi|height|hohe)$/.test(h) ? 'height' : meanings(l)[0]?.[0])
  }
  return known.get(h)
}

/** What a form of a warehouse or a haulier asks about: how high its door is and how long its trailer. */
const ELSE = /\b(?:kapi\w*|tavan\w*|rampa\w*|raf\w*|koridor\w*|depo\w*|oda\w*|arac\w*|dorse\w*|kasa ic\w*|tir|kamyon\w*|konteyner\w*|doors?|ceilings?|ramps?|docks?|gates?|warehouse|rooms?|shel(?:f|ves)|aisles?|vehicles?|trucks?|trailers?|containers?|tur|tor|decken?|halle|raum|rampen?|regale?|fahrzeug\w*|lkw|auflieger|kapasite\w*|capacity|kapazitat)\b/

interface Field { label: string; value: string; role?: Role; line: number }

/** A question and its answer in one piece of a line. A dash parts them only behind a question that is known. */
function cut(part: string): [string, string] | null {
  const m = /^([^:=→⇒]{1,60}?)\s*(?::|=>|=|[-–—]{1,2}>|[→⇒])\s*(.*)$/.exec(part)
  if (m && /\p{L}/u.test(m[1]) && !/^\s*\/\//.test(m[2])) return [m[1], m[2]]
  const d = /^(.{1,46}?)\s+[-–—]\s+(\S.*)$/.exec(part)
  return d && roleOf(d[1]) ? [d[1], d[2]] : null
}

/** The questions and answers of a text, and the lines that are neither. */
function fieldsOf(lines: string[]): { fields: Field[]; rest: number[] } {
  const fields: Field[] = [], rest: number[] = []
  /** A question that stands alone, as "NO. OF PIECES" does above "7". */
  const bare = (l: string) => { const t = l.trim(); return !/\d/.test(t) && !/[:=]/.test(t) && t.split(/\s+/).length < 7 && roleOf(t) !== undefined }
  const full = lines.flatMap((l, i) => (l.trim() ? [i] : [])), alone = full.filter((i, k) => bare(lines[i]) && k + 1 < full.length && !bare(lines[full[k + 1]]) && !cut(lines[full[k + 1]]))
  const pairs = alone.length > 2 && alone.length >= full.filter(i => bare(lines[i])).length * 0.6 ? new Set(alone) : new Set<number>()
  let open: Field | undefined
  for (const i of full) {
    const line = lines[i].replace(BULLET, '')
    if (pairs.has(i)) { fields.push(open = { label: line.trim(), value: '', role: roleOf(line), line: i }); continue }
    let any = false
    const parts = line.split(PARTS).map(p => p.trim()).filter(Boolean), cuts = parts.map(cut)
    // "1 | SERAMİK KARO | PALET | 22 | EN:80 | BOY:120": a row of goods.
    if (parts.length > 1 && !open && !cuts[0] && cuts.some(Boolean)) { rest.push(i); continue }
    for (const [k, part] of parts.entries()) {
      const own = cuts[k]
      if (own) { fields.push(open = { label: own[0].trim(), value: own[1].trim(), role: roleOf(own[0]), line: i }); if (open.value) open = undefined; any = true }
      // "Hallo, für Freitag 8 Uhr:" asks nothing, and the goods below it are no answer.
      else if (open && !k && !open.role && /\d/.test(part)) { open = undefined; break }
      else if (open) { open.value = part; open = undefined; any = true }
      else if (any) { const last = fields[fields.length - 1]; last.value += `  ${part}` }
    }
    if (!any) rest.push(i)
  }
  return { fields, rest }
}

const PARTS = /\t+| {2,}|\s*[|¦]\s*/
/** The lines where a form begins among others, and those behind its end. */
export function borders(lines: string[]): Set<number> {
  const out = new Set<number>()
  if (lines.length > MOST.lines || lines.join('\n').length > MOST.letters) return out
  // How many questions about goods a line answers, a half for one about something else.
  const asks = lines.map(l => { const all = l.trim() ? l.replace(BULLET, '').trim().split(PARTS).map(cut) : []; return all[0] ? all.filter(c => c && c[1] && roleOf(c[0])).length || 0.5 : 0 })
  for (let i = 0; i < lines.length; i++) {
    if (asks[i] < 1) continue
    let end = i, sum = 0
    for (let j = i; j < lines.length && asks[j]; j++) if (asks[j] >= 1) { sum += asks[j]; end = j }
    if (sum > 2) { out.add(i); out.add(end + 1) }
    i = end
  }
  return out
}

const TOTAL = /(?<![\p{L}\d])(?:in total|total(?:ly)?|toplam(?:da|ı)?|gesamt|insgesamt|zusammen|altogether|hepsi|tümü|tamamı)(?![\p{L}\d])/giu
const EACH = /(?<![\p{L}\d])(?:each|ea\.?|apiece|(?:per|pro|je) \p{L}+|(?:adet|palet|koli|kasa|sandık|varil|parça|birim|kap) (?:başı(?:na)?|başına)|(?:her|beher)(?: bir)?i?|tanesi|adedi|je)(?![\p{L}\d])|\((?:adet|tane|palet|koli|kasa|çuval|varil|pcs?|pc|stk|stück|ea|each)\)/giu
/** What an answer says about itself goes into the question: "Gross weight - 1240 kg total". */
function moved(f: Field): Field {
  if (!f.role || !hasWeight(f.role) || !/\d/.test(f.value)) return f
  const h = plainHead(f.label), total = f.value.replace(TOTAL, ' '), each = f.value.replace(EACH, ' ')
  if (total !== f.value && f.role !== 'grossAll' && f.role !== 'netAll') return { ...f, label: `Total ${f.label}`, value: total.replace(/[()\s]+$|^[()\s]+/g, ''), role: f.role === 'net' ? 'netAll' : 'grossAll' }
  return each !== f.value && f.role !== 'grossAll' && f.role !== 'netAll' && !/\b(?:each|per|basi|birim|unit)\b/.test(h) ? { ...f, label: `${f.label} each`, value: each.replace(/[()\s/]+$|^[()\s]+/g, '') } : f
}

/** "G.W./N.W.: 1,375 kg / 1,190 kg": two questions with two answers. */
function parted(f: Field): Field[] {
  const labels = f.label.split('/').map(x => x.trim()), values = f.value.split(/\s*\/\s*/)
  // "310/285 kg je Palette": what stands behind the second belongs to both.
  const tail = /^\D{0,12}\d[\d.,]*(\s*[\p{L}.]{0,12}(?:\s*(?:\(\p{L}{1,9}\)|(?:je|pro|per)\s\p{L}+|each))?)$/u.exec(values[1] ?? '')?.[1]
  if (values.length === 2 && tail && /^\D{0,12}\d[\d.,]*$/.test(values[0])) values[0] += tail.startsWith(' ') ? tail : ` ${tail}`
  if (labels.length !== 2 || values.length !== 2 || tail === undefined || !values.every(v => /^\D{0,12}\d[\d.,]*\s*[\p{L}.]{0,12}(?:\s*(?:\(\p{L}{1,9}\)|(?:je|pro|per)\s\p{L}+|each))?$/u.test(v))) return [f]
  const roles = labels.map(roleOf)
  return roles[0] && roles[1] && roles[0] !== roles[1] && [...roles].every(r => hasWeight(r!) || r === 'qty' || r === 'pieces' || r === 'volume') ? labels.map((label, i) => ({ ...f, label, value: values[i], role: roles[i] })) : [f]
}

/** "Pallets: 10 EUR" are ten pallets with the base of a EUR pallet. */
const based = (f: Field): Field => (f.role === 'qty' && /\bpal|\bplt/.test(plainHead(f.label)) ? { ...f, value: f.value.replace(/^(\D{0,3}\d[\d.,]*)\s*(?:x\s*)?(?:eur|euro|epal|eup)\b\.?(?!\s*-?\s*pal)/i, '$1 euro pal') } : f)

const CARTON = /\b(?:carton|ctn|case|box|pack|koli|kutu|paket|karton)\w*/
const amount = (v: string) => { const m = /^\D{0,3}(\d+(?:[.,]\d{1,2})?)\s*([a-z]{0,6})\W*$/i.exec(v); return m ? { n: Number(m[1].replace(',', '.')), unit: m[2] } : null }
/** "Cartons per pallet: 80", "Weight per carton: 8.5 kg": what one of the four pallets weighs. */
function together(fields: Field[]): Field[] {
  const inner = fields.filter(f => f.role === 'inner'), many = inner.length === 1 ? amount(inner[0].value) : null
  if (!many || many.unit || !fields.some(f => f.role === 'qty' && /\bpal|\bplt/.test(plainHead(f.label)))) return fields
  return fields.map(f => {
    const kg = (f.role === 'gross' || f.role === 'net') && CARTON.test(plainHead(f.label)) && !/\bpal|\bplt/.test(plainHead(f.label)) ? amount(f.value) : null
    return kg ? { ...f, label: `${f.role === 'net' ? 'Net' : 'Gross'} weight per pallet`, value: `${Number((kg.n * many.n).toFixed(2))} ${kg.unit}`.trim() } : f
  })
}

/** Feet are no unit of a table: 8 ft are 243.84 cm. */
function metric(f: Field): Field {
  if (!f.role || !hasSize(f.role)) return f
  const inLabel = /[([\s](?:ft|feet|foot)[)\]]?\s*$/i.test(f.label)
  if (!inLabel && !/\d\s*(?:ft|feet|foot|['’])(?![\p{L}\d])/iu.test(f.value)) return f
  const sides = f.value.split(/\s*[x×*]\s*/).map(s => /^\D{0,3}(\d+(?:[.,]\d+)?)\s*(?:ft|feet|foot|['’])?\s*(?:(\d+(?:[.,]\d+)?)\s*(?:in\w*|["”″]))?\W*$/i.exec(s.trim()))
  if (!sides.every(Boolean)) return f
  return { ...f, label: f.label.replace(/\W*(?:ft|feet|foot)\W*$/i, ''), value: `${sides.map(m => Number(((Number(m![1].replace(',', '.')) + Number(m![2]?.replace(',', '.') ?? 0) / 12) * 30.48).toFixed(2))).join(' x ')} cm` }
}

/** A text of questions and answers, put in order; null when it is none. `none` when it asks about a
 *  building or a lorry and about no goods. */
export function asked(text: string, name = ''): { text: string; grid: Grid | null; none?: boolean } | null {
  if (text.length > MOST.letters || !/[:=→⇒]|\s[-–—]\s|\n/.test(text)) return null
  const lines = text.split('\n')
  if (lines.length > MOST.lines) return null
  const found = fieldsOf(lines), fields = together(found.fields.flatMap(parted).map(moved).map(metric).map(based))
  if (fields.filter(f => /\d/.test(f.value) && ELSE.test(plainHead(f.label))).length > 2 && !fields.some(f => f.value && /^(?:name|qty|pieces|range)$/.test(f.role ?? ''))) return { text, grid: null, none: true }
  const roles = new Set(fields.flatMap(f => (f.role && f.value ? [f.role] : []))), sized = [...roles].some(hasSize)
  if (fields.filter(f => f.role && f.value).length < 3 || !(sized || roles.has('kind')) || !(roles.has('qty') || roles.has('pieces') || [...roles].some(hasWeight))) return null
  const at = new Map<number, Field[]>()
  for (const f of fields) at.set(f.line, [...(at.get(f.line) ?? []), f])
  const used = new Set(fields.map(f => f.line)), out: string[] = []
  lines.forEach((l, i) => {
    const own = at.get(i)
    // An answer below its question has moved up to it.
    if (own?.some(f => f.role)) out.push(...own.map(f => `${f.label}: ${f.value}`))
    else if (own || !l.trim() || found.rest.includes(i)) out.push(l)
    else if (!used.has(i) && !fields.some(f => f.line < i && f.value === l.trim() && !lines.slice(f.line + 1, i).some(x => x.trim()))) out.push(l)
  })
  // "İstif yüksekliği: 250" is how high the loaded pallet is.
  const kept = fields.filter(f => f.role).map(f => (f.role === 'height' && !meanings(plain(f.label)).some(m => m[0] === 'height') ? { ...f, label: 'Yükseklik' } : f))
  const extra = figures(wordsOf(found.rest.map(i => lines[i]).join('\n'))) + 0.3 * figures(wordsOf(fields.filter(f => !f.role).map(f => f.value).join('\n')))
  const grid: Grid = { name, rows: kept.map(f => [plain(f.label), isBlank(f.value) || /^\W*$/.test(f.value) ? null : f.value]), lines: kept.map(f => f.line + 1), merged: [], hidden: [], hiddenColumns: [], cutRows: false, cutColumns: false, stale: 0, extra }
  return { text: out.join('\n'), grid }
}

// Numbers the way the reader's language writes them. Lengths come in millimetres,
// weights in kilograms.
import { lang } from './i18n'

const made = new Map<string, Intl.NumberFormat>()

function format(o: Intl.NumberFormatOptions) {
  const key = lang.value + JSON.stringify(o)
  let f = made.get(key)
  if (!f) made.set(key, (f = new Intl.NumberFormat(lang.value, o)))
  return f
}

/** At most `digits` decimals; exactly that many when `fixed`. Twelve digits are finer than anything
 *  measured here: without that, a sum of 97.74999999999999 is written as 97.7 beside another that
 *  comes to 97.75 and is written as 97.8. */
export const num = (v: number, digits = 0, fixed = false) =>
  format({ maximumFractionDigits: digits, minimumFractionDigits: fixed ? digits : 0 }).format(Number(v.toPrecision(12)))

/** 0.953 as "%95,3", "95.3%" or "95,3 %". */
export const pct = (v: number, digits = 0) => format({ style: 'percent', maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v)

export const kg = (v: number, digits = 0) => `${num(v, digits)} kg`
export const tonnes = (v: number, digits = 1) => `${num(v / 1000, digits, true)} t`
export const metres = (mm: number, digits = 2) => `${num(mm / 1000, digits, true)} m`
export const cm = (mm: number) => num(mm / 10, 1)
export const size = (s: readonly number[]) => `${s.map(cm).join(' × ')} cm`
export const cubic = (m3: number, digits = 1) => `${num(m3, digits, true)} m³`

/** What the reader's language puts between the thousands. */
export const groupMark = () => (lang.value === 'en' ? ',' : '.')

/** Units that may be typed into a field of another unit of the same measure. A field in g is one
 *  of acceleration, not of grams, and takes no other. */
const MEASURES: Record<string, number>[] = [{ mm: 1, cm: 10, m: 1000 }, { g: 1, gr: 1, kg: 1000, t: 1e6 }]

/** Reads "12,5", "12.5", "1.250,75" and "1,250.75". Returns NaN for anything else.
 *  A single sign before three digits parts thousands where the language writes it so: "1.250" is
 *  1250 in Turkish and German and 1.25 in English, "1,250" the other way round; "0.750" is a
 *  decimal everywhere. In a `whole` number either sign parts thousands. The `unit` of a field may
 *  be typed behind the number, as may another one of its measure, which is converted. */
export function read(text: string, whole = false, unit = ''): number {
  let s = text.trim().replace(/[\s\u00a0\u202f']/g, ''), factor = 1
  const tail = /(\p{L}[\p{L}/³]*|[€$])\.?$/u.exec(s)
  if (tail && unit) {
    const own = unit.toLowerCase().replace(/\s/g, ''), typed = tail[1].toLowerCase()
    const measure = own !== 'g' && MEASURES.find(m => own in m && typed in m)
    if (typed !== own && !(own === 'm³' && typed === 'm3')) {
      if (!measure) return NaN
      factor = measure[typed] / measure[own]
    }
    s = s.slice(0, tail.index)
  }
  if (!s) return NaN
  const group = groupMark()
  if (new RegExp(`^[-+]?[1-9]\\d{0,2}(\\${group}\\d{3})+$`).test(s)) s = s.split(group).join('')
  else if (whole && factor === 1 && /^[-+]?[1-9]\d{0,2}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '')
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (comma >= 0) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.')
  else if (s.split('.').length > 2) s = s.replace(/\./g, '')
  // Rounded, so that 1250 g are 1.25 kg and not a hair beside it.
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? (factor === 1 ? Number(s) : Math.round(Number(s) * factor * 1e9) / 1e9) : NaN
}

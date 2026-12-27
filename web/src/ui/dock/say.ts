// Numbers and sentences in the languages of the dock.
import { DOCK, TONGUES, type DockWords, type Tongue } from '../../data/dock-words'
import type { Kind, Vec3 } from '../../model'
import type { Goods } from '../../state/doc'
import type { Step } from './steps'
import { NEAR } from './steps'

type Plural = 'piece' | Kind | 'side' | 'high' | 'rows'

export class Talk {
  readonly w: DockWords
  private rules: Intl.PluralRules
  private made = new Map<string, Intl.NumberFormat>()

  constructor(readonly tongue: Tongue) {
    this.w = DOCK[tongue]
    this.rules = new Intl.PluralRules(this.w.tag)
  }

  private format(o: Intl.NumberFormatOptions) {
    const key = JSON.stringify(o)
    let f = this.made.get(key)
    if (!f) this.made.set(key, (f = new Intl.NumberFormat(this.w.tag, o)))
    return f
  }
  private unit = (v: number, unit: string, digits = 0, unitDisplay: 'narrow' | 'short' | 'long' = 'short') =>
    this.format({ style: 'unit', unit, unitDisplay, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)

  /** Measurements and names keep their own direction inside Arabic and Persian text. */
  private own = (s: string, as = '\u2066') => (this.w.rtl ? `${as}${s}\u2069` : s)

  num = (v: number, digits = 0) => this.format({ maximumFractionDigits: digits }).format(v)
  /** Progress in per cent, rounded down: 100 % means that nothing is left. */
  share = (n: number, all: number) => this.format({ style: 'percent' }).format(Math.floor((100 * n) / Math.max(1, all)) / 100)
  kg = (v: number, long = false) => this.format({ style: 'unit', unit: 'kilogram', unitDisplay: long ? 'long' : 'short', maximumFractionDigits: v < 100 ? 1 : 0 }).format(v)
  /** "4,20 m", or "35 cm" below one metre. `tight` is for drawings. */
  length(mm: number, tight = false) {
    const cm = Math.round(mm / 10)
    // The usual short forms: Arabic spells the metre out, Persian lacks the space.
    const form = this.tongue === 'ar' || (this.tongue === 'fa' && tight) ? 'narrow' : this.tongue === 'fa' ? 'long' : 'short'
    return cm < 100 ? this.unit(cm, 'centimeter', 0, form) : this.unit(mm / 1000, 'meter', 2, form)
  }
  /** "4 metre 20 santimetre", which a voice reads better than a decimal point. */
  private spokenLength(mm: number) {
    const cm = Math.round(mm / 10), m = Math.floor(cm / 100)
    return [m && this.unit(m, 'meter', 0, 'long'), (cm % 100 || !m) && this.unit(cm % 100, 'centimeter', 0, 'long')].filter(Boolean).join(' ')
  }
  /** "40 × 30 cm" */
  sides = (mm: readonly number[], long = false) => {
    const name = this.unit(Math.max(2, Math.round(mm[mm.length - 1] / 10)), 'centimeter', 0, long ? 'long' : 'short').replace(/^[\d\s.,]+/, '')
    return `${this.own(mm.map(v => this.num(v / 10, 1)).join(' × '))} ${name}`
  }
  /** Goods without a name go by their measurements. */
  goods = (i: Pick<Goods, 'name' | 'size'>) => i.name.trim() || this.sides(i.size)
  /** "1 sa 24 dk" */
  time(ms: number) {
    const min = Math.max(0, Math.floor(ms / 60000)), h = Math.floor(min / 60)
    return h ? `${this.unit(h, 'hour')} ${this.unit(min % 60, 'minute')}` : this.unit(min, 'minute')
  }
  private dates = () => new Intl.DateTimeFormat(this.w.tag, { dateStyle: 'medium', timeStyle: 'short' })
  clock = (at: number) => this.dates().format(at)
  /** "23 Ara 2026 09:12 – 10:48" */
  span = (from: number, to: number) => this.dates().formatRange(from, to)

  /** Puts a value where the "#" is. */
  put = (text: string, value: string | number) => text.replace('#', () => (typeof value === 'number' ? this.num(value) : value))

  /** The form of a word or phrase that goes with a number. */
  form(what: Plural, n: number) {
    const all = this.w[what].split('|')
    const at = this.w.plural.indexOf(this.rules.select(n))
    return all[Math.min(at < 0 ? all.length : at, all.length - 1)]
  }
  count = (what: 'piece' | Kind, n: number) => `${this.num(n)} ${this.form(what, n)}`
  /** "13 / 46", with the part before the whole in every script. */
  of = (n: number, all: number) => this.own(`${this.num(n)} / ${this.num(all)}`)

  comma = () => (this.w.rtl ? '، ' : ', ')
  list = (parts: string[]) => parts.join(this.comma())
  sentence = (s: string) => s.charAt(0).toLocaleUpperCase(this.w.tag) + s.slice(1)

  /** "3 yan yana, 4 kat, 2 sıra"; what is there only once goes without saying. */
  stack([rows, side, high]: Vec3) {
    const parts = ([['side', side], ['high', high], ['rows', rows]] as const).filter(([, n]) => n > 1)
    return parts.length ? this.list(parts.map(([what, n]) => this.put(this.form(what, n), n))) : this.w.single
  }

  /** Where the block goes: across the vehicle, along it, and on what. */
  place(s: Step, spoken = false): [string, string, string] {
    const w = this.w, len = (mm: number) => (spoken ? this.spokenLength(mm) : this.length(mm))
    const atLeft = s.left <= NEAR, atRight = s.right <= NEAR
    const across = atLeft && atRight ? w.bothWalls : atLeft ? w.leftWall : atRight ? w.rightWall
      : s.left <= s.right ? this.put(w.fromLeft, len(s.left)) : this.put(w.fromRight, len(s.right))
    const along = s.front <= NEAR ? w.frontWall : this.list([this.put(w.fromFront, len(s.front)), ...(s.tight ? [w.behind] : [])])
    const on = s.base === 0 ? w.floor : this.list([...(s.under.length ? [this.put(w.onTop, this.names(s))] : []), this.put(w.up, len(s.base))])
    return [across, along, on]
  }
  private names = (s: Step) => this.list(s.under.slice(0, 2).map(i => this.own(this.goods(i), '\u2068'))) + (s.under.length > 2 ? '…' : '')

  /** The whole step for a voice. */
  aloud(s: Step) {
    const w = this.w
    return [
      this.list([this.count(s.item.kind, s.pieces), s.item.name || this.sides(s.item.size, true)]),
      s.pieces > 1 ? this.stack(s.group.n) : '',
      ...(s.turned ? [w[s.turned]] : []),
      ...(s.face ? [this.put(w.face, this.sides(s.face, true))] : []),
      this.list(this.place(s, true)),
      ...(s.item.topLoad === 0 ? [w.noStack] : []),
    ].filter(Boolean).map(p => this.sentence(p) + '.').join(' ').replace(/[\u2066-\u2069]/g, '')
  }
}

const talks = new Map<Tongue, Talk>()
export function talk(t: Tongue) {
  let k = talks.get(t)
  if (!k) talks.set(t, (k = new Talk(t)))
  return k
}

/** Language to begin with: chosen before, else the device's own, else the office's. */
export function firstTongue(chosen: unknown, device: readonly string[], office: Tongue): Tongue {
  if (TONGUES.includes(chosen as Tongue)) return chosen as Tongue
  for (const l of device) {
    const t = l.slice(0, 2).toLowerCase() as Tongue
    if (TONGUES.includes(t)) return t
  }
  return office
}

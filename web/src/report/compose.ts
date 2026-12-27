// Lays out the whole report: the waybill-like first page, then every vehicle with its
// drawings, axle loads, findings and loading order. Pure calculation: a job goes in, pages
// of drawing commands come out. Runs in the worker and in the tests alike.
import { batch } from '@preact/signals'
import { NAME } from '../brand'
import { cubic, kg, metres, num, pct, size as sizeText } from '../format'
import { lang, type Lang } from '../i18n'
import type { AxleLoad, Issue, Leftover, Plan, Stats, Vec3, Vehicle, VehiclePlan } from '../model'
import { count } from '../model'
import type { GoodsLoad, Legal, Papers } from '../state/doc'
import { AS_OF, asBuilt, legalLimits } from '../data/legal'
import { askedShare, bare, findings as broken, groupOf, lean, legsOf, rowsOf, SPARE, unweighed, type By, type Line } from '../ui/balance/statics'
import { called, words as balanceWords, type Name } from '../ui/balance/words'
import { issueWords, say } from '../ui/issues'
import { shutOut } from '../ui/leftout'
import { aboard, FILL, type Securing } from '../ui/lashing/answer'
import { words as lashingWords } from '../ui/lashing/words'
import { along, centre, lookOf, rule, strap, swatch, tidy, truck, view, type Outline, type Scene } from './drawing'
import type { Fonts } from './font'
import { lever } from './lever'
import { BODY, GREY, INK, LABEL, Press, RULE, STRONG, TINT, TONES, WHITE, type Column, type Foreign, type FormCell, type FormRow, type Type } from './press'
import { palletPlans } from './pallets'
import { conditions, frontWall, holds, instead, lashable, noRoom, remarks, securingWords, wallName, wallProof, type Lashing, type Secured, type State } from './securing'
import { blocksOf, proof, proofWords } from './proof'
import { MM, polygon, type Mark, type Page, type Picture, type Pictures } from './sheet'
import { words, type Words } from './words'

export const PARTS = ['picture', 'goods', 'pallets', 'drawings', 'axles', 'checks', 'order', 'lashing', 'proof', 'list', 'signatures'] as const
export type Part = (typeof PARTS)[number]

export interface Job {
  load: GoodsLoad
  plan: Plan
  papers: Papers
  name: string
  legal: Legal
  lang: Lang
  parts: Record<Part, boolean>
  /** Drawings on a page of their own, lying. */
  landscape: boolean
  company: string
  logo: Picture | null
  /** The loaded vehicle from the 3D view and which vehicle it shows. */
  shot: { picture: Picture; vehicle: number } | null
  /** Shape of every vehicle type of the fleet, for the drawings. */
  outlines: Outline[]
  /** The securing calculation, when the shipment has one. */
  securing: Lashing | null
  /** For every vehicle, what the engine says of its trip. */
  trip?: (Trip | null)[]
  /** Version of the program and of its engine. */
  version: string
  engine: string
  /** Milliseconds, as from Date.now(). */
  at: number
}

/** The engine's figures of what is left after each stop (`legsOf`), and the limits of the
 *  vehicle as lines, as the Balance tab judges them. */
export interface Trip { stats: Stats[]; lines: Line[] }

export interface Report { pages: Page[]; marks: Mark[]; pictures: Pictures; title: string }

/** Size of the picture on the first page in points; the 3D view is asked for this shape. */
export const SHOT = { w: 372, h: 186 }

export const LOCALE: Record<Lang, string> = { tr: 'tr-TR', en: 'en-GB', de: 'de-DE' }

/** What the numbers in front of the boxes stand for; they never change with the language. */
export const NO = {
  sender: 1, receiver: 2, deliveryPlace: 3, loadingPlace: 4, carrier: 5, driver: 6, plate: 7, trailerPlate: 8, seal: 9, order: 10, date: 11, preparedBy: 12,
  picture: 13, vehicles: 14, fill: 15, weight: 16, pieces: 17, note: 18, fleet: 19, left: 20, goods: 21,
  length: 22, cog: 23, drawings: 24, axles: 25, checks: 26, orderTitle: 27, lashing: 28, list: 29, loadedBy: 30, checkedBy: 31, driverSign: 32, basis: 33, pallets: 34, proof: 35,
} as const

/** Where the content of a page begins, below its running head. */
const TOP = 50
/** Kilograms added up from the goods. Without a single weight there is nothing to say. */
const some = (kilos: number) => (kilos ? num(kilos) : '–')

interface Found { tone: keyof typeof TONES; text: string }

/** Type of the findings. */
const FOUND: Type = { face: 'sans', size: 8.6 }

export function compose(job: Job, fonts: Fonts, foreign: Foreign | null = null): Report {
  // In one batch: a page that listens to the language never sees the one of the paper.
  return batch(() => {
    const before = lang.peek()
    lang.value = job.lang
    try { return new Composer(job, fonts, foreign).run() } finally { lang.value = before }
  })
}

class Composer {
  private p: Press
  private w: Words
  private marks: Mark[] = []
  private pictures: Pictures = new Map()
  private title: string
  /** Pieces of every item that found a place. */
  private loaded: number[]
  /** Things that need the number of a later page. */
  private later: (() => void)[] = []
  private starts: number[] = []
  /** Pages on which the findings and the securing of every vehicle begin. */
  private where = { checks: [] as number[], lashing: [] as number[] }
  /** Space between the parts of a page. */
  private gap = 10
  /** Where the first part of the report, before the vehicles, ended. */
  private coverEnd: { page: Page; y: number } | null = null
  /** For every vehicle the goods aboard without a weight, and what the checks say. */
  private unknown: string[][]
  private checked: Found[][]

  constructor(private j: Job, fonts: Fonts, foreign: Foreign | null) {
    this.w = words()
    this.p = new Press(fonts, foreign)
    this.title = j.name.trim() || this.w.unnamed
    this.loaded = j.load.items.map(() => 0)
    for (const v of j.plan.vehicles) for (const g of v.groups) this.loaded[g.item] += count(g)
    if (j.logo) this.pictures.set('logo', j.logo)
    if (j.shot) this.pictures.set('shot', j.shot.picture)
    this.unknown = j.plan.vehicles.map(v => unweighed(j.load.items, v.groups).map(n => n.trim() || this.w.nameless))
    this.checked = j.plan.vehicles.map((_, i) => this.check(i))
  }

  /** A limit that is missed, in the words of the Balance tab. */
  private over(type: Vehicle, s: Stats, by: By, over: number) {
    const b = balanceWords()
    if (by === 'forward' || by === 'back') return b.off
    if (by === 'payload') return b.overLoad(kg(over))
    const g = groupOf(by, s.axles), name = called(g?.group as Name, g?.axles, type.kind === 'container')
    return by.startsWith('lift-') ? `${b.lifted(name)}. ${b.liftedMore}` : by === 'leastDrive' || by === 'leastSteer' ? b.light(name) : b.over(name, kg(over))
  }

  /** A few names of goods; a long list says how many more there are. */
  private names(list: string[]) { return list.slice(0, 3).join(', ') + (list.length > 3 ? ` +${num(list.length - 3)}` : '') }

  /** Every finding of a vehicle: at departure, after each stop, and what nobody could check.
   *  Paper says no less than the screen. */
  private check(i: number) {
    const { j, w } = this, v = j.plan.vehicles[i], type = j.load.fleet[v.fleet].vehicle, b = balanceWords()
    const blocks = (x: Issue) => {
      if (!x.groups.length) return ''
      const list = x.groups.slice(0, 8).map(g => g + 1).join(', ')
      return w.at(x.groups.length > 8 ? `${list} …` : list)
    }
    const out: Found[] = v.stats.issues.map(x => ({ tone: x.severity, text: `${say(x, type, v.stats)}${blocks(x)}` }))
    const after = (stop: number) => securingWords().after(stop + 1, j.load.stops[stop]?.name.trim() ?? '')
    const law = legalLimits(asBuilt(type), j.legal), later = legsOf(j.load, v.groups).slice(1), trip = j.trip?.[i]
    const known = !!trip && trip.stats.length === later.length
    if (later.length && !known) out.push({ tone: 'warning', text: w.legUnknown })
    const states = [v.stats, ...(known ? trip.stats : [])]
    states.forEach((s, leg) => {
      const at = leg ? `${after(later[leg - 1].stop!)}: ` : '', add = (tone: Found['tone'], text: string) => out.push({ tone, text: at + text })
      for (const f of trip ? broken({ lines: trip.lines, strict: !!law.drive?.firm }, s) : []) {
        // As loaded, the engine's own findings already tell what is too much or too light.
        if (!leg && !(f.by.startsWith('lift-') || f.by === 'leastSteer')) continue
        add(f.firm ? 'error' : 'warning', this.over(type, s, f.by, f.over))
      }
      const { aside, lopsided, high } = lean(type, s)
      if (leg && lopsided) add('warning', `${say({ code: 'sideBalance', severity: 'warning', groups: [], value: Math.abs(aside), limit: 0 }, type, s)}. ${w.recentre}`)
      if (high) add('warning', b.topHeavy(metres(s.cog[2]), metres(type.inner[2] / 2)))
    })
    if (this.unknown[i].length) return out
    if (bare(v.stats)) out.push({ tone: 'warning', text: b.bare })
    const asked = law.drive && askedShare(v.stats, law.drive.share)
    if (asked?.short) out.push({ tone: 'note', text: b.emptyShort(pct(asked.empty, 1), pct(law.drive!.share)) })
    // The weight to spare, on the leg where there is least of it.
    const free = states.flatMap((s, leg) => !s.axles.length ? [] :
      [...rowsOf(type, s, law), { by: 'payload' as const, axles: 1, load: s.weight, max: type.payload }].filter(r => r.max > 0).map(r => ({ ...r, leg, left: r.max - r.load })))
    const least = free.sort((x, y) => x.left / x.max - y.left / y.max)[0]
    if (least && least.left >= 0 && least.left / least.max < SPARE - 1e-6) {
      const name = called(least.by, least.axles, type.kind === 'container')
      out.push({ tone: 'warning', text: `${least.leg ? `${after(later[least.leg - 1].stop!)}: ` : ''}${least.left < 0.5 ? b.none(name) : b.thin(name, kg(least.left))} ${b.weigh}` })
    }
    return out
  }

  run(): Report {
    const { p, j } = this
    p.runningHead = first => (first ? 28 : this.head())
    p.open(false, true)
    this.marks.push({ title: this.w.title, page: 0 })
    this.cover()
    this.coverEnd = { page: p.page, y: p.y }
    j.plan.vehicles.forEach((v, i) => {
      const from = p.pages.length, marks = this.marks.length, later = this.later.length
      const set = (tall: number, gap: number) => {
        p.pages.length = from
        this.marks.length = marks
        this.later.length = later
        this.gap = gap
        this.vehicle(v, i, tall)
        this.gap = 10
      }
      const pages = () => p.pages.length - from
      // Tighter setting where that saves a sheet; otherwise it stays as it was.
      let best = [330, 10]
      const tighten = (ok: () => boolean) => {
        const t = [[270, 8], [245, 7], [225, 6], [205, 5]].find(([tall, gap]) => { set(tall, gap); return ok() })
        if (t) best = t
        else set(best[0], best[1])
      }
      set(best[0], best[1])
      if (pages() === 2 && !j.landscape && p.y < 260) tighten(() => pages() === 1)
      const n = pages()
      if (i === j.plan.vehicles.length - 1 && !this.noteFits()) tighten(() => pages() <= n && this.noteFits())
    })
    this.basis()
    if (j.parts.proof) this.proofs()
    this.later.forEach(f => f())
    this.foot()
    p.foreign?.pictures.forEach((picture, id) => this.pictures.set(id, picture))
    return { pages: p.pages, marks: this.marks, pictures: this.pictures, title: `${this.w.title}${j.papers.no.trim() ? ` ${j.papers.no.trim()}` : ''}: ${this.title}` }
  }

  // ------------------------------------------------------------------ every page

  private head() {
    const { p, w, j } = this
    const y = 28 + 8.6
    const no = j.papers.no.trim()
    const right = no ? p.text(p.right, y, `${w.no} ${no}`, STRONG, { align: 'right', max: p.width * 0.35 }) + 12 : 0
    const a = p.text(p.left, y, w.title, { face: 'sans-bold', size: 9, color: INK }) + 7
    p.text(p.left + a, y, [this.title, j.company.trim()].filter(Boolean).join(', '), BODY, { max: p.width - a - right })
    p.line(p.left, 28 + 13, p.right, 28 + 13, RULE, 1.1)
    return TOP
  }

  private foot() {
    const { p, w, j } = this
    const small: Type = { face: 'narrow', size: 7.6, color: GREY }
    p.pages.forEach((page, i) => {
      p.page = page
      const left = p.left, right = page.w - 28.35, y = page.h - 40
      p.line(left, y, right, y, RULE, 0.5)
      const n = p.text(right, y + 10, w.page(i + 1, p.pages.length), { face: 'narrow-bold', size: 8.4, color: INK }, { align: 'right' })
      p.text(left, y + 10, w.aid, { ...small, size: 8, color: INK }, { max: right - left - n - 12 })
      const d = p.text(right, y + 19, this.date(), small, { align: 'right' })
      p.text(left, y + 19, w.made(`${NAME} ${j.version}`), small, { max: right - left - d - 12 })
    })
  }

  private date() { return new Intl.DateTimeFormat(LOCALE[this.j.lang], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(this.j.at)) }

  /** The same heading on the pages a table continues on. */
  private again(no: number, title: string, aside = '') { this.part(no, `${title} ${this.w.again}`, aside, 0) }

  /** Heading of a numbered part. */
  private part(no: number, title: string, aside = '', need = 60) {
    const { p } = this
    p.room(need)
    const x = p.left + p.text(p.left, p.y + 11, String(no), { face: 'narrow-bold', size: 11.5, color: RULE }) + 5
    const a = aside ? p.measure(aside, BODY) + 10 : 0
    p.text(x, p.y + 11, title, { face: 'sans-bold', size: 11, color: INK }, { max: p.right - x - Math.min(a, p.width * 0.6) })
    if (aside) p.text(p.right, p.y + 11, aside, { ...BODY, color: GREY }, { align: 'right', max: p.width * 0.6 })
    p.y += 16.5
  }

  /** Keeps a part in one piece: when it runs over the end of the page although it would fit
   *  on one, all of it goes to the next. */
  private whole(draw: () => void) {
    const { p } = this, { page, y } = p, ops = page.ops.length, from = p.pages.length
    draw()
    if (p.pages.length !== from + 1 || p.bottom - y + p.y - TOP > 0.7 * (p.bottom - TOP)) return
    p.pages.length = from
    page.ops.length = ops
    p.open()
    draw()
  }

  /** A cell with one large number. */
  private figure(no: number | undefined, label: string, value: string, more: string, share: number, unit = '', bad = false): FormCell {
    const { p } = this
    return {
      w: share, no, label,
      draw: (x, y, w, h) => {
        const type: Type = { face: 'narrow-bold', size: Math.min(24, h * 0.5), color: bad ? TONES.error : INK }
        const base = y + 10 + type.size * 0.84
        const u = unit ? p.measure(unit, { ...type, size: type.size * 0.52 }) + 3 : 0
        const n = p.text(x + 3.2, base, value, type, { max: w - 6.4 - u })
        if (unit) p.text(x + 3.2 + n + 3, base, unit, { ...type, size: type.size * 0.52 })
        p.text(x + 3.2, base + 9.6, more, { face: 'narrow', size: 7.8, color: INK }, { max: w - 6.4 })
      },
    }
  }

  /** The weight of the cargo; with weights missing it is only the least it can be, and without a
   *  single one there is nothing to say. */
  private weighed(weight: number, payload: number, short: boolean) {
    const { w } = this
    if (short && !weight) return this.figure(NO.weight, w.weight, '–', w.unknown, 1, '', true)
    return this.figure(NO.weight, w.weight, num(weight), short ? w.atLeast : w.limit(kg(payload)), 1, 'kg', short || weight > payload)
  }

  // ------------------------------------------------------------------ first page

  private cover() {
    const { p, w, j } = this
    const q = j.papers
    const strong: Type = { face: 'sans-bold', size: 9.4 }
    p.form([{
      h: 46, cells: [
        { w: 40, draw: (x, y, cw, ch) => this.company(x, y, cw, ch) },
        { w: 34, draw: (x, y, cw) => {
          p.text(x + 6, y + 22, w.title, { face: 'sans-bold', size: 19, color: INK }, { max: cw - 12 })
          p.para(x + 6, y + 27, cw - 12, this.title, { face: 'sans', size: 8.4, color: INK }, { lines: 1 })
        } },
        { w: 26, label: w.no, value: q.no, type: { face: 'narrow-bold', size: 16 }, blanks: 1 },
      ],
    }])
    const top = p.y, half = p.width / 2
    const cell = (k: keyof Papers & keyof typeof NO, more: Partial<FormCell> = {}): FormCell => ({ w: 1, no: NO[k], label: w[k as 'sender'], value: q[k], type: strong, blanks: 1, ...more })
    p.form([
      { h: 56, cells: [cell('sender', { lines: 4, blanks: 3 })] }, { h: 56, cells: [cell('receiver', { lines: 4, blanks: 3 })] },
      { h: 29, cells: [cell('deliveryPlace', { lines: 2 })] }, { h: 29, cells: [cell('loadingPlace', { lines: 2 })] },
    ], { w: half })
    p.y = top
    p.form([
      { h: 56, cells: [cell('carrier', { lines: 4, blanks: 3 })] }, { h: 28, cells: [cell('driver'), cell('plate')] }, { h: 28, cells: [cell('trailerPlate'), cell('seal')] },
      { h: 29, cells: [cell('order'), cell('date')] }, { h: 29, cells: [cell('preparedBy')] },
    ], { x: p.left + half, w: half })
    if (j.plan.vehicles.length) this.result()
    const note = q.note.trim(), type: Type = { face: 'sans', size: 8.8 }
    const checked = j.plan.vehicles.length > 0, room = (checked ? SHOT.w : p.width) - 6.4
    const lines = note ? p.wrap(note, type, room, 14).length : 0
    p.form([{ h: Math.max(38, 16 + lines * 10.8), cells: [
      { w: room + 6.4, no: NO.note, label: w.note, blanks: note ? 0 : 2, draw: (x, y) => { p.para(x + 3.2, y + 12, room, note, type, { lines: 14, leading: 1.22 }) } },
      ...(checked ? [this.verdict()] : []),
    ] }])
    p.y += 10
    if (j.plan.vehicles.length > 1) { this.fleet(); p.y += 10 }
    this.left()
    if (j.parts.goods) { this.goods(); p.y += 10 }
    if (j.parts.pallets) palletPlans(p, j.load, (title, aside, need) => this.part(NO.pallets, title, aside, need), title => this.again(NO.pallets, title), w.nameless)
  }

  /** What the checks say about the whole shipment, on the first page and always. */
  private verdict(): FormCell {
    const { p, w, j } = this
    const found = this.checked.flat(), n = found.length
    const stay = j.plan.left.reduce((s, l) => s + l.qty, 0), weak = j.plan.vehicles.some((_, i) => this.loose(i))
    const unknown = [...new Set(this.unknown.flat())]
    return {
      w: p.width - SHOT.w, no: NO.checks, label: w.checks,
      draw: (x, y, cw) => {
        const small: Type = { face: 'narrow', size: 7.8 }
        const more = (s: string) => p.text(x + 18, y + 32.4, s, small, { max: cw - 22 })
        // Nobody may read "nothing found" on a sheet whose goods did not all find a place,
        // would not be held or have weights nobody knows.
        // The red sign must not seem to speak of the straps: a real error comes before them.
        const worst = this.worst(found), count = n && w.found(num(n)), alone = weak && securingWords().alone
        const said = [unknown.length && w.noWeight(this.names(unknown)), stay && w.stay(num(stay)), ...(worst === 'error' ? [count, alone] : [alone, count])].filter(v => typeof v === 'string')
        p.sign(stay || unknown.length ? 'error' : weak && worst !== 'error' ? 'warning' : worst, x + 3.2, y + 13.5, 11)
        p.text(x + 18, y + 22.6, said[0] ?? w.nothing, { face: 'narrow-bold', size: 11 }, { max: cw - 22 })
        if (stay && !n && !weak && !unknown.length) more(w.restFine)
        const page = p.page
        if (n || weak || unknown.length) this.later.push(() => {
          const pages = [...new Set(j.plan.vehicles.flatMap((_, i) => [this.checked[i].length || this.unknown[i].length ? this.where.checks[i] ?? this.starts[i] : -1, this.loose(i) ? this.where.lashing[i] ?? -1 : -1]))].filter(q => q >= 0).sort((a, b) => a - b).map(q => q + 1)
          const rest = [...said.slice(1), ...(pages.length ? [w.details(pages.slice(0, 6).join(', ') + (pages.length > 6 ? ' …' : ''))] : [])]
          while (rest.length > 1 && p.measure(rest.join(', '), small) * 0.86 > cw - 22) rest.pop()
          p.page = page
          more(rest.join(', '))
        })
      },
    }
  }

  private company(x: number, y: number, w: number, h: number) {
    const { p, j } = this
    const name = j.company.trim()
    let at = x + 5
    if (j.logo) {
      const most = name ? w * 0.42 : w - 10, tall = h - 10
      const k = Math.min(most / j.logo.w, tall / j.logo.h)
      p.op({ k: 'picture', x: at, y: y + (h - j.logo.h * k) / 2, w: j.logo.w * k, h: j.logo.h * k, id: 'logo', text: name || undefined })
      at += j.logo.w * k + 7
    }
    if (!name) return
    let type: Type = { face: 'sans-bold', size: 12 }
    const room = x + w - 5 - at
    while (type.size > 8 && p.wrap(name, type, room).length > 2) type = { ...type, size: type.size - 0.5 }
    const lines = p.wrap(name, type, room, 3)
    lines.forEach((l, i) => p.text(at, y + h / 2 + type.size * 0.34 + (i - (lines.length - 1) / 2) * type.size * 1.18, l, type))
  }

  /** Picture on the left, the four numbers everybody asks for on the right. */
  private result() {
    const { p, w, j } = this
    const all = j.plan.vehicles
    const sum = (f: (v: VehiclePlan) => number) => all.reduce((s, v) => s + f(v), 0)
    const type = (v: VehiclePlan) => j.load.fleet[v.fleet].vehicle
    const room = sum(v => type(v).inner.reduce((a, b) => a * b, 1e-9)), volume = sum(v => v.stats.volume), weight = sum(v => v.stats.weight), payload = sum(v => type(v).payload)
    const single = all.length === 1
    const names = [...new Set(all.map(v => type(v).name))].join(', ')
    const cells = [
      this.figure(NO.vehicles, w.vehicles, single ? '1' : num(all.length), names, 1),
      this.figure(NO.fill, single ? w.fill : w.average, pct(room ? volume / room : 0, 1), w.volume(cubic(volume), cubic(room)), 1),
      this.weighed(weight, payload, this.unknown.some(u => u.length > 0)),
      this.figure(NO.pieces, w.pieces, num(sum(v => v.stats.pieces)), `${w.kinds(num(this.loaded.filter(n => n > 0).length))}, ${w.blocks(num(sum(v => v.groups.length)))}`, 1),
    ]
    if (!j.parts.picture) { p.form([{ h: 46, cells }]); return }
    const top = p.y, side = p.width - SHOT.w
    const shown = Math.min(j.shot?.vehicle ?? 0, all.length - 1)
    const draw = (x: number, y: number, cw: number, h: number) => {
      if (j.shot) p.op({ k: 'picture', x: x + 0.5, y: y + 0.5, w: cw - 1, h: h - 1, id: 'shot' })
      else this.elevation(all[shown], x + 8, y + 16, cw - 16, h - 24)
      p.label(x, y, cw, single ? w.picture : w.pictureOf(w.vehicle(shown + 1)), NO.picture)
    }
    p.form([{ h: SHOT.h, cells: [{ w: 1, draw }] }], { w: SHOT.w })
    p.y = top
    p.form(cells.map(c => ({ h: SHOT.h / 4, cells: [c] })), { x: p.left + SHOT.w, w: side })
  }

  /** Side view fitted into a box: stands in where there is no 3D view. */
  private elevation(v: VehiclePlan, x: number, y: number, w: number, h: number) {
    const s = this.scene(v), o = this.j.outlines[v.fleet], [L, , H] = s.vehicle.inner
    const nose = o ? -o.nose * 1000 : 0, bed = o ? o.bed * 1000 : 0, long = nose + (o ? o.tail * 1000 : L)
    const k = Math.min(w / long, (h - 16) / (H + bed))
    const x0 = x + (w - long * k) / 2 + nose * k, y0 = y + (h - (H + bed) * k) / 2 + 6
    if (o) truck(this.p, s.vehicle, o, x0, y0 + H * k, k)
    view(this.p, 'side', s, x0, y0, k)
    rule(this.p, x0, y0 - 2, L, k)
  }

  private scene(v: VehiclePlan, secured: Secured | null = null): Scene {
    const { j, w } = this, full = secured?.states.find(t => t.after === 0 && lashable(t, secured.pairs))
    const sure = v.stats.weight > 0 && !unweighed(j.load.items, v.groups).length
    return {
      vehicle: j.load.fleet[v.fleet].vehicle, groups: v.groups, cog: sure ? v.stats.cog : null,
      look: i => lookOf(i, j.load.items[i].color), name: i => j.load.items[i].name.trim() || w.nameless,
      discs: g => along(j.load.items[g.item], g, j.load.rules.gap),
      straps: full?.straps.map(t => ({ x: t.x, top: Math.max(...t.path.map(q => q[1])) })),
    }
  }

  private fleet() {
    const { p, w, j } = this
    interface Row { v: VehiclePlan; i: number }
    const type = (r: Row) => j.load.fleet[r.v.fleet].vehicle
    const h = w.fleetHead
    this.part(NO.fleet, w.fleet, w.vehicleCount(num(j.plan.vehicles.length)), 80)
    p.table<Row>([
      { head: h.no, w: 20, align: 'center', type: STRONG, text: r => String(r.i + 1) },
      { head: h.name, w: 138, lines: 2, text: r => type(r).name },
      { head: h.fill, w: 40, align: 'right', type: STRONG, text: r => pct(r.v.stats.fill, 1) },
      { head: h.weight, w: 44, align: 'right', type: r => ({ ...STRONG, color: this.unknown[r.i].length || r.v.stats.weight > type(r).payload ? TONES.error : INK }), text: r => some(r.v.stats.weight) },
      { head: h.limit, w: 44, align: 'right', text: r => num(type(r).payload) },
      { head: h.pieces, w: 38, align: 'right', text: r => num(r.v.stats.pieces) },
      { head: h.length, w: 48, align: 'right', text: r => num(r.v.stats.length / 1000, 2, true) },
      { head: h.axle, w: 104, text: r => (this.unknown[r.i].length ? '–' : this.fullest(r.v.stats.axles)) },
      { head: h.checks, w: 76, indent: 11, lines: 2, draw: (r, x, y, _, rh) => { const worst = this.worst(this.checked[r.i]); p.sign(this.unknown[r.i].length ? 'error' : this.loose(r.i) && worst !== 'error' ? 'warning' : worst, x + 3.2, y + rh / 2 - 4, 8) }, text: r => (this.unknown[r.i].length ? w.unknown : this.loose(r.i) && this.worst(this.checked[r.i]) !== 'error' ? securingWords().alone : this.checked[r.i].length ? w.found(num(this.checked[r.i].length)) : w.clean) },
      { head: h.page, w: 30, align: 'right', draw: (r, x, y, cw, rh) => { const page = p.page; this.later.push(() => { p.page = page; p.text(x + cw - 3.2, y + rh / 2 + 2.9, String(this.starts[r.i] + 1), BODY, { align: 'right' }) }) } },
    ], j.plan.vehicles.map((v, i) => ({ v, i })), { row: 14.5, again: () => this.again(NO.fleet, w.fleet) })
  }

  /** The axle closest to its limit. */
  private fullest(axles: AxleLoad[]) {
    const a = axles.filter(l => l.group !== 'gross' && l.max > 0).sort((x, y) => y.load / y.max - x.load / x.max)[0]
    return a ? `${issueWords().axles[a.group]}, ${pct(a.load / a.max)}` : '–'
  }

  private worst(found: Found[]) { return found.some(f => f.tone === 'error') ? 'error' : found.some(f => f.tone === 'warning') ? 'warning' : found.length ? 'note' : 'ok' }

  private goods() {
    const { p, w, j } = this
    const items = j.load.items, h = w.goodsHead
    interface Row { i: number; stop?: number; sum?: { kinds: number; qty: number; loaded: number; kg: number; m3: number } }
    const volume = (i: number) => (items[i].qty * items[i].size[0] * items[i].size[1] * items[i].size[2]) / 1e9
    const add = (list: number[]) => list.reduce((s, i) => ({ kinds: s.kinds + 1, qty: s.qty + items[i].qty, loaded: s.loaded + this.loaded[i], kg: s.kg + items[i].qty * items[i].weight, m3: s.m3 + volume(i) }), { kinds: 0, qty: 0, loaded: 0, kg: 0, m3: 0 })
    const every = items.map((_, i) => i)
    const rows: Row[] = []
    const several = j.load.stops.length > 1, stop = (s: number) => w.stop(s + 1, j.load.stops[s].name.trim())
    if (several) j.load.stops.forEach((_, s) => {
      const mine = every.filter(i => items[i].stop === s)
      if (mine.length) rows.push({ i: -1, stop: s, sum: add(mine) }, ...mine.map(i => ({ i })))
    })
    else rows.push(...every.map(i => ({ i })))
    const all = add(every)
    rows.push({ i: -1, sum: all })
    const bold = (r: Row): Type => (r.sum ? STRONG : BODY)
    const digits = Math.max(9, p.measure('0'.repeat(String(items.length).length), BODY))
    const columns: Column<Row>[] = [
      { head: h.no, w: digits + 23, type: bold, draw: (r, x, y, _, rh) => { if (!r.sum) swatch(p, x + digits + 7, y + rh / 2 - 4, 13, 8, lookOf(r.i, items[r.i].color), 0.4) }, text: r => (r.sum ? (r.stop === undefined ? w.total : stop(r.stop)) : String(r.i + 1)) },
      { head: h.name, w: 0, lines: 2, type: { ...STRONG, size: 8.8 }, text: r => (r.sum ? '' : items[r.i].name.trim() || w.nameless) },
      { head: h.kind, w: 30, text: r => (r.sum ? '' : w.kind[items[r.i].kind]) },
      { head: h.size, w: 72, text: r => (r.sum ? '' : sizeText(items[r.i].size).replace(/ cm$/, '')) },
      { head: h.weight, w: 36, align: 'right', type: r => (!r.sum && !items[r.i].weight ? { ...STRONG, color: TONES.error } : BODY), text: r => (r.sum ? '' : items[r.i].weight ? num(items[r.i].weight, 2) : w.missing) },
      { head: h.qty, w: 34, align: 'right', type: STRONG, text: r => num(r.sum ? r.sum.qty : items[r.i].qty) },
      { head: h.loaded, w: 38, align: 'right', type: r => { const [a, b] = r.sum ? [r.sum.loaded, r.sum.qty] : [this.loaded[r.i], items[r.i].qty]; return a < b ? { ...STRONG, color: TONES.error } : bold(r) }, text: r => num(r.sum ? r.sum.loaded : this.loaded[r.i]) },
      { head: h.sum, w: 46, align: 'right', type: bold, text: r => some(r.sum ? r.sum.kg : items[r.i].qty * items[r.i].weight) },
      { head: h.volume, w: 40, align: 'right', type: bold, text: r => num(r.sum ? r.sum.m3 : volume(r.i), 2, true) },
      { head: h.rules, w: 86, lines: 2, type: { ...BODY, size: 7.8 }, text: r => (r.sum ? '' : this.stowing(r.i)) },
    ]
    // A column without a single rule would only take room from the names.
    if (!every.some(i => this.stowing(i))) columns.pop()
    this.stretch(columns, 1)
    this.part(NO.goods, w.goods, w.totals(num(all.kinds), num(all.qty), cubic(all.m3), all.kg ? kg(all.kg) : w.unknown), 96)
    p.table(columns, rows, { row: 13.5, band: r => !!r.sum, tint: r => (r.sum ? TINT : undefined), keep: r => r.stop !== undefined, again: next => this.again(NO.goods, w.goods, several && !next.sum ? stop(items[next.i].stop) : '') })
  }

  /** Gives a column what the others leave of the page. */
  private stretch<R>(columns: Column<R>[], at: number) { columns[at].w = this.p.width - columns.reduce((s, c, i) => s + (i === at ? 0 : c.w), 0) }

  private stowing(i: number) {
    const it = this.j.load.items[i], w = this.w
    return [it.turn === 'upright' && w.upright, it.turn === 'fixed' && w.fixed, it.floorOnly && w.floorOnly, it.topLoad !== null && (it.topLoad ? w.topLoad(kg(it.topLoad, 1)) : w.nothingOn)].filter(Boolean).join(', ')
  }

  /** What stays behind is said plainly and early. */
  private left() {
    const { p, w, j } = this
    if (!j.plan.left.length) return
    this.part(NO.left, w.left, '', 40)
    const why = (l: Leftover) => {
      const door = l.reason === 'tooBig' ? shutOut(j.load, l.item) : null
      return door ? w.shut(`${metres(door[0])} × ${metres(door[1])}`) : w.leftWhy[l.reason]
    }
    this.findings(j.plan.left.map(l => ({ tone: 'error' as const, text: w.leftLine(num(l.qty), j.load.items[l.item]?.name.trim() || w.nameless, why(l)) })))
    p.y += 10
  }

  /** Height of a list of findings. */
  private tall(list: { text: string }[]) { return list.reduce((h, f) => h + Math.max(13, this.p.wrap(f.text, FOUND, this.p.width - 17).length * 10.8 + 2), 0) }

  /** `again` sets the head of the part anew where the list runs on to another page. */
  private findings(list: { tone: keyof typeof TONES; text: string }[], again?: () => void) {
    const { p } = this, type = FOUND
    for (const f of list) {
      const lines = p.wrap(f.text, type, p.width - 17), h = this.tall([f])
      if (p.room(h)) again?.()
      p.sign(f.tone, p.left + 1, p.y + 1.5, 9)
      lines.forEach((l, i) => p.text(p.left + 15, p.y + 9 + i * 10.8, l, type))
      p.y += h
    }
  }

  // ------------------------------------------------------------------ one vehicle

  /** `tall`: most height for the drawings, in points. */
  private vehicle(v: VehiclePlan, i: number, tall: number) {
    const { p, w, j } = this
    const type = j.load.fleet[v.fleet].vehicle, s = v.stats, n = j.plan.vehicles.length
    p.open(j.landscape && j.parts.drawings)
    this.starts[i] = p.pages.length - 1
    this.marks.push({ title: `${w.vehicle(i + 1)}: ${type.name}`, page: this.starts[i] })
    // Papers name one vehicle. With several, each sheet has room to write its own.
    const own = (k: 'plate' | 'trailerPlate' | 'driver' | 'seal'): FormCell => ({ w: 1, no: NO[k], label: w[k], value: n === 1 ? j.papers[k] : '', type: { face: 'sans-bold', size: 9 }, blanks: 1 })
    const [L, W] = type.inner
    const off = s.cog[1] - W / 2
    p.form([
      { h: 31, cells: [
        { w: 1.75, draw: (x, y, cw, h) => { p.text(x + 4, y + 13.4, w.of(i + 1, n), { face: 'sans-bold', size: 11.5 }, { max: cw - 8 }); p.text(x + 4, y + h - 6, type.name, { face: 'narrow', size: 9 }, { max: cw - 8 }) }, fill: TINT },
        own('plate'), own('trailerPlate'), own('driver'), own('seal'),
      ] },
      { h: 42, cells: [
        this.figure(NO.fill, w.fill, pct(s.fill, 1), w.volume(cubic(s.volume), cubic(type.inner.reduce((a, b) => a * b, 1e-9))), 1),
        this.weighed(s.weight, type.payload, this.unknown[i].length > 0),
        this.figure(NO.pieces, w.pieces, num(s.pieces), w.blocks(num(v.groups.length)), 0.8),
        this.figure(NO.length, w.length, num((L - s.length) / 1000, 2, true), w.used(metres(s.length)), 0.9, 'm'),
        this.unknown[i].length ? this.figure(NO.cog, w.cog, '–', w.unknown, 1.55, '', true)
          : this.figure(NO.cog, w.cog, num(s.cog[0] / 1000, 2, true), `${w.fromFront}, ${w.cogMore(`${num(Math.abs(off) / 10, 1)} cm`, Math.abs(off) < 5 ? 'm' : off < 0 ? 'l' : 'r', metres(s.cog[2]))}`, 1.55, 'm'),
      ] },
    ])
    p.y += this.gap - 1
    const legend = j.parts.drawings && this.drawings(v, i, tall)
    if (j.landscape && j.parts.drawings) p.open(false)
    if (legend) legend()
    if (j.parts.axles) this.axles(v, i)
    if (j.parts.checks) this.checks(i)
    if (j.parts.order && v.groups.length) this.order(v)
    if (this.secured(i)) this.whole(() => this.lashing(this.secured(i)!, i))
    else if (this.unknown[i].length && j.parts.lashing && j.securing?.answers[i]) this.unsecured(i)
    if (j.parts.list) this.checklist(v, i)
    if (j.parts.signatures) this.signatures()
  }

  /** Side, top and rear view to one scale. Gives back the legend when it has to go on the
   *  next page. */
  private drawings(v: VehiclePlan, i: number, tall: number) {
    const { p, w, j } = this
    const s = this.scene(v, this.secured(i)), o: Outline | undefined = j.outlines[v.fleet], [L, W, H] = s.vehicle.inner
    const axles = v.stats.axles.filter(a => a.axles > 0 && a.group !== 'gross')
    const drawn = o && axles.length > 0 ? o : undefined
    const small: Type = { ...BODY, size: 7.8 }
    const nose = drawn ? -drawn.nose * 1000 : 0, end = drawn ? Math.max(L, drawn.tail * 1000) : L, bed = drawn ? drawn.bed * 1000 : 0
    // The rear view stands below the cab, left of the top view.
    const gap = 8 + Math.max(p.measure(w.leftSide, LABEL), p.measure(w.rightSide, LABEL)), road = drawn ? 25 : 8
    const rows = this.legendRows(v), columns = Math.max(2, Math.round(p.width / 176))
    const key = Math.ceil(rows.length / columns) * 11.5 + 38
    const free = p.bottom - p.y - 16.5, wide = Math.min((p.width - 3) / (nose + end), (p.width - 1 - gap) / (W + end))
    const high = (h: number) => (h - 37 - road) / (H + bed + Math.max(W, H))
    // On a page of its own the drawing leaves room for its legend, unless it got tiny.
    let k = Math.min(wide, high(j.landscape ? free - key : tall))
    const after = j.landscape && k < 0.6 * Math.min(wide, high(free))
    if (after) k = Math.min(wide, high(free))
    const scale = tidy(k)
    k = scale.k
    this.part(NO.drawings, w.drawings, w.scale(num(scale.ratio)), j.landscape ? 0 : 53.5 + road + (H + bed + Math.max(W, H)) * k)
    const shown = new Set<number>()
    const draw = (which: 'side' | 'rear' | 'top', x: number, y: number) => view(p, which, s, x, y, k).forEach(g => shown.add(g))
    const x = p.left + Math.max(nose * k + 2, W * k + gap)
    let y = p.y + 15
    p.text(p.left, p.y + 7.5, w.side, small, { max: x - p.left - 12 })
    if (drawn) truck(p, s.vehicle, drawn, x, y + H * k, k)
    draw('side', x, y)
    rule(p, x, y - 1.5, L, k)
    // Where the rule ends with a number, the word stands on the top view only.
    if ((L % 1000) * k > p.measure(w.doors, small) + 5) p.text(x + L * k, y - 7.5, w.doors, small, { align: 'right' })
    y += H * k
    if (drawn && !this.unknown[i].length) for (const a of axles) this.axleMark(a, x + a.x * k, y + bed * k)
    y += bed * k + road + 13
    p.text(p.left, y - 3.5, w.rear, small, { max: W * k })
    p.text(x, y - 3.5, w.top, small, { max: (L * k) / 2 })
    p.text(x + L * k, y - 3.5, w.doors, small, { align: 'right', max: (L * k) / 2 - 4 })
    draw('rear', p.left + 1, y)
    draw('top', x, y)
    p.text(x - 4, y + 7, w.rightSide, { ...LABEL, color: INK }, { align: 'right' })
    p.text(x - 4, y + W * k - 1, w.leftSide, { ...LABEL, color: INK }, { align: 'right' })
    p.y = y + Math.max(W, H) * k + 9
    const legend = () => {
      this.legend(rows, s)
      const hidden = v.groups.map((_, i) => i).filter(i => !shown.has(i))
      if (hidden.length && j.parts.order) {
        const text = w.hidden(hidden.map(i => i + 1).join(', '))
        p.room(p.wrap(text, small, p.width, 3).length * 10)
        p.y += p.para(p.left, p.y + 1, p.width, text, small, { lines: 3 }) + 2
      }
      p.y += this.gap - 1
    }
    if (after) return legend
    legend()
  }

  /** Load of an axle, written below its wheels. */
  private axleMark(a: AxleLoad, x: number, road: number) {
    const { p, w } = this
    const over = a.load > a.max, color = over ? TONES.error : INK
    p.path(polygon(x, road + 1, x + 3, road + 5.5, x - 3, road + 5.5), { fill: color })
    const n = p.text(x, road + 14, kg(a.load), { face: 'narrow-bold', size: 9, color }, { align: 'center' })
    if (over) p.sign('error', x - n / 2 - 10, road + 7, 8)
    p.text(x, road + 21.5, w.limit(kg(a.max)), { face: 'narrow', size: 7.2, color: INK }, { align: 'center' })
  }

  private legendRows(v: VehiclePlan) {
    const sum = new Map<number, number>()
    for (const g of v.groups) sum.set(g.item, (sum.get(g.item) ?? 0) + count(g))
    return [...sum].sort((a, b) => a[0] - b[0])
  }

  private legend(rows: [item: number, pieces: number][], s: Scene) {
    const { p, w, j } = this
    const columns = Math.max(2, Math.round(p.width / 176)), cw = p.width / columns, step = 11.5
    const lines = Math.ceil(rows.length / columns)
    const small: Type = { ...BODY, size: 8.2 }
    for (let l = 0; l < lines; l++) {
      p.room(step)
      for (let c = 0; c < columns; c++) {
        const r = rows[c * lines + l]
        if (!r) continue
        const x = p.left + c * cw, y = p.y
        swatch(p, x, y + 0.6, 15, 8.8, s.look(r[0]), 0.4)
        const no = p.text(x + 19, y + 8, String(r[0] + 1), { ...STRONG, size: 8.2 }) + 4
        const pieces = w.pieceCount(num(r[1])), room = cw - 10 - 19 - no - p.measure(pieces, small) - 5
        const n = p.text(x + 19 + no, y + 8, j.load.items[r[0]].name.trim() || w.nameless, small, { max: room })
        p.text(x + 19 + no + n + 5, y + 8, pieces, { ...small, color: GREY })
      }
      p.y += step
    }
    // Signs used in the drawings.
    p.y += 1.5
    let x = p.left
    const sign = (draw: (x: number, y: number) => void, wide: number, text: string) => {
      const long = wide + 4 + p.measure(text, small)
      if (x + long > p.right) { x = p.left; p.y += step }
      draw(x, p.y + 5)
      p.text(x + wide + 4, p.y + 8, text, small)
      x += long + 16
    }
    sign((a, b) => { p.rect(a, b - 4.4, 13, 8.8, { fill: WHITE, line: INK, width: 0.4 }); p.text(a + 6.5, b + 2.5, '7', { ...STRONG, size: 7.6 }, { align: 'center' }) }, 13, w.blockSign)
    if (s.cog) sign((a, b) => centre(p, a + 4, b, 4), 8, w.cogSign)
    if (s.straps?.length) sign((a, b) => strap(p, a + 3, b - 4.4, 8.8, 0), 6, securingWords().sign)
    if (s.vehicle.door) sign((a, b) => p.path(['M', a, b, 'L', a + 13, b], { line: RULE, width: 0.8, dash: [3, 2] }), 13, w.doorSign)
    if (s.vehicle.blocked.length) sign((a, b) => { p.rect(a, b - 4, 13, 8, { fill: '#d9d9d9', line: GREY, width: 0.5 }); p.strokes([a, b - 4, a + 13, b + 4, a, b + 4, a + 13, b - 4], GREY, 0.4) }, 13, w.blockedSign)
    p.y += step
  }

  private axles(v: VehiclePlan, i: number) {
    const { p, w, j } = this
    const axles = v.stats.axles, type = j.load.fleet[v.fleet].vehicle
    if (!axles.length || this.unknown[i].length) {
      this.part(NO.axles, w.axles, '', 34)
      this.findings([axles.length ? { tone: 'error', text: w.noAxleWeight(this.names(this.unknown[i])) } : { tone: 'note', text: w.noAxles }])
      p.y += this.gap - 1
      return
    }
    // The tractor with its share of the trailer has a limit of its own, as on the screen.
    const tractor = rowsOf(type, v.stats, legalLimits(asBuilt(type), j.legal)).find(r => r.by === 'tractor')
    type Line = Omit<AxleLoad, 'group' | 'x'> & { group: AxleLoad['group'] | 'tractor'; x?: number }
    const lines: Line[] = [...axles]
    if (tractor) lines.splice(lines.findIndex(a => a.group === 'kingpin') + 1, 0, { group: 'tractor', axles: tractor.axles, empty: tractor.empty, load: tractor.load, max: tractor.max })
    const h = w.axleHead, row = 9 + this.gap / 2
    this.part(NO.axles, w.axles, w.axleKey, 16 + lines.length * 22 + 26)
    const tone = (a: Line): Type => (a.max > 0 && a.load > a.max ? { ...STRONG, color: TONES.error } : STRONG)
    p.table<Line>([
      { head: h.group, w: 238, type: a => (a.group === 'gross' ? STRONG : BODY), text: a => (a.group === 'tractor' ? balanceWords().names.tractor : issueWords().axles[a.group]) + (a.group === 'gross' ? '' : w.axleCount(a.axles)), under: a => (a.group === 'tractor' ? '' : lever(type, a as AxleLoad, v.stats.weight, v.stats.cog[0]) ?? ''), draw: (a, x, y, cw, rh) => { if (a.max > 0 && a.load > a.max) p.sign('error', x + cw - 14, y + rh / 2 - 5, 10) } },
      { head: h.empty, w: 54, align: 'right', text: a => num(a.empty) },
      { head: h.load, w: 54, align: 'right', type: tone, text: a => num(a.load) },
      { head: h.limit, w: 54, align: 'right', text: a => num(a.max) },
      { head: h.share, w: 127, text: a => (a.max > 0 ? pct(a.load / a.max) : ''), type: tone, draw: (a, x, y, cw, rh) => {
        if (a.max <= 0) return
        const part = (n: number) => Math.min(1, Math.max(0, n / a.max))
        const from = x + 32, long = cw - 37, top = y + rh / 2 - 2.6
        p.rect(from, top, long, 5.2, { fill: WHITE, line: INK, width: 0.5 })
        p.rect(from, top, long * part(a.load), 5.2, { fill: a.load > a.max ? TONES.error : INK })
        p.rect(from, top, long * part(a.empty), 5.2, { fill: '#a9a9a9', line: INK, width: 0.5 })
      } },
    ], lines, { row, tint: a => (a.group === 'gross' ? TINT : undefined) })
    p.y += p.para(p.left, p.y + 3, p.width, w.axleHint, { face: 'narrow', size: 7.4, color: GREY }, { lines: 2 }) + 3
    p.y += this.gap - 1
  }

  private checks(i: number) {
    const { p, w, j } = this, { stats } = j.plan.vehicles[i]
    this.part(NO.checks, w.checks, '', 34)
    this.where.checks[i] = p.pages.length - 1
    const list: Found[] = [...(this.unknown[i].length ? [{ tone: 'error' as const, text: w.weightMissing(this.names(this.unknown[i])) }] : []), ...this.checked[i]]
    this.findings(list.length ? list : [{ tone: 'ok', text: stats.axles.length ? w.fine : w.fineNoAxles }])
    p.y += this.gap - 2
  }

  /** The securing calculation of a vehicle, when it is wanted on paper. */
  private secured(i: number) { return (this.j.parts.lashing && !this.unknown[i].length && this.j.securing?.answers[i]) || null }

  /** Straps counted without all the weights would be too few: no number at all. */
  private unsecured(i: number) {
    const { p } = this
    this.part(NO.lashing, this.w.lashing, '', 40)
    this.where.lashing[i] = p.pages.length - 1
    this.findings([{ tone: 'error', text: securingWords().noWeight(this.names(this.unknown[i])) }])
    p.y += this.gap - 2
  }

  /** Straps cannot hold these goods; said on the first page even without the part itself. */
  private loose(i: number) {
    const a = this.j.securing?.answers[i]
    return !this.unknown[i].length && !!a?.states.some(t => !lashable(t, a.pairs))
  }

  private lashing(s: Secured, i: number) {
    const { p, j } = this, w = securingWords(), c = j.securing!.choices
    const able = (t: State) => lashable(t, s.pairs), good = s.states.filter(able), every = good.length === s.states.length, mu = s.states.flatMap(t => t.sections.map(k => k.mu)), least = Math.min(...mu)
    const again = () => this.again(NO.lashing, this.w.lashing)
    this.part(NO.lashing, this.w.lashing, w.basis(w.rules[s.rules], s.legs.map(l => w.leg[l]).join(' + ')), 122)
    this.where.lashing[i] = p.pages.length - 1
    // Above the numbers: they stand or fall with the certificate of the body.
    const wall = frontWall(s)
    if (wall > 0) {
      const open = j.securing!.open?.[i]
      const without = open && (open.states.every(t => lashable(t, open.pairs)) ? w.without(num(Math.max(...open.states.map(aboard)))) : w.withoutFails)
      const said = good.length ? [w.wallSaid(`${num(wall)} daN`, wallName(s, c)), without] : [w.wallPlain(`${num(wall)} daN`, wallName(s, c))]
      this.findings([{ tone: 'warning', text: said.filter(Boolean).join(' ') }])
      p.y += 3
    }
    p.form([{ h: 42, cells: [
      this.figure(undefined, w.most, every ? num(Math.max(...good.map(aboard))) : '–', every ? w.mostMore : w.failsShort, 0.8, '', !every),
      this.figure(undefined, w.stf, num(s.ft), w.each, 0.9, 'daN'),
      this.figure(undefined, w.lc, num(2 * s.half), w.each, 1, 'daN'),
      this.figure(undefined, w.mu, num(least, 2, true), Math.max(...mu) - least > 0.004 ? w.muLeast : w.muMore, 1),
      { w: 1.6, label: w.walls, draw: (x, y, cw) => {
        p.text(x + 3.2, y + 24, wallName(s, c), { face: 'narrow-bold', size: 12 }, { max: cw - 6.4 })
        if (s.walls.front + s.walls.side + s.walls.rear > 0) p.text(x + 3.2, y + 37.4, w.shares(kg(s.testLoad), pct(s.walls.front), pct(s.walls.side), pct(s.walls.rear)), { face: 'narrow', size: 7.8 }, { max: cw - 6.4 })
      } },
    ] }])
    const place = (t: State) => (!holds(t) ? w.fails : !able(t) ? noRoom(t, s.pairs, s.frame) : t.count ? [...t.straps].sort((a, b) => a.x - b.x).map(k => num(k.x / 1000, 2, true)).join('; ') : w.noStrap)
    const bad = (t: State): Type => (able(t) ? STRONG : { ...STRONG, color: TONES.error })
    const when = (t: { after: number }) => (t.after ? w.after(t.after, j.load.stops[t.after - 1]?.name.trim() ?? '') : w.now)
    p.table<State>([
      { head: w.when, w: 96, lines: 2, text: when },
      { head: w.count, w: 34, align: 'right', type: bad, text: t => (able(t) ? num(t.count) : '–') },
      { head: w.keep, w: 66, align: 'right', text: t => (able(t) && t.count ? num(t.tension) : '–') },
      { head: w.reason, w: 98, lines: 2, text: t => w.by[t.by] ?? '' },
      { head: w.where, w: 233, lines: 9, type: t => (able(t) ? BODY : bad(t)), text: place },
    ], s.states, { row: 14, again })
    // What has to be read with the numbers stays in one piece, unless dozens of single goods
    // that each need lashings of their own fill more than a page: their list runs on.
    const type: Type = { face: 'sans', size: 7.6 }, list = conditions(s, c).join(', ')
    const said = remarks(s), grave = said.filter(r => r.tone === 'error')
    // What would do it stands right behind what does not.
    const found = [...(j.securing!.odd ? [{ tone: 'warning' as const, text: lashingWords().odd }] : []), ...grave, ...instead(s, j.securing!.found?.[i] ?? null, when).map(text => ({ tone: 'next' as const, text })), ...said.slice(grave.length)]
    const notes = good.length ? [list && w.rests(list), `${w.duty} ${w.aid}`].filter(Boolean) : [w.aid]
    const below = notes.reduce((h, t) => h + p.wrap(t, type, p.width).length * type.size * 1.28 + 3, 0), whole = 9 + this.tall(found) + below
    if (whole < 0.75 * p.page.h && p.room(whole)) again()
    p.y += 5
    this.findings(found, again)
    p.y += 2
    if (p.room(below)) again()
    for (const text of notes) p.y += p.para(p.left, p.y + 1, p.width, text, type) + 3
    p.y += this.gap - 2
  }

  /** The securing calculation line by line, for whoever checks it. */
  private proofs() {
    const { p, j } = this, title = proofWords().title, w = securingWords(), n = j.plan.vehicles.length
    let first = true
    j.securing?.answers.forEach((a, i) => {
      const s = a as unknown as Securing, blocks = a && !this.unknown[i].length && blocksOf(s)
      if (!blocks) return
      const aside = [n > 1 && this.w.of(i + 1, n), w.basis(w.rules[s.rules], s.legs.map(l => w.leg[l]).join(' + '))].filter(Boolean).join('. ')
      if (first) p.open(false)
      this.part(NO.proof, title, aside, 160)
      if (first) this.marks.push({ title, page: p.pages.length - 1 })
      first = false
      proof(p, s, blocks, after => j.load.stops[after - 1]?.name.trim() ?? '', () => this.again(NO.proof, title, aside))
      p.y += this.gap
    })
  }

  private order(v: VehiclePlan) {
    const { p, w, j } = this
    interface Row { g: VehiclePlan['groups'][number]; i: number }
    const h = w.orderHead, items = j.load.items, several = j.load.stops.length > 1
    const m = (mm: number) => num(mm / 1000, 2, true), how = (g: Row['g']) => w.how(g.n[0], g.n[1], g.n[2])
    const columns: Column<Row>[] = [
      { head: h.no, w: 25, align: 'center', type: { ...STRONG, size: 9.6 }, text: r => String(r.i + 1) },
      { head: h.name, w: 0, lines: 2, indent: 15, draw: (r, x, y, _, rh) => swatch(p, x + 3.2, y + rh / 2 - 4, 11, 8, lookOf(r.g.item, items[r.g.item].color), 0.4), text: r => `${r.g.item + 1} ${items[r.g.item].name.trim() || w.nameless}` },
      { head: h.pieces, w: 30, align: 'right', type: STRONG, text: r => num(count(r.g)) },
      { head: h.how, w: Math.min(140, Math.max(60, ...v.groups.map(g => p.measure(how(g), BODY) + 7.4))), lines: 2, text: r => how(r.g) },
      { head: h.unit, w: 74, align: 'center', text: r => this.piece(r.g.item, r.g.unit) },
      { head: h.x, w: 50, align: 'right', type: STRONG, text: r => `${m(r.g.pos[0])}–${m(r.g.pos[0] + r.g.unit[0] * r.g.n[0])}` },
      { head: h.y, w: 34, align: 'right', text: r => m(r.g.pos[1]) },
      { head: h.z, w: 38, align: 'right', text: r => (r.g.pos[2] ? m(r.g.pos[2]) : w.floor) },
      ...(several ? [{ head: h.stop, w: 28, align: 'center' as const, text: (r: Row) => String(items[r.g.item].stop + 1) }] : []),
      { head: h.done, w: 36, align: 'center', draw: (_, x, y, cw, rh) => p.box(x + cw / 2 - 4.2, y + rh / 2 - 4.2, 8.4) },
    ]
    this.stretch(columns, 1)
    this.part(NO.orderTitle, w.orderTitle, w.orderHint, 90)
    p.table(columns, v.groups.map((g, i) => ({ g, i })), { row: 14, again: () => this.again(NO.orderTitle, w.orderTitle) })
    p.y += this.gap
  }

  /** One piece as it stands in the vehicle, without the gap around it. */
  private piece(item: number, unit: Vec3) {
    const own = [...this.j.load.items[item].size].sort((a, b) => a - b)
    const order = [0, 1, 2].sort((a, b) => unit[a] - unit[b])
    const out = [0, 0, 0]
    order.forEach((axis, i) => { out[axis] = own[i] })
    return sizeText(out).replace(/ cm$/, '')
  }

  /** What has to be true when the doors close, as far as the front of the hold goes: only what
   *  the plan itself keeps to. */
  private front(v: VehiclePlan, i: number) {
    const { j, w } = this, a = j.securing?.answers[i], first = a?.states[0]
    const gap = Math.min(...v.groups.map(g => g.pos[0]))
    const hollow = first?.notes.find(n => n.code === 'hollow')?.value
    if (!(gap > 150)) return hollow ? w.hollowItem(`${num(hollow / 10)} cm`) : w.afterItems[0]
    if (j.securing?.choices.fillFront === true && gap <= FILL) return w.filledItem(metres(gap))
    return w.gapItem(metres(gap), !!this.secured(i))
  }

  private checklist(v: VehiclePlan, i: number) {
    const { p, w, j } = this, a = this.secured(i)
    const before = [...w.beforeItems, ...(a && frontWall(a) > 0 ? [wallProof(a, j.securing!.choices)] : [])]
    if (this.unknown[i].length) before[2] = w.weighedItem
    const after = [this.front(v, i), ...w.afterItems.slice(1)]
    const type: Type = { face: 'sans', size: 8.2 }
    const half = p.width / 2
    const height = (list: string[]) => list.reduce((s, t) => s + Math.max(12.5, p.wrap(t, type, half - 24).length * 9.8 + 3), 0)
    const h = 16 + Math.max(height(before), height(after))
    this.part(NO.list, w.list, '', h + 34)
    const side = (title: string, list: string[]): FormCell => ({
      w: 1, label: title, draw: (x, y) => {
        let at = y + 14
        for (const t of list) {
          p.box(x + 5, at, 8.2)
          at += Math.max(12.5, p.para(x + 18, at + 0.4, half - 24, t, type, { leading: 1.195 }) + 3)
        }
      },
    })
    p.form([
      { h, cells: [side(w.before, before), side(w.after, after)] },
      { h: 16, cells: [{ w: 1, fill: TINT, draw: (x, y, cw) => p.text(x + 5, y + 10.9, w.stopRule, { face: 'sans-bold', size: 8.2 }, { max: cw - 10 }) }] },
    ])
    p.y += this.gap
  }

  private signatures() {
    const { p, w } = this, tall = 56 + this.gap
    p.room(tall)
    const cell = (no: number, label: string): FormCell => ({
      w: 1, no, label, draw: (x, y, cw, h) => {
        ;[w.person, w.when, w.signature].forEach((t, i) => {
          const at = y + 26 + i * ((h - 32) / 2)
          const from = x + 3.2 + p.text(x + 3.2, at, t, { face: 'narrow', size: 7.4, color: INK }) + 4
          p.line(from, at + 1, x + cw - 4, at + 1, INK, 0.4)
        })
      },
    })
    p.form([{ h: tall, cells: [cell(NO.loadedBy, w.loadedBy), cell(NO.checkedBy, w.checkedBy), cell(NO.driverSign, w.driverSign)] }])
    p.y += this.gap
  }

  // ------------------------------------------------------------------ calculation note

  private note() {
    const { p, w, j } = this
    const r = j.load.rules, types = j.plan.vehicles.map(v => j.load.fleet[v.fleet].vehicle)
    const lawful = types.some(t => t.kind !== 'van' && t.axles.type !== 'none')
    // Blocks placed by hand keep to the rules only as far as the check says they do.
    const hand = !!j.load.loaded?.length, support = pct(r.support ?? 0.75), level = `${num(r.level ?? 4)} mm`
    const day = new Intl.DateTimeFormat(LOCALE[j.lang], { dateStyle: 'medium' }).format(new Date(AS_OF))
    const texts: [string, string][] = [
      [w.basisMade[0], w.basisMade[1](`${NAME} ${j.version}`, j.engine, this.date())],
      [w.basisRules[0], hand ? w.basisHand(support, level) : [w.basisRules[1](r.gap ? `${num(r.gap)} mm` : '', support, level), j.load.stops.length > 1 ? w.basisOrder(r.keepOrder) : ''].join(' ')],
      ...(j.plan.vehicles.some(v => v.stats.axles.length) ? [[w.basisAxles[0], w.basisAxles[1](hand ? null : r.useAxles)] as [string, string]] : []),
      [w.basisLimits[0], lawful ? w.basisLimits[1](w.law[j.legal], day) : w.ownLimits],
      [...w.basisUnits],
    ]
    const lead: Type = { face: 'sans-bold', size: 8.6 }, type: Type = { face: 'sans', size: 7.6 }
    const side = 74, room = p.width - side - 9
    const rows: FormRow[] = [
      { h: p.wrap(w.basisText, lead, p.width - 10).length * 11 + 6, cells: [{ w: 1, fill: TINT, draw: (x, y) => { p.para(x + 5, y + 2.6, p.width - 10, w.basisText, lead) } }] },
      ...texts.map(([label, t]) => ({ h: p.wrap(t, type, room).length * 9.6 + 5.4, cells: [
        { w: side, draw: (x: number, y: number, cw: number) => { p.text(x + 5, y + 9.2, label, { ...LABEL, size: 7.2 }, { max: cw - 8 }) } },
        { w: p.width - side, draw: (x: number, y: number) => { p.para(x + 4.5, y + 3, room, t, type, { leading: 9.6 / 7.6 }) } },
      ] })),
    ]
    return { rows, h: rows.reduce((a, r) => a + r.h, 0) + 20 }
  }

  /** Whether the note needs no sheet of its own: it can also go below the list of goods. */
  private noteFits(h = this.note().h) { return this.p.y + h <= this.p.bottom || this.coverRoom(h) }
  private coverRoom(h: number) { const end = this.coverEnd!; return end.y + h <= end.page.h - 18 * MM }

  private basis() {
    const { p, w } = this, { rows, h } = this.note()
    if (p.y + h > p.bottom && this.coverRoom(h)) {
      p.page = this.coverEnd!.page
      p.y = this.coverEnd!.y
    }
    this.part(NO.basis, w.basis, '', h)
    p.form(rows)
  }
}

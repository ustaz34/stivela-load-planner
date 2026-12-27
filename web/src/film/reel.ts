// The pictures of the loading film: the 3D view of one vehicle with the block on its way,
// what it is and how it stands, drawn for any second that is asked for.
import { NAME } from '../brand'
import { ink } from '../data/palette'
import { kg, num, pct } from '../format'
import { strings } from '../i18n'
import { count, type Vehicle, type VehiclePlan } from '../model'
import type { Brand } from '../report/brand'
import { words as paper } from '../report/words'
import { LIGHT, Stage, type Shot } from '../scene/stage'
import type { GoodsLoad } from '../state/doc'
import { howTo } from '../ui/sequence'
import { moment, script, type Pace, type Script } from './script'

const words = strings({
  tr: {
    title: 'Yükleme sırası', steps: (n: string) => `${n} adım`, done: 'Yükleme tamam', at: (i: string, n: string) => `${i} / ${n}`, pieces: (n: string) => `${n} parça`,
    fill: (p: string) => `doluluk ${p}`, vehicle: (i: string, name: string) => `${i}. araç: ${name}`, stop: (i: string, name: string) => (name ? `${i}. durak: ${name}` : `${i}. durak`), front: 'Ön', back: 'Kapı',
  },
  en: {
    title: 'Loading order', steps: n => `${n} ${n === '1' ? 'step' : 'steps'}`, done: 'All loaded', at: (i, n) => `${i} / ${n}`, pieces: n => `${n} ${n === '1' ? 'piece' : 'pieces'}`,
    fill: p => `${p} full`, vehicle: (i, name) => `Vehicle ${i}: ${name}`, stop: (i, name) => (name ? `Stop ${i}: ${name}` : `Stop ${i}`), front: 'Front', back: 'Doors',
  },
  de: {
    title: 'Ladereihenfolge', steps: n => `${n} ${n === '1' ? 'Schritt' : 'Schritte'}`, done: 'Alles geladen', at: (i, n) => `${i} / ${n}`, pieces: n => `${n} Stück`,
    fill: p => `${p} gefüllt`, vehicle: (i, name) => `Fahrzeug ${i}: ${name}`, stop: (i, name) => (name ? `Stopp ${i}: ${name}` : `Stopp ${i}`), front: 'Vorn', back: 'Tür',
  },
})

export interface Job {
  load: GoodsLoad
  plan: VehiclePlan
  type: Vehicle
  /** Place among the vehicles of the plan, and how many there are. */
  at: number
  of: number
  pace: Pace
  tall: boolean
  /** The firm whose film it is (`letterhead`); null where the program's own name stands. */
  firm: Brand | null
}

/** Sizes that every phone plays and every messenger passes on as they are. */
export const SIZE = { wide: { w: 1280, h: 720 }, tall: { w: 720, h: 1280 } }

const INK = '#101c4d', SOFT = '#4a5688', PAPER = '#ffffff'
const SANS = '"Sofia Sans", "Segoe UI", system-ui, sans-serif', NARROW = '"Sofia Sans Condensed", "Arial Narrow", "Sofia Sans", sans-serif'
const glide = (k: number) => k * k * (3 - 2 * k)

export class Reel {
  readonly canvas: HTMLCanvasElement
  readonly script: Script
  readonly w: number
  readonly h: number
  private stage: Stage
  private pen: CanvasRenderingContext2D
  private colors: string[]
  private last = NaN
  private logo: HTMLImageElement | null = null

  constructor(readonly job: Job, canvas = document.createElement('canvas')) {
    const { w, h } = job.tall ? SIZE.tall : SIZE.wide
    this.w = w
    this.h = h
    this.canvas = Object.assign(canvas, { width: w, height: h })
    this.pen = canvas.getContext('2d', { alpha: false })!
    this.script = script(job.plan.groups, job.pace)
    this.colors = job.load.items.map(i => ink(i.color))
    const s = this.stage = new Stage(document.createElement('canvas'))
    s.byHand(w, h)
    s.theme(LIGHT)
    s.setNames(words().front, words().back)
    s.setVehicle(job.type)
    s.setCargo(job.load.items, job.plan.groups, this.colors, false)
    s.insets = job.tall ? { top: job.firm ? 210 : 150, bottom: 270 } : { top: 112, bottom: 36 }
  }

  /** The words are drawn with the fonts of the program, and the logo is a picture: both have to
   *  be there first. */
  async ready() {
    const { job } = this, text = [NAME, job.firm?.company ?? '', job.load.name, job.type.name, ...job.load.items.map(i => i.name), ...job.load.stops.map(s => s.name), words().title].join('')
    const fonts = [`700 30px ${SANS}`, `500 30px ${SANS}`, `700 30px ${NARROW}`, `500 30px ${NARROW}`].map(f => document.fonts.load(f, text).catch(() => []))
    await Promise.all([...fonts, this.picture()])
    return this
  }

  private async picture() {
    const url = this.job.firm?.logo
    if (!url || this.logo) return
    const i = new Image()
    i.src = url
    // A logo that cannot be read leaves the film without one.
    await i.decode().then(() => { this.logo = i }, () => {})
  }

  /** Draws the picture of second `t`. */
  draw(t: number) {
    const { block, step } = moment(this.script, t)
    if (step !== this.last) { this.stage.cargo.setStep(step); this.stage.touch(); this.last = step }
    this.stage.shoot(this.view(t))
    this.pen.drawImage(this.stage.canvas, 0, 0)
    this.head()
    this.card(block)
    this.bar(step)
    // Under the strip, at the very foot, as on paper: what the film of a firm was made with.
    if (this.job.firm) this.put(paper().made(NAME), this.w / 2, this.h - 6, this.job.tall ? 18 : 15, { centre: true, max: this.w - 40 })
  }

  dispose() {
    this.stage.dispose()
    // A browser keeps only some sixteen of these alive and drops the oldest, which is the view
    // behind the dialog. The canvas was made for this film alone.
    this.stage.renderer.forceContextLoss()
  }

  /** Once slowly around the vehicle, as somebody who walks along it would see it. */
  private view(t: number): Shot {
    const { hold: [L, W, H], bed, nose, tail } = this.stage.layout, k = glide(Math.min(1, t / this.script.long))
    return this.job.tall
      ? { az: 68 - 9 * k, el: 33 - 3 * k, fov: 30, box: [[-0.9, 0, -bed], [L, W, H]] }
      : { az: 40 - 20 * k, el: 27 - 5 * k, fov: 24, box: [[nose * 0.86, -0.6, -bed], [tail, W, H]] }
  }

  /** The text on one line of `size` where it fits, else on up to two lines of `small`. */
  private lines(text: string, size: number, small: number, max: number) {
    const c = this.pen, wide = (s: string, n: number) => { c.font = `700 ${n}px ${SANS}`; return c.measureText(s).width }
    if (wide(text, size) <= max) return [text]
    const words = text.split(/\s+/)
    let n = words.length
    while (n > 1 && wide(words.slice(0, n).join(' '), small) > max) n--
    return [words.slice(0, n).join(' '), words.slice(n).join(' ')].filter(Boolean)
  }

  /** Too long for `max`, the letters shrink down to `least`, then the end is cut off. */
  private put(text: string, x: number, y: number, size: number, o: { weight?: number; narrow?: boolean; color?: string; max?: number; right?: boolean; centre?: boolean; least?: number } = {}) {
    const c = this.pen, font = (n: number) => { c.font = `${o.weight ?? 500} ${n}px ${o.narrow ? NARROW : SANS}` }
    font(size)
    if (o.max && o.least) while (size > o.least && c.measureText(text).width > o.max) font(--size)
    c.fillStyle = o.color ?? PAPER
    c.textAlign = o.right ? 'right' : o.centre ? 'center' : 'left'
    let s = text
    if (o.max) while (s.length > 1 && c.measureText(s).width > o.max) s = s.replace(/\s*.…?$/u, '…')
    c.fillText(s, x, y)
    return c.measureText(s).width
  }

  private head() {
    const { job, w } = this, t = words(), m = job.tall ? 36 : 40, name = job.of > 1 ? t.vehicle(num(job.at + 1), job.type.name) : job.type.name
    const y = job.tall ? 76 : 70
    const line = y + (job.tall ? 42 : 34), size = job.tall ? 28 : 24
    // An upright film is too narrow for a firm beside these two lines: it gets a third one.
    const firm = job.firm, below = job.tall && firm
    const right = w - m - (firm && !below ? this.mark(w - m - 240, 34, 78, 240, true) : 0)
    this.put(job.load.name || t.title, m, y, job.tall ? 40 : 36, { weight: 700, max: right - m })
    if (below) {
      const x = m + this.mark(m, 140, 60, 220, false), max = w - m - x
      // A firm's legal name is long: it gets smaller letters and a second line before it is cut.
      const names = this.lines(firm.company, size, 22, max)
      names.forEach((s, i) => this.put(s, x, names.length > 1 ? 165 + 28 * i : 180, names.length > 1 ? 22 : size, { weight: 700, max, least: 22 }))
      this.put(name, m, line, size, { max: w - 2 * m })
      return
    }
    const owner = firm ? firm.company : NAME
    const taken = owner ? this.put(owner, right, line, size, { weight: 700, right: true, max: (right - m) * 0.55, least: 18 }) : 0
    this.put(name, m, line, size, { max: right - m - taken - 30 })
  }

  /** The firm's logo on a piece of white paper, as it stands on the report, at the left or the
   *  right end of a space `most` wide. Returns the room it takes, with its margin. */
  private mark(x: number, top: number, high: number, most: number, atRight: boolean) {
    const i = this.logo, c = this.pen, pad = 8
    if (!i) return 0
    const k = Math.min((most - 2 * pad) / i.naturalWidth, (high - 2 * pad) / i.naturalHeight)
    const wide = i.naturalWidth * k + 2 * pad, left = atRight ? x + most - wide : x
    c.fillStyle = PAPER
    c.beginPath()
    c.roundRect(left, top, wide, high, 3)
    c.fill()
    c.drawImage(i, left + pad, top + (high - i.naturalHeight * k) / 2, i.naturalWidth * k, i.naturalHeight * k)
    return wide + 16
  }

  private card(block: number) {
    const { job, w, h, pen: c } = this, t = words(), { groups, stats } = job.plan, tall = job.tall
    const m = tall ? 36 : 40, high = tall ? 172 : 124, wide = tall ? w - 2 * m : 600, x = m, y = h - m - 26 - high
    c.fillStyle = PAPER
    c.beginPath()
    c.roundRect(x, y, wide, high, 3)
    c.fill()
    const g = groups[block], big = tall ? 34 : 28, small = tall ? 28 : 23, inner = tall ? 26 : 20
    if (!g) {
      this.put(block < 0 ? t.title : t.done, x + inner, y + high / 2 - 8, big + 2, { weight: 700, color: INK })
      const all = [t.pieces(num(stats.pieces)), kg(stats.weight), t.fill(pct(stats.fill, 1))]
      this.put(block < 0 ? [t.steps(num(groups.length)), all[0], all[1]].join(', ') : all.join(', '), x + inner, y + high / 2 + small + 6, small, { narrow: true, color: SOFT, max: wide - 2 * inner })
      return
    }
    const item = job.load.items[g.item], side = high - 2 * inner
    c.fillStyle = this.colors[g.item]
    c.fillRect(x + inner, y + inner, side, side)
    c.strokeStyle = 'rgba(16, 28, 77, .28)'
    c.lineWidth = 1.5
    c.strokeRect(x + inner + 0.75, y + inner + 0.75, side - 1.5, side - 1.5)
    this.put(num(block + 1), x + inner + side / 2, y + inner + side / 2 + side * 0.17, side * 0.48, { weight: 700, narrow: true, centre: true, color: dark(this.colors[g.item]) ? PAPER : INK })
    const left = x + inner * 2 + side, max = wide - inner * 3 - side, lines = [
      () => this.put(item.name, left, 0, big, { weight: 700, color: INK, max }),
      () => this.put(count(g) > 1 ? [t.pieces(num(count(g))), howTo(g.n)].join(': ') : howTo(g.n), left, 0, small, { narrow: true, color: INK, max }),
      () => this.put([t.at(num(block + 1), num(groups.length)), job.load.stops.length > 1 && t.stop(num(item.stop + 1), job.load.stops[item.stop].name)].filter(Boolean).join(', '), left, 0, small, { narrow: true, color: SOFT, max }),
    ]
    lines.forEach((line, i) => {
      c.save()
      c.translate(0, y + inner + big * 0.86 + i * (small * 1.42) + (i ? 4 : 0))
      line()
      c.restore()
    })
  }

  /** The whole loading order as a strip, with what stands already in full colour. */
  private bar(step: number) {
    const { w, h, pen: c, job } = this, m = job.tall ? 36 : 40, high = 12, y = h - m - high + 8, long = w - 2 * m
    // As on the strip of the program, small blocks keep a width that can be seen.
    const parts = job.plan.groups.map(g => Math.pow(count(g), 0.6)), sum = parts.reduce((a, b) => a + b, 0) || 1
    let x = m, here = m + long
    parts.forEach((p, i) => {
      const wide = (p / sum) * long, in_ = Math.min(1, Math.max(0, step - i))
      c.globalAlpha = 0.34
      c.fillStyle = PAPER
      c.fillRect(x, y, Math.max(0.5, wide - 1), high)
      c.globalAlpha = 1
      c.fillStyle = this.colors[job.plan.groups[i].item]
      c.fillRect(x, y, Math.max(0, (wide - 1) * in_), high)
      if (step >= i && step < i + 1) here = x + wide * in_
      x += wide
    })
    c.fillStyle = PAPER
    c.fillRect(here - 2, y - 5, 4, high + 10)
  }
}

/** Whether white can be read on the colour. */
function dark(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.3
}

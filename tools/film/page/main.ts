// Draws any picture of the film: the program's own 3D view, moved piece by piece, and the words
// over it. film.mjs drives this page in a browser and encodes what it draws. The 3D view is the
// same in every language and is drawn once.
import '../../../web/src/styles/fonts.css'
import { NAME, SOURCE } from '../../../web/src/brand'
import { INKS, ink } from '../../../web/src/data/palette'
import { num } from '../../../web/src/format'
import { lang, type Lang } from '../../../web/src/i18n'
import type { Group, Vec3 } from '../../../web/src/model'
import { count } from '../../../web/src/model'
import { Player } from '../../../web/src/physics/player'
import { basis } from '../../../web/src/scene/cargo'
import { LIGHT, Stage, type Shot } from '../../../web/src/scene/stage'
import { SAMPLES } from '../../../web/src/data/demo'
import { CARTON, CARTONS, LETTER } from '../../../web/src/ui/logo'
import { facts, type Facts } from './engine'
import { ACCENT, BACK, BAD, clamp, ease, GOOD, grow, H, INK, land, mix, PAPER, Pen, RULE, SOFT, STRAP, W } from './pen'
import { AT, BEAT, COME, FPS, LAND, start, TAPS, WORDS } from './story'

const query = new URLSearchParams(location.search)
const LANGS = (query.get('langs') ?? 'tr').split(',') as Lang[], SITE = query.get('site') ?? ''
const fixed = (v: number) => Math.round(v * 1e4) / 1e4

// ------------------------------------------------------------------ camera

interface Key { t: number; az: number; el: number; fov: number; box: [Vec3, Vec3]; left: number; top: number; bottom: number }
/** The loaded trailer from the empty view to the side view, and the slow turn at the end. */
const WHOLE: [Vec3, Vec3] = [[-3.4, -0.4, -1.2], [14, 2.5, 2.7]], HOLD: [Vec3, Vec3] = [[-0.4, 0, -1.2], [14.2, 2.5, 2.7]], REAR: [Vec3, Vec3] = [[2.5, 0, -1.1], [15.5, 2.6, 2.8]]
const KEYS: Key[] = [
  { t: AT.truck - 0.4, az: 47, el: 17, fov: 24, box: WHOLE, left: 640, top: 190, bottom: 60 },
  { t: AT.load, az: 53, el: 24, fov: 25, box: REAR, left: 700, top: 200, bottom: 170 },
  { t: 14, az: 38, el: 31, fov: 24, box: WHOLE, left: 700, top: 200, bottom: 170 },
  { t: 20.4, az: 24, el: 24, fov: 23, box: WHOLE, left: 690, top: 200, bottom: 170 },
  { t: AT.axle + 0.8, az: 6, el: 7, fov: 15, box: [[-4.4, 0, -1.2], [14, 2.5, 2.7]], left: 40, top: 250, bottom: 330 },
  { t: AT.wait, az: -2, el: 6, fov: 14, box: [[-4.4, 0, -1.2], [14, 2.5, 2.7]], left: 40, top: 250, bottom: 330 },
]
const LAST: Key[] = [
  { t: AT.end - 0.4, az: 68, el: 15, fov: 28, box: HOLD, left: 1060, top: 60, bottom: 60 },
  { t: AT.over, az: 51, el: 21, fov: 27, box: WHOLE, left: 1050, top: 60, bottom: 60 },
]
/** A smooth way through the keys: speed is kept from one to the next. */
function camera(keys: Key[], t: number): Key {
  const flat = (k: Key) => [k.az, k.el, k.fov, ...k.box[0], ...k.box[1], k.left, k.top, k.bottom]
  const at = keys.map(flat), T = keys.map(k => k.t), u = clamp(t, T[0], T.at(-1)!)
  let i = 0
  while (i < keys.length - 2 && u >= T[i + 1]) i++
  const h = T[i + 1] - T[i], s = (u - T[i]) / h
  const slope = (j: number, n: number) => (j === 0 || j === keys.length - 1 ? 0 : (at[j + 1][n] - at[j - 1][n]) / (T[j + 1] - T[j - 1]))
  const v = at[i].map((_, n) => fixed((2 * s ** 3 - 3 * s ** 2 + 1) * at[i][n] + (s ** 3 - 2 * s ** 2 + s) * h * slope(i, n) + (3 * s ** 2 - 2 * s ** 3) * at[i + 1][n] + (s ** 3 - s ** 2) * h * slope(i + 1, n)))
  return { t, az: v[0], el: v[1], fov: v[2], box: [[v[3], v[4], v[5]], [v[6], v[7], v[8]]], left: v[9], top: v[10], bottom: v[11] }
}

// ------------------------------------------------------------------ the 3D view

interface Place { c: Vec3; q: number[]; group: number; /** 0 for the pieces of a block that go in first, 1 for its last. */ late: number }

class Scene {
  readonly stage = new Stage(document.createElement('canvas'))
  private size = ''
  private places: Place[] = []
  /** When every block starts and when its last piece stands. */
  readonly starts: number[]
  readonly time = COME

  constructor(readonly f: Facts) {
    const { stage } = this, { items, groups, vehicle } = f.load
    this.fit(W, H)
    stage.theme(LIGHT)
    stage.setNames('', '')
    stage.setVehicle(vehicle)
    stage.yard.object.children[2].visible = false
    this.load()
    const q = stage.hold.quaternion.clone(), pieces = stage.cargo.pieces
    const spread = groups.map((_, g) => { const x = pieces.filter(p => p.group === g).map(p => p.c[0]); return [Math.min(...x), Math.max(...x)] })
    this.places = pieces.map(p => ({ c: [...p.c] as Vec3, group: p.group, q: q.setFromRotationMatrix(basis(items[p.item].size, groups[p.group].unit)).toArray(), late: (p.c[0] - spread[p.group][0]) / Math.max(0.01, spread[p.group][1] - spread[p.group][0]) }))
    this.starts = groups.map((_, i) => start(i, groups.length))
  }

  private load() { const { items, groups } = this.f.load; this.stage.setCargo(items, groups, items.map(i => ink(i.color)), false) }

  fit(w: number, h: number) { if (this.size !== `${w}x${h}`) { this.stage.byHand(w, h); this.size = `${w}x${h}` } }

  /** Share of block `g` that stands in its place at second `t`. */
  done(g: number, t: number) { return clamp((t - this.starts[g] - 0.45) / (this.time - 0.45)) }

  /** The blocks come in through the doors, the row for the front wall first. */
  arrive(t: number) {
    const [L] = this.stage.layout.hold, frame = new Float32Array(this.places.length * 7)
    this.places.forEach((p, i) => {
      const k = (t - this.starts[p.group] - p.late * 0.5) / (this.time - 0.5), e = land(k)
      const x = k <= 0 ? 500 : mix(L + 4.5, p.c[0], e)
      frame.set([x, p.c[1], p.c[2] + (k > 0 ? 0.05 * (1 - e) : 0)], i * 7)
      frame.set(p.q, i * 7 + 3)
    })
    this.stage.cargo.pose(frame)
  }

  shoot(k: Key) {
    this.stage.insets = { top: k.top, bottom: k.bottom, left: k.left, right: 40 }
    this.stage.touch()
    this.stage.shoot({ az: k.az, el: k.el, fov: k.fov, box: k.box } satisfies Shot)
    return this.stage.canvas
  }

  /** Where a point of the hold is on the picture. */
  point(p: Vec3): [number, number] {
    const v = this.stage.world(p).project(this.stage.camera)
    return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]
  }
}

/** The braking test has a stage of its own: two halves of the picture, the same moment in both. */
class Brake {
  private stage = new Stage(document.createElement('canvas'))
  private player: Player
  readonly pictures = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: W / 2, height: H }))

  constructor(readonly s: Facts['stop']) {
    const { stage } = this
    stage.byHand(W / 2, H)
    stage.insets = { top: 265, bottom: 180 }
    stage.theme(LIGHT)
    stage.setNames('', '')
    stage.setVehicle(s.vehicle)
    stage.yard.object.children[2].visible = false
    stage.setCargo(s.items, s.groups, s.items.map(i => ink(i.color)), false)
    this.player = new Player(stage, s.test as ConstructorParameters<typeof Player>[1])
    this.player.strap = '#e8480c'
  }

  get frames() { return Math.max(this.s.loose.rec.frames, this.s.tied.rec.frames) }

  draw(t: number, drift: number) {
    const view: Shot = { az: 47 - drift * 5, el: 30 - drift * 3, fov: 24, box: [[-1.1, 0, -0.5], [this.stage.layout.hold[0] - 4.6, this.stage.layout.hold[1], 2.75]] }
    ;([this.s.loose, this.s.tied] as const).forEach((run, i) => {
      this.player.show(Math.max(0, t), run as unknown as Parameters<Player['show']>[1])
      this.stage.touch()
      this.stage.shoot(view)
      this.pictures[i].getContext('2d', { alpha: false })!.drawImage(this.stage.canvas, 0, 0)
    })
  }
}

// ------------------------------------------------------------------ the film

const picture = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error(`no picture ${src}`)); i.src = src })
interface Papers { dock: HTMLImageElement[]; report: HTMLImageElement[] }

async function begin() {
  const f = await facts()
  const letters = `${Object.values(WORDS).flatMap(w => JSON.stringify(w)).join('')}${SAMPLES[0].rows.flatMap(r => Object.values(r[0])).join('')}${SITE}${NAME}0123456789×%.,→`
  await Promise.all(['800 90px "Sofia Sans"', '700 40px "Sofia Sans"', '600 40px "Sofia Sans"', '500 40px "Sofia Sans"', ...[500, 600, 700, 800].map(w => `${w} 40px "Sofia Sans Condensed"`)].map(x => document.fonts.load(x, letters)))
  const papers = {} as Record<Lang, Papers>
  for (const l of LANGS) papers[l] = { dock: await Promise.all([0, ...TAPS].map((_, n) => picture(`papers/dock-${l}-${n + 1}.png`))), report: await Promise.all([1, 2].map(n => picture(`papers/report-${l}-${n}.png`))) }

  const scene = new Scene(f), brake = new Brake(f.stop)
  const { items, groups, stats } = f.load
  const total = items.reduce((a, i) => a + i.qty, 0)
  const size = (g: Group) => (g.unit[0] * g.unit[1] * g.unit[2]) / 1e9
  const long = brake.frames / FPS
  const hit = f.stop.hit
  const out = Object.assign(document.createElement('canvas'), { width: W, height: H }), c = out.getContext('2d', { alpha: false })!, pen = new Pen(c)
  document.body.append(out)

  /** Draws what does not depend on the language, once for every moment. */
  let shown = -1
  function behind(t: number) {
    if (shown === t) return
    shown = t
    if (t >= AT.truck - 0.4 && t < AT.wait) { scene.arrive(t); scene.shoot(camera(KEYS, t)) }
    else if (t >= AT.wait && t < AT.out) brake.draw(t - AT.brake, (t - AT.wait) / (AT.out - AT.wait))
    else if (t >= AT.end - 0.4) { scene.arrive(100); scene.shoot(camera(LAST, t)) }
  }

  const title = (lines: readonly string[], from: number, till: number, t: number, o: { x?: number; y?: number; size?: number; max?: number } = {}) => {
    const { x = 110, y = 172, max = W - 2 * x } = o
    // All lines of a title are as large as the longest one allows.
    const size = Math.min(o.size ?? 92, ...lines.map(l => ((o.size ?? 92) * max) / pen.width(l, { size: o.size ?? 92, weight: 800 }))), gone = 1 - clamp((t - till + 0.3) / 0.3)
    lines.forEach((l, i) => pen.come(grow(t, from + i * 0.14, 0.7) * gone, () => pen.text(l, x, y + i * size * 1.1, { size, weight: 800 }), 34))
  }

  /** The list on paper. It stands large in the middle of the film's first bars and then goes to
   *  the left, where its rows are ticked off as the goods come in. */
  function list(l: Lang, t: number) {
    const w = WORDS[l], k = ease((t - AT.truck + 0.7) / 1.3), leave = 1 - ease((t - AT.axle + 0.35) / 0.6)
    if (leave <= 0) return
    const rows = SAMPLES[0].rows, wide = mix(1010, 560, k), x = mix(800, 110, k) - (1 - leave) * 760, high = mix(104, 84, k), y0 = mix(238, 330, k) + (1 - grow(t, 0.2, 0.8)) * 60
    const small = mix(40, 34, k), cols = [mix(38, 24, k), mix(505, 1000, k), mix(790, 1000, k), wide - mix(38, 24, k)]
    c.save()
    c.globalAlpha = grow(t, 0.2, 0.6)
    pen.box(x, y0, wide, high * (rows.length + 0.78), PAPER)
    c.save()
    c.beginPath(); c.rect(x, y0, wide, high * 7); c.clip()
    const headY = y0 + high * 0.52
    pen.text(w.head[0], x + cols[0], headY, { size: small * 0.86, weight: 600, color: ACCENT })
    c.globalAlpha *= 1 - clamp(k * 5)
    pen.text(w.head[1], x + cols[1], headY, { size: small * 0.86, weight: 600, color: ACCENT })
    pen.text(w.head[2], x + cols[2], headY, { size: small * 0.86, weight: 600, color: ACCENT })
    c.globalAlpha = grow(t, 0.2, 0.6)
    pen.text(w.head[3], x + cols[3], headY, { size: small * 0.86, weight: 600, color: ACCENT, align: 'right' })
    lang.value = l
    rows.forEach((r, i) => {
      const top = y0 + high * (0.78 + i), a = grow(t, 0.9 + i * (BEAT / 2), 0.4), base = top + high * 0.64
      pen.rule(x, top, x + wide, top)
      if (a <= 0) return
      c.save()
      c.globalAlpha *= a
      c.translate((1 - a) * -30, 0)
      const sq = small * 0.86
      c.fillStyle = INKS[i]; c.fillRect(x + cols[0], base - sq * 0.86, sq, sq); c.strokeStyle = INK; c.lineWidth = 1.5; c.strokeRect(x + cols[0], base - sq * 0.86, sq, sq)
      pen.text(r[0][l], x + cols[0] + sq * 1.5, base, { size: small, weight: 700, color: INK, max: mix(420, 300, k) })
      c.globalAlpha *= 1 - clamp(k * 5)
      pen.text(r[1].map(v => num(v / 10)).join(' × '), x + cols[1], base, { size: small, weight: 500, narrow: true, color: SOFT })
      pen.text(num(r[2]), x + cols[2], base, { size: small, weight: 500, narrow: true, color: SOFT })
      c.restore()
      // How many of this row are in: counted block by block as they land.
      const inside = Math.round(groups.reduce((s, g, n) => s + (g.item === i ? count(g) * scene.done(n, t) : 0), 0)), going = t > AT.load + 0.6, all = going && inside >= r[3]
      c.save()
      c.globalAlpha *= a
      const tick = all ? small * 1.25 : 0
      pen.text(num(going ? inside : r[3]), x + cols[3] - tick, base, { size: small * 1.12, weight: 800, narrow: true, color: all ? GOOD : INK, align: 'right' })
      if (all) pen.tick(x + cols[3] - small * 0.86, base - small * 0.76, small * 0.86, GOOD)
      c.restore()
    })
    c.restore()
    c.restore()
  }

  /** The loading order as a strip, block after block, as the program shows it. */
  function strip(l: Lang, t: number) {
    const a = grow(t, AT.load, 0.6) * (1 - clamp((t - AT.axle + 0.4) / 0.4))
    if (a <= 0) return
    const x0 = 110, x1 = W - 110, y = 972, high = 46
    c.save()
    c.globalAlpha = a
    let x = x0
    const inside = groups.reduce((s, g, n) => s + count(g) * scene.done(n, t), 0), volume = groups.reduce((s, g, n) => s + count(g) * size(g) * scene.done(n, t), 0)
    groups.forEach((g, n) => {
      const w = (count(g) / total) * (x1 - x0), d = scene.done(n, t)
      c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(x + 1.5, y, w - 3, high)
      c.fillStyle = INKS[items[g.item].color]; c.fillRect(x + 1.5, y, (w - 3) * d, high)
      x += w
    })
    c.strokeStyle = PAPER; c.lineWidth = 3; c.strokeRect(x0 - 5, y - 6, x1 - x0 + 10, high + 12)
    lang.value = l
    const share = (volume / f.load.volume) * 100, shown = inside >= total ? stats.fill * 100 : share, w = WORDS[l]
    const right = x1 + 4, big = { size: 150, weight: 800, narrow: true, align: 'right' as const }
    const after = pen.width(` ${w.full}`, { size: 50, weight: 700 })
    pen.text(` ${w.full}`, right, 190, { size: 50, weight: 700, align: 'right' })
    const per = num(shown, 1, true)
    pen.text(l === 'en' ? `${per}%` : l === 'de' ? `${per} %` : `%${per}`, right - after - 4, 190, big)
    pen.text(`${num(Math.round(inside))} ${w.pieces}`, right, 262, { size: 58, weight: 700, narrow: true, align: 'right', color: '#dfe6ff' })
    c.restore()
  }

  function axles(l: Lang, t: number) {
    const w = WORDS[l], from = AT.axle + 1.1, gone = 1 - clamp((t - AT.wait + 0.35) / 0.35), all = stats.axles.filter(a => a.group in w.axles)
    lang.value = l
    all.forEach((a, i) => {
      const k = grow(t, from + i * BEAT, 0.6) * gone
      if (k <= 0) return
      const wheels = scene.stage.layout.wheels, near = wheels.filter(o => Math.abs(o.x - a.x / 1000) < 2.2), x3 = near.reduce((s, o) => s + o.x, 0) / near.length
      const [x, y] = scene.point([x3, 0, -scene.stage.layout.bed]), wide = 440, high = 226, top = 798, left = clamp([110, 590, 1180][i], 60, W - wide - 60)
      c.save()
      c.globalAlpha = k
      c.strokeStyle = PAPER; c.lineWidth = 4
      c.beginPath(); c.moveTo(x, y + 14); c.lineTo(x, mix(y + 14, top - 34, k)); c.lineTo(clamp(x, left + 40, left + wide - 40), mix(y + 14, top, k)); c.stroke()
      c.fillStyle = PAPER; c.beginPath(); c.arc(x, y + 14, 8, 0, 7); c.fill()
      pen.box(left, top, wide, high)
      pen.text(w.axles[a.group as keyof typeof w.axles], left + 26, top + 54, { size: 40, weight: 600, color: ACCENT, max: wide - 52 })
      const g = land((t - from - i * BEAT - 0.15) / 1.1), s = `${num((a.load / 1000) * g, 1, true)} t`
      pen.text(s, left + 26, top + 136, { size: 84, weight: 800, narrow: true, color: INK })
      pen.text(w.limit(num(a.max / 1000, 1, true)), left + wide - 26, top + 132, { size: 42, weight: 600, narrow: true, color: SOFT, align: 'right' })
      const long = wide - 52, full = a.max * 1.12
      c.fillStyle = RULE; c.fillRect(left + 26, top + 166, long, 26)
      c.fillStyle = ACCENT; c.fillRect(left + 26, top + 166, (long * a.load * g) / full, 26)
      c.fillStyle = INK; c.fillRect(left + 26 + (long * a.max) / full - 3, top + 156, 6, 46)
      c.restore()
    })
  }

  function braking(l: Lang, t: number) {
    const w = WORDS[l], s = f.stop, a = grow(t, AT.wait, 0.5) * (1 - clamp((t - AT.out + 0.35) / 0.35)), u = t - AT.brake
    lang.value = l
    c.save()
    c.globalAlpha = a
    // The stop is felt: the picture gives a little at the moment the load hits the wall.
    const jolt = u > hit && u < hit + 0.5 ? Math.sin((u - hit) * 55) * 9 * (1 - (u - hit) / 0.5) : 0
    c.save()
    c.beginPath(); c.rect(0, 0, W / 2, H); c.clip()
    c.drawImage(brake.pictures[0], jolt, 0)
    c.restore()
    c.drawImage(brake.pictures[1], W / 2, 0)
    pen.rule(W / 2, 252, W / 2, H, PAPER, 5)
    title([w.wait(num(s.speed))], AT.wait + 0.1, AT.out, t, { size: 92, y: 150 })
    pen.come(grow(t, AT.wait + 0.5, 0.6), () => pen.text(w.waitMore(num(s.pallets), num(s.tonnes)), 112, 216, { size: 46, weight: 500, color: '#dfe6ff' }))
    pen.come(grow(t, AT.wait + 0.8, 0.6), () => {
      const wide = pen.width(w.simulated, { size: 40, weight: 600 }) + 40
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2.5; c.strokeRect(W - 110 - wide, 112, wide, 62)
      pen.text(w.simulated, W - 130, 156, { size: 40, weight: 600, align: 'right' })
    })
    ;[[w.loose, 480, STRAP], [w.tied(num(s.straps)), 1440, PAPER]].forEach(([word, x], i) => pen.come(grow(t, AT.wait + 0.7 + i * BEAT, 0.6), () => pen.text(word as string, x as number, 938, { size: 72, weight: 800, align: 'center' })))
    ;[[w.slid, 480, BAD, hit + 0.15], [w.held, 1440, GOOD, long - 0.3]].forEach(([word, x, color, after]) => pen.come(grow(u, after as number, 0.45), () => {
      const wide = Math.min(840, pen.width(word as string, { size: 48, weight: 700 }) + 60)
      pen.box((x as number) - wide / 2, 962, wide, 78)
      pen.text(word as string, x as number, 1017, { size: 48, weight: 700, color: color as string, align: 'center', max: wide - 40 })
    }))
    c.restore()
  }

  function papersOut(l: Lang, t: number) {
    const w = WORDS[l], p = papers[l], gone = 1 - clamp((t - AT.end + 0.35) / 0.35), u = t - AT.out
    if (gone <= 0) return
    c.save()
    c.globalAlpha = gone
    title(w.out, AT.out + 0.15, AT.end, t, { y: 430, size: 88, max: 690 })
    pen.come(grow(t, AT.out + 0.9, 0.7), () => pen.text(w.outMore, 112, 610, { size: 44, weight: 500, color: '#dfe6ff', max: 680 }))
    // The sheets of the report, one behind the other.
    p.report.forEach((im, i) => {
      const k = grow(t, AT.out + 0.5 + (1 - i) * BEAT, 0.9), high = 800, wide = (im.width / im.height) * high, x = i ? 1278 : 1330, y = i ? 176 : 104
      if (k <= 0) return
      c.save()
      c.globalAlpha *= clamp(k * 1.5)
      c.translate((1 - k) * 220, 0)
      c.shadowColor = 'rgba(5,15,74,.45)'; c.shadowBlur = 40; c.shadowOffsetY = 16
      c.fillStyle = PAPER; c.fillRect(x, y, wide, high)
      c.shadowColor = 'transparent'
      c.drawImage(im, x, y, wide, high)
      c.restore()
    })
    // The phone of the loader, one block further with every tap.
    const k = grow(t, AT.out + 0.3, 0.9), step = TAPS.filter(s => u >= s).length, im = p.dock[step], pw = 420, ph = (im.height / im.width) * pw, px = 836, py = (H - ph) / 2 + (1 - k) * 320
    if (k > 0) {
      c.save()
      c.globalAlpha *= clamp(k * 1.6)
      c.shadowColor = 'rgba(5,15,74,.5)'; c.shadowBlur = 50; c.shadowOffsetY = 20
      c.fillStyle = INK; c.beginPath(); c.roundRect(px - 16, py - 16, pw + 32, ph + 32, 44); c.fill()
      c.shadowColor = 'transparent'
      c.beginPath(); c.roundRect(px, py, pw, ph, 30); c.clip()
      const turn = ease((u - TAPS[step - 1]) / 0.35)
      if (step > 0 && turn < 1) { c.drawImage(p.dock[step - 1], px - turn * pw, py, pw, ph); c.drawImage(im, px + (1 - turn) * pw, py, pw, ph) } else c.drawImage(im, px, py, pw, ph)
      c.restore()
    }
    c.restore()
  }

  /** The two cartons slide into the gaps of the letter, as they do in the program's mark. */
  function ending(l: Lang, t: number) {
    const w = WORDS[l], u = t - AT.end
    const s = 150 / 44, x = 112, y = 250, k = grow(t, AT.end + 0.2, 0.7)
    // The vehicle fades towards the words.
    const g = c.createLinearGradient(0, 0, 1150, 0); g.addColorStop(0, BACK); g.addColorStop(0.62, 'rgba(31,63,200,.86)'); g.addColorStop(1, 'rgba(31,63,200,0)'); c.fillStyle = g; c.fillRect(0, 0, 1150, H)
    pen.come(k, () => {
      c.save(); c.translate(x, y); c.scale(s, s)
      c.fillStyle = PAPER; c.fill(new Path2D(LETTER))
      c.fillStyle = '#d99a4e'
      CARTONS.forEach((b, i) => { const e = land((u - 0.8 - i * BEAT) / 0.6); if (e > 0) { c.save(); c.globalAlpha *= clamp(e * 2); c.fillRect(b.x + b.from * (1 - e) * 60, b.y, CARTON.w, CARTON.h); c.restore() } })
      c.restore()
      pen.text(NAME, x + 128, y + 132, { size: 172, weight: 800 })
    })
    title([w.end], AT.end + 1.6, AT.over + 1, t, { y: 520, size: 62, max: 900 })
    pen.come(grow(t, AT.end + 2, 0.7), () => pen.text(w.endMore, x, 588, { size: 42, weight: 500, color: '#dfe6ff', max: 900 }))
    pen.come(grow(t, AT.end + 2.6, 0.7), () => {
      const site = SITE.replace(/^https?:\/\//, '').replace(/\/$/, ''), wide = Math.min(1000, pen.width(site, { size: 50, weight: 700 }) + 68)
      pen.box(x, 660, wide, 96)
      pen.text(site, x + 34, 725, { size: 50, weight: 700, color: ACCENT, max: wide - 60 })
    })
    pen.come(grow(t, AT.end + 3.1, 0.7), () => {
      pen.text(SOURCE.replace('https://', ''), x, 832, { size: 40, weight: 600 })
      pen.text(w.free, x, 890, { size: 36, weight: 500, color: '#dfe6ff', max: 900 })
    })
  }

  function draw(t: number, l: Lang) {
    lang.value = l
    c.globalAlpha = 1
    c.fillStyle = BACK
    c.fillRect(0, 0, W, H)
    if (t < AT.truck + 0.8) pen.grid(0.16 * (1 - ease((t - AT.truck + 0.4) / 1)) * grow(t, 0, 0.6), t * 14)
    if (t >= AT.truck - 0.4 && t < AT.wait) {
      c.globalAlpha = ease((t - AT.truck + 0.4) / 1.1) * (1 - clamp((t - AT.wait + 0.3) / 0.3))
      c.drawImage(scene.stage.canvas, 0, 0)
      c.globalAlpha = 1
    }
    if (t < AT.axle + 0.6) list(l, t)
    title(WORDS[l].list, 0.1, AT.truck - 0.1, t, { y: 480, size: 88 })
    title([WORDS[l].truck], AT.truck + 0.3, AT.load - 0.1, t)
    title(WORDS[l].fits, AT.load + 0.1, AT.axle - 0.1, t, { size: 78, y: 158 })
    strip(l, t)
    if (t >= AT.axle - 0.2 && t < AT.wait) { title(WORDS[l].axle, AT.axle + 0.2, AT.wait, t, { size: 78, y: 158 }); axles(l, t) }
    if (t >= AT.wait && t < AT.out) braking(l, t)
    if (t >= AT.out - 0.1 && t < AT.end) { pen.grid(0.16 * grow(t, AT.out, 0.6) * (1 - ease((t - AT.end + 0.5) / 0.5)), t * 14); papersOut(l, t) }
    if (t >= AT.end - 0.4) {
      c.globalAlpha = ease((t - AT.end + 0.4) / 1.2)
      c.drawImage(scene.stage.canvas, 0, 0)
      c.globalAlpha = 1
      if (t >= AT.end) ending(l, t)
    }
    // The last picture goes out to the plain ground.
    if (t > AT.over - 0.5) { c.globalAlpha = ease((t - AT.over + 0.5) / 0.5); c.fillStyle = BACK; c.fillRect(0, 0, W, H); c.globalAlpha = 1 }
  }

  /** A still for the head of the README and for links in chats: name, one line, the loaded trailer.
   *  `share` is its height for a width of 1. */
  function cover(l: Lang, share: number) {
    // A taller picture gets more room around the words, not larger words.
    const all = W * share, high = Math.min(all, 700), mid = H / 2, w = WORDS[l], s = (high * 0.24) / 44, x = 120
    lang.value = l
    scene.arrive(100)
    scene.shoot({ t: 0, az: 40, el: 19, fov: 24, box: WHOLE, left: 800, top: (H - high) / 2 + high * 0.1, bottom: (H - high) / 2 + high * 0.1 })
    c.globalAlpha = 1
    c.drawImage(scene.stage.canvas, 0, 0)
    const g = c.createLinearGradient(0, 0, 900, 0); g.addColorStop(0, BACK); g.addColorStop(0.6, 'rgba(31,63,200,.8)'); g.addColorStop(1, 'rgba(31,63,200,0)'); c.fillStyle = g; c.fillRect(0, 0, 900, H)
    const top = mid - high * 0.27
    c.save(); c.translate(x, top); c.scale(s, s); c.fillStyle = PAPER; c.fill(new Path2D(LETTER)); c.fillStyle = '#d99a4e'; for (const b of CARTONS) c.fillRect(b.x, b.y, CARTON.w, CARTON.h); c.restore()
    pen.text(NAME, x + 28 * s + high * 0.045, top + high * 0.212, { size: high * 0.275, weight: 800 })
    pen.text(w.end, x, top + high * 0.4, { size: high * 0.082, weight: 700, max: 900 })
    pen.text(w.endMore, x, top + high * 0.5, { size: high * 0.058, weight: 500, color: '#dfe6ff', max: 860 })
    const out2 = Object.assign(document.createElement('canvas'), { width: W, height: Math.round(all) })
    out2.getContext('2d')!.drawImage(out, 0, -(H - all) / 2)
    return out2.toDataURL('image/jpeg', 0.9)
  }

  return {
    cover, frames: Math.round(AT.over * FPS), fps: FPS,
    /** For the music: when blocks land, when the load hits the wall. */
    cues: { at: AT, taps: TAPS.map(s => AT.out + s), blocks: scene.starts.map((s, i) => ({ t: s + LAND, n: count(groups[i]) })), hit: AT.brake + hit, brake: long, axles: 3 },
    facts: { pieces: total, fill: stats.fill, groups: groups.length, axles: stats.axles, straps: f.stop.straps, long, hit },
    /** Picture `i` in every language, as data addresses. */
    frame(i: number, type = 'image/jpeg', quality = 0.95) {
      const t = i / FPS
      behind(t)
      return LANGS.map(l => { draw(t, l); return out.toDataURL(type, quality) })
    },
  }
}

declare global { interface Window { film: ReturnType<typeof begin> } }
window.film = begin()

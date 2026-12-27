// The braking test as a whole: what is asked, the runs that are computed for it, and the
// moment that is on the stage. The panel shows it, the player puts it on the stage.
import { computed, effect, signal, untracked } from '@preact/signals'
import type { VehiclePlan } from '../model'
import { busy, playing, step, stopSearch, vehicle } from '../state/plan'
import { shown, type Shown } from '../state/stage'
import { doc } from '../state/doc'
import { drive, type Drive, type Move } from './drive'
import { asking, choices, consult, instead, lashed, under, usable, type Lashed, type Remedy } from './lashed'
import { MOVED, type Found } from './measure'
import type { Recording } from './sim'
import { MOST, setupOf, type Ground, type Options, type Pieces, type Setup } from './setup'
import type { Tell } from './worker'

/** Without straps, with straps, and with what the calculation says would hold where straps
 *  over the top are not enough. */
export type Which = 'loose' | 'tied' | 'held'
export const RUNS: Which[] = ['loose', 'tied', 'held']

export interface Ask {
  move: Move
  acc: number
  speed: number
  /** null: what the securing calculation or, without one, vehicle and load suggest. */
  ground: Ground | null
  straps: number | null
  tension: number | null
}

/** EN 12195-1:2010, road: 0.8 g forwards, 0.5 g to the sides and backwards. The speeds only
 *  decide how long it lasts. */
export const USUAL: Record<Move, { acc: number; speed: number }> = {
  brake: { acc: 0.8, speed: 80 }, left: { acc: 0.5, speed: 50 }, right: { acc: 0.5, speed: 50 }, start: { acc: 0.5, speed: 40 },
}
export const LIMITS = { acc: [0.1, 1.2], speed: [20, 90], straps: [0, 40], tension: [50, 1000] } as const

export const ask = signal<Ask>({ move: 'brake', ...USUAL.brake, ground: null, straps: null, tension: null })

const ground = computed(() => ask.value.ground), tension = computed(() => ask.value.tension)
/** The calculation goes along with plan, choices and the floor tried here while this is on. */
export const follow = () => consult(() => ({ ground: ground.value, tension: tension.value }))

/** Without a calculation: at least one strap over the load for every 4 tonnes,
 *  never a single one. */
export const usualStraps = (p: VehiclePlan) => (p.groups.length ? Math.max(2, Math.ceil(p.stats.weight / 4000)) : 0)

/** What the test will work with. */
export function optionsOf(s: Shown, a: Ask = ask.value): Options {
  const l = lashed.value, { move, acc, speed } = a, straps = a.straps ?? Math.min(l ? usable(l) : usualStraps(s.plan), LIMITS.straps[1])
  const o = under(s.type, s.plan.groups, choices(doc.value.securing, a), l, straps)
  return { ...o, move, acc, speed, ground: a.ground ?? o.ground, tension: a.tension ?? o.tension }
}

export interface Run {
  options: Options
  setup: Setup
  pieces: Pieces
  rec: Recording | null
  found: Found | null
}
export interface Test {
  shown: Shown
  /** Those of the load under straps; the manoeuvre is the same in all runs. */
  options: Options
  drive: Drive
  /** What the calculation said when the test began. */
  lashed: Lashed | null
  loose: Run
  /** null when no straps were asked for. */
  tied: Run | null
  held: Run | null
  /** What holds instead by the calculation, and which of it `held` shows; null while it is
   *  looked for, empty where straps are enough or nothing helps. */
  remedies: Remedy[] | null
  remedy: number
}

/** The run that can be watched: the chosen one as soon as it is computed. */
export const onStage = (t: Test, w: Which): Run => (t[w]?.rec ? t[w]! : t.loose)

export type Trouble = 'many' | 'broken' | 'failed' | 'changed'

/** The test that is computed or on show. */
export const test = signal<Test | null>(null)
export const trouble = signal<Trouble | null>(null)
/** Waiting for the newest plan to reach the stage. */
export const waiting = signal(false)
export const parts = signal<Record<Which, number>>({ loose: 0, tied: 0, held: 0 })
/** The film opens with the load that nobody secured. */
export const ready = computed(() => !!test.value?.loose.rec)
/** Share of the computing that is done until then. */
export const progress = computed(() => parts.value.loose)

export const which = signal<Which>('loose')
export const time = signal(0)
export const rolling = signal(false)
export const slow = signal(false)

let workers: Partial<Record<Which, Worker>> = {}, job = 0
/** A run somebody waits for: the film changes to it as soon as it is there. */
let wanted: Which = 'loose'

/** Mistakes in the plan that would make bodies burst apart. */
export const unsound = (p: VehiclePlan) => p.stats.issues.some(i => i.severity === 'error' && (i.code === 'overlap' || i.code === 'outside' || i.code === 'blocked'))

/** Waits until something is true, but not for ever. */
const until = (there: () => boolean, most = Infinity) => new Promise<void>(done => {
  if (untracked(there)) { done(); return }
  let off = () => {}
  const end = () => { clearTimeout(late); off(); done() }, late = most < Infinity ? setTimeout(end, most) : undefined
  off = effect(() => { if (there()) queueMicrotask(end) })
})

export async function start() {
  close()
  const mine = ++job
  trouble.value = null
  waiting.value = true
  // The search would replace the plan under the running test.
  stopSearch()
  playing.value = false
  step.value = Infinity
  // The plan on the stage, once no newer one is on its way there, and the straps for it. Goods
  // that have only just been changed still get their first plan.
  await until(() => !busy.value && (!vehicle.value || shown.value?.plan === vehicle.value), 20_000)
  await until(() => !asking.value, 3000)
  if (mine !== job) return
  waiting.value = false
  const s = shown.peek()
  if (!s?.plan.groups.length) return
  if (unsound(s.plan)) { trouble.value = 'broken'; return }
  const options = untracked(() => optionsOf(s)), tied = prepare(s, options)
  if (tied.setup.bodies.length > MOST) { trouble.value = 'many'; return }
  // Both runs are the same but for the straps.
  const loose = { ...tied, options: { ...options, straps: 0 }, setup: { ...tied.setup, straps: [], profiles: [] } }
  parts.value = { loose: 0, tied: 0, held: 0 }
  time.value = 0
  wanted = 'loose'
  test.value = { shown: s, options, drive: drive(options.move, options.acc, options.speed), lashed: lashed.peek(), loose, tied: options.straps ? tied : null, held: null, remedies: null, remedy: 0 }
  // Small machines compute one after the other.
  const many = (navigator.hardwareConcurrency || 4) >= 4, first = compute('loose', loose)
  if (!many) await first
  const second = options.straps && mine === job ? compute('tied', tied) : null
  if (!many) await second
  await until(() => mine !== job || !test.value || !!instead.value)
  if (mine !== job) return
  test.value = { ...test.peek()!, remedies: instead.peek()! }
  hold(0, false)
}

const prepare = (s: Shown, options: Options): Run => ({ options, ...setupOf(s.type, s.load.items, s.plan.groups, options), rec: null, found: null })

/** Computes the load with one of the remedies; the film goes to it when it was asked for. */
export function hold(n: number, asked = true) {
  const t = test.peek(), r = t?.remedies?.[n]
  if (!t || !r) return
  if (asked) wanted = 'held'
  if (t.held && t.remedy === n) { if (asked && t.held.rec) which.value = 'held'; return }
  const { move, acc, speed } = t.options, run = prepare(t.shown, { ...under(t.shown.type, t.shown.plan.groups, r.choices, r.lashed, r.lashed.count), move, acc, speed })
  workers.held?.terminate()
  parts.value = { ...parts.peek(), held: 0 }
  if (which.peek() === 'held') which.value = 'loose'
  test.value = { ...t, held: run, remedy: n }
  compute('held', run)
}

function compute(w: Which, run: Run) {
  const mine = job
  return new Promise<void>(done => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), old = () => mine !== job || workers[w] !== worker
    workers[w] = worker
    const fail = (m: string) => { if (old()) return; console.error('braking test:', m); close(); trouble.value = 'failed' }
    worker.onerror = e => fail(e.message || 'worker')
    worker.onmessage = (e: MessageEvent<Tell>) => {
      const m = e.data
      if (old()) return
      if (m.type === 'progress') { parts.value = { ...parts.peek(), [w]: m.part }; return }
      worker.terminate()
      done()
      if (m.type === 'failed') { fail(m.message); return }
      if (m.type === 'fetched') return
      parts.value = { ...parts.peek(), [w]: 1 }
      test.value = { ...test.peek()!, [w]: { ...run, rec: m.rec, found: m.found } }
      // It can be watched while the others are still being computed.
      if (w === wanted) { which.value = w; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) play() }
    }
    worker.postMessage(run.setup)
  })
}

let ahead = false
/** Fetches the engine when the tab is opened, so that the test also runs without internet for
 *  whoever has only looked at it. The worker of the offline copy keeps what passes it, so it
 *  has to be in charge first. Not where the reader asks to save data. */
export async function fetchAhead() {
  const sw = navigator.serviceWorker
  if (ahead || !sw || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
  ahead = true
  await sw.ready
  if (!sw.controller) await new Promise(r => sw.addEventListener('controllerchange', r, { once: true }))
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  // Without a connection it is asked again when the tab is opened the next time.
  const done = (kept: boolean) => { worker.terminate(); ahead = kept }
  worker.onmessage = (e: MessageEvent<Tell>) => done(e.data.type === 'fetched')
  worker.onerror = e => { e.preventDefault(); done(false) }
  worker.postMessage(null)
}

/** Ends the test, running or finished, and gives the stage back. */
export function close() {
  job++
  for (const w of Object.values(workers)) w.terminate()
  workers = {}
  waiting.value = false
  rolling.value = false
  test.value = null
}

// Another plan on the stage ends the test. New names or colours of the same plan do not.
const kinds = (s: Shown) => s.load.items.map(i => i.kind).join()
effect(() => {
  const s = shown.value, t = test.peek()
  if (!t || s === t.shown) return
  if (s && s.plan === t.shown.plan && kinds(s) === kinds(t.shown)) { test.value = { ...t, shown: s }; return }
  close()
  trouble.value = 'changed'
})

// ------------------------------------------------------------------ playing

export const length = computed(() => (ready.value ? test.value!.drive.time : 0))

export function play() {
  playing.value = false
  step.value = Infinity
  if (time.peek() >= length.peek() - 1e-3) time.value = 0
  rolling.value = true
}
export const seek = (t: number) => { playing.value = false; step.value = Infinity; time.value = Math.min(length.peek(), Math.max(0, t)) }

effect(() => {
  if (!rolling.value) return
  let last = performance.now(), frame = 0
  const roll = (now: number) => {
    // Real time, whatever the picture rate is; a page that slept does not leap.
    const t = time.peek() + (Math.min(0.25, Math.max(0, now - last) / 1000)) * (slow.peek() ? 0.25 : 1)
    last = now
    if (t >= length.peek()) { time.value = length.peek(); rolling.value = false; return }
    time.value = t
    frame = requestAnimationFrame(roll)
  }
  frame = requestAnimationFrame(roll)
  return () => cancelAnimationFrame(frame)
})

// ------------------------------------------------------------------ results

/** Pieces that left their place at any time. */
export const shifted = (r: Run) => r.setup.bodies.reduce((a, b, i) => a + (r.found!.way[i] > MOVED ? b.n : 0), 0)

export interface Mover {
  group: number
  item: number
  /** Pieces of the block that moved, and all of them. */
  moved: number
  of: number
  /** The one that went farthest: its number on the stage, its way in metres, when it began. */
  piece: number
  way: number
  since: number
}

/** The blocks whose pieces went farthest. */
export function movers(t: Test, r: Run, most = 6): Mover[] {
  if (!r.found) return []
  const { way, since } = r.found, { body, group } = r.pieces, list = new Map<number, Mover>()
  for (let i = 0; i < body.length; i++) {
    const b = body[i], g = group[i], w = way[b]
    let m = list.get(g)
    if (!m) list.set(g, (m = { group: g, item: t.shown.plan.groups[g].item, moved: 0, of: 0, piece: i, way: w, since: since[b] }))
    m.of++
    if (w > MOVED) m.moved++
    if (w > m.way) Object.assign(m, { piece: i, way: w, since: since[b] })
  }
  return [...list.values()].filter(m => m.moved).sort((a, b) => b.way - a.way).slice(0, most)
}

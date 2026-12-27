// What the film shows is worked out, not drawn by hand: the plan by the program's planner, axle
// loads and straps by its engine, the emergency stop by its braking test.
import init, * as wasm from '../../../web/src/engine/pkg/loadplan.js'
import start, { LoadPlanner } from '../../../web/src/engine/pkg/planner.js'
import { demo } from '../../../web/src/data/demo'
import { LEGAL, RULES } from '../../../web/src/data/rules'
import { underLaw } from '../../../web/src/data/legal'
import type { Group, Load, Plan, Stats, Vec3, Vehicle } from '../../../web/src/model'
import { drive } from '../../../web/src/physics/drive'
import { read, under } from '../../../web/src/physics/lashed'
import { measure } from '../../../web/src/physics/measure'
import { setupOf, type Setup } from '../../../web/src/physics/setup'
import { FPS, POSE, type Recording } from '../../../web/src/physics/sim'
import type { Tell } from '../../../web/src/physics/worker'
import { vehicle } from '../../../web/src/site/calc/fleet'
import type { Doc, Goods } from '../../../web/src/state/doc'
import { lashable, type Securing } from '../../../web/src/ui/lashing/answer'

const call = <T>(name: string, ...args: unknown[]): T => {
  const f = (wasm as unknown as Record<string, (...a: unknown[]) => unknown>)[name]
  const out = f(...args.map(a => (typeof a === 'object' && a !== null ? JSON.stringify(a) : a)))
  return (typeof out === 'string' && /^[[{"]/.test(out) ? JSON.parse(out) : out) as T
}

const record = (setup: Setup) => new Promise<Recording>((done, fail) => {
  const worker = new Worker(new URL('../../../web/src/physics/worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = e => fail(new Error(e.message || 'worker'))
  worker.onmessage = (e: MessageEvent<Tell>) => {
    const m = e.data
    if (m.type !== 'done' && m.type !== 'failed') return
    worker.terminate()
    if (m.type === 'failed') fail(new Error(m.message))
    else done(m.rec)
  }
  worker.postMessage(setup)
})

/** A film must not say what the engine does not bear out. */
function need(truth: unknown, what: string): asserts truth {
  if (!truth) throw new Error(`the engine does not bear out the film: ${what}`)
}

export interface Loaded { doc: Doc; vehicle: Vehicle; items: Goods[]; groups: Group[]; stats: Stats; volume: number }

/** The sample shipment of the program. A fixed number of tries, so that every browser that draws
 *  a part of the film arrives at the same plan. */
const TRIES = 40_000
function sample(): Loaded {
  const doc = demo(), v = underLaw(doc.fleet[0].vehicle, LEGAL)
  const load: Load = { name: '', items: doc.items, stops: doc.stops, fleet: [{ vehicle: v, count: null, cost: 1 }], rules: doc.rules }
  const planner = new LoadPlanner(JSON.stringify(load), 0)
  for (;;) { const [, phase, , tries] = planner.step(0); if (phase === 2 || tries >= TRIES) break }
  const plan = JSON.parse(planner.plan()!) as Plan
  planner.free()
  need(plan.vehicles.length === 1 && !plan.left.length, 'one vehicle takes the whole sample')
  const [one] = plan.vehicles, all = doc.items.reduce((a, i) => a + i.qty, 0)
  need(one.stats.pieces === all && !one.stats.issues.length, 'every piece is loaded and the checker finds nothing')
  need(one.stats.axles.every(a => !a.max || a.load <= a.max), 'every axle is within its limit')
  return { doc, vehicle: v, items: doc.items, groups: one.groups, stats: one.stats, volume: v.inner.reduce((a, b) => a * b, 1) / 1e9 }
}

export interface Stop { vehicle: Vehicle; items: Goods[]; groups: Group[]; straps: number; /** Seconds after the brakes when the first pallet of the loose load meets the front wall. */ hit: number; pallets: number; tonnes: number; speed: number; test: unknown; loose: { rec: Recording }; tied: { rec: Recording } }

/** Sixteen pallets that do not stand against the front wall, braked from 80 km/h without straps
 *  and with those the securing calculation asks for. */
async function braking(): Promise<Stop> {
  const v = vehicle('semi-tente-136'), size: Vec3 = [1200, 800, 1400], rows = 8, weight = 250, speed = 80, acc = 0.8
  const items: Goods[] = [{ id: 'p', name: '', size, weight, qty: rows * 2, color: 0, kind: 'pallet', turn: 'upright', topLoad: 0, floorOnly: true, stop: 0 }]
  const groups: Group[] = [{ item: 0, pos: [1600, 40, 0], unit: [800, 1200, size[2]], n: [rows, 2, 1] }]
  const load: Load = { name: '', items, stops: [], fleet: [{ vehicle: v, count: 1, cost: 0 }], rules: { ...RULES } }
  const stats: Stats = { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0], axles: [], issues: [] }
  const answer = await call<Securing>('securing', load, { fleet: 0, groups, stats }, {}), calc = read(answer)
  need(calc && !calc.bear && lashable(answer.states[0], answer.pairs), 'straps over the top hold the pallets')
  const options = { ...under(v, groups, {}, calc, calc.count), move: 'brake' as const, acc, speed }
  const tied = setupOf(v, items, groups, options), loose = { ...tied, setup: { ...tied.setup, straps: [], profiles: [] } }
  const run = async (r: typeof tied) => { const rec = await record(r.setup); return { ...r, rec, found: measure(r.setup, rec) } }
  const [a, b] = [await run(loose), await run(tied)]
  need(a.found.moved.at(-1) === rows * 2 && b.found.moved.at(-1) === 0, 'without straps every pallet slides, with them none')
  // Seven numbers a body: x first. The front wall stands at x = 0.
  const n = a.setup.bodies.length, half = a.setup.bodies.map(b => b.d[0] / 2)
  let hit = -1
  for (let k = 0; k < a.rec.frames && hit < 0; k++) if (half.some((h, i) => a.rec.poses[(k * n + i) * POSE] - h < 0.03)) hit = k / FPS
  need(hit > 0, 'the loose load reaches the front wall')
  return { vehicle: v, items, groups, straps: calc.count, hit, pallets: rows * 2, tonnes: (rows * 2 * weight) / 1000, speed, loose: a, tied: b, test: { shown: { load: { items }, plan: { groups } }, loose: a, tied: b, options: { move: 'brake', acc }, drive: drive('brake', acc, speed) } }
}

export async function facts() {
  await Promise.all([init(), start()])
  return { load: sample(), stop: await braking() }
}
export type Facts = Awaited<ReturnType<typeof facts>>

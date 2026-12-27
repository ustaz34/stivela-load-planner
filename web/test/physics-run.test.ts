import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item, Vehicle, VehiclePlan } from '../src/model'
import type { GoodsLoad } from '../src/state/doc'
import type { Setup } from '../src/physics/setup'
import type { Tell } from '../src/physics/worker'

// The page around the test, as far as it is needed: workers that answer when told to.
class FakeWorker {
  static all: FakeWorker[] = []
  onmessage: ((e: { data: Tell }) => void) | null = null
  onerror: ((e: { message: string }) => void) | null = null
  setup: Setup | null = null
  dead = false
  constructor() { FakeWorker.all.push(this) }
  postMessage(s: Setup) { this.setup = s }
  terminate() { this.dead = true }
  tell(data: Tell) { this.onmessage?.({ data }) }
  /** Every body moved by `way` metres after one second. */
  finish(way = 0) {
    const n = this.setup!.bodies.length, f = 100, count = () => new Uint32Array(f)
    this.tell({
      type: 'done', rec: { frames: f, from: 10, poses: new Float32Array(f * n * 7), panels: new Float32Array(f * this.setup!.panels.length), straps: new Float32Array(0) },
      found: { moved: count(), tipped: count(), left: count(), off: count(), way: new Float32Array(n).map((_, i) => way * (i + 1)), since: new Float32Array(n).fill(way ? 1 : Infinity), walls: { front: 0, left: 0, right: 0, rear: 0 }, before: 0 },
    })
  }
}
vi.mock('../src/engine/client', () => ({ Engine: class { plan() {} stop() {} drop() {} } }))
let answer: (name: string, ...args: unknown[]) => Promise<unknown> = () => Promise.reject(new Error('no engine function'))
vi.mock('../src/engine/tools', () => ({
  laneTool: (_: string, name: string, ...args: unknown[]) => answer(name, ...args), tool: (name: string, ...args: unknown[]) => answer(name, ...args),
}))
vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 8 })
vi.stubGlobal('window', globalThis)
vi.stubGlobal('Worker', FakeWorker)
vi.stubGlobal('matchMedia', () => ({ matches: true }))
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

let run: typeof import('../src/physics/run'), lash: typeof import('../src/physics/lashed'), stages: typeof import('../src/state/stage'), plans: typeof import('../src/state/plan'), docs: typeof import('../src/state/doc')
beforeAll(async () => {
  ;[run, lash, stages, plans, docs] = await Promise.all([import('../src/physics/run'), import('../src/physics/lashed'), import('../src/state/stage'), import('../src/state/plan'), import('../src/state/doc')])
})

const item = (o: Partial<Item> = {}) => ({ id: 'a', name: 'A', size: [600, 400, 300], weight: 12, qty: 1, turn: 'any', topLoad: null, floorOnly: false, stop: 0, kind: 'carton', color: 0, ...o }) as GoodsLoad['items'][number]
const type: Vehicle = { id: 'v', name: 'V', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], door: null, payload: 24750, tare: 6500, blocked: [], axles: { type: 'none' }, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 } }
const plan = (o: Partial<VehiclePlan> = {}, weight = 9000): VehiclePlan => ({
  fleet: 0, groups: [{ item: 0, pos: [0, 0, 0], unit: [600, 400, 300], n: [2, 3, 4] }, { item: 1, pos: [1200, 0, 0], unit: [1200, 800, 1500], n: [1, 3, 1] }],
  stats: { weight, issues: [] }, ...o,
}) as unknown as VehiclePlan
const show = (p: VehiclePlan, names = 'A') => { stages.shown.value = { load: { items: [item({ name: names }), item({ kind: 'pallet', size: [1200, 800, 1500], weight: 400 })] } as GoodsLoad, plan: p, type, index: 0 } }
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

beforeEach(() => {
  run.close()
  run.trouble.value = null
  run.ask.value = { move: 'brake', ...run.USUAL.brake, ground: null, straps: null, tension: null }
  FakeWorker.all = []
  show(plan())
})

describe('a test from start to end', () => {
  it('computes without and with straps, and opens as soon as the loose load is ready', async () => {
    run.start()
    await flush()
    expect(FakeWorker.all.map(w => w.setup!.straps.length)).toEqual([0, 3])
    const [loose, tied] = FakeWorker.all
    loose.tell({ type: 'progress', part: 0.5 })
    tied.tell({ type: 'progress', part: 0.3 })
    expect(run.progress.value).toBe(0.5)
    tied.finish()
    // The secured load alone tells nothing yet.
    expect(run.ready.value).toBe(false)
    loose.finish(0.2)
    expect([run.ready.value, run.which.value, run.time.value, tied.dead, loose.dead]).toEqual([true, 'loose', 0, true, true])
    expect(run.length.value).toBeCloseTo(run.test.value!.drive.time)
    // Bodies 1 and 2 went 0.2 and 0.4 m, the others farther: the first of 0.15 m counts.
    expect([run.shifted(run.test.value!.loose), run.shifted(run.test.value!.tied!)]).toEqual([27, 0])
  })

  it('keeps the time inside of the film', async () => {
    run.start()
    await flush()
    FakeWorker.all[0].finish()
    run.seek(99)
    expect(run.time.value).toBe(run.length.value)
    run.seek(-1)
    expect(run.time.value).toBe(0)
    run.seek(99)
    run.play()
    expect([run.time.value, run.rolling.value]).toEqual([0, true])
  })

  it('can be cancelled at any moment, and late answers do nothing', async () => {
    run.start()
    await flush()
    const old = FakeWorker.all
    run.close()
    expect(old.every(w => w.dead)).toBe(true)
    expect(run.test.value).toBeNull()
    run.start()
    await flush()
    old[0].finish()
    old[1].tell({ type: 'failed', message: 'late' })
    expect([run.ready.value, run.trouble.value]).toEqual([false, null])
    expect(FakeWorker.all.slice(2).every(w => !w.dead)).toBe(true)
  })

  it('needs one run only without straps', async () => {
    run.ask.value = { ...run.ask.value, straps: 0 }
    run.start()
    await flush()
    expect(FakeWorker.all).toHaveLength(1)
    expect(run.test.value!.tied).toBeNull()
    FakeWorker.all[0].tell({ type: 'progress', part: 0.25 })
    expect(run.progress.value).toBe(0.25)
  })

  it('says so when computing fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    run.start()
    await flush()
    FakeWorker.all[1].tell({ type: 'failed', message: 'out of memory' })
    expect([run.test.value, run.trouble.value]).toEqual([null, 'failed'])
    expect(FakeWorker.all.every(w => w.dead)).toBe(true)
    log.mockRestore()
  })
})

describe('the plan on the stage', () => {
  it('ends the test when it changes', async () => {
    run.start()
    await flush()
    FakeWorker.all[0].finish()
    show(plan({}, 8000))
    expect([run.test.value, run.trouble.value, run.rolling.value]).toEqual([null, 'changed', false])
  })

  it('may get new names while the test goes on, but no other goods', async () => {
    const p = plan()
    show(p)
    run.start()
    await flush()
    show(p, 'New name')
    expect(run.test.value!.shown.load.items[0].name).toBe('New name')
    const s = stages.shown.value!
    stages.shown.value = { ...s, load: { ...s.load, items: [{ ...s.load.items[0], kind: 'crate' }, s.load.items[1]] } }
    expect([run.test.value, run.trouble.value]).toEqual([null, 'changed'])
  })

  it('is tested in its newest state', async () => {
    const next = plan({}, 12000)
    plans.planned.value = { load: docs.load.value, plan: { vehicles: [next], left: [] } }
    run.start()
    await flush()
    expect([run.waiting.value, FakeWorker.all.length]).toEqual([true, 0])
    show(next)
    await flush()
    expect([run.waiting.value, run.test.value!.shown.plan === next]).toEqual([false, true])
    plans.planned.value = null
  })

  it('waits for the plan of goods that have only just been changed', async () => {
    const old = plan(), next = plan({}, 12000), made = (load: GoodsLoad, p: VehiclePlan) => ({ load, plan: { vehicles: [p], left: [] } })
    plans.planned.value = made({ ...docs.load.value }, old)
    show(old)
    run.start()
    await flush()
    expect([run.waiting.value, FakeWorker.all.length]).toEqual([true, 0])
    plans.planned.value = made(docs.load.value, next)
    show(next)
    await flush()
    expect([run.waiting.value, run.test.value!.shown.plan === next, run.trouble.value]).toEqual([false, true, null])
    plans.planned.value = null
  })

  it('is refused while blocks overlap or stick out', async () => {
    show(plan({ stats: { weight: 1, issues: [{ code: 'overlap', severity: 'error', groups: [0, 1], value: 0, limit: 0 }] } as unknown as VehiclePlan['stats'] }))
    run.start()
    await flush()
    expect([run.trouble.value, FakeWorker.all.length]).toEqual(['broken', 0])
  })

  it('is refused with more blocks than can be computed', async () => {
    show(plan({ groups: Array.from({ length: 2600 }, (_, i) => ({ item: 0, pos: [0, 0, i], unit: [600, 400, 300], n: [1, 1, 1] })) }))
    run.start()
    await flush()
    expect([run.trouble.value, FakeWorker.all.length]).toEqual(['many', 0])
  })
})

describe('the pieces that went farthest', () => {
  it('are named by block, with the piece that went farthest', async () => {
    run.start()
    await flush()
    FakeWorker.all[0].finish(0.021)
    const t = run.test.value!, m = run.movers(t, t.loose)
    // 24 cartons and 3 pallets; body i went 21 mm times (i + 1).
    expect(m.map(q => [q.group, q.item, q.moved, q.of, q.piece, +q.way.toFixed(2), q.since])).toEqual([[1, 1, 3, 3, 26, 0.57, 1], [0, 0, 15, 24, 23, 0.5, 1]])
    expect(run.movers(t, t.loose, 1)).toHaveLength(1)
  })

  it('are none when nothing moved', async () => {
    run.start()
    await flush()
    FakeWorker.all[0].finish(0)
    expect(run.movers(run.test.value!, run.test.value!.loose)).toEqual([])
  })
})

describe('what the test starts from', () => {
  const securing = (places: number[], more = {}, pairs = 16) => ({
    rules: 'en', legs: ['road'], pairs, walls: { id: 'tiltL16', front: 0.4, side: 0, rear: 0.25 }, testLoad: 20000, ft: 300, half: 800,
    states: [{
      after: 0, count: places.length, by: 'side', bearable: true, tension: 200, straps: places.map(x => ({ x, section: 0, alpha: 80, path: [[0, 0], [0, 2700], [2480, 2700], [2480, 0]] })),
      sections: [{ count: places.length, mu: 0.3, profile: 400, bear: null }], checks: [], loops: [], notes: [], ...more,
    }],
  })
  /** The calculation, as if the lashing tab were asked. */
  const consult = async (f: (o: Record<string, unknown>) => unknown) => {
    answer = (name, ...a) => (name === 'securing' ? Promise.resolve(f((a[2] ?? {}) as Record<string, unknown>)) : Promise.reject(new Error(name)))
    const off = run.follow()
    await vi.waitFor(() => { if (lash.asking.value || !lash.instead.value) throw new Error('not yet') })
    return off
  }

  it('is one strap for every 4 tonnes, at least two, as long as nobody worked it out', () => {
    const at = (kg: number) => run.usualStraps(plan({}, kg))
    expect([at(500), at(8000), at(8001), at(24000)]).toEqual([2, 2, 3, 6])
    expect(run.usualStraps(plan({ groups: [] }))).toBe(0)
  })

  it('is the securing calculation when there is one: number, places, profiles, tension and walls', async () => {
    const off = await consult(() => securing([300, 900, 1500, 2100]))
    const o = run.optionsOf(stages.shown.value!)
    expect([o.straps, o.tension, o.places, o.profiles, o.walls]).toEqual([4, 300, [0.3, 0.9, 1.5, 2.1], [0.4, 0.4, 0.4, 0.4], { front: 0.4, side: 0, rear: 0.25, load: 20000 }])
    // Fewer straps keep to its places, more than it has places for follow from the load.
    expect(run.optionsOf(stages.shown.value!, { ...run.ask.value, straps: 2 }).places).toHaveLength(2)
    expect(run.optionsOf(stages.shown.value!, { ...run.ask.value, straps: 7 })).toMatchObject({ straps: 7, walls: { load: 20000 } })
    run.start()
    await flush()
    expect(FakeWorker.all[1].setup!.straps.map(x => +x.toFixed(1))).toEqual([0.3, 0.9, 1.5, 2.1])
    expect([run.test.value!.remedies, run.test.value!.held]).toEqual([[], null])
    off()
    show(plan())
    expect(lash.lashed.value).toBeNull()
  })

  it('waits for the calculation of a plan that has just come', async () => {
    let done: ((v: unknown) => void) | null = null
    answer = () => new Promise(r => { done = r })
    const off = run.follow()
    await vi.waitFor(() => expect(done).not.toBeNull())
    run.start()
    await flush()
    expect([run.waiting.value, FakeWorker.all.length]).toEqual([true, 0])
    done!(securing([300, 900]))
    await vi.waitFor(() => expect(FakeWorker.all).toHaveLength(2))
    expect(run.test.value!.options.straps).toBe(2)
    off()
  })

  it('computes what holds instead as a third run, and other measures when asked', async () => {
    // Ten straps, the vehicle has points for four. Mats make it three, stronger ratchets four.
    const off = await consult(o => ({ ...securing(Array.from({ length: o.mats === 'floor' ? 3 : o.stf === 500 ? 4 : 10 }, (_, i) => 100 + i * 220), {}, 4), ft: o.stf ?? 300 }))
    run.start()
    await vi.waitFor(() => expect(FakeWorker.all).toHaveLength(3))
    const t = () => run.test.value!, [loose, tied, held] = FakeWorker.all
    expect([t().options.straps, t().remedies!.map(r => [r.means, r.lashed.count]), t().remedy]).toEqual([4, [[['mats'], 3], [['ratchet'], 4]], 0])
    expect([held.setup!.straps.length, held.setup!.floor.carton, tied.setup!.floor.carton, loose.setup!.straps.length]).toEqual([3, 0.6, 0.3, 0])
    loose.finish(1)
    held.finish()
    // Nobody asked for it yet: the film stays with the loose load.
    expect([run.which.value, run.shifted(t().held!)]).toEqual(['loose', 0])
    run.which.value = 'held'
    run.hold(1)
    expect([run.which.value, t().remedy, t().held!.rec, FakeWorker.all.length]).toEqual(['loose', 1, null, 4])
    FakeWorker.all[3].finish()
    expect([run.which.value, FakeWorker.all[3].setup!.tension, t().held!.options.straps]).toEqual(['held', 5000, 4])
    off()
  })

  it('takes floor and tension tried in the test into the calculation', async () => {
    const asked: Record<string, unknown>[] = []
    const off = await consult(o => { asked.push(o); return securing([300, 900]) })
    run.ask.value = { ...run.ask.value, ground: 'mat', tension: 400 }
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    expect(asked[1]).toMatchObject({ clean: true, mats: 'floor', stf: 400, lc: 1600 })
    // Braking harder asks for no other calculation.
    run.ask.value = { ...run.ask.value, acc: 1 }
    await new Promise(r => setTimeout(r, 300))
    expect(asked).toHaveLength(2)
    expect(docs.doc.value.securing).toEqual({})
    off()
  })
})

describe('numbers on the stage', () => {
  it('make way for the ones before them, but not for one that is hidden itself', async () => {
    const { apart } = await import('../src/physics/live')
    expect(apart([[0, 0], [20, 5], [40, 5], [0, 30], [23, -23], [200, 0]])).toEqual([true, false, true, true, false, true])
    expect(apart([])).toEqual([])
  })
})

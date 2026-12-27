// The heavy load in the chapters about axles, straps and braking on the opening page. What the
// page says about it holds for every plan the search may come up with in a visitor's browser.
import { describe, expect, it, vi } from 'vitest'
import { count, type Plan, type VehiclePlan } from '../src/model'
import type { Securing } from '../src/ui/lashing/answer'

vi.stubGlobal('navigator', { languages: ['tr-TR'], hardwareConcurrency: 4 })
const { open, TILES } = await import('../src/data/demo')
const { underLaw } = await import('../src/data/legal')
const { now } = await import('../src/site/calc/now')
const { lashable } = await import('../src/ui/lashing/answer')
const { SPARE } = await import('../src/ui/balance/statics')
const planner = await import('../src/engine/pkg/planner.js')
// @ts-expect-error: the types here are those of a browser, not of Node.
const { readFileSync } = await import('node:fs')
planner.initSync({ module: readFileSync('src/engine/pkg/planner_bg.wasm') })

const doc = open(TILES, 'tr')
const load = { name: doc.name, items: doc.items, stops: doc.stops, rules: doc.rules, fleet: [{ ...doc.fleet[0], vehicle: underLaw(doc.fleet[0].vehicle, doc.legal) }] }

function plan(seed: number, tries: number): VehiclePlan {
  const search = new planner.LoadPlanner(JSON.stringify(load), seed)
  try {
    for (;;) {
      const [, phase, , done] = search.step(0)
      if (phase === 2 || done >= tries) break
    }
    const { vehicles, left } = JSON.parse(search.plan()!) as Plan
    expect(vehicles).toHaveLength(1)
    expect(left).toEqual([])
    return vehicles[0]
  } finally { search.free() }
}
const over = (p: VehiclePlan) => p.stats.axles.filter(a => a.load > a.max + 0.5).map(a => a.group)

describe('24 pallets of tiles', () => {
  for (const tries of [20, 600]) for (const seed of [0, 1, 2]) {
    it(`keep to the axles and are held by straps after every stop (seed ${seed}, ${tries} tries)`, () => {
      const made = plan(seed, tries)
      expect(made.groups.reduce((n, g) => n + count(g), 0)).toBe(24)
      expect(over(made)).toEqual([])
      // Off the front wall anyway, the load stands where no axle is close to its limit.
      for (const a of made.stats.axles) expect((a.max - a.load) / a.max, a.group).toBeGreaterThan(SPARE - 1e-6)
      const front = Math.min(...made.groups.map(g => g.pos[0]))
      expect(front).toBeGreaterThan(500)
      // The sentence on the page: against the front wall the driven axle has too much.
      const pushed = now<VehiclePlan>('arrange', load, { ...made, groups: made.groups.map(g => ({ ...g, pos: [g.pos[0] - front, g.pos[1], g.pos[2]] })) }) as VehiclePlan
      expect(over(pushed)).toContain('drive')

      const { states, pairs } = now<Securing>('securing', load, made, doc.securing) as Securing
      expect(states).toHaveLength(2)
      for (const s of states) expect(lashable(s, pairs), `${s.count} straps, ${pairs} pairs of points`).toBe(true)
      expect(states[0].count).toBeGreaterThan(states[1].count)
      expect(states[1].count).toBeGreaterThan(0)
    })
  }
})

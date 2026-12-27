// The example as a finished plan in the address of the program. The planner runs while the
// site is built; only page.tsx may import this.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { LEGAL } from '../../../data/rules'
import * as wasm from '../../../engine/pkg/planner.js'
import { OPEN, pack } from '../../../io/link'
import type { Load, Plan } from '../../../model'
import { newGoods, PAPERS, RULES, type Goods } from '../../../state/doc'
import { listed, vehicle } from '../../calc/fleet'
import { LINES } from './list'

const VEHICLE = 'semi-tente-136'

export function example() {
  const items: Goods[] = [], towns = [...new Set(LINES.map(l => l.to))]
  for (const l of LINES) items.push(newGoods(items, { name: l.name, qty: l.cartons, size: [l.size[0] * 10, l.size[1] * 10, l.size[2] * 10], weight: l.gross, turn: 'upright', kind: 'carton', stop: towns.indexOf(l.to) }))
  const load = { name: 'Örnek çeki listesi', items, stops: towns.map(name => ({ name })), rules: { ...RULES } }
  wasm.initSync({ module: readFileSync('src/engine/pkg/planner_bg.wasm') })
  const asked: Load = { ...load, fleet: [{ vehicle: vehicle(VEHICLE), count: null, cost: 1 }] }
  const planner = new wasm.LoadPlanner(JSON.stringify(asked), 1)
  // Until nothing is left to improve, and no longer than a few seconds.
  for (let i = 0; i < 100 && planner.step(30)[1] !== 2; i++);
  const plan = JSON.parse(planner.plan()!) as Plan
  planner.free()
  return { load: { ...load, fleet: [{ vehicle: listed(VEHICLE), count: null, cost: 1 }] }, plan }
}

/** The part of the address after the program. */
export function exampleHash() {
  const { load, plan } = example()
  return OPEN + pack({ load, plan, nos: plan.vehicles.map((_, i) => i + 1), papers: { ...PAPERS }, legal: LEGAL, securing: {}, lang: 'tr' })
}

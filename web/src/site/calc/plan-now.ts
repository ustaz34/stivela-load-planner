// The planner while the site is being built and in tests, the companion of now.ts for the pages
// whose answer is a plan. Only page.tsx and tests may import this.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { initSync, LoadPlanner } from '../../engine/pkg/planner.js'
import type { Load, Plan } from '../../model'

let started = false
export function planNow(load: Load): Plan {
  if (!started) { initSync({ module: readFileSync('src/engine/pkg/planner_bg.wasm') }); started = true }
  const planner = new LoadPlanner(JSON.stringify(load), 0)
  // A fixed number of short steps, or until nothing is left to improve.
  for (let i = 0; i < 40; i++) if (planner.step(10)[1] === 2) break
  const plan = JSON.parse(planner.plan()!) as Plan
  planner.free()
  return plan
}

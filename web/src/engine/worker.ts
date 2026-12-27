// One planner in one worker. Workers run side by side with different search settings and
// report every improvement; the page keeps the best plan of all.
import init, { LoadPlanner } from './pkg/planner.js'
import type { Load, Plan } from '../model'

export type Ask =
  /** `most`: how long the page means to search, in milliseconds. */
  | { type: 'plan'; job: number; load: Load; seed: number; most: number; known?: Plan }
  | { type: 'stop' }
export type Tell =
  | { type: 'plan'; job: number; seed: number; score: number[]; plan: Plan; rollouts: number }
  | { type: 'pulse'; job: number; seed: number; phase: 0 | 1 | 2; rollouts: number }
  | { type: 'error'; job: number; seed: number; message: string }
  | { type: 'ready' }

/** The page says when to stop. One that hangs or sleeps does not, and the search would keep the
 *  processor busy for as long as the page is open; so with a plan in hand it ends by itself,
 *  this many milliseconds after the page should have spoken. */
const LATE = 10_000

const tell = (m: Tell) => postMessage(m)
let current = 0
let ready = init().then(() => tell({ type: 'ready' }))

onmessage = async (e: MessageEvent<Ask>) => {
  const ask = e.data
  current++
  if (ask.type === 'stop') return
  const mine = current
  const { job, seed, load, known, most } = ask
  try {
    await ready
    if (mine !== current) return
    const planner = new LoadPlanner(JSON.stringify(load, (k, v) => (k === 'built' ? undefined : v)), seed)
    let found = false
    // The search goes on from a plan that exists already, so the result never gets worse.
    if (known && planner.know(JSON.stringify(known))) {
      found = true
      tell({ type: 'plan', job, seed, rollouts: 0, score: Array.from(planner.score()!), plan: JSON.parse(planner.plan()!) })
    }
    let slice = 12
    let lastPulse = 0
    const until = performance.now() + most + LATE
    const loop = () => {
      if (mine !== current) { planner.free(); return }
      try {
        const [improved, phase, , rollouts] = planner.step(slice)
        if (improved) {
          found = true
          tell({ type: 'plan', job, seed, rollouts, score: Array.from(planner.score()!), plan: JSON.parse(planner.plan()!) })
        }
        const t = performance.now()
        if (phase === 2 || t - lastPulse > 200) {
          lastPulse = t
          tell({ type: 'pulse', job, seed, phase: phase as 0 | 1 | 2, rollouts })
        }
        if (phase === 2 || (found && t > until)) { planner.free(); return }
        slice = Math.min(80, slice * 1.3)
        // A message task between slices lets a stop or a new job come through.
        next(loop)
      } catch (err) {
        tell({ type: 'error', job, seed, message: String((err as Error)?.message ?? err) })
      }
    }
    loop()
  } catch (err) {
    tell({ type: 'error', job, seed, message: String((err as Error)?.message ?? err) })
  }
}

const channel = new MessageChannel()
let pending: (() => void) | null = null
channel.port1.onmessage = () => { const f = pending; pending = null; f?.() }
function next(f: () => void) { pending = f; channel.port2.postMessage(0) }

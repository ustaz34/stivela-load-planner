// Runs planners in parallel workers and hands the best plan to the page.
import type { Load, Plan } from '../model'
import type { Ask, Tell } from './worker'

export interface Pulse {
  running: boolean
  /** 0 filling, 1 tightening, 2 nothing left to improve. */
  phase: 0 | 1 | 2
  rollouts: number
  seconds: number
  workers: number
}

export interface Handlers {
  onPlan(plan: Plan): void
  onPulse(p: Pulse): void
  onError(message: string): void
}

export interface Limits {
  /** Longest run, seconds. */
  most: number
  /** Stop when nothing got better for this long, seconds. */
  quiet: number
}

/** Longest wait for a first plan, milliseconds. */
const PATIENCE = 180_000

const less = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i] - 1e-9) return true
    if (a[i] > b[i] + 1e-9) return false
  }
  return false
}

export class Engine {
  private workers: Worker[] = []
  private job = 0
  private best: number[] | null = null
  private rollouts = new Map<number, number>()
  private phases = new Map<number, 0 | 1 | 2>()
  /** When the first worker started on the current job; 0 until then. */
  private began = 0
  private asked = 0
  private lastGain = 0
  private limits: Limits = { most: 20, quiet: 5 }
  private timer = 0
  private running = false

  constructor(private on: Handlers, private size = Engine.cores()) {}

  static cores() {
    const n = navigator.hardwareConcurrency || 4
    return Math.max(1, Math.min(6, n - 1))
  }

  private spawn() {
    while (this.workers.length < this.size) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<Tell>) => this.hear(e.data)
      w.onerror = e => this.on.onError(e.message || 'worker')
      this.workers.push(w)
    }
  }

  /** Looks for the best plan. With `known`, the search goes on from that plan. */
  plan(load: Load, limits: Partial<Limits> = {}, known?: Plan) {
    this.spawn()
    this.job++
    this.best = null
    this.rollouts.clear()
    this.phases.clear()
    this.limits = { most: 20, quiet: 5, ...limits }
    this.began = 0
    this.asked = performance.now()
    this.running = true
    this.workers.forEach((w, seed) => w.postMessage({ type: 'plan', job: this.job, load, seed, known, most: this.limits.most * 1000 } satisfies Ask))
    clearInterval(this.timer)
    this.timer = window.setInterval(() => this.watch(), 200)
    this.pulse()
  }

  /** Ends the search. If there is no plan yet, the first one is still waited for: the plan on
   *  screen has to belong to the goods in the list. */
  stop() {
    if (this.best) this.end()
    else this.limits = { most: 0, quiet: 0 }
  }

  /** Nobody wants an answer any more, not even one that is on its way. */
  drop() {
    this.job++
    this.end()
  }

  private end() {
    if (!this.running) return
    this.running = false
    clearInterval(this.timer)
    this.workers.forEach(w => w.postMessage({ type: 'stop' } satisfies Ask))
    this.pulse()
  }

  private watch() {
    const t = performance.now()
    const done = this.phases.size === this.workers.length && [...this.phases.values()].every(p => p === 2)
    // Slow devices get the time they need for a first plan.
    if (!this.best && !done) {
      if (t - this.asked > PATIENCE) { this.end(); this.on.onError('timeout') } else this.pulse()
      return
    }
    if (done || t - this.began > this.limits.most * 1000 || t - this.lastGain > this.limits.quiet * 1000) this.end()
    else this.pulse()
  }

  private pulse() {
    let rollouts = 0
    for (const r of this.rollouts.values()) rollouts += r
    const phase = Math.min(2, ...this.phases.values(), 2) as 0 | 1 | 2
    this.on.onPulse({ running: this.running, phase, rollouts, seconds: this.began ? (performance.now() - this.began) / 1000 : 0, workers: this.workers.length })
  }

  private hear(m: Tell) {
    if (m.type === 'ready' || m.job !== this.job) return
    if (m.type === 'error') { this.end(); this.on.onError(m.message); return }
    if (!this.began) this.began = this.lastGain = performance.now()
    this.rollouts.set(m.seed, m.rollouts)
    if (m.type === 'pulse') { this.phases.set(m.seed, m.phase); return }
    // A worker in the middle of a slice finds something after the end now and then. Once the
    // search has been stopped, the plan people are looking at, or loading by, stays as it is.
    if (this.best && (!this.running || !less(m.score, this.best))) return
    this.best = m.score
    this.lastGain = performance.now()
    this.on.onPlan(m.plan)
    if (!this.limits.most) this.end()
  }
}

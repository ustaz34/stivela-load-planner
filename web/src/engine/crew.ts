// One big job on several workers: a list of calls into the engine, each answered as soon as
// it is done. Returns a function that ends the job.
import type { ToolAsk, ToolTell } from './tools-worker'

export interface Call { name: string; args: unknown[] }

export function crew<T>(calls: Call[], on: { each: (index: number, value: T) => void; end?: () => void; error?: (e: Error) => void }): () => void {
  // One core stays free for the page and one for the planner.
  const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2, calls.length))
  const workers: Worker[] = []
  let next = 0, open = 0, over = calls.length === 0
  const stop = () => {
    over = true
    for (const w of workers) w.terminate()
  }
  const fail = (e: Error) => { if (!over) { stop(); on.error?.(e) } }
  const feed = (w: Worker) => {
    if (next < calls.length) {
      open++
      const id = next++
      w.postMessage({ id, ...calls[id] } satisfies ToolAsk)
    } else if (!open) { stop(); on.end?.() }
  }
  if (over) on.end?.()
  else for (let i = 0; i < size; i++) {
    const w = new Worker(new URL('./tools-worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<ToolTell>) => {
      if (over) return
      open--
      if (!e.data.ok) return fail(new Error(String(e.data.value)))
      on.each(e.data.id, e.data.value as T)
      if (!over) feed(w)
    }
    w.onerror = e => fail(new Error(e.message || 'worker'))
    workers.push(w)
    feed(w)
  }
  return stop
}

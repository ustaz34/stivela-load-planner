// Calls into the engine outside of planning: figures, checks, securing, advice.
//   const stats = await tool<Stats>('figures', load, vehiclePlan)
// Objects travel as JSON. Calls with the same `lane` replace each other: only the last one
// of a lane is answered, earlier ones reject with 'stale'.
import type { ToolAsk, ToolTell } from './tools-worker'

let worker: Worker | null = null
let next = 1
const waiting = new Map<number, { yes: (v: any) => void; no: (e: Error) => void }>()
const lanes = new Map<string, number>()

function start() {
  if (worker) return worker
  worker = new Worker(new URL('./tools-worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<ToolTell>) => {
    const { id, ok, value } = e.data
    const w = waiting.get(id)
    waiting.delete(id)
    if (ok) w?.yes(value)
    else w?.no(new Error(String(value)))
  }
  worker.onerror = e => { for (const w of waiting.values()) w.no(new Error(e.message || 'worker')); waiting.clear(); worker?.terminate(); worker = null }
  return worker
}

export function tool<T>(name: string, ...args: unknown[]): Promise<T> {
  const id = next++
  return new Promise<T>((yes, no) => {
    waiting.set(id, { yes, no })
    start().postMessage({ id, name, args } satisfies ToolAsk)
  })
}

/** Like `tool`, but a newer call in the same lane makes the older answer void. */
export async function laneTool<T>(lane: string, name: string, ...args: unknown[]): Promise<T> {
  const mine = next
  lanes.set(lane, mine)
  const v = await tool<T>(name, ...args)
  if (lanes.get(lane) !== mine) throw new Error('stale')
  return v
}

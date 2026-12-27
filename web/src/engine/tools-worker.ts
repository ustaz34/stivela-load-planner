// Runs any other function of the engine away from the page. Functions take and return
// JSON text, so a new export of the Rust side needs no change here.
import init, * as wasm from './pkg/loadplan.js'

export interface ToolAsk { id: number; name: string; args: unknown[] }
export interface ToolTell { id: number; ok: boolean; value: unknown }

const ready = init()
/** The engine treats a finished pallet as one piece. */
const lean = (k: string, v: unknown) => (k === 'built' ? undefined : v)

onmessage = async (e: MessageEvent<ToolAsk>) => {
  const { id, name, args } = e.data
  try {
    await ready
    const f = (wasm as unknown as Record<string, unknown>)[name]
    if (typeof f !== 'function') throw new Error(`no engine function "${name}"`)
    const out: unknown = f(...args.map(a => (typeof a === 'object' && a !== null ? JSON.stringify(a, lean) : a)))
    const text = typeof out === 'string' && /^[[{"]/.test(out)
    postMessage({ id, ok: true, value: text ? JSON.parse(out as string) : out } satisfies ToolTell)
  } catch (err) {
    postMessage({ id, ok: false, value: String((err as Error)?.message ?? err) } satisfies ToolTell)
  }
}

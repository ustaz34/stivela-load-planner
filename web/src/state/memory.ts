// Plans that were found before. Going back to an earlier state of the shipment, by undo, by
// opening it again or by a reload, brings back the plan that belonged to it instead of a
// new one: what is printed on the loading sheet stays true.
import type { Plan } from '../model'
import { keep, kept } from './storage'

/** Counts up when plans of older versions must not be used any more. */
const FORMAT = 1
const MOST = 40
/** Kept across visits: fewer, because the browser gives a page only a few megabytes. */
const STORED = 12
const ROOM = 1_500_000

/** 53 bits of a text; enough to tell apart the few shipments one person works on. */
export function hash(text: string): string {
  let a = 0xdeadbeef ^ FORMAT, b = 0x41c6ce57 ^ FORMAT
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

export interface Known {
  plan: Plan
  /** The search for this plan ran to its end. */
  done: boolean
}

/** Newest last. */
const plans = new Map<string, Known>()
let loaded = false
let timer = 0

function load() {
  if (loaded) return
  loaded = true
  const old = kept<[string, Plan][]>('plans')
  if (!Array.isArray(old)) return
  for (const e of old) if (Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1]?.vehicles) && Array.isArray(e[1].left)) plans.set(e[0], { plan: e[1], done: true })
}

export function recall(essence: string): Known | null {
  load()
  const key = hash(essence), p = plans.get(key)
  if (!p) return null
  plans.delete(key)
  plans.set(key, p)
  return p
}

export function remember(essence: string, plan: Plan, done = false) {
  load()
  const key = hash(essence)
  plans.delete(key)
  plans.set(key, { plan, done })
  for (const old of plans.keys()) { if (plans.size <= MOST) break; plans.delete(old) }
  if (!done) return
  clearTimeout(timer)
  timer = window.setTimeout(store, 600)
}

/** Writes the newest finished plans, as many as there is room for. */
function store() {
  const out: [string, Plan][] = []
  let size = 0
  for (const [key, k] of [...plans].reverse()) {
    if (!k.done) continue
    size += JSON.stringify(k.plan).length
    if (out.length === STORED || (size > ROOM && out.length)) break
    out.unshift([key, k.plan])
  }
  while (out.length && !keep('plans', out)) out.shift()
}

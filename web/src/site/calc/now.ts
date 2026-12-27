// The engine while the site is being built (tools/site.mjs) and in tests. What a page says before
// a visitor types anything comes from here, so no number on it can grow old. Only page.tsx may
// import this; an island gets its first answer as a property.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import * as wasm from '../../engine/pkg/loadplan.js'
import type { Call } from './ask'

let started = false
export const now: Call = <T>(name: string, ...args: unknown[]): T => {
  if (!started) { wasm.initSync({ module: readFileSync('src/engine/pkg/loadplan_bg.wasm') }); started = true }
  const f = (wasm as unknown as Record<string, (...a: unknown[]) => unknown>)[name]
  const out = f(...args.map(a => (typeof a === 'object' && a !== null ? JSON.stringify(a) : a)))
  return (typeof out === 'string' && /^[[{"]/.test(out) ? JSON.parse(out) : out) as T
}

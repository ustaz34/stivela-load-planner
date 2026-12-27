import { expect, it, vi } from 'vitest'
import type { Load, Plan } from '../src/model'

// Workers that find what the test tells them to.
const workers: { onmessage?: (e: { data: unknown }) => void; got: string[] }[] = []
vi.stubGlobal('Worker', class { got: string[] = []; constructor() { workers.push(this as never) } postMessage(m: { type: string }) { this.got.push(m.type) } })
vi.stubGlobal('window', globalThis)

it('stands still once the search has been stopped, so that everybody loads by the plan on screen', async () => {
  const { Engine } = await import('../src/engine/client')
  const seen: string[] = []
  const engine = new Engine({ onPlan: p => seen.push(p as unknown as string), onPulse() {}, onError() {} }, 2)
  const find = (job: number, seed: number, score: number, plan: string) => workers[seed].onmessage!({ data: { type: 'plan', job, seed, score: [score], plan: plan as unknown as Plan, rollouts: 1 } })
  engine.plan({} as Load)
  find(1, 0, 5, 'first')
  find(1, 1, 4, 'better')
  engine.stop()
  find(1, 0, 1, 'too late')
  expect(seen).toEqual(['first', 'better'])
  // Stopped before there was any plan: the workers go on until the first one, one is enough.
  engine.plan({} as Load)
  engine.stop()
  expect(workers[0].got).toEqual(['plan', 'stop', 'plan'])
  find(2, 1, 9, 'only')
  expect(workers[0].got).toEqual(['plan', 'stop', 'plan', 'stop'])
  find(2, 0, 2, 'too late')
  expect(seen).toEqual(['first', 'better', 'only'])
  // Dropped: other goods are on screen by now, and a plan on its way is not for them.
  engine.plan({} as Load)
  engine.drop()
  find(3, 0, 1, 'for other goods')
  expect(seen).toEqual(['first', 'better', 'only'])
  expect(workers[0].got.at(-1)).toBe('stop')
})

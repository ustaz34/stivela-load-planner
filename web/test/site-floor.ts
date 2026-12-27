// A count of pallets on a floor written down apart from the engine.
import { expect } from 'vitest'

/** Straight lanes along the floor, some with the long side ahead and some turned. */
function lanes(L: number, W: number, [long, short]: readonly [number, number]) {
  let most = 0
  for (let a = 0; a * short <= W; a++) most = Math.max(most, a * Math.floor(L / long) + Math.floor((W - a * short) / long) * Math.floor(L / short))
  return most
}

export function onFloor(count: number, [L, W]: readonly number[], pallet: readonly [number, number], label: string) {
  expect(count, label).toBeGreaterThanOrEqual(lanes(L, W, pallet))
  expect(count, label).toBeLessThanOrEqual(Math.floor((L * W) / (pallet[0] * pallet[1])))
}

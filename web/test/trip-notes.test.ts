import { expect, it } from 'vitest'
import type { Stats, Vehicle } from '../src/model'
import { fromLibrary, LIBRARY } from '../src/data/vehicles'
import { notes } from '../src/ui/trip-notes'

const type: Vehicle = fromLibrary(LIBRARY.find(e => e.vehicle.kind === 'container')!, 'tr')
const [, W, H] = type.inner
const at = (y: number, z: number): Stats => ({ weight: 5000, cog: [type.inner[0] / 2, y, z], axles: [], issues: [], fill: 0.5, volume: 0, pieces: 1, length: 0 }) as unknown as Stats
const told = (...legs: Stats[]) => notes(type, legs, [], 'TR').map(n => n.notes)

it('says nothing about a load that stays low and in the middle', () => {
  expect(told(at(W / 2, H / 3), at(W / 2, H / 3))).toEqual([[], []])
})

it('tells a high load, and what leans after a stop but not at departure, which the engine tells', () => {
  expect(told(at(W / 2 + 0.1 * W, H * 0.6), at(W / 2 + 0.1 * W, H / 3))).toEqual([['high'], ['aside']])
})

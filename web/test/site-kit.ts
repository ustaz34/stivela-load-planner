// What the tests of the site's pages share.
import { expect } from 'vitest'
import { underLaw } from '../src/data/legal'
import { OPEN, unpack } from '../src/io/link'
import { count, type VehiclePlan } from '../src/model'
import { now } from '../src/site/calc/now'

/** What a visitor finds in the program behind an address of calc/open.ts, checked by the
 *  engine: goods, vehicle and pieces, and whatever it calls an error there. */
export async function landed(address: string) {
  expect(address).toContain(OPEN)
  const { load, plan, legal } = unpack(address.slice(address.indexOf(OPEN) + OPEN.length)), [mine] = plan.vehicles
  const fleet = load.fleet.map(f => ({ ...f, vehicle: underLaw(f.vehicle, legal) }))
  const { stats } = await now<VehiclePlan>('arrange', { ...load, fleet }, mine)
  expect(stats.pieces).toBe(mine.groups.reduce((n, g) => n + count(g), 0))
  return { goods: load.items, vehicle: fleet[0].vehicle, pieces: stats.pieces, weight: stats.weight, errors: stats.issues.filter(i => i.severity === 'error').map(i => i.code) }
}

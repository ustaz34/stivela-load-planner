// What the container page shows: inner sizes and weights from the program's library, outer
// sizes from a lessor's data sheets, and counts worked out by the engine.
import { RULES } from '../../../data/rules'
import type { Vec3 } from '../../../model'
import type { Capacity } from '../../../state/advice'
import { listed, vehicle } from '../../calc/fleet'
import { now } from '../../calc/now'

export const TRITON = 'https://www.tritoncontainer.com/media/jofeki0h/new-logistics-sector.pdf'

/** Outside length, width and height, mm: data sheets of Triton (TRITON), read 25.12.2026. */
export const TYPES: { id: string; short: string; outer: Vec3 }[] = [
  { id: 'cnt-20dc', short: '20’', outer: [6058, 2438, 2591] },
  { id: 'cnt-40dc', short: '40’', outer: [12192, 2438, 2591] },
  { id: 'cnt-40hc', short: '40’ HC', outer: [12192, 2438, 2896] },
  { id: 'cnt-45hc', short: '45’ HC', outer: [13716, 2438, 2896] },
  { id: 'cnt-45hcpw', short: '45’ PW', outer: [13716, 2500, 2896] },
  { id: 'cnt-20rf', short: '20’ frigo', outer: [6058, 2438, 2591] },
  { id: 'cnt-40hcrf', short: '40’ HC frigo', outer: [12192, 2438, 2896] },
]

export const CARTON = { size: [600, 400, 400] as Vec3, weight: 10 }
export const PALLETS = { euro: [1200, 800] as const, industrial: [1200, 1000] as const }

/** One floor of pallets, one next to the other without room between them. */
const floor = (id: string, [l, w]: readonly [number, number]) => now<Capacity>('capacity', vehicle(id), RULES, { size: [l, w, 1000], weight: 100, turn: 'upright', topLoad: null, floorOnly: true })
const cartons = (id: string) => now<Capacity>('capacity', vehicle(id), RULES, { ...CARTON, turn: 'upright', topLoad: null, floorOnly: false })

export async function containers() {
  return Promise.all(TYPES.map(async t => {
    const plate = listed(t.id), road = vehicle(t.id)
    return {
      ...t, inner: plate.inner, door: plate.door!, volume: (plate.inner[0] * plate.inner[1] * plate.inner[2]) / 1e9,
      tare: plate.tare, payload: plate.payload, road: road.payload,
      euro: (await floor(t.id, PALLETS.euro)).count, industrial: (await floor(t.id, PALLETS.industrial)).count,
      cartons: (await cartons(t.id)).count,
    }
  }))
}
export type Container = Awaited<ReturnType<typeof containers>>[number]

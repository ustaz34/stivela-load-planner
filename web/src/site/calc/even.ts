// The heaviest load that can lie evenly over the whole floor of a vehicle: less than its payload
// where an axle fills up first, or where the driven axles get too little. Only page.tsx and
// tests may import this.
import { most, type Line } from '../../ui/balance/statics'
import { vehicle } from './fleet'
import { now } from './now'

export async function evenMost(id: string): Promise<{ kg: number; payload: number; by: string }> {
  const v = vehicle(id), lines = await now<Line[]>('bounds', v)
  const at = most(lines.filter(l => l.by !== 'forward' && l.by !== 'back'), v.inner[0] / 2)
  return { kg: Math.min(at.kg, v.payload), payload: v.payload, by: at.by }
}

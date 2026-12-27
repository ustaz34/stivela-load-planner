// One of the program's own files: the shipment, and the plan if the file brings one.
import { load, type Doc } from '../state/doc'
import { adopt } from '../state/plan'
import { fromFile, swap, type Left } from './library'

/** Null when the file is not one of ours. `open` puts it on the table. */
export async function ownFile(file: Blob): Promise<{ doc: Doc; open: () => Promise<Left> } | null> {
  const doc = await fromFile(file)
  if (!doc) return null
  const parcel = await import('../ui/dock/here').then(h => h.fromFile(file)).catch(() => null)
  return {
    doc,
    async open() {
      const left = await swap(doc)
      if (parcel) {
        // The parcel only knows the vehicles in use.
        const fleet = load.value.fleet
        const vehicles = parcel.plan.vehicles.map(v => ({ ...v, fleet: fleet.findIndex(f => f.vehicle.id === parcel.load.fleet[v.fleet].vehicle.id) }))
        if (vehicles.every(v => v.fleet >= 0)) adopt({ ...parcel.plan, vehicles })
      }
      return left
    },
  }
}

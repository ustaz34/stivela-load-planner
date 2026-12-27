// What the 3D view is showing right now. It can lag behind the newest plan: while the
// loading film runs or a step is under inspection, better plans wait.
import { computed, signal } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import type { FlatView } from '../draw/flat'
import type { Stage } from '../scene/stage'
import type { Group, Item, Vehicle, VehiclePlan } from '../model'
import type { GoodsLoad } from './doc'
import { chosen } from './ui'

export interface Shown {
  load: GoodsLoad
  plan: VehiclePlan
  type: Vehicle
  index: number
}

export const stage = signal<Stage | null>(null)
export const shown = signal<Shown | null>(null)
/** Something else to look at than the plan, such as a vehicle full of one carton. */
export const instead = signal<{ items: Item[]; groups: Group[]; colors: string[] } | null>(null)
/** Drawn over every view of the flat drawing, `k` pixels to the millimetre: straps, for one. */
export const overlay = signal<((view: FlatView, k: number) => ComponentChildren) | null>(null)

/** Place in the list of the goods chosen there, if any of them are in this vehicle; else -1.
 *  Goods of another vehicle must not make everything here fade. */
export const marked = computed(() => {
  const s = shown.value, id = chosen.value
  const k = s && id ? s.load.items.findIndex(i => i.id === id) : -1
  return k >= 0 && s!.plan.groups.some(g => g.item === k) ? k : -1
})

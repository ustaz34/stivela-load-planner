// Vehicles the user has described, kept on this device.
import { signal } from '@preact/signals'
import type { Vehicle } from '../model'
import { reviveVehicle } from './doc'
import { keep, kept } from './storage'

const MOST = 60
const read = () => (Array.isArray(kept('vehicles')) ? (kept('vehicles') as unknown[]) : []).slice(0, MOST).map(reviveVehicle).filter((v): v is Vehicle => !!v)

export const ownVehicles = signal<Vehicle[]>(read())

export function saveVehicle(v: Vehicle) {
  const rest = ownVehicles.value.filter(o => o.id !== v.id)
  ownVehicles.value = [v, ...rest].slice(0, MOST)
  keep('vehicles', ownVehicles.value)
}

export function dropVehicle(id: string) {
  ownVehicles.value = ownVehicles.value.filter(o => o.id !== id)
  keep('vehicles', ownVehicles.value)
}

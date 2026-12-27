// Where the parts of a vehicle are, worked out from its measurements. Metres; x, y, z from the
// floor of the hold at the front left corner.
import type { Vehicle } from '../model'

type V3 = [number, number, number]
export const MM = 0.001

export interface Wheel { x: number; r: number; w: number; dual: boolean; dish: number }

export interface Layout {
  hold: V3
  /** Height of the floor of the hold above the road. */
  bed: number
  /** Ends of the whole vehicle along x, and its highest point above the floor of the hold. */
  nose: number
  tail: number
  top: number
  /** Hold is reached from the back through an opening of this size. */
  door: [number, number]
  wheels: Wheel[]
}

/** Dimensions of the parts the measurements do not give are typical European ones. */
export function layoutOf(v: Vehicle): Layout {
  const hold = v.inner.map(n => n * MM) as V3
  const [L, W, H] = hold
  const door: [number, number] = v.door ? [v.door[0] * MM, v.door[1] * MM] : [W, H]
  const wheels: Wheel[] = []
  const row = (x: number, n: number, gap: number, w: Omit<Wheel, 'x'>) => {
    for (let i = 0; i < n; i++) wheels.push({ ...w, x: x + (i - (n - 1) / 2) * gap })
  }
  if (v.kind === 'semi' || v.kind === 'container') {
    const a = v.axles.type === 'semi' ? v.axles : { kingpin: L > 9 ? 1600 : 700, fifth: 600, wheelbase: 3700, group: L * 684, groupAxles: 3, driveAxles: 1 }
    const low = v.kind === 'semi' && H > 2.85
    const bed = v.kind === 'container' ? 1.3 : low ? 0.98 : 1.18
    const drive = (a.kingpin + a.fifth) * MM
    const steer = drive - a.wheelbase * MM
    const r = low ? 0.47 : 0.52
    row(steer, 1, 0, { r: 0.5, w: 0.33, dual: false, dish: -1 })
    row(drive, a.driveAxles ?? 1, 1.35, { r: 0.5, w: 0.3, dual: true, dish: 1 })
    row(a.group * MM, a.groupAxles ?? 3, 1.31, { r, w: 0.38, dual: false, dish: 0.6 })
    const nose = steer - 1.38
    // A short container can stand in front of the last axles of its chassis.
    const tail = Math.max(L + 0.12, wheels[wheels.length - 1].x + r + 0.45)
    return { hold, bed, nose, tail, top: Math.max(H + 0.12, 3.82 - bed), door, wheels }
  }
  const a = v.axles.type === 'rigid' ? v.axles : { front: v.kind === 'van' ? -950 : -1100, rear: L * 660, frontAxles: 1, rearAxles: 1 }
  if (v.kind === 'van') {
    row(a.front * MM, 1, 0, { r: 0.35, w: 0.22, dual: false, dish: 0 })
    row(a.rear * MM, 1, 0, { r: 0.35, w: 0.22, dual: false, dish: 0 })
    return { hold, bed: 0.64, nose: Math.min(a.front * MM - 0.95, -1.9), tail: L + 0.08, top: H + 0.12, door, wheels }
  }
  const big = L > 5.4
  const r = big ? 0.5 : 0.4
  row(a.front * MM, a.frontAxles ?? 1, 1.7, { r, w: big ? 0.31 : 0.23, dual: false, dish: -1 })
  row(a.rear * MM, a.rearAxles ?? 1, 1.35, { r, w: big ? 0.29 : 0.21, dual: true, dish: 1 })
  const bed = big ? 1.12 : 0.92
  return { hold, bed, nose: Math.min(a.front * MM - 1.32, -2.2), tail: L + 0.1, top: Math.max(H + 0.1, 2.95 - bed), door, wheels }
}

// How the vehicle moves during the test: acceleration, speed and lean over time.
// Seconds and metres; accelerations in g.
import type { Vec3 } from '../model'

export const G = 9.81
export type Move = 'brake' | 'left' | 'right' | 'start'

/** Steady driving before anything happens, so that the eye finds the load at rest. */
export const CALM = 0.5
/** Air brakes must reach 75 % of their pressure within 0.6 s of the pedal being pressed
 *  (71/320/EEC annex III 2.4). The test takes the slowest brake that is allowed. */
export const RISE = 0.6 / 0.75
/** The nose comes up again when the vehicle stands: brakes let go of a stopped wheel at once. */
const DROP = 0.15
/** After the manoeuvre the goods get time to come to rest. */
const REST = 1.4
/** Longest manoeuvre. A gentle braking from high speed is cut off here. */
const LONGEST = 6

export interface Drive {
  /** Length of the whole test. */
  time: number
  /** When the driver acts and when the vehicle is done. */
  from: number
  to: number
  /** Direction in which the goods are pushed, in hold coordinates. */
  push: Vec3
  /** Acceleration in g and speed in m/s. */
  at(t: number): { a: number; v: number }
}

const PUSH: Record<Move, Vec3> = { brake: [-1, 0, 0], start: [1, 0, 0], left: [0, 1, 0], right: [0, -1, 0] }
export const turns = (m: Move) => m === 'left' || m === 'right'

/** `acc` in g; `speed` in km/h before braking, in the bend, or reached by starting. */
export function drive(move: Move, acc: number, speed: number): Drive {
  const v0 = speed / 3.6, drop = turns(move) ? RISE : DROP
  // What the area under the acceleration has to come to: the whole speed, or a right angle.
  const area = turns(move) ? (Math.PI / 2) * v0 : v0
  const hold = Math.min(LONGEST - RISE - drop, Math.max(0, area / (acc * G) - (RISE + drop) / 2))
  const from = CALM, top = from + RISE, end = top + hold, to = end + drop
  const a = (t: number) => (t <= from || t >= to ? 0 : t < top ? (acc * (t - from)) / RISE : t <= end ? acc : (acc * (to - t)) / drop)
  /** Speed gained since the driver acted, m/s. */
  const gained = (t: number) => {
    const up = Math.min(Math.max(t - from, 0), RISE), full = Math.min(Math.max(t - top, 0), hold), down = Math.min(Math.max(t - end, 0), drop)
    return acc * G * ((up * up) / (2 * RISE) + full + down - (down * down) / (2 * drop))
  }
  return {
    time: to + REST, from, to, push: PUSH[move],
    at: t => ({ a: a(t), v: turns(move) ? v0 : move === 'start' ? gained(t) : Math.max(0, v0 - gained(t)) }),
  }
}

/** Radius of the bend in metres. */
export const radius = (acc: number, speed: number) => (speed / 3.6) ** 2 / (acc * G)

/** How far the body of the vehicle leans, in radians, once per frame: a spring with a little
 *  damping follows the acceleration. For the picture only, the goods do not feel it. */
export function lean(d: Drive, frames: number, fps: number, perG: number): Float32Array {
  const out = new Float32Array(frames), w = 2 * Math.PI * 1.1, damp = 0.42, n = 8, dt = 1 / (fps * n)
  let x = 0, u = 0
  for (let i = 1; i < frames; i++) {
    for (let k = 0; k < n; k++) {
      u += (w * w * (perG * d.at((i - 1) / fps + k * dt).a - x) - 2 * damp * w * u) * dt
      x += u * dt
    }
    out[i] = x
  }
  return out
}

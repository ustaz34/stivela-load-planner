// How every axle load came about, as a line that can be checked with a pocket calculator:
// cargo × lever / distance + empty vehicle. The same sums as crates/loadplan-core/src/axle.rs.
import { num } from '../format'
import type { AxleLoad, Vehicle } from '../model'

const m = (mm: number) => num(mm / 1000, 3, true)
/** "a − b" with the sign that b brings along. */
const less = (a: number, b: number) => (b < 0 ? `${m(a)} + ${m(-b)}` : `${m(a)} − ${m(b)}`)

/** `weight` kilograms with their centre of gravity `x` behind the front wall. Returns null
 *  when the line would not give the load the engine found. */
export function lever(v: Vehicle, a: AxleLoad, weight: number, x: number): string | null {
  const s = v.axles, w = num(weight), rest = ` + ${num(a.empty)}`
  let share: number, line: string
  if (a.group === 'gross') [share, line] = [1, w]
  else if (s.type === 'semi') {
    const span = s.group - s.kingpin, pin = (s.group - x) / span
    const onPin = `${w} × (${less(s.group, x)}) / (${less(s.group, s.kingpin)})`
    if (a.group === 'trailer') [share, line] = [1 - pin, `${w} × (${less(x, s.kingpin)}) / (${less(s.group, s.kingpin)})`]
    else if (a.group === 'kingpin') [share, line] = [pin, onPin]
    else if (a.group === 'steer') [share, line] = [(pin * s.fifth) / s.wheelbase, `${onPin} × ${m(s.fifth)} / ${m(s.wheelbase)}`]
    else if (a.group === 'drive') [share, line] = [pin * (1 - s.fifth / s.wheelbase), `${onPin} × (${less(s.wheelbase, s.fifth)}) / ${m(s.wheelbase)}`]
    else return null
  } else if (s.type === 'rigid') {
    const span = s.rear - s.front, back = (x - s.front) / span
    if (a.group === 'rear') [share, line] = [back, `${w} × (${less(x, s.front)}) / (${less(s.rear, s.front)})`]
    else if (a.group === 'front') [share, line] = [1 - back, `${w} × (${less(s.rear, x)}) / (${less(s.rear, s.front)})`]
    else return null
  } else return null
  return Math.abs(share * weight + a.empty - a.load) < 1 ? line + rest : null
}

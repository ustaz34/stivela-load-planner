// The loaded vehicle for the first page: a still of the 3D view in colours made for white
// paper. The stage looks afterwards as it did before.
import { ink } from '../data/palette'
import type { Plan, Vehicle, VehiclePlan } from '../model'
import { DARK, LIGHT, type StageTheme } from '../scene/stage'
import type { GoodsLoad } from '../state/doc'
import { step } from '../state/plan'
import { shown, stage } from '../state/stage'
import { dark, tab } from '../state/ui'
import { SHOT, type Job } from './compose'

const PAPER: StageTheme = { back: '#ffffff', line: '#1f3fc8', rule: '#1f3fc8', linePower: 0.7, shadow: '#1a2666', shadowOpacity: 0.3, crease: '#1a2666', light: 1 }

/** Dots per point: 288 to the inch. */
const FINE = 4
/** Cut off all around: the shading of the 3D view is not sound at its very edge. */
const TRIM = 8

/** null where there is no 3D view. */
export async function takeShot(load: GoodsLoad, plan: Plan, at = 0): Promise<Job['shot']> {
  const s = stage.peek(), v = plan.vehicles[at]
  if (!s || !v) return null
  const on = shown.peek(), extras = s.extras.visible, names = s.names
  const dress = (load: GoodsLoad, plan: VehiclePlan, type: Vehicle) => {
    s.setVehicle(type)
    s.setCargo(load.items, plan.groups, load.items.map(i => ink(i.color)), false)
  }
  // The braking test leaves the goods where they slid to, and the vehicle leaning. It puts its
  // moment back on the stage when `shown` is set again below.
  const same = on?.plan === v && on.load === load && tab.peek() !== 'brake'
  let still: HTMLCanvasElement
  try {
    if (!same) dress(load, v, load.fleet[v.fleet].vehicle)
    s.model.object.quaternion.identity()
    s.model.object.position.set(0, 0, 0)
    s.cargo.tick(10)
    s.cargo.setStep(Infinity)
    s.cargo.mark(() => 0)
    s.extras.visible = false
    // The words on the ground speak the language of the program, not that of the report.
    s.setNames('', '')
    s.theme(PAPER)
    still = s.still('iso', SHOT.w * FINE + 2 * TRIM, SHOT.h * FINE + 2 * TRIM)
  } finally {
    s.extras.visible = extras
    s.setNames(names.front, names.back)
    s.theme(dark.peek() ? DARK : LIGHT)
    if (!same && on) dress(on.load, on.plan, on.type)
    s.cargo.setStep(step.peek())
    s.touch()
    // Whoever highlights pieces on the stage does it again.
    if (on) shown.value = { ...on }
  }
  const c = Object.assign(document.createElement('canvas'), { width: SHOT.w * FINE, height: SHOT.h * FINE })
  c.getContext('2d')!.drawImage(still, -TRIM, -TRIM)
  const file = await new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', 0.9))
  return file && { picture: { w: c.width, h: c.height, jpeg: new Uint8Array(await file.arrayBuffer()) }, vehicle: at }
}

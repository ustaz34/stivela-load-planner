// Takes a plan of several vehicles over into the program, with the goods that found no place.
import { LEGAL } from '../../data/rules'
import { lang } from '../../i18n'
import { OPEN, pack } from '../../io/link'
import type { Load, Plan } from '../../model'
import { newGoods, PAPERS, type Goods } from '../../state/doc'
import { beside, program } from '../to'
import { listed } from './fleet'

export function addressAll(load: Load, plan: Plan): string {
  const items: Goods[] = []
  for (const g of load.items) items.push(newGoods(items, g))
  // The vehicle goes as the library has it; the receiver puts the law on it again.
  const fleet = load.fleet.map(f => ({ ...f, vehicle: listed(f.vehicle.id) }))
  return program(OPEN + pack({ load: { ...load, items, fleet }, plan, nos: plan.vehicles.map((_, i) => i + 1), papers: { ...PAPERS }, legal: LEGAL, securing: {}, lang: lang.value }))
}

export function openAll(load: Load, plan: Plan) {
  const to = addressAll(load, plan)
  if (beside.target) open(to, beside.target, beside.rel)
  else location.href = to
}

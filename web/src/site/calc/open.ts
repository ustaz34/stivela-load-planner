// Takes a plan from a calculator over into the program. Fetched when somebody asks for it.
import { LEGAL } from '../../data/rules'
import { lang } from '../../i18n'
import { OPEN, pack } from '../../io/link'
import { count, type Group, type Rules, type Vehicle } from '../../model'
import { newGoods, PAPERS, RULES, type Doc, type Goods } from '../../state/doc'
import { beside, program } from '../to'
import { listed } from './fleet'

export interface Sent {
  name: string
  /** Id in the library. */
  vehicle: string
  /** The vehicle itself where it differs from the library. */
  custom?: Vehicle
  goods: Partial<Goods>[]
  /** Blocks of one vehicle; `item` is an index into `goods`. Quantities are counted from them. */
  groups: Group[]
  rules?: Partial<Rules>
  /** Choices of the securing calculation. */
  securing?: Doc['securing']
}

/** The address of the program with this plan in it. */
export function address({ name, vehicle, goods, groups, rules, securing = {}, custom }: Sent): string {
  const items: Goods[] = []
  for (const g of goods) items.push(newGoods(items, { ...g, qty: groups.reduce((n, b) => n + (b.item === items.length ? count(b) : 0), 0) }))
  const load = { name, items, stops: [], fleet: [{ vehicle: custom ?? listed(vehicle), count: null, cost: 1 }], rules: { ...RULES, ...rules } }
  // The receiver counts the figures again.
  const plan = { vehicles: [{ fleet: 0, groups, stats: null as never }], left: [] }
  return program(OPEN + pack({ load, plan, nos: [1], papers: { ...PAPERS }, legal: LEGAL, securing, lang: lang.value }))
}

export function openPlan(sent: Sent) {
  const to = address(sent)
  if (beside.target) open(to, beside.target, beside.rel)
  else location.href = to
}

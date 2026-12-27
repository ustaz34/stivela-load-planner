// The finished pallets go into the program as the program itself would have built them: one row
// of pallets, with the cartons on them, loaded into a trailer. Fetched when somebody asks.
import { num, size as sizeText } from '../../../format'
import { newGoods } from '../../../state/doc'
import { builtOf } from '../../../state/pallets'
import { listed } from '../../calc/fleet'
import { address, openPlan, type Sent } from '../../calc/open'
import { cartonItem, palletOf, type Answer, type Question, type Way } from './count'

export function sent(q: Question, a: Answer, way: Way): Sent {
  const carton = newGoods([], { ...cartonItem(q, a.per), name: `Koli ${sizeText(q.size)}` }), pallet = palletOf(q), build = a.build!
  return {
    name: `${num(way.pallets)} palet, ${listed(way.id).name}`, vehicle: way.id, groups: way.layout,
    goods: [{ name: `Palet: ${num(a.per)} × ${carton.name}`, size: build.size, weight: build.gross, turn: 'upright', topLoad: build.topLoad, floorOnly: true, kind: 'pallet', built: builtOf(build, [carton], pallet) }],
  }
}

export const openPallets = (q: Question, a: Answer, way: Way) => openPlan(sent(q, a, way))
export const addressOf = (q: Question, a: Answer, way: Way) => address(sent(q, a, way))

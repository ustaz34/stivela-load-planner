// The lines of a result that is sent to somebody: the goods, what they add up to and what they
// are charged as, and how many of each vehicle they take.
import { cubic, kg, num, size as sizeText } from '../../../format'
import type { Plan } from '../../../model'
import { listed } from '../../calc/fleet'
import { massOf, weighed } from '../../calc/weighed'
import { charged, sums, used, VEHICLES, type Question } from './count'

/** More rows than this are only counted: a message is read on a phone. */
const LISTED = 10

/** `plans`: one for every vehicle of the list, or none where the list was too long to plan. */
export function lines(q: Question, plans: (Plan | null)[]): string[] {
  const rows = used(q.rows), s = sums(q.rows), c = charged(q.rows, q.road), known = weighed(rows)
  return [
    `Toplam ${cubic(s.volume, 2)}, ${num(s.pieces)} parça, ${massOf(known, s.weight, 'ağırlık yazılmadı')}${q.turn === 'any' ? ', koliler yan yatırılabilir' : ''}.`,
    ...(rows.length > LISTED
      ? [`${num(rows.length)} çeşit mal.`]
      : rows.map(r => `${num(r.qty)} adet ${sizeText(r.size)}${r.weight ? `, tanesi ${kg(r.weight, 2)}` : known === 'some' ? ', ağırlığı yazılmadı' : ''}.`)),
    `Ücrete esas${known === 'all' ? '' : ', en az'}: karayolu ${kg(c.road)} (1 m³ = ${num(q.road)} kg), havayolu ${kg(c.air, 1)}, denizyolu parsiyel ${num(c.sea, 2)} W/M.`,
    ...VEHICLES.flatMap((id, i) => {
      const p = plans[i]
      if (!p) return []
      const out = p.left.reduce((n, l) => n + l.qty, 0)
      const takes = !p.vehicles.length ? 'yüklenemiyor' : `${num(p.vehicles.length)} araç${out ? `, ${num(out)} parça sığmıyor` : ''}`
      return [`${listed(id).name}: ${takes}.`]
    }),
    ...(known !== 'all' && plans.some(Boolean) ? ['Ağırlığı yazılmayan mal ağırlık sınırlarına sayılmadı: gerçekte daha çok araç gerekebilir.'] : []),
  ]
}

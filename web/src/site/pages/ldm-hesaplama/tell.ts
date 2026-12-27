// What the page says in whole sentences: the stacks the trailer cannot take, and the lines a
// forwarder sends along with an offer.
import { cm, kg, metres, num, tonnes } from '../../../format'
import { vehicle } from '../../calc/fleet'
import { massOf, weighed } from '../../calc/weighed'
import { layers, sum, TRAILER, WIDTH, type Lay, type Question, type Row } from './count'

/** Says which rows are counted with fewer layers than asked for, or nothing. */
export function cutStacks(rows: Row[]): string | null {
  const H = vehicle(TRAILER).inner[2]
  // A piece that is higher than the trailer itself has a message of its own.
  const cut = rows.flatMap((r, i) => (r.height !== null && r.height <= H && layers(r) < r.stack ? [{ r, no: i + 1 }] : []))
  if (!cut.length) return null
  if (cut.length > 1) return `Tenteli dorsenin ${cm(H)} cm’lik yük yüksekliği yetmediği için ${cut.map(c => `${c.no}. yük ${c.r.stack} yerine ${layers(c.r)} kat`).join(', ')} üzerinden hesaplandı.`
  const [{ r, no }] = cut
  return `${rows.length > 1 ? `${no}. yük: ` : ''}${r.stack} kat × ${cm(r.height!)} cm = ${cm(r.stack * r.height!)} cm, tenteli dorsenin ${cm(H)} cm’lik yük yüksekliğini aştığı için LDM ${layers(r)} kat üzerinden hesaplandı.`
}

/** Says that the goods are too heavy for one trailer, however short they lie, or nothing. */
export function overweight(weight: number): string | null {
  const { payload } = vehicle(TRAILER)
  return weight > payload ? `Toplam ağırlık tenteli dorsenin ${tonnes(payload, 2)} sınırını aşıyor: yer yetse de en az ${num(Math.ceil(weight / payload))} araç gerekir.` : null
}

export const lengths = (lay: Lay) => (lay.trailers.length > 1
  ? `${num(lay.trailers.length)} dorse: ${lay.trailers.map(t => metres(t.length)).join(' + ')}`
  : metres(lay.trailers[0].length))

export function lines(q: Question, lay: Lay): string[] {
  const v = vehicle(TRAILER), total = sum(q), cut = cutStacks(q.rows), heavy = overweight(total.weight), known = weighed(q.rows)
  const piece = (r: Row, i: number) => {
    const sides = [r.length, r.width, ...(r.height === null ? [] : [r.height])].map(cm).join(' × ')
    const weight = r.weight ? `tanesi ${kg(r.weight, 1)}` : 'ağırlığı yazılmadı'
    const stacked = layers(r) > 1 ? `${layers(r)} kat üst üste` : 'üst üste konmadan'
    return `${q.rows.length > 1 ? `${i + 1}. yük: ` : ''}${num(r.qty)} parça ${sides} cm, ${weight}, ${stacked}.`
  }
  return [
    `LDM hesabı, tenteli dorse (iç en ${cm(v.inner[1])} cm, yük yüksekliği ${cm(v.inner[2])} cm).`,
    ...q.rows.map(piece),
    ...(cut ? [cut] : []),
    `Formülle (boy × en ÷ ${num(WIDTH / 1000, 1)} m): ${num(total.ldm, 2, true)} ldm.`,
    `Dorsede kapladığı boy: ${lengths(lay)}.${lay.left ? ` ${num(lay.left)} parça yerleştirilemedi.` : ''}`,
    ...(heavy ? [heavy] : []),
    `Ücrete esas ağırlık${known === 'all' ? '' : ', en az'}: ${kg(Math.round(total.chargeable))} (1 ldm = ${num(q.perLdm)} kg, 1 m³ = ${num(q.perM3)} kg, gerçek ağırlık ${massOf(known, total.weight, 'yazılmadı')}).`,
    ...(total.partial ? ['Yüksekliği yazılmayan yük m³ hesabına girmedi.'] : []),
  ]
}

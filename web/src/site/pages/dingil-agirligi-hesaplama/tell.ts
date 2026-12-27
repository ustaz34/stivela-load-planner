// What the page says in whole sentences: the name of a limit that is missed, the load on the
// king pin, and the lines of a result that is sent to somebody.
import { cm, kg, num, pct } from '../../../format'
import type { Finding } from '../../../ui/balance/statics'
import { described, laid, lawful, tares, type Answer, type Load, type Setup } from './axle'
import { nameOf } from './words'

export const up = (n: number) => Math.ceil(n - 1e-6)

/** The name of a limit as the table beside it has it: the tractor may stand for its king pin. */
export function calledIn(a: Answer, box: boolean) {
  const axlesOf = (by: string) => a.rows.find(r => r.by === (by === 'kingpin' ? 'tractor' : by))?.axles ?? 1
  return (by: Finding['by']) => nameOf(by === 'kingpin' && a.rows.some(r => r.by === 'tractor') ? 'tractor' : by, axlesOf(by.replace('lift-', '')), box)
}

/** A missed limit with what is over or short. Containers name a distance, not a weight. */
export function missedBy(a: Answer, box: boolean, f: Finding): string {
  const name = calledIn(a, box)(f.by)
  return f.by === 'forward' || f.by === 'back' || f.by.startsWith('lift-') ? name : `${name} ${num(up(f.over))} kg ${f.by === 'leastDrive' ? 'eksik' : 'fazla'}`
}

/** The load on the king pin, from the load alone and with the empty trailer: the table and the
 *  program mean the second. */
export function onKingpin(a: Answer, setup: Setup): string | null {
  if (!a.pin || a.pin.load < 0) return null
  const box = lawful(setup).kind === 'container'
  const said = `Yükten king pin’e ${kg(up(a.pin.load))} biner, boş ${box ? 'şasi ve konteynerle' : 'dorseyle'} birlikte ${kg(up(a.pin.load + a.pin.empty))}.`
  // Empty weights typed in say nothing about how much of the trailer rests on the pin.
  return setup.own.tare ? `${said} Boşken king pin’e binen ${kg(a.pin.empty)} örnek aracın değeridir.` : said
}

export function lines(setup: Setup, loads: Load[], a: Answer): string[] {
  const v = lawful(setup), box = v.kind === 'container', [L] = v.inner
  const own = setup.own.tare && tares(described(setup))
  const pin = onKingpin(a, setup), missed = a.missed.filter(f => f.firm)
  return [
    `Dingil hesabı, ${v.name}, yük ${kg(a.weight)}.`,
    ...(own ? [`Aracın boş ağırlıkları (önden arkaya): ${own.map(n => kg(n)).join(', ')}.`] : []),
    ...loads.map((typed, i) => {
      const l = laid(typed, L)
      return `${i + 1}. yük: ${kg(l.weight)}, ${typed.spread ? 'tabana yayılı' : `boy ${cm(l.length)} cm, ön duvardan ${cm(l.at)} cm`}.`
    }),
    ...a.rows.map(r => `${nameOf(r.by, r.axles, box)}: ${num(up(r.load))} kg, sınır ${num(r.max)} kg.`),
    ...(a.share ? [`Çeker dingillerin payı ${pct(Math.max(0, a.share.value), 1)}.`] : []),
    ...(pin ? [pin] : []),
    ...(a.rows.length ? [] : ['Dingil sınırları denetlenmedi, yalnız taşıma sınırına bakıldı.']),
    missed.length ? `Aşılan sınırlar: ${missed.map(f => missedBy(a, box, f)).join(', ')}.` : a.rows.length ? 'Sınırların hepsi içinde.' : 'Taşıma sınırı içinde.',
  ]
}

// The plan as a few lines of plain text for a messenger or an e-mail.
import { kg, metres, num, pct, size } from '../../format'
import { lang, strings } from '../../i18n'
import type { Parcel } from '../../io/link'
import { count } from '../../model'
import { talk } from './say'

const words = strings({
  tr: { title: 'Yükleme planı', full: (s: string) => `doluluk ${s}`, free: (s: string) => `boş kalan boy ${s}`, left: 'Sığmayan', more: (n: string) => `ve ${n} kalem daha`, vehicles: (n: string) => `ve ${n} araç daha`, plate: 'Plaka', open: 'Planı telefonda açmak için' },
  en: { title: 'Loading plan', full: s => `${s} full`, free: s => `${s} of length free`, left: 'Left out', more: n => `and ${n} more items`, vehicles: n => `and ${n} more vehicles`, plate: 'Licence plate', open: 'Open the plan on a phone' },
  de: { title: 'Ladeplan', full: s => `zu ${s} gefüllt`, free: s => `${s} Länge frei`, left: 'Nicht verladen', more: n => `und ${n} weitere Positionen`, vehicles: n => `und ${n} weitere Fahrzeuge`, plate: 'Kennzeichen', open: 'Plan auf dem Telefon öffnen' },
})

const MOST_ROWS = 25, MOST_VEHICLES = 10

export function message(p: Parcel, link?: string): string {
  const w = words(), t = talk(lang.value)
  const { load, plan } = p
  const blocks = plan.vehicles.slice(0, MOST_VEHICLES).map((v, k) => {
    const type = load.fleet[v.fleet].vehicle, s = v.stats, free = type.inner[0] - s.length
    const rows = load.items.map((item, i) => ({ item, n: v.groups.reduce((a, g) => a + (g.item === i ? count(g) : 0), 0) })).filter(r => r.n)
    return [
      `${t.list([t.put(t.w.vehicle, p.nos[k]), type.name].filter(Boolean))}: ${t.list([t.count('piece', s.pieces), kg(s.weight), w.full(pct(s.fill)), ...(free >= 100 ? [w.free(metres(free))] : [])])}`,
      ...rows.slice(0, MOST_ROWS).map(({ item, n }) => `- ${t.count(item.kind, n)} ${item.name ? `${item.name} (${size(item.size)})` : size(item.size)}`),
      ...(rows.length > MOST_ROWS ? [`- ${w.more(num(rows.length - MOST_ROWS))}`] : []),
    ].join('\n')
  })
  if (plan.vehicles.length > MOST_VEHICLES) blocks.push(w.vehicles(num(plan.vehicles.length - MOST_VEHICLES)))
  const { plate, trailerPlate } = p.papers
  return [
    [`${w.title}${load.name ? ': ' + load.name : ''}`, ...(plate || trailerPlate ? [`${w.plate}: ${[plate, trailerPlate].filter(Boolean).join(' / ')}`] : [])].join('\n'),
    ...blocks,
    ...(plan.left.length ? [`${w.left}: ${t.list(plan.left.slice(0, MOST_ROWS).map(l => `${t.count(load.items[l.item].kind, l.qty)} ${t.goods(load.items[l.item])}`))}`] : []),
    ...(link ? [`${w.open}:\n${link}`] : []),
  ].join('\n\n')
}

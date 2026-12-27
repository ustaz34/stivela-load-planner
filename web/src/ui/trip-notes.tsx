// What the balance tab and the report find along the trip, in one line for the summary. The
// engine judges a plan as it leaves; the screen must not call it faultless while the paper of
// the same plan warns about what is left after a stop.
import { asBuilt, legalLimits } from '../data/legal'
import { strings } from '../i18n'
import type { Stats, Vehicle } from '../model'
import { doc, type Legal } from '../state/doc'
import type { Shown } from '../state/stage'
import { tab } from '../state/ui'
import { bare, findings, lean, rowsOf, SPARE, unweighed, type Line } from './balance/statics'
import { broken, nameOf, useLines, useTrip } from './balance/trip'
import { Icon } from './icons'

const words = strings({
  tr: { start: 'Çıkışta', after: (n: number, name: string) => `${n}. duraktan${name ? ` (${name})` : ''} sonra`, over: 'dingil yükleri uygun değil', aside: 'yük bir yana ağır', high: 'ağırlık merkezi yüksek', thin: 'dingillerde pay çok az', bare: 'aracın boş dingil yükleri bilinmiyor', show: 'Dengeye bak' },
  en: { start: 'When leaving', after: (n, name) => `After stop ${n}${name ? ` (${name})` : ''}`, over: 'axle loads out of bounds', aside: 'the load leans to one side', high: 'the centre of gravity is high', thin: 'hardly any axle load to spare', bare: 'the empty axle loads of the vehicle are unknown', show: 'See the balance' },
  de: { start: 'Bei Abfahrt', after: (n, name) => `Nach Stopp ${n}${name ? ` (${name})` : ''}`, over: 'Achslasten nicht in Ordnung', aside: 'die Ladung hängt zur Seite', high: 'der Schwerpunkt liegt hoch', thin: 'kaum Reserve bei den Achslasten', bare: 'die leeren Achslasten des Fahrzeugs sind unbekannt', show: 'Gewichtsverteilung ansehen' },
})

export type Note = 'over' | 'aside' | 'high' | 'thin' | 'bare'

/** The notes on every leg, the first being the departure, whose excess weight and list to one
 *  side the engine's own findings already tell. The same rules as in the report. */
export function notes(type: Vehicle, legs: Stats[], lines: Line[], legal: Legal): { notes: Note[]; firm: boolean }[] {
  const law = legalLimits(asBuilt(type), legal), m = { lines, strict: !!law.drive?.firm }
  let least = SPARE - 1e-6, thin = -1
  const out = legs.map((s, leg) => {
    const found = findings(m, s).filter(f => leg || f.by.startsWith('lift-') || f.by === 'leastSteer')
    const { lopsided, high } = lean(type, s), list: Note[] = []
    if (found.length) list.push('over')
    if (leg && lopsided) list.push('aside')
    if (high) list.push('high')
    if (!leg && bare(s)) list.push('bare')
    if (s.axles.length) for (const r of [...rowsOf(type, s, law), { load: s.weight, max: type.payload }]) {
      const part = (r.max - r.load) / r.max
      if (r.max > 0 && part < least) { least = part; thin = leg }
    }
    return { notes: list, firm: found.some(f => f.firm) }
  })
  // What is over its limit has been told as such.
  if (thin >= 0 && least >= 0) out[thin].notes.push('thin')
  return out
}

/** `fine` is said only when the trip has nothing to add to it. */
export function TripNotes({ s, fine }: { s: Shown; fine: string | null }) {
  const w = words(), trip = useTrip(s), lines = useLines(s.type)
  const good = fine && <li class="ok"><Icon name="check" /><span>{fine}</span></li>
  if (broken.value || unweighed(s.load.items, s.plan.groups).length) return good
  if (!lines || trip.some(l => !l.stats)) return null
  const all = notes(s.type, trip.map(l => l.stats!), lines, doc.value.legal).map((n, i) => ({ ...n, i })).filter(n => n.notes.length)
  if (!all.length) return good
  const first = all.slice(0, 2).map(n => `${n.i ? w.after(trip[n.i].stop! + 1, nameOf(s, trip[n.i].stop!)) : w.start}: ${n.notes.map(k => w[k]).join(', ')}.`)
  const tone = all.some(n => n.firm) ? 'error' : 'warning'
  return <li class={tone}><Icon name={tone} /><span>{first.join(' ')}{all.length > 2 && ` +${all.length - 2}`} <button type="button" onClick={() => { tab.value = 'balance' }}>{w.show}</button></span></li>
}

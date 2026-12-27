// What still fits into the free room, with one press per suggestion.
import { ink } from '../data/palette'
import { num, pct } from '../format'
import { strings } from '../i18n'
import { lookAtAll, room, take, taking } from '../state/fill'
import { shown } from '../state/stage'
import { Button } from './primitives'

const words = strings({
  tr: {
    title: 'Boş yere ne sığar', how: 'Her satır tek başına geçerlidir. Eklenen parça sipariş adedine yazılır; yerleşmiş bloklar kıpırdamaz.', add: 'Ekle', fill: (p: string) => `doluluk ${p}`,
    looking: 'Hesaplanıyor', none: 'Listedeki kalemlerden bir parça daha sığmıyor.', more: (n: number) => `Kalan ${n} kalemi de dene`,
  },
  en: {
    title: 'What still fits', how: 'Every line holds by itself. Added pieces raise the ordered quantity; blocks in place do not move.', add: 'Add', fill: p => `${p} filled`,
    looking: 'Working it out', none: 'Not one more piece of any goods on the list fits.', more: n => `Try the other ${n} rows too`,
  },
  de: {
    title: 'Was noch hineinpasst', how: 'Jede Zeile gilt für sich. Hinzugefügte Stücke erhöhen die Bestellmenge; geladene Blöcke bleiben stehen.', add: 'Dazu', fill: p => `Füllgrad ${p}`,
    looking: 'Wird berechnet', none: 'Von keiner Ware der Liste passt noch ein Stück.', more: n => `Auch die übrigen ${n} Zeilen prüfen`,
  },
})

/** Rows shown at once. */
const ROWS = 5

export function StillFits() {
  const w = words()
  const r = room.value, s = shown.value
  if (!r || !s || r.plan !== s.plan) return null
  const inner = s.type.inner[0] * s.type.inner[1] * s.type.inner[2]
  return (
    <section class="still-fits">
      <h3>{w.title}{r.open > 0 && <small>{w.looking}</small>}</h3>
      {r.list.length > 0 && <p class="hint">{w.how}</p>}
      {!r.list.length && !r.open && <p class="hint">{w.none}</p>}
      {r.list.length > 0 && (
        <ul>
          {r.list.slice(0, ROWS).map(e => {
            const it = r.load.items[e.item]
            const more = (e.qty * it.size[0] * it.size[1] * it.size[2]) / inner
            return (
              <li key={it.id}>
                <i style={{ background: ink(it.color) }} />
                <span>{it.name}<small>{w.fill(pct(r.plan.stats.fill + more, 1))}</small></span>
                <b class="n">+{num(e.qty)}</b>
                <Button small icon="plus" disabled={taking.value} label={`${w.add}: ${it.name}`} onClick={() => void take(e)}>{w.add}</Button>
              </li>
            )
          })}
        </ul>
      )}
      {r.skipped > 0 && !r.open && <Button small look="bare" onClick={lookAtAll}>{w.more(r.skipped)}</Button>}
    </section>
  )
}

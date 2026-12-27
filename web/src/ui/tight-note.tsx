// Beside the result: the load fills the length with nothing to spare, and what a centimetre
// between the pallets would cost.
import { useEffect, useState } from 'preact/hooks'
import { tool } from '../engine/tools'
import { cm } from '../format'
import { strings } from '../i18n'
import { count, type VehiclePlan } from '../model'
import { cartonOf, type Capacity } from '../state/advice'
import type { Planned } from '../state/plan'
import { Icon } from './icons'
import { PLAY, tight } from './tight'

const words = strings({
  tr: {
    none: 'Boyda hiç boşluk kalmıyor', left: (cm: string) => `Boyda yalnız ${cm} cm boşluk kalıyor`,
    rows: (rows: number) => `${rows} sıra art arda duruyor.`,
    fewer: (n: number) => `Parçalar arasında 1 cm pay kalırsa bu araca ${n} tanesi sığar.`,
    last: 'Sıraların arasında 1 cm pay kalırsa son sıra girmez.',
    rule: 'Payı hesaba katmak için Kurallar’da «Koli payı»na 10 mm yazın.',
  },
  en: {
    none: 'Nothing is left over the length', left: cm => `Only ${cm} cm are left over the length`,
    rows: rows => `${rows} rows stand one behind the other.`,
    fewer: n => `With 1 cm between the pieces this vehicle takes ${n} of them.`,
    last: 'With 1 cm between the rows the last row does not go in.',
    rule: 'To plan with that room, enter 10 mm as “Allowance per carton” under Rules.',
  },
  de: {
    none: 'In der Länge bleibt nichts übrig', left: cm => `In der Länge bleiben nur ${cm} cm übrig`,
    rows: rows => `${rows} Reihen stehen hintereinander.`,
    fewer: n => `Mit 1 cm zwischen den Stücken passen ${n} davon in dieses Fahrzeug.`,
    last: 'Mit 1 cm zwischen den Reihen geht die letzte Reihe nicht mehr hinein.',
    rule: 'Um damit zu planen, unter Regeln bei „Zugabe je Karton“ 10 mm eintragen.',
  },
})

/** Pieces the vehicle takes with the play, for a load of one kind of goods; otherwise null. */
function useWithPlay(p: Planned, v: VehiclePlan, ask: boolean) {
  const [fit, setFit] = useState<{ of: VehiclePlan; count: number } | null>(null)
  useEffect(() => {
    const item = v.groups[0]?.item, it = p.load.items[item]
    if (!ask || !it || v.groups.some(g => g.item !== item)) return
    let here = true
    const carton = cartonOf(it)
    tool<Capacity>('capacity', p.load.fleet[v.fleet].vehicle, { ...p.load.rules, gap: PLAY }, carton)
      .then(c => { if (here && c.count > 0 && c.count < v.groups.reduce((n, g) => n + count(g), 0)) setFit({ of: v, count: c.count }) }, () => {})
    return () => { here = false }
  }, [v, ask])
  return fit?.of === v ? fit.count : null
}

export function TightNote({ p, v }: { p: Planned; v: VehiclePlan }) {
  const w = words(), t = tight(p.load.items, v.groups, p.load.fleet[v.fleet].vehicle.inner[0], p.load.rules.gap), fewer = useWithPlay(p, v, !!t)
  if (!t) return null
  return (
    <li class="warning">
      <Icon name="warning" />
      <span>{t.left > 0 ? w.left(cm(t.left)) : w.none}: {w.rows(t.rows)} {fewer === null ? w.last : w.fewer(fewer)} {w.rule}</span>
    </li>
  )
}

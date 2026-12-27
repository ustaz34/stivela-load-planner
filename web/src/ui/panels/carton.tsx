// The carton advisor: how many cartons of one kind fill the vehicle, and which small change
// of the carton's size lets more of them fit.
import { useSignal } from '@preact/signals'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { ink } from '../../data/palette'
import { tool } from '../../engine/tools'
import { cm, num, pct, size as sizeText } from '../../format'
import { strings } from '../../i18n'
import type { Vec3 } from '../../model'
import { askBest, askMap, best, bestDone, cartonOf, cellsAlong, map, mapOpen, stopAdvice, trouble, type Capacity, type Change, type Sweep } from '../../state/advice'
import { doc, editGoods, ready, undo, type Goods } from '../../state/doc'
import { vehicleType } from '../../state/plan'
import { keep, kept } from '../../state/storage'
import { chosen, openDialog, toast } from '../../state/ui'
import { CartonMap } from '../carton/map'
import { RearView } from '../carton/rear'
import { Icon } from '../icons'
import { Button, Cell, NumberField, Select } from '../primitives'
import '../../styles/carton.css'

const words = strings({
  tr: {
    goods: 'Koli', none: 'Listede koli yok. Bu bölüm, kolinin ölçüsünü biraz değiştirince araca kaç koli daha sığdığını gösterir.', nothing: 'Bu koli araca sığmıyor.',
    today: 'Bugünkü ölçü', changed: 'Yeni ölçü', pieces: 'koli', full: 'Araç yalnız bu koliyle dolarsa', gain: (n: string, p: string) => `${n} koli, ${p}`, same: 'aynı sayı', fill: (p: string) => `doluluk ${p}`,
    heavy: 'Bu kolide sınırı hacim değil ağırlık koyuyor. Ölçüyü değiştirmek araca daha çok koli sığdırmaz.', noLimit: 'Üst yük sınırı girilmemiş; koliler tavana kadar istiflenmiş sayıldı.', strength: 'Sınırı hesapla',
    range: 'En çok değişim', ranges: { 30: '3 cm', 60: '6 cm', 100: '10 cm' }, volume: 'İç hacim kaybı', volumes: { same: 'Olmasın', little: 'En çok %2', more: 'En çok %5' },
    best: 'En çok kazandıran değişiklikler', looking: (p: string) => `Bütün ölçüler deneniyor, ${p}`, noBetter: 'Bu sınırlar içinde daha çok koli sığdıran bir ölçü yok. Bugünkü ölçü bu araca uyuyor.', sides: ['boy', 'en', 'yükseklik'], volumeBy: (p: string) => `hacim ${p}`,
    year: 'Yılda bu koliden', cost: 'Bir seferin maliyeti', trips: 'Yılda tuttuğu yer', vehicles: 'araç', saving: 'Boşalan yerin değeri', from: (n: string) => `bugün ${n} araç`, perYear: 'yılda', assumed: 'Yıllık sayı için bu sevkiyatın 12 katı alındı; kendi sayınızı yazın.',
    honest: 'Kazanç, boşalan yere başka mal yüklendiğinde ya da araç sayısı düştüğünde gerçekleşir. Karışık yükteki etkisini görmek için yeni ölçüyü planda deneyin.', tryIt: 'Yeni ölçüyü planda dene', tried: (n: string, s: string) => `${n} artık ${s}`, undo: 'Geri al', trouble: 'Hesap yapılamadı. Koli ve araç ölçülerini denetleyin.',
  },
  en: {
    goods: 'Carton', none: 'There is no carton in the list. This page shows how many more cartons fit when their size changes a little.', nothing: 'This carton does not fit the vehicle.',
    today: 'Size today', changed: 'New size', pieces: 'cartons', full: 'If the vehicle is filled with this carton only', gain: (n, p) => `${n} cartons, ${p}`, same: 'same number', fill: p => `${p} full`,
    heavy: 'Weight sets the limit for this carton, not room. Another size does not bring more cartons into the vehicle.', noLimit: 'No limit for load on top is given; cartons are taken as stacked up to the roof.', strength: 'Work out the limit',
    range: 'Largest change', ranges: { 30: '3 cm', 60: '6 cm', 100: '10 cm' }, volume: 'Loss of room inside', volumes: { same: 'None', little: 'Up to 2%', more: 'Up to 5%' },
    best: 'Changes that bring most', looking: p => `Trying all sizes, ${p}`, noBetter: 'No size within these limits brings more cartons. The present one suits this vehicle.', sides: ['length', 'width', 'height'], volumeBy: p => `volume ${p}`,
    year: 'Cartons of this kind a year', cost: 'Cost of one trip', trips: 'Room taken a year', vehicles: 'vehicles', saving: 'Value of the room gained', from: n => `today ${n} vehicles`, perYear: 'a year', assumed: 'Twelve times this shipment is taken as the yearly number; enter your own.',
    honest: 'The gain becomes real when other goods use the room, or when a vehicle less is needed. To see the effect in a mixed load, try the new size in the plan.', tryIt: 'Try the new size in the plan', tried: (n, s) => `${n} is now ${s}`, undo: 'Undo', trouble: 'This could not be worked out. Check the sizes of the carton and the vehicle.',
  },
  de: {
    goods: 'Karton', none: 'Die Liste enthält keinen Karton. Diese Seite zeigt, wie viele Kartons mehr passen, wenn sich ihr Maß ein wenig ändert.', nothing: 'Dieser Karton passt nicht in das Fahrzeug.',
    today: 'Heutiges Maß', changed: 'Neues Maß', pieces: 'Kartons', full: 'Wenn das Fahrzeug nur mit diesem Karton gefüllt wird', gain: (n, p) => `${n} Kartons, ${p}`, same: 'gleiche Anzahl', fill: p => `${p} gefüllt`,
    heavy: 'Bei diesem Karton begrenzt das Gewicht, nicht der Raum. Ein anderes Maß bringt nicht mehr Kartons ins Fahrzeug.', noLimit: 'Keine Auflastgrenze angegeben; die Kartons gelten als bis unter das Dach stapelbar.', strength: 'Grenze berechnen',
    range: 'Größte Änderung', ranges: { 30: '3 cm', 60: '6 cm', 100: '10 cm' }, volume: 'Verlust an Innenraum', volumes: { same: 'Keiner', little: 'Bis 2 %', more: 'Bis 5 %' },
    best: 'Änderungen mit dem größten Gewinn', looking: p => `Alle Maße werden geprüft, ${p}`, noBetter: 'Kein Maß innerhalb dieser Grenzen bringt mehr Kartons unter. Das heutige passt zu diesem Fahrzeug.', sides: ['Länge', 'Breite', 'Höhe'], volumeBy: p => `Volumen ${p}`,
    year: 'Kartons dieser Art im Jahr', cost: 'Kosten einer Fahrt', trips: 'Belegter Raum im Jahr', vehicles: 'Fahrzeuge', saving: 'Wert des gewonnenen Raums', from: n => `heute ${n} Fahrzeuge`, perYear: 'im Jahr', assumed: 'Als Jahresmenge gilt das Zwölffache dieser Sendung; tragen Sie Ihre eigene Zahl ein.',
    honest: 'Der Gewinn entsteht, wenn andere Ware den Raum nutzt oder ein Fahrzeug entfällt. Die Wirkung in einer gemischten Ladung zeigt der Plan mit dem neuen Maß.', tryIt: 'Neues Maß im Plan ausprobieren', tried: (n, s) => `${n} misst jetzt ${s}`, undo: 'Rückgängig', trouble: 'Die Berechnung ist nicht möglich. Bitte die Maße von Karton und Fahrzeug prüfen.',
  },
})

type Range = '30' | '60' | '100'
type Contents = 'same' | 'little' | 'more'
const VOLUME: Record<Contents, [number, number]> = { same: [0, 0.05], little: [-0.02, 0.05], more: [-0.05, 0.05] }

/** "+1,5" or "−1,5"; nothing for zero. */
export const by = (mm: number) => (mm ? `${mm > 0 ? '+' : '−'}${cm(Math.abs(mm))}` : '')
/** The sign stays on the line of its number. */
export const share = (v: number) => `${v > 0 ? '+\u2060' : v < 0 ? '−\u2060' : ''}${pct(Math.abs(v), Math.abs(v) < 0.1 ? 1 : 0)}`

export default function CartonPanel() {
  const w = words()
  const cartons = doc.value.items.filter(i => ready(i) && (i.kind === 'carton' || i.kind === 'crate'))
  const vehicle = vehicleType.value
  const [id, setId] = useState<string | null>(null)
  const volume = (g: Goods) => g.qty * g.size[0] * g.size[1] * g.size[2]
  const g = cartons.find(i => i.id === (id ?? chosen.value)) ?? cartons.find(i => i.id === id) ?? [...cartons].sort((a, b) => volume(b) - volume(a))[0]
  if (!g || !vehicle) return <p class="panel-empty">{w.none}</p>
  return (
    <div class="carton">
      {cartons.length > 1 && <div class="form"><Select wide label={w.goods} value={g.id} options={cartons.map(i => [i.id, `${i.name}, ${sizeText(i.size)}`] as const)} onChange={setId} /></div>}
      <Advice key={g.id} g={g} />
    </div>
  )
}

function Advice({ g }: { g: Goods }) {
  const w = words()
  const vehicle = vehicleType.value!, rules = doc.value.rules
  const [range, setRange] = useState<Range>(() => kept<Range>('carton.range') ?? '60')
  const [contents, setContents] = useState<Contents>(() => kept<Contents>('carton.contents') ?? 'little')
  /** Changes of length, width and height under inspection. */
  const [pick, setPick] = useState<Vec3>([0, 0, 0])
  const touched = useSignal(false)
  const [now, setNow] = useState<Capacity | null>(null)
  const [then, setThen] = useState<Capacity | null>(null)

  const carton = cartonOf(g)
  const essence = JSON.stringify([carton, vehicle, rules, range, contents])
  const sweep: Sweep = { range: Number(range), step: range === '100' ? 10 : 5, height: pick[2], volume: VOLUME[contents] }
  const size = g.size.map((s, k) => s + pick[k]) as Vec3

  useEffect(() => stopAdvice, [])
  useEffect(() => {
    touched.value = false
    setPick([0, 0, 0])
    setThen(null)
    let gone = false
    tool<Capacity>('capacity', vehicle, rules, carton).then(c => { if (!gone) setNow(c) }, () => { if (!gone) setNow({ count: 0, limitedByWeight: false, layout: [] }) })
    const t = setTimeout(() => askBest(vehicle, rules, carton, { ...sweep, height: 0 }), 200)
    return () => { gone = true; clearTimeout(t) }
  }, [essence])
  const useless = !!now && (now.count === 0 || now.limitedByWeight)
  useEffect(() => {
    if (useless) { stopAdvice(); return }
    const t = setTimeout(() => askMap(vehicle, rules, carton, sweep), 120)
    return () => clearTimeout(t)
  }, [essence, pick[2], useless])
  useEffect(() => {
    if (!pick.some(Boolean)) { setThen(null); return }
    let gone = false
    tool<Capacity>('capacity', vehicle, rules, { ...carton, size }).then(c => { if (!gone) setThen(c) }, () => {})
    return () => { gone = true }
  }, [essence, ...pick])
  // The best change is what the page is for: it shows up by itself until the reader takes over.
  const top = best.value[0]
  useEffect(() => { if (top && !touched.value) setPick(top.by) }, [top && top.by.join()])

  if (!now) return null
  if (!now.count) return <p class="findings-line error"><Icon name="error" /><span>{trouble.value ? w.trouble : w.nothing}</span></p>
  const choose = (p: Vec3) => { touched.value = true; setPick(p) }
  const changed = pick.some(Boolean)
  return (
    <>
      <p class="carton-lead">{w.full}</p>
      <div class="form carton-pair">
        <Cell label={w.today} more={<><span class="n">{sizeText(g.size)}</span><br />{w.fill(pct(filled(g.size, now.count, vehicle.inner), 1))}</>}>{num(now.count)} <small>{w.pieces}</small></Cell>
        <Cell label={w.changed} more={changed && then ? <><span class="n">{sizeText(size)}</span><br />{then.count === now.count ? w.same : w.gain(signed(then.count - now.count), share(then.count / now.count - 1))}</> : ' '}>{changed && then ? <>{num(then.count)} <small>{w.pieces}</small></> : '–'}</Cell>
        <div class="carton-rear"><RearView layout={now.layout} inner={vehicle.inner} ink={ink(g.color)} /></div>
        <div class="carton-rear">{changed && then && <RearView layout={then.layout} inner={vehicle.inner} ink={ink(g.color)} />}</div>
      </div>
      {now.limitedByWeight
        ? <p class="findings-line warning"><Icon name="warning" /><span>{w.heavy}</span></p>
        : <>
          {g.topLoad === null && g.kind === 'carton' && <p class="carton-note"><span>{w.noLimit}</span> <button type="button" class="link" onClick={() => openDialog('strength', { id: g.id })}>{w.strength}</button></p>}
          <div class="form carton-limits">
            <Select label={w.range} value={range} options={(['30', '60', '100'] as const).map(k => [k, w.ranges[k]] as const)} onChange={v => { setRange(v); keep('carton.range', v) }} />
            <Select label={w.volume} value={contents} options={(['same', 'little', 'more'] as const).map(k => [k, w.volumes[k]] as const)} onChange={v => { setContents(v); keep('carton.contents', v) }} />
          </div>
          <CartonMap rows={map.value} open={mapOpen.value} side={cellsAlong(sweep)} sweep={sweep} size={g.size} now={now.count} pick={pick} onPick={choose} />
          <Best pick={pick} onPick={choose} />
          <Saving g={g} now={now.count} then={changed && then ? then.count : null} />
          <div class="carton-try">
            <Button look="main" disabled={!changed || !then} onClick={() => { editGoods(g.id, { size }); toast(w.tried(g.name, sizeText(size)), { action: { label: w.undo, run: undo } }) }}>{w.tryIt}</Button>
          </div>
        </>}
    </>
  )
}

const filled = (s: Vec3, count: number, inner: Vec3) => (s[0] * s[1] * s[2] * count) / (inner[0] * inner[1] * inner[2])
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`

function Best({ pick, onPick }: { pick: Vec3; onPick: (p: Vec3) => void }) {
  const w = words()
  const list = best.value, done = bestDone.value
  const what = (c: Change) => c.by.map((d, k) => d && `${w.sides[k]} ${by(d)}`).filter(Boolean).join(', ')
  return (
    <section class="carton-best">
      <h3>{w.best}</h3>
      {done < 1 && <p class="carton-look" role="status"><progress max={1} value={done} /><span>{w.looking(pct(done))}</span></p>}
      {done === 1 && !list.length && <p class="findings-line"><Icon name="check" /><span>{w.noBetter}</span></p>}
      <ul>
        {list.map(c => (
          <li key={c.by.join()}>
            <button type="button" aria-pressed={c.by.every((d, k) => d === pick[k])} onClick={() => onPick(c.by)}>
              <span class="n">{sizeText(c.size)}</span>
              <strong class="n">{signed(c.gain)}</strong>
              <small>{what(c)} cm, {w.volumeBy(share(c.volume))}</small>
              <small class="n">{share(c.gainShare)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Saving({ g, now, then }: { g: Goods; now: number; then: number | null }) {
  const w = words()
  const fleet = doc.value.fleet.find(f => f.vehicle.name === vehicleType.value?.name)
  const own = useMemo(() => kept<Record<string, number>>('carton.year') ?? {}, [])
  const [year, setYear] = useState<number | null>(own[g.id] ?? null)
  const [cost, setCost] = useState<number>(fleet?.cost ?? 0)
  const pieces = year ?? g.qty * 12
  // Cartons mostly travel with other goods, so the room they take counts, not whole vehicles.
  const before = pieces / now, after = then ? pieces / then : before
  const digits = before < 100 ? 1 : 0
  return (
    <section class="carton-saving">
      <div class="form">
        <NumberField label={w.year} min={1} max={1e8} value={pieces} onChange={v => { setYear(v); keep('carton.year', { ...own, [g.id]: v }) }} />
        <NumberField label={w.cost} unit="€" max={1e6} value={cost} onChange={v => setCost(v ?? 0)} />
        <Cell label={w.trips} more={w.from(num(before, digits))}>{num(after, digits)} <small>{w.vehicles}</small></Cell>
        <Cell label={w.saving} more={w.perYear}>{num(Math.max(0, before - after) * cost)} <small>€</small></Cell>
      </div>
      <p class="hint">{year === null && `${w.assumed} `}{w.honest}</p>
    </section>
  )
}

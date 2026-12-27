// Loose goods on pallets: which goods, on which pallet, how high. The finished pallets go
// into the goods list and are planned like any other goods.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { kg, num, size as sizeText } from '../../format'
import { strings } from '../../i18n'
import type { Vec3 } from '../../model'
import { load, undo } from '../../state/doc'
import { buildPallets, builtOf, contents, keepWishes, lastWishes, palletTypes, usePallets, type PalletType, type Palletized, type Wishes } from '../../state/pallets'
import { toast } from '../../state/ui'
import '../../styles/pallets.css'
import { Icon } from '../icons'
import { Pile } from '../pile'
import { Button, NumberField, Select, Sheet, Tick } from '../primitives'

const words = strings({
  tr: {
    title: 'Kolileri palete diz', pallet: 'Palet', own: 'Başka palet', length: 'Uzunluk', width: 'Genişlik', high: 'Palet yüksekliği', weight: 'Boş ağırlık', rated: 'Taşıma gücü', height: 'En yüksek boy, paletle', overhang: 'Kenardan taşma, en çok',
    stack: 'Dolu paletler üst üste konabilir', which: 'Palete konacak mallar', all: 'Hepsi', none: 'Hiçbiri', busy: 'Paletler diziliyor',
    sum: (n: string) => `${n} palet`, parts: (full: string, mixed: string) => `${full} tek çeşit, ${mixed} karışık`, full: 'hepsi tek çeşit', mixed: 'hepsi karışık', gross: (w: string) => `toplam ${w}`,
    times: (n: string) => `${n} adet`, top: (w: string) => `üstüne en çok ${w}`, noTop: 'üstüne palet konmaz',
    left: { tooBig: (n: string, g: string) => `${n} ${g} palete sığmıyor.`, tooHeavy: (n: string, g: string) => `${n} ${g} palet için fazla ağır.`, noRoom: (n: string, g: string) => `${n} ${g} paletlere yerleşmedi.` },
    unknown: 'Bazı kolilerin üst yük sınırı girilmemiş. Üst üste konacak paletlerde alttaki kolilerin dayanacağını siz denetleyin ya da sınırı yük listesinde mukavvadan hesaplatın.',
    note: (p: string) => `Palet üstünde kolinin üst yük sınırı %${p} sayılır: tahtaların arasına ve kenara denk gelen koli daha az taşır.`, limit: 'Yükseklik paletin kendisinden az olamaz.',
    nothing: 'Listede palete konacak mal yok. Önce mal ekleyin.', empty: 'Palete konacak malları işaretleyin.', failed: 'Bu ölçülerle palet dizilemedi. Palet ölçülerini ve yüksekliği denetleyin.',
    use: 'Paletleri listeye yaz', cancel: 'Vazgeç', done: (n: string) => `${n} palet yük listesine yazıldı`, undo: 'Geri al', name: (no: number) => `Palet ${no}`, unnamed: 'Adsız kalem',
  },
  en: {
    title: 'Build pallets', pallet: 'Pallet', own: 'Other pallet', length: 'Length', width: 'Width', high: 'Pallet height', weight: 'Empty weight', rated: 'Rated load', height: 'Greatest height, with pallet', overhang: 'Overhang, at most',
    stack: 'Finished pallets may be stacked', which: 'Goods for the pallets', all: 'All', none: 'None', busy: 'Building pallets',
    sum: n => (n === '1' ? '1 pallet' : `${n} pallets`), parts: (full, mixed) => `${full} of one kind, ${mixed} mixed`, full: 'all of one kind', mixed: 'all mixed', gross: w => `${w} in total`,
    times: n => `${n} of these`, top: w => `at most ${w} on top`, noTop: 'no pallet on top',
    left: { tooBig: (n, g) => `${n} × ${g}: larger than the pallet allows.`, tooHeavy: (n, g) => `${n} × ${g}: too heavy for the pallet.`, noRoom: (n, g) => `${n} × ${g}: found no place on a pallet.` },
    unknown: 'Some cartons have no limit for the load on top. If pallets are stacked, check yourself that the lower cartons will hold, or work out the limit from the board in the goods list.',
    note: p => `On a pallet a carton counts with ${p}% of its load limit: cartons above a gap between boards or at the edge carry less.`, limit: 'The height cannot be less than that of the pallet.',
    nothing: 'There are no goods for pallets in the list. Add goods first.', empty: 'Tick the goods that go on pallets.', failed: 'No pallet can be built with these sizes. Check the pallet and the height.',
    use: 'Put pallets into the list', cancel: 'Cancel', done: n => (n === '1' ? '1 pallet is now in the goods list' : `${n} pallets are now in the goods list`), undo: 'Undo', name: no => `Pallet ${no}`, unnamed: 'Unnamed item',
  },
  de: {
    title: 'Auf Paletten packen', pallet: 'Palette', own: 'Andere Palette', length: 'Länge', width: 'Breite', high: 'Höhe der Palette', weight: 'Leergewicht', rated: 'Tragfähigkeit', height: 'Größte Höhe mit Palette', overhang: 'Überstand, höchstens',
    stack: 'Fertige Paletten dürfen gestapelt werden', which: 'Ware für die Paletten', all: 'Alle', none: 'Keine', busy: 'Paletten werden gepackt',
    sum: n => (n === '1' ? '1 Palette' : `${n} Paletten`), parts: (full, mixed) => `${full} sortenrein, ${mixed} gemischt`, full: 'alle sortenrein', mixed: 'alle gemischt', gross: w => `zusammen ${w}`,
    times: n => `${n} Stück`, top: w => `Auflast höchstens ${w}`, noTop: 'nicht stapelbar',
    left: { tooBig: (n, g) => `${n} × ${g}: größer als die Palette erlaubt.`, tooHeavy: (n, g) => `${n} × ${g}: zu schwer für die Palette.`, noRoom: (n, g) => `${n} × ${g}: fand keinen Platz auf einer Palette.` },
    unknown: 'Bei manchen Kartons fehlt die zulässige Auflast. Prüfen Sie bei gestapelten Paletten selbst, ob die unteren Kartons halten, oder berechnen Sie die Auflast in der Ladeliste aus der Pappe.',
    note: p => `Auf der Palette zählt die zulässige Auflast eines Kartons zu ${p} %: Über Brettlücken und am Rand trägt er weniger.`, limit: 'Die Höhe muss größer sein als die der Palette.',
    nothing: 'In der Liste steht keine Ware für Paletten. Zuerst Ware hinzufügen.', empty: 'Haken Sie die Ware für die Paletten an.', failed: 'Mit diesen Maßen lässt sich keine Palette packen. Prüfen Sie Palette und Höhe.',
    use: 'Paletten in die Liste übernehmen', cancel: 'Abbrechen', done: n => (n === '1' ? '1 Palette steht jetzt in der Ladeliste' : `${n} Paletten stehen jetzt in der Ladeliste`), undo: 'Rückgängig', name: no => `Palette ${no}`, unnamed: 'Ohne Namen',
  },
})

const OWN = 'own'
const EURO: PalletType = { name: 'EPAL 1', size: [1200, 800, 144], weight: 25, rated: 1500, stacked: 5500 }

/** Goods that may still go on a pallet, as indices into the load. */
const loose = () => load.value.items.flatMap((i, k) => (i.kind === 'pallet' ? [] : [k]))

/** High enough for a full pallet, low enough for the doors of every vehicle in use. */
function usualHeight() {
  const doors = load.value.fleet.map(f => Math.min(f.vehicle.door?.[1] ?? Infinity, f.vehicle.inner[2]))
  return Math.min(1800, Math.floor((Math.min(...doors, 9000) - 50) / 50) * 50)
}

export default function Pallets({ onClose }: { onClose: () => void }) {
  const w = words(), l = load.value, can = loose()
  const [types, setTypes] = useState<PalletType[]>([EURO])
  const [wish, setWish] = useState<Wishes>(() => ({ pallet: EURO, height: usualHeight(), overhang: 0, stack: false, ...lastWishes() }))
  const [asked, setAsked] = useState<ReadonlySet<string>>(() => new Set(can.map(k => l.items[k].id)))
  const [out, setOut] = useState<{ p: Palletized; from: typeof l; asked: number[]; wish: Wishes } | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const set = (part: Partial<Wishes>) => setWish(o => ({ ...o, ...part }))
  const turn = (id: string) => setAsked(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  const same = types.find(t => t.name === wish.pallet.name && t.size.join() === wish.pallet.size.join())
  const items = can.filter(k => asked.has(l.items[k].id))

  useEffect(() => { palletTypes().then(setTypes, () => {}) }, [])
  useEffect(() => {
    if (!items.length || wish.height <= wish.pallet.size[2]) { setOut(null); setBusy(false); setFailed(false); return }
    let live = true
    setBusy(true)
    const t = setTimeout(() => buildPallets(l, items, wish).then(
      p => { if (live) { setOut({ p, from: l, asked: items, wish }); setBusy(false); setFailed(false) } },
      e => { if (live && e.message !== 'stale') { setOut(null); setBusy(false); setFailed(true) } },
    ), 200)
    return () => { live = false; clearTimeout(t) }
  }, [l, [...asked].join(), JSON.stringify(wish)])

  const shown = useMemo(() => out?.p.builds.map(b => ({ b, on: contents(b, out.from.items), built: builtOf(b, out.from.items, out.wish.pallet) })) ?? [], [out])
  const room = shown.reduce<Vec3>((m, s) => m.map((v, k) => Math.max(v, s.b.size[k])) as Vec3, [1, 1, 1])
  const total = shown.reduce((s, x) => s + x.b.count, 0), mixed = shown.reduce((s, x) => s + (x.on.length > 1 ? x.b.count : 0), 0)
  const title = (k: number) => out!.from.items[k].name || w.unnamed
  const stops = l.stops.length > 1

  const use = () => {
    if (!out) return
    keepWishes(out.wish)
    usePallets(out.p, out.from, out.asked, out.wish.pallet, (no, goods) => `${w.name(no)}: ${goods.slice(0, 3).map(g => `${num(g.n)} × ${g.name || w.unnamed}`).join(' + ')}${goods.length > 3 ? ' + …' : ''}`)
    toast(w.done(num(total)), { action: { label: w.undo, run: undo } })
    onClose()
  }

  if (!can.length) return <Sheet title={w.title} width={520} onClose={onClose}><p>{w.nothing}</p></Sheet>
  return (
    <Sheet title={w.title} width={920} onClose={onClose} footer={<>
      <Button onClick={onClose}>{w.cancel}</Button>
      <Button look="main" disabled={busy || !total} onClick={use}>{w.use}</Button>
    </>}>
      <div class="pallets">
        <div class="pallets-ask">
          <div class="form">
            <Select wide label={w.pallet} value={same ? same.name : OWN} options={[...types.map(t => [t.name, `${t.name}, ${num(t.size[0] / 10)} × ${num(t.size[1] / 10)} cm`] as const), [OWN, w.own] as const]}
              onChange={v => set({ pallet: types.find(t => t.name === v) ?? { ...wish.pallet, name: w.own, stacked: null } })} />
            {!same && <>
              <Side label={w.length} at={0} wish={wish} set={set} />
              <Side label={w.width} at={1} wish={wish} set={set} />
              <Side label={w.high} at={2} wish={wish} set={set} />
              <NumberField label={w.weight} unit="kg" digits={1} max={500} value={wish.pallet.weight} onChange={v => set({ pallet: { ...wish.pallet, weight: v ?? 0 } })} />
              <NumberField wide label={w.rated} unit="kg" min={1} max={20000} value={wish.pallet.rated} onChange={v => set({ pallet: { ...wish.pallet, rated: v ?? 1 } })} />
            </>}
            <NumberField label={w.height} unit="cm" digits={1} min={1} max={400} value={wish.height / 10} onChange={v => set({ height: Math.round((v ?? 0) * 10) })} />
            <NumberField label={w.overhang} unit="cm" digits={1} max={30} value={wish.overhang / 10} onChange={v => set({ overhang: Math.round((v ?? 0) * 10) })} />
          </div>
          <Tick checked={wish.stack} onChange={stack => set({ stack })}>{w.stack}</Tick>
          {can.length > 1 && <fieldset class="pallets-goods">
            <legend>{w.which}</legend>
            <div>
              <Button small look="bare" onClick={() => setAsked(new Set(can.map(k => l.items[k].id)))}>{w.all}</Button>
              <Button small look="bare" onClick={() => setAsked(new Set())}>{w.none}</Button>
            </div>
            <ul>{can.map(k => { const g = l.items[k]; return <li key={g.id}><Tick checked={asked.has(g.id)} onChange={() => turn(g.id)}><span>{g.name || w.unnamed}</span> <small class="n">{num(g.qty)} × {sizeText(g.size)}</small></Tick></li> })}</ul>
          </fieldset>}
        </div>
        <div class="pallets-out" aria-busy={busy}>
          <p class="pallets-sum" role="status">
            {busy ? w.busy : !items.length ? w.empty : wish.height <= wish.pallet.size[2] ? w.limit : failed ? w.failed : <><strong>{w.sum(num(total))}</strong> {total > 0 && <span>{!mixed ? w.full : mixed === total ? w.mixed : w.parts(num(total - mixed), num(mixed))}, {w.gross(kg(shown.reduce((s, x) => s + x.b.gross * x.b.count, 0)))}</span>}</>}
          </p>
          {out?.p.left.map(x => <p class="findings-line warning" key={x.item}><Icon name="warning" /><span>{w.left[x.reason](num(x.qty), title(x.item))}</span></p>)}
          <ul class="pallets-list">
            {shown.map(({ b, on, built }, k) => (
              <li key={k}>
                <Pile size={b.size} built={built} room={room} />
                <div>
                  <strong class="n">{w.times(num(b.count))}</strong>
                  {on.map(c => <span key={c.item}>{num(c.n)} × {title(c.item)}</span>)}
                  <small class="n">{sizeText(b.size)}, {kg(b.gross)}{stops && `, ${l.stops[b.stop]?.name}`}</small>
                  <small class="n">{b.topLoad > 0 ? w.top(kg(b.topLoad)) : w.noTop}</small>
                </div>
              </li>
            ))}
          </ul>
          {total > 0 && wish.stack && items.some(k => l.items[k].topLoad === null) && <p class="findings-line warning"><Icon name="warning" /><span>{w.unknown}</span></p>}
          {total > 0 && items.some(k => l.items[k].topLoad !== null) && <p class="hint">{w.note(num(wish.overhang > 0 ? 45 : 75))}</p>}
        </div>
      </div>
    </Sheet>
  )
}

function Side({ label, at, wish, set }: { label: string; at: 0 | 1 | 2; wish: Wishes; set: (p: Partial<Wishes>) => void }) {
  return <NumberField label={label} unit="cm" digits={1} min={1} max={300} value={wish.pallet.size[at] / 10} onChange={v => { const size = [...wish.pallet.size] as Vec3; size[at] = Math.round((v ?? 0) * 10); set({ pallet: { ...wish.pallet, size } }) }} />
}

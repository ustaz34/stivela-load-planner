// The shipment as an Excel file: what goes into it, and the download.
import { useState } from 'preact/hooks'
import { num } from '../../format'
import { strings } from '../../i18n'
import { fileName, save } from '../../io/save'
import { makeXlsx, XLSX } from '../../io/tables'
import { SPLIT, workbook, type Wanted } from '../../io/workbook'
import { brand } from '../../report/brand'
import { words as printed } from '../../report/words'
import { doc, load } from '../../state/doc'
import { editing, failure, planned, pulse } from '../../state/plan'
import { keep, kept } from '../../state/storage'
import { toast } from '../../state/ui'
import '../../styles/export.css'
import { Button, Sheet } from '../primitives'

const words = strings({
  tr: {
    title: 'Excel’e aktar', content: 'Dosyada bulunsun', goods: 'Yük listesi', vehicles: 'Araçlar ve dingil yükleri', order: 'Yükleme sırası',
    goodsMore: (n: string) => `${n} kalem. Excel’de değiştirip “Excel’den al” ile yeniden okutabilirsiniz.`, vehiclesMore: (n: string) => `${n} araç: doluluk, yükün ağırlığı ve hacmi, boş kalan boy, dingil yükleri ve sınırları.`,
    orderMore: (n: number) => `${n > SPLIT ? `${num(n)} araç tek sayfada` : n > 1 ? `Her araç için ayrı sayfa, ${num(n)} sayfa` : 'Tek sayfa'}: blok, diziliş, ön ve sol duvardan uzaklık, durak, ağırlık.`,
    empty: 'Yük listesi boş. Önce listeye mal ekleyin.', unfinished: 'Plan yok: kalemlerin ölçüsü ya da adedi eksik.', noVehicle: 'Plan yok: araç seçilmedi.', failed: 'Plan hesaplanamadı.', planning: 'Yükleme planı hazırlanıyor.', nothing: 'Hiçbir araca mal yerleşmedi.',
    searching: 'Daha iyi bir plan aranıyor. Dosya, indirdiğiniz andaki planı içerir.',
    download: 'Excel dosyasını indir', busy: 'Hazırlanıyor', saved: (n: string) => `${n} kaydedildi`, notSaved: 'Dosya kaydedilemedi. Yeniden deneyin.',
  },
  en: {
    title: 'Export to Excel', content: 'What to include', goods: 'Goods', vehicles: 'Vehicles and axle loads', order: 'Loading order',
    goodsMore: n => `Items: ${n}. You can change them in Excel and read them in again with “From Excel”.`, vehiclesMore: n => `Vehicles: ${n}. Filled share, weight and volume of the cargo, free length, axle loads and their limits.`,
    orderMore: n => `${n > SPLIT ? `${num(n)} vehicles on one sheet` : n > 1 ? `One sheet per vehicle, ${num(n)} sheets` : 'One sheet'}: block, arrangement, distance from the front and left wall, stop, weight.`,
    empty: 'The list of goods is empty. Add goods first.', unfinished: 'No plan: sizes or quantities are missing.', noVehicle: 'No plan: no vehicle has been chosen.', failed: 'The plan could not be worked out.', planning: 'The load plan is being prepared.', nothing: 'No goods found a place in a vehicle.',
    searching: 'A better plan is still being looked for. The file holds the plan at the moment of the download.',
    download: 'Download Excel file', busy: 'Preparing', saved: n => `${n} saved`, notSaved: 'The file could not be saved. Please try again.',
  },
  de: {
    title: 'Nach Excel exportieren', content: 'Inhalt der Datei', goods: 'Ladung', vehicles: 'Fahrzeuge und Achslasten', order: 'Ladereihenfolge',
    goodsMore: n => `Positionen: ${n}. In Excel geändert, lassen sie sich mit „Aus Excel“ wieder einlesen.`, vehiclesMore: n => `Fahrzeuge: ${n}. Füllgrad, Gewicht und Volumen der Ladung, freie Länge, Achslasten und ihre Grenzen.`,
    orderMore: n => `${n > SPLIT ? `${num(n)} Fahrzeuge auf einem Blatt` : n > 1 ? `Ein Blatt je Fahrzeug, ${num(n)} Blätter` : 'Ein Blatt'}: Block, Anordnung, Abstand von Stirnwand und linker Wand, Stopp, Gewicht.`,
    empty: 'Die Ladeliste ist leer. Zuerst Ware hinzufügen.', unfinished: 'Kein Plan: Maße oder Mengen fehlen.', noVehicle: 'Kein Plan: Es ist kein Fahrzeug gewählt.', failed: 'Der Plan konnte nicht berechnet werden.', planning: 'Der Ladeplan wird erstellt.', nothing: 'Keine Ware fand Platz in einem Fahrzeug.',
    searching: 'Es wird noch nach einem besseren Plan gesucht. Die Datei enthält den Plan im Augenblick des Herunterladens.',
    download: 'Excel-Datei herunterladen', busy: 'Wird vorbereitet', saved: n => `${n} gespeichert`, notSaved: 'Die Datei konnte nicht gespeichert werden. Bitte erneut versuchen.',
  },
})

export default function Export({ onClose }: { onClose: () => void }) {
  const w = words(), d = doc.value, l = load.value
  // After a change of the goods the old plan stays on screen until the engine has answered.
  const p = planned.value?.load === l ? planned.value : null, vehicles = p?.plan.vehicles.length ?? 0
  const [want, setWant] = useState<Wanted>(() => ({ goods: true, vehicles: true, order: true, ...kept<Partial<Wanted>>('export') }))
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState('')
  const goods = d.items.filter(i => i.name.trim() || i.qty || i.size.some(Boolean)).length
  const why = !l.items.length ? w.unfinished : !l.fleet.length ? w.noVehicle : p ? (vehicles ? '' : w.nothing) : failure.value ? w.failed : w.planning
  const parts: [keyof Wanted, string, string][] = [['goods', w.goods, w.goodsMore(num(goods))], ['vehicles', w.vehicles, why || w.vehiclesMore(num(vehicles))], ['order', w.order, why || w.orderMore(vehicles)]]
  const missing = (k: keyof Wanted) => (k === 'goods' ? !goods : !!why)
  const planning = !why && (want.vehicles || want.order)

  const download = async () => {
    setBusy(true)
    setFault('')
    try {
      const firm = brand.peek().company.trim()
      const { sheets, title } = workbook(d, p, want, new Date(), editing.value, firm), name = fileName(title, 'xlsx')
      await save(name, await makeXlsx(sheets, title, firm), XLSX)
      toast(w.saved(name))
    } catch (e) {
      console.error(e)
      setFault(w.notSaved)
    }
    setBusy(false)
  }

  return (
    <Sheet title={w.title} width={600} onClose={onClose} footer={<>
      {fault ? <p class="export-say export-bad" role="alert">{fault}</p> : planning && pulse.value.running ? <p class="export-say">{w.searching}</p> : null}
      <Button look="main" icon="export" disabled={busy || !parts.some(([k]) => want[k] && !missing(k))} aria-busy={busy} onClick={download}>{busy ? w.busy : w.download}</Button>
    </>}>
      {goods ? <fieldset class="export-parts">
        <legend>{w.content}</legend>
        {parts.map(([k, name, more]) => (
          <label class="tick" key={k}>
            <input type="checkbox" checked={want[k]} disabled={missing(k)} onChange={e => { const n = { ...want, [k]: e.currentTarget.checked }; setWant(n); keep('export', n) }} />
            <span><strong>{name}</strong><small>{more}</small></span>
          </label>
        ))}
      </fieldset> : <p class="export-none">{w.empty}</p>}
      {planning && <p class="hint">{printed().aid}</p>}
    </Sheet>
  )
}

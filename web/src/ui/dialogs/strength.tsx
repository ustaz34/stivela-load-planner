// From the board of a carton to the weight it may carry on top.
import { useState } from 'preact/hooks'
import { BOARDS, doubt, strengthOf, type Board, type Strength } from '../../data/strength'
import { num, size as sizeText } from '../../format'
import { strings } from '../../i18n'
import { doc, edit, undo } from '../../state/doc'
import { kept, keep } from '../../state/storage'
import { toast } from '../../state/ui'
import { Icon } from '../icons'
import { Button, Cell, NumberField, Segmented, Select, Sheet, Tick } from '../primitives'

const words = strings({
  tr: {
    title: 'Kolinin üstüne en çok ne konur', from: 'Neye göre', board: 'Mukavva türü', measured: 'Ölçülmüş dayanım', boards: { E: 'E dalga, tek kat, 1,5 mm', B: 'B dalga, tek kat, 3 mm', C: 'C dalga, tek kat, 4 mm', EB: 'EB dalga, çift kat, 4,5 mm', BC: 'BC dalga, çift kat, 6,6 mm' },
    ect: 'Kenar ezilme direnci (ECT)', thick: 'Kalınlık', bct: 'Koli dayanımı (BCT)', route: 'Yol', routes: { dry: 'Kuru hava, kısa kara yolu', road: 'İhracat, kara yolu', sea: 'Deniz yolu, frigorifik ya da nemli' },
    empty: 'Boş kolinin dayanımı', by: (n: string) => `yol payı böleni: ${n}`, onTop: 'Üstüne en çok', layers: (n: number) => `aynı koliden toplam ${n} kat`, one: 'aynı koliden üstüne konmaz',
    low: 'Koli tabanına göre çok alçak. Bu formül böyle kolilerde fazla iyimser çıkar; sınırı üreticiden isteyin.', long: 'Koli enine göre çok uzun. Bu formül böyle kolilerde geçerli değildir; sınırı üreticiden isteyin.',
    note: 'McKee formülüyle yapılan tahmindir; üreticinin ölçtüğü değer varsa onu girin. Yalnız dik duran, kapaklı oluklu koliler için geçerlidir.', upright: 'Koliler dik kalsın', apply: 'Bu koliye uygula', all: 'Listedeki bütün kolilere uygula', done: (n: number) => `${n} kalemin üst yük sınırı hesaplandı`, undo: 'Geri al',
  },
  en: {
    title: 'What a carton can carry on top', from: 'Based on', board: 'Type of board', measured: 'Measured strength', boards: { E: 'E flute, single wall, 1.5 mm', B: 'B flute, single wall, 3 mm', C: 'C flute, single wall, 4 mm', EB: 'EB flute, double wall, 4.5 mm', BC: 'BC flute, double wall, 6.6 mm' },
    ect: 'Edge crush resistance (ECT)', thick: 'Thickness', bct: 'Box strength (BCT)', route: 'Route', routes: { dry: 'Dry air, short road trip', road: 'Export by road', sea: 'By sea, refrigerated or humid' },
    empty: 'Strength of the empty carton', by: n => `divided by ${n} for the journey`, onTop: 'At most on top', layers: n => `${n} layers of this carton in all`, one: 'no carton of this kind on top',
    low: 'The carton is very low for its base. The formula is too optimistic here; ask the maker for the limit.', long: 'The carton is very long for its width. The formula does not hold here; ask the maker for the limit.',
    note: 'An estimate with McKee’s formula; enter the value measured by the maker if you have it. Holds only for upright corrugated cartons with flaps.', upright: 'Keep the cartons upright', apply: 'Use for this carton', all: 'Use for all cartons in the list', done: n => `Load on top calculated for ${n} items`, undo: 'Undo',
  },
  de: {
    title: 'Was ein Karton oben trägt', from: 'Grundlage', board: 'Wellpappe', measured: 'Gemessene Festigkeit', boards: { E: 'E-Welle, einwellig, 1,5 mm', B: 'B-Welle, einwellig, 3 mm', C: 'C-Welle, einwellig, 4 mm', EB: 'EB-Welle, zweiwellig, 4,5 mm', BC: 'BC-Welle, zweiwellig, 6,6 mm' },
    ect: 'Kantenstauchwiderstand (ECT)', thick: 'Dicke', bct: 'Stapelstauchwert (BCT)', route: 'Weg', routes: { dry: 'Trocken, kurzer Straßenweg', road: 'Export auf der Straße', sea: 'Seeweg, gekühlt oder feucht' },
    empty: 'Festigkeit des leeren Kartons', by: n => `geteilt durch ${n} für den Transport`, onTop: 'Höchstens obenauf', layers: n => `insgesamt ${n} Lagen dieses Kartons`, one: 'kein gleicher Karton obenauf',
    low: 'Der Karton ist für seine Grundfläche sehr niedrig. Die Formel ist hier zu günstig; fragen Sie den Hersteller nach der Grenze.', long: 'Der Karton ist für seine Breite sehr lang. Die Formel gilt hier nicht; fragen Sie den Hersteller nach der Grenze.',
    note: 'Schätzung nach McKee; liegt ein Messwert des Herstellers vor, bitte diesen eintragen. Gilt nur für aufrecht stehende Faltkartons aus Wellpappe.', upright: 'Kartons bleiben aufrecht', apply: 'Für diesen Karton nehmen', all: 'Für alle Kartons der Liste nehmen', done: n => `Auflast für ${n} Positionen berechnet`, undo: 'Rückgängig',
  },
})

const START: Strength = { board: 'BC', ...BOARDS.BC, measured: null, route: 'road' }

export default function StrengthDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const w = words()
  const g = doc.value.items.find(i => i.id === id)
  const [s, setS] = useState<Strength>(() => ({ ...START, ...(kept<Strength>('strength') ?? {}), measured: null }))
  const [mode, setMode] = useState<'board' | 'measured'>('board')
  const [upright, setUpright] = useState(true)
  if (!g) return null
  const now: Strength = mode === 'measured' ? { ...s, measured: s.measured ?? 0 } : { ...s, measured: null }
  const r = strengthOf(g.size, now)
  const odd = mode === 'board' ? doubt(g.size) : null
  const cartons = doc.value.items.filter(i => i.kind === 'carton')
  const set = (part: Partial<Strength>) => setS(o => ({ ...o, ...part }))
  const apply = (all: boolean) => {
    // A measured strength belongs to one carton; the board of a supplier to all of them.
    const ids = new Set(all ? cartons.filter(i => i.size.every(n => n > 0) && !doubt(i.size)).map(i => i.id) : [g.id])
    edit(d => ({ ...d, items: d.items.map(i => (ids.has(i.id) ? { ...i, topLoad: strengthOf(i.size, now).onTop, ...(upright && i.turn === 'any' ? { turn: 'upright' as const } : {}) } : i)) }))
    keep('strength', s)
    onClose()
    if (all) toast(w.done(ids.size), { action: { label: w.undo, run: undo } })
  }
  const layers = g.weight > 0 ? Math.floor(r.onTop / g.weight) + 1 : 0
  return (
    <Sheet title={w.title} width={560} onClose={onClose} footer={<>
      {mode === 'board' && cartons.length > 1 && <Button onClick={() => apply(true)}>{w.all}</Button>}
      <Button look="main" disabled={!(r.onTop > 0)} onClick={() => apply(false)}>{w.apply}</Button>
    </>}>
      <p><strong>{g.name}</strong> <span class="n">{sizeText(g.size)}, {num(g.weight, 1)} kg</span></p>
      <Segmented label={w.from} value={mode} options={[['board', w.board], ['measured', w.measured]] as const} onChange={setMode} />
      <div class="form">
        {mode === 'board' ? <>
          <Select wide label={w.board} value={s.board} options={(Object.keys(BOARDS) as Board[]).map(b => [b, w.boards[b]] as const)} onChange={b => set({ board: b, ...BOARDS[b] })} />
          <NumberField label={w.ect} unit="kN/m" digits={1} min={1} max={30} value={s.ect} onChange={v => set({ ect: v ?? 0 })} />
          <NumberField label={w.thick} unit="mm" digits={1} min={0.5} max={20} value={s.thick} onChange={v => set({ thick: v ?? 0 })} />
        </> : <NumberField wide label={w.bct} unit="kg" digits={1} min={1} max={20000} value={s.measured ?? 0} onChange={v => set({ measured: v })} />}
        <Select wide label={w.route} value={s.route} options={(['dry', 'road', 'sea'] as const).map(k => [k, w.routes[k]] as const)} onChange={route => set({ route })} />
        <Cell label={w.empty} more={w.by(num(r.by, 1))}>{num(r.empty)} <small>kg</small></Cell>
        <Cell label={w.onTop} more={layers > 1 ? w.layers(layers) : layers === 1 ? w.one : ''}>{num(r.onTop, 1)} <small>kg</small></Cell>
      </div>
      {odd && <p class="findings-line warning"><Icon name="warning" /><span>{w[odd]}</span></p>}
      {g.turn === 'any' && <Tick checked={upright} onChange={setUpright}>{w.upright}</Tick>}
      <p class="hint">{w.note}</p>
    </Sheet>
  )
}

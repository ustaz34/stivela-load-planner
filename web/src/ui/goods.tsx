// The goods list. A row opens in place into a small form.
import { useEffect, useRef } from 'preact/hooks'
import { BASES, baseOf } from '../data/bases'
import { isSample } from '../data/demo'
import { INKS } from '../data/palette'
import { cubic, kg, num, size as sizeText } from '../format'
import { strings } from '../i18n'
import { MOST } from '../io/intake'
import type { Kind, Turn } from '../model'
import { doc, edit, editGoods, newGoods, ready, type Goods } from '../state/doc'
import { planned } from '../state/plan'
import { chosen, chosenGroup, openDialog, toast } from '../state/ui'
import { undo } from '../state/doc'
import { unpack } from '../state/pallets'
import { beginEmpty } from './begin'
import { MiniBox } from './minibox'
import { Pile } from './pile'
import { Button, NumberField, Segmented, Select, Text, Tick } from './primitives'

const words = strings({
  tr: {
    sample: 'Bu bir örnek yük.', blank: 'Boş başla',
    title: 'Yük listesi', add: 'Kalem ekle', import: 'Excel’den al', total: (n: number, q: number, v: string, w: string) => `${num(n)} kalem, ${num(q)} parça, ${v}, ${w}`,
    empty: 'Liste boş. Excel’den kopyaladığınız satırları doğrudan bu sayfaya yapıştırabilir ya da elle ekleyebilirsiniz.', unnamed: 'Adsız kalem', left: (n: string) => `${n} dışarıda`, incomplete: 'Ölçüsü ya da adedi eksik', noWeight: 'ağırlık girilmemiş', atLeast: (w: string) => `en az ${w}`,
    name: 'Ad', length: 'Uzunluk', width: 'Genişlik', height: 'Yükseklik', weight: 'Ağırlık', qty: 'Adet', kind: 'Tür', stop: 'Durak', topLoad: 'Üst yük sınırı', noLimit: 'yok', strength: 'Mukavvadan hesapla',
    withPallet: 'Ağırlık, paletle', base: 'Palet tabanı', ownBase: 'Başka ölçü', bases: ['Europalet, 120 × 80', 'Sanayi paleti, 120 × 100', 'Yarım palet, 80 × 60', 'ABD paleti, 48 × 40 inç', 'Kimya paleti, 114 × 114'],
    kinds: { carton: 'Koli', pallet: 'Palet', crate: 'Sandık', drum: 'Varil' }, turn: 'Nasıl çevrilebilir', turns: { any: 'Her yöne', upright: 'Dik kalır', fixed: 'Hiç dönmez' },
    floorOnly: 'Yalnızca tabana konur', color: 'Renk', copy: 'Çoğalt', remove: 'Sil', removed: (n: string) => `${n} silindi`, undo: 'Geri al', done: 'Tamam', copyName: (n: string) => `${n} (kopya)`,
    build: 'Kolileri palete diz', on: 'Palette', unpack: 'Paleti boz', unpacked: (n: string) => `${n} bozuldu, malları listede`,
  },
  en: {
    sample: 'This is a sample load.', blank: 'Start empty',
    title: 'Goods', add: 'Add item', import: 'From Excel', total: (n, q, v, w) => `${num(n)} ${n === 1 ? 'item' : 'items'}, ${num(q)} ${q === 1 ? 'piece' : 'pieces'}, ${v}, ${w}`,
    empty: 'The list is empty. Paste rows copied from Excel straight onto this page, or add items by hand.', unnamed: 'Unnamed item', left: n => `${n} left out`, incomplete: 'Size or quantity missing', noWeight: 'no weight given', atLeast: w => `at least ${w}`,
    name: 'Name', length: 'Length', width: 'Width', height: 'Height', weight: 'Weight', qty: 'Quantity', kind: 'Type', stop: 'Stop', topLoad: 'Load on top', noLimit: 'any', strength: 'Work out from the board',
    withPallet: 'Weight with pallet', base: 'Pallet base', ownBase: 'Other size', bases: ['Euro pallet, 120 × 80', 'Industrial pallet, 120 × 100', 'Half pallet, 80 × 60', 'US pallet, 48 × 40 in', 'Chemical pallet, 114 × 114'],
    kinds: { carton: 'Carton', pallet: 'Pallet', crate: 'Crate', drum: 'Drum' }, turn: 'How it may be turned', turns: { any: 'Any way', upright: 'Upright', fixed: 'Not at all' },
    floorOnly: 'Must stand on the floor', color: 'Colour', copy: 'Duplicate', remove: 'Delete', removed: n => `${n} deleted`, undo: 'Undo', done: 'Done', copyName: n => `${n} (copy)`,
    build: 'Build pallets', on: 'On the pallet', unpack: 'Unpack the pallet', unpacked: n => `${n} unpacked, its goods are in the list`,
  },
  de: {
    sample: 'Das ist eine Beispielladung.', blank: 'Leer anfangen',
    title: 'Ladung', add: 'Position hinzufügen', import: 'Aus Excel', total: (n, q, v, w) => `${num(n)} ${n === 1 ? 'Position' : 'Positionen'}, ${num(q)} Stück, ${v}, ${w}`,
    empty: 'Die Liste ist leer. Kopierte Excel-Zeilen lassen sich direkt auf dieser Seite einfügen, oder Sie legen Positionen von Hand an.', unnamed: 'Ohne Namen', left: n => `${n} übrig`, incomplete: 'Maße oder Menge fehlen', noWeight: 'Gewicht fehlt', atLeast: w => `mindestens ${w}`,
    name: 'Name', length: 'Länge', width: 'Breite', height: 'Höhe', weight: 'Gewicht', qty: 'Menge', kind: 'Art', stop: 'Stopp', topLoad: 'Auflast', noLimit: 'beliebig', strength: 'Aus der Pappe berechnen',
    withPallet: 'Gewicht mit Palette', base: 'Palettenmaß', ownBase: 'Anderes Maß', bases: ['Europalette, 120 × 80', 'Industriepalette, 120 × 100', 'Halbpalette, 80 × 60', 'US-Palette, 48 × 40 Zoll', 'Chemiepalette, 114 × 114'],
    kinds: { carton: 'Karton', pallet: 'Palette', crate: 'Kiste', drum: 'Fass' }, turn: 'Darf gedreht werden', turns: { any: 'Beliebig', upright: 'Aufrecht', fixed: 'Gar nicht' },
    floorOnly: 'Muss auf dem Boden stehen', color: 'Farbe', copy: 'Duplizieren', remove: 'Löschen', removed: n => `${n} gelöscht`, undo: 'Rückgängig', done: 'Fertig', copyName: n => `${n} (Kopie)`,
    build: 'Auf Paletten packen', on: 'Auf der Palette', unpack: 'Palette auflösen', unpacked: n => `${n} aufgelöst, die Ware steht in der Liste`,
  },
})

export const kindName = (k: Kind) => words().kinds[k]
export const turnName = (t: Turn) => words().turns[t]

export function addGoods() {
  const g = newGoods(doc.value.items)
  edit(d => ({ ...d, items: [...d.items, g] }))
  chosen.value = g.id
}

export function GoodsList() {
  const w = words()
  const d = doc.value
  const rows = d.items.filter(ready)
  const qty = rows.reduce((s, i) => s + i.qty, 0)
  const vol = rows.reduce((s, i) => s + i.qty * i.size[0] * i.size[1] * i.size[2], 0) / 1e9
  const mass = rows.reduce((s, i) => s + i.qty * i.weight, 0), all = rows.every(i => i.weight)
  // Pieces that found no room, by row.
  const left = new Map<string, number>()
  const p = planned.value
  p?.plan.left.forEach(l => { const id = p.load.items[l.item]?.id; if (id) left.set(id, (left.get(id) ?? 0) + l.qty) })
  return (
    <section class="goods" data-tour="goods">
      <header class="panel-head" data-tour="add">
        <h2>{w.title}</h2>
        <Button icon="import" small onClick={() => openDialog('import')}>{w.import}</Button>
        <Button icon="plus" small look="main" label={w.add} onClick={addGoods} />
      </header>
      {rows.length > 0 && <p class="panel-sum n">{w.total(d.items.length, qty, cubic(vol), all ? kg(mass) : mass ? w.atLeast(kg(mass)) : w.noWeight)}</p>}
      {isSample(d) && <p class="goods-sample">{w.sample} <button type="button" onClick={() => void beginEmpty()}>{w.blank}</button></p>}
      {!d.items.length && <p class="panel-empty">{w.empty}</p>}
      <ul class="rows">
        {d.items.map(i => <Row key={i.id} g={i} left={left.get(i.id) ?? 0} />)}
      </ul>
      {rows.some(i => i.kind !== 'pallet') && <p class="rows-more"><Button icon="pallet" small look="bare" onClick={() => openDialog('pallets')}>{w.build}</Button></p>}
    </section>
  )
}

function Row({ g, left }: { g: Goods; left: number }) {
  const w = words()
  const open = chosen.value === g.id
  const el = useRef<HTMLLIElement>(null)
  const stop = doc.value.stops[g.stop]
  // A block picked on the stage brings its row into view. A row that closes was longer than the
  // screen of a phone: it must not leave the reader somewhere below.
  const was = useRef(false)
  useEffect(() => { if (open || (was.current && !chosen.peek())) el.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); was.current = open }, [open])
  return (
    <li class={open ? 'row open' : 'row'} ref={el}>
      <button type="button" class="row-head" aria-expanded={open} onClick={() => { chosenGroup.value = null; chosen.value = open ? null : g.id }}>
        <MiniBox size={g.size.every(n => n > 0) ? g.size : [600, 400, 400]} color={g.color} kind={g.kind} />
        <span class="row-text">
          <span class="row-name">{g.name || w.unnamed}</span>
          {ready(g) ? <span class="row-more n">{sizeText(g.size)}, {g.weight ? kg(g.weight, 1) : <span class="missing">{w.noWeight}</span>}{stop && doc.value.stops.length > 1 && `, ${stop.name}`}</span> : <span class="row-more missing">{w.incomplete}</span>}
        </span>
        <span class="row-qty n">{num(g.qty)}{left > 0 && <small>{w.left(num(left))}</small>}</span>
      </button>
      {open && <Editor g={g} />}
    </li>
  )
}

function Editor({ g }: { g: Goods }) {
  const w = words()
  const d = doc.value
  const set = (part: Partial<Goods>, key: string) => editGoods(g.id, part, key)
  const base = baseOf(g.size[0], g.size[1])
  const side = (k: 0 | 1 | 2) => (v: number | null) => { const s = [...g.size] as Goods['size']; s[k] = Math.round((v ?? 0) * 10); set({ size: s }, 'size' + k) }
  return (
    <div class="row-edit">
      {g.built && <div class="row-built">
        <Pile size={g.size} built={g.built} />
        <div>
          <strong>{w.on}</strong>
          <ul>{g.built.goods.map(x => <li key={x.id}><span class="n">{num(x.qty)}</span> × {x.name || w.unnamed}</li>)}</ul>
          <Button small onClick={() => { unpack(g.id); chosen.value = null; toast(w.unpacked(g.name || w.unnamed), { action: { label: w.undo, run: undo } }) }}>{w.unpack}</Button>
        </div>
      </div>}
      <div class="form" style={{ '--cols': 6 }}>
        <div class="span6"><Text label={w.name} value={g.name} onInput={v => set({ name: v }, 'name')} autoFocus={!g.name} /></div>
        <div class="span2"><NumberField label={w.length} unit="cm" digits={1} min={1} max={2000} value={g.size[0] / 10} onChange={side(0)} /></div>
        <div class="span2"><NumberField label={w.width} unit="cm" digits={1} min={1} max={2000} value={g.size[1] / 10} onChange={side(1)} /></div>
        <div class="span2"><NumberField label={w.height} unit="cm" digits={1} min={1} max={2000} value={g.size[2] / 10} onChange={side(2)} /></div>
        <div class="span2"><NumberField label={g.kind === 'pallet' ? w.withPallet : w.weight} unit="kg" digits={3} max={100000} value={g.weight} onChange={v => set({ weight: v ?? 0 }, 'weight')} /></div>
        <div class="span2"><NumberField label={w.qty} min={1} max={MOST.qty} value={g.qty} onChange={v => set({ qty: v ?? 0 }, 'qty')} /></div>
        <div class="span2"><Select label={w.kind} value={g.kind} options={(['carton', 'pallet', 'crate', 'drum'] as const).map(k => [k, w.kinds[k]] as const)} onChange={v => set({ kind: v, ...(v === 'pallet' || v === 'drum' ? { turn: 'upright' as const } : {}) }, 'kind')} /></div>
        {g.kind === 'pallet' && <div class="span6"><Select label={w.base} value={String(base)} options={[...w.bases.map((n, i) => [String(i), n] as const), ...(base < 0 ? [['-1', w.ownBase] as const] : [])]} onChange={v => { const b = BASES[Number(v)]; if (b) set({ size: [b[0], b[1], g.size[2]] }, 'base') }} /></div>}
        <div class="span3"><NumberField label={w.topLoad} unit="kg" digits={1} optional placeholder={w.noLimit} value={g.topLoad} onChange={v => set({ topLoad: v }, 'top')} />{g.kind === 'carton' && <button type="button" class="field-link" onClick={() => openDialog('strength', { id: g.id })}>{w.strength}</button>}</div>
        <div class="span3"><Select label={w.stop} value={String(g.stop)} options={d.stops.length ? d.stops.map((s, i) => [String(i), `${i + 1}. ${s.name}`] as const) : [['0', '1.']]} onChange={v => set({ stop: Number(v) }, 'stop')} /></div>
      </div>
      <div class="labelled"><span>{w.turn}</span><Segmented label={w.turn} value={g.turn} options={(['any', 'upright', 'fixed'] as const).map(t => [t, w.turns[t]] as const)} onChange={v => set({ turn: v }, 'turn')} /></div>
      <Tick checked={g.floorOnly} onChange={v => set({ floorOnly: v }, 'floor')}>{w.floorOnly}</Tick>
      <div class="labelled">
        <span>{w.color}</span>
        <div class="inks" role="group" aria-label={w.color}>
          {INKS.map((c, i) => <button type="button" key={c} style={{ background: c }} aria-pressed={g.color % INKS.length === i} aria-label={`${w.color} ${i + 1}`} onClick={() => set({ color: i }, 'color')} />)}
        </div>
      </div>
      <div class="row-tools">
        <Button icon="copy" small look="bare" onClick={() => {
          const c = newGoods(d.items, { ...g, id: undefined, name: w.copyName(g.name || w.unnamed) } as Partial<Goods>)
          c.id = Math.random().toString(36).slice(2, 9)
          c.color = newGoods(d.items).color
          edit(x => { const at = x.items.findIndex(i => i.id === g.id) + 1; return { ...x, items: [...x.items.slice(0, at), c, ...x.items.slice(at)] } })
          chosen.value = c.id
        }}>{w.copy}</Button>
        <Button icon="trash" small look="bare" onClick={() => {
          edit(x => ({ ...x, items: x.items.filter(i => i.id !== g.id) }))
          chosen.value = null
          toast(w.removed(g.name || w.unnamed), { action: { label: w.undo, run: undo } })
        }}>{w.remove}</Button>
        <Button small onClick={() => { chosen.value = null }}>{w.done}</Button>
      </div>
    </div>
  )
}

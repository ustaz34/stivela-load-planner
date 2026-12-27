// Stops, vehicles and planning rules: everything around the goods list.
import { metres, kg } from '../format'
import { strings } from '../i18n'
import { doc, edit } from '../state/doc'
import { openDialog } from '../state/ui'
import { Button, NumberField, Select, Tick } from './primitives'

const words = strings({
  tr: {
    stops: 'Teslimat sırası', stopHint: 'İlk indirilecek yük kapıya yakın yerleşir.', addStop: 'Durak ekle', stopName: (i: number) => `${i}. durak`,
    earlier: (i: number) => `${i}. durağı öne al`, later: (i: number) => `${i}. durağı sonraya al`, removeStop: (i: number) => `${i}. durağı sil`,
    vehicles: 'Araçlar', choose: 'Araç seç', asNeeded: 'gerektiği kadar', count: 'Sayı', cost: 'Sefer maliyeti',
    rules: 'Kurallar', gap: 'Koli payı', keep: 'Sonraki durağın yükü öncekinin önüne geçmesin', axles: 'Dingil sınırlarını aşan plan yapma', support: 'Tabanın desteklenen kısmı', supports: { '1': 'Tamamı', '0.75': 'En az dörtte üçü', '0.6': 'En az %60’ı' },
  },
  en: {
    stops: 'Unloading order', stopHint: 'What is unloaded first stands near the doors.', addStop: 'Add stop', stopName: i => `Stop ${i}`,
    earlier: i => `Move stop ${i} earlier`, later: i => `Move stop ${i} later`, removeStop: i => `Delete stop ${i}`,
    vehicles: 'Vehicles', choose: 'Choose vehicle', asNeeded: 'as needed', count: 'Count', cost: 'Cost per trip',
    rules: 'Rules', gap: 'Allowance per carton', keep: 'Later stops never block earlier ones', axles: 'Keep axle loads inside the limits', support: 'Supported part of the base', supports: { '1': 'All of it', '0.75': 'At least three quarters', '0.6': 'At least 60%' },
  },
  de: {
    stops: 'Entladereihenfolge', stopHint: 'Was zuerst entladen wird, steht an der Tür.', addStop: 'Stopp hinzufügen', stopName: i => `Stopp ${i}`,
    earlier: i => `Stopp ${i} nach vorn`, later: i => `Stopp ${i} nach hinten`, removeStop: i => `Stopp ${i} löschen`,
    vehicles: 'Fahrzeuge', choose: 'Fahrzeug wählen', asNeeded: 'nach Bedarf', count: 'Anzahl', cost: 'Kosten je Fahrt',
    rules: 'Regeln', gap: 'Zugabe je Karton', keep: 'Spätere Stopps versperren frühere nicht', axles: 'Achslastgrenzen einhalten', support: 'Aufliegender Teil des Bodens', supports: { '1': 'Vollständig', '0.75': 'Mindestens drei Viertel', '0.6': 'Mindestens 60 %' },
  },
})

export function Vehicles() {
  const w = words()
  return (
    <section class="setup" data-tour="vehicles">
      <header class="panel-head"><h2>{w.vehicles}</h2><Button icon="truck" small onClick={() => openDialog('vehicles')}>{w.choose}</Button></header>
      {doc.value.fleet.map((f, k) => (
        <div class="fleet" key={f.vehicle.id + k}>
          <div class="fleet-name">{f.vehicle.name}<span class="n quiet">{metres(f.vehicle.inner[0])} × {metres(f.vehicle.inner[1])} × {metres(f.vehicle.inner[2])}, {kg(f.vehicle.payload)}</span></div>
          <div class="form">
            <NumberField label={w.count} optional placeholder={w.asNeeded} max={999} value={f.count} onChange={v => edit(d => ({ ...d, fleet: d.fleet.map((x, i) => (i === k ? { ...x, count: v } : x)) }), 'count' + k)} />
            <NumberField label={w.cost} unit="€" max={1e7} optional value={f.cost || null} onChange={v => edit(d => ({ ...d, fleet: d.fleet.map((x, i) => (i === k ? { ...x, cost: v ?? 0 } : x)) }), 'cost' + k)} />
          </div>
        </div>
      ))}
    </section>
  )
}

export function Stops() {
  const w = words()
  const d = doc.value
  const move = (i: number, by: number) => edit(x => {
    const order = x.stops.map((_, k) => k)
    ;[order[i], order[i + by]] = [order[i + by], order[i]]
    return { ...x, stops: order.map(k => x.stops[k]), items: x.items.map(g => ({ ...g, stop: order.indexOf(g.stop) })) }
  })
  return (
    <section class="setup">
      <header class="panel-head"><h2>{w.stops}</h2><Button icon="plus" small label={w.addStop} onClick={() => edit(x => ({ ...x, stops: [...x.stops, { name: w.stopName(x.stops.length + 1) }] }))} /></header>
      {d.stops.length > 1 && <p class="panel-sum">{w.stopHint}</p>}
      <ol class="stops">
        {d.stops.map((s, i) => (
          <li key={i}>
            <span class="stop-no n">{i + 1}</span>
            <input type="text" value={s.name} aria-label={w.stopName(i + 1)} onInput={e => { const name = e.currentTarget.value; edit(x => ({ ...x, stops: x.stops.map((q, k) => (k === i ? { name } : q)) }), 'stop' + i) }} />
            <Button icon="down" small look="bare" class="up" label={w.earlier(i + 1)} disabled={i === 0} onClick={() => move(i, -1)} />
            <Button icon="down" small look="bare" label={w.later(i + 1)} disabled={i === d.stops.length - 1} onClick={() => move(i, 1)} />
            <Button icon="close" small look="bare" label={w.removeStop(i + 1)} onClick={() => edit(x => ({ ...x, stops: x.stops.filter((_, k) => k !== i), items: x.items.map(g => ({ ...g, stop: g.stop > i ? g.stop - 1 : Math.min(g.stop, Math.max(0, x.stops.length - 2)) })) }))} />
          </li>
        ))}
      </ol>
    </section>
  )
}

export function RulesForm() {
  const w = words()
  const r = doc.value.rules
  const set = (part: Partial<typeof r>, key: string) => edit(d => ({ ...d, rules: { ...d.rules, ...part } }), key)
  return (
    <section class="setup">
      <header class="panel-head"><h2>{w.rules}</h2></header>
      <div class="form">
        <NumberField label={w.gap} unit="mm" max={100} value={r.gap} onChange={v => set({ gap: Math.round(v ?? 0) }, 'gap')} />
        <Select label={w.support} value={String(r.support ?? 1)} options={(['1', '0.75', '0.6'] as const).map(k => [k, w.supports[k]] as const)} onChange={v => set({ support: Number(v) }, 'support')} />
      </div>
      <Tick checked={r.keepOrder} onChange={v => set({ keepOrder: v }, 'keep')}>{w.keep}</Tick>
      <Tick checked={r.useAxles} onChange={v => set({ useAxles: v }, 'axles')}>{w.axles}</Tick>
    </section>
  )
}



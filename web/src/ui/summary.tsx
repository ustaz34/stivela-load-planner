// The result on one form: which vehicles, how full, how heavy, what was found.
import { ink } from '../data/palette'
import { flat, flatSize } from '../draw/flat'
import { cubic, kg, metres, num, pct } from '../format'
import { strings } from '../i18n'
import type { Severity, VehiclePlan } from '../model'
import { count } from '../model'
import { backToAutomatic, isHandMade, startEditing } from '../state/edit'
import { doc, load } from '../state/doc'
import { active, planned, pulse, vehicle, vehicleType, type Planned } from '../state/plan'
import { chosenGroup } from '../state/ui'
import { unweighed } from './balance/statics'
import { StillFits } from './fill'
import { Icon } from './icons'
import { say } from './issues'
import { shutOut } from './leftout'
import { TightNote } from './tight-note'
import { Button, Cell } from './primitives'
import { TripNotes } from './trip-notes'

const words = strings({
  tr: {
    vehicles: (n: number) => (n === 1 ? 'Tek araç yetiyor' : `${n} araç gerekiyor`), short: (n: number, v: number) => (v > 1 ? `${num(v)} araç, ${num(n)} parça dışarıda` : `${num(n)} parça sığmadı`), vehicleNo: (i: number) => `${i}. araç`, fill: 'Doluluk', of: (a: string, b: string) => `${a} / ${b}`, weight: 'Ağırlık', limit: (s: string) => `sınır ${s}`, atLeast: 'en az; ağırlıklar eksik',
    length: 'Boş kalan boy', used: (s: string) => `${s} dolu`, pieces: 'Parça', blocks: (n: number) => `${n} blok`, left: 'Sığmayan', leftWhy: { tooBig: 'hiçbir araca sığmıyor', tooHeavy: 'taşıma sınırını tek başına aşıyor', noRoom: 'araçlarda yer kalmadı' }, shut: (door: string) => `kapıdan geçmiyor (kapı ${door}). Kapısı daha büyük bir araç seçin.`,
    stops: 'Duraklar', checks: 'Denetim', fine: 'Taşma, çakışma, üst yük, teslimat sırası ve dingil sınırları denetlendi. Sorun bulunmadı.', fineNoAxles: 'Taşma, çakışma, üst yük ve teslimat sırası denetlendi. Sorun bulunmadı.', unweighed: (names: string) => `Ağırlığı girilmemiş kalem var: ${names}. Ağırlık sınırları bu yüzden tam denetlenemedi.`, waiting: 'Plan hazırlanıyor', nothing: 'Yük listesine kalem ekleyince plan burada görünür.', unfinished: 'Kalemlerin ölçüsü ya da adedi eksik. Yük listesinde tamamlayınca plan burada görünür.', noWeight: 'girilmemiş', cost: 'Sefer maliyeti',
    byHand: 'Elle yerleştirdiğiniz bloklar yerinde kalıyor; program yalnızca kalanını yerleştiriyor.', goOn: 'Düzenlemeyi sürdür', auto: 'Otomatik plana dön',
  },
  en: {
    vehicles: n => (n === 1 ? 'One vehicle is enough' : `${n} vehicles needed`), short: (n, v) => `${v > 1 ? `${num(v)} vehicles, ` : ''}${num(n)} ${n === 1 ? 'piece' : 'pieces'} left out`, vehicleNo: i => `Vehicle ${i}`, fill: 'Filled', of: (a, b) => `${a} / ${b}`, weight: 'Weight', limit: s => `limit ${s}`, atLeast: 'at least; weights missing',
    length: 'Free length', used: s => `${s} taken`, pieces: 'Pieces', blocks: n => `${n} ${n === 1 ? 'block' : 'blocks'}`, left: 'Left out', leftWhy: { tooBig: 'fits no vehicle', tooHeavy: 'one piece alone exceeds the payload', noRoom: 'no room left' }, shut: door => `does not go through the door (${door}). Choose a vehicle with a larger door.`,
    stops: 'Stops', checks: 'Checks', fine: 'Overhang, overlap, load on top, unloading order and axle limits were checked. Nothing found.', fineNoAxles: 'Overhang, overlap, load on top and unloading order were checked. Nothing found.', unweighed: names => `Goods without a weight: ${names}. The weight limits could not be checked in full.`, waiting: 'Preparing the plan', nothing: 'The plan appears here as soon as the list has goods.', unfinished: 'Sizes or quantities are missing. Fill them in in the goods list and the plan appears here.', noWeight: 'not given', cost: 'Trip cost',
    byHand: 'Blocks you placed by hand stay where they are; the planner only adds the rest.', goOn: 'Go on moving', auto: 'Back to the automatic plan',
  },
  de: {
    vehicles: n => (n === 1 ? 'Ein Fahrzeug reicht' : `${n} Fahrzeuge nötig`), short: (n, v) => `${v > 1 ? `${num(v)} Fahrzeuge, ` : ''}${num(n)} Stück nicht verladen`, vehicleNo: i => `Fahrzeug ${i}`, fill: 'Füllgrad', of: (a, b) => `${a} / ${b}`, weight: 'Gewicht', limit: s => `Grenze ${s}`, atLeast: 'mindestens; Gewichte fehlen',
    length: 'Freie Länge', used: s => `${s} belegt`, pieces: 'Stück', blocks: n => `${n} ${n === 1 ? 'Block' : 'Blöcke'}`, left: 'Nicht verladen', leftWhy: { tooBig: 'passt in kein Fahrzeug', tooHeavy: 'überschreitet allein die Zuladung', noRoom: 'kein Platz mehr' }, shut: door => `passt nicht durch die Tür (${door}). Wählen Sie ein Fahrzeug mit größerer Tür.`,
    stops: 'Stopps', checks: 'Prüfung', fine: 'Überstand, Überschneidung, Auflast, Entladefolge und Achslasten wurden geprüft. Keine Auffälligkeit.', fineNoAxles: 'Überstand, Überschneidung, Auflast und Entladefolge wurden geprüft. Keine Auffälligkeit.', unweighed: names => `Ware ohne Gewicht: ${names}. Die Gewichtsgrenzen ließen sich deshalb nicht vollständig prüfen.`, waiting: 'Plan wird erstellt', nothing: 'Der Plan erscheint hier, sobald die Liste Ware enthält.', unfinished: 'Maße oder Mengen fehlen. Ergänzen Sie sie in der Ladeliste, dann erscheint hier der Plan.', noWeight: 'fehlt', cost: 'Fahrtkosten',
    byHand: 'Von Hand gesetzte Blöcke bleiben an ihrem Platz; das Programm ergänzt nur den Rest.', goOn: 'Weiter ordnen', auto: 'Zurück zum automatischen Plan',
  },
})

const ICON: Record<Severity, 'error' | 'warning' | 'note'> = { error: 'error', warning: 'warning', note: 'note' }

const leftOver = (p: Planned) => p.plan.left.reduce((a, l) => a + l.qty, 0)

/** The answer in one line. It never says that the vehicles are enough while goods stay out. */
export function headline(p: Planned) {
  const left = leftOver(p), n = p.plan.vehicles.length
  return left > 0 ? words().short(left, n) : words().vehicles(n)
}

/** What stays out and why, a line for each. */
export function leftLines(p: Planned) {
  const w = words()
  return p.plan.left.map(l => {
    const door = l.reason === 'tooBig' ? shutOut(p.load, l.item) : null
    const why = door ? w.shut(`${metres(door[0])} × ${metres(door[1])}`) : w.leftWhy[l.reason]
    return { key: l.item + l.reason, qty: num(l.qty), rest: `${p.load.items[l.item]?.name}: ${why}` }
  })
}

export function Summary() {
  const w = words()
  const p = planned.value, v = vehicle.value, type = vehicleType.value
  if (!p || !type) return <p class="panel-empty" role="status">{pulse.value.running ? w.waiting : doc.value.items.length && !load.value.items.length ? w.unfinished : w.nothing}</p>
  const left = leftOver(p)
  if (!v) return <div class="summary"><h2 class="result short">{headline(p)}</h2><Left p={p} /></div>
  const s = v.stats
  // Without every weight nobody can say that the limits are kept.
  const unknown = unweighed(p.load.items, v.groups).map(n => n.trim() || '?')
  const cost = p.plan.vehicles.reduce((a, x) => a + p.load.fleet[x.fleet].cost, 0)
  return (
    <div class="summary">
      <h2 class={`result${left > 0 ? ' short' : ''}`}>{headline(p)}{cost > 0 && <span class="n">{num(cost)} €</span>}</h2>
      {isHandMade() && <HandMade />}
      {p.plan.vehicles.length > 1 && <Fleet p={p} />}
      <div class="form">
        <Cell label={w.fill} more={w.of(cubic(s.volume), cubic((type.inner[0] * type.inner[1] * type.inner[2]) / 1e9))}>{pct(s.fill, 1)}</Cell>
        {/* A plan without a single weight does not weigh nothing. */}
        <Cell label={w.weight} more={unknown.length && s.weight && s.weight <= type.payload ? w.atLeast : w.limit(kg(type.payload))} tone={s.weight > type.payload ? 'bad' : undefined}>{s.weight > 0 || !unknown.length ? <>{num(s.weight)} <small>kg</small></> : <span class="summary-unknown">{w.noWeight}</span>}</Cell>
        <Cell label={w.length} more={w.used(metres(s.length))}>{num((type.inner[0] - s.length) / 1000, 2, true)} <small>m</small></Cell>
        <Cell label={w.pieces} more={w.blocks(v.groups.length)}>{num(s.pieces)}</Cell>
      </div>
      {left > 0 && <Left p={p} />}
      <StillFits />
      {p.load.stops.length > 1 && <StopTable p={p} v={v} />}
      <div class="findings">
        <h3>{w.checks}</h3>
        <ul>
          {unknown.length > 0 && <li class="warning"><Icon name="warning" /><span>{w.unweighed(unknown.slice(0, 3).join(', ') + (unknown.length > 3 ? ` +${num(unknown.length - 3)}` : ''))}</span></li>}
          {s.issues.map((i, k) => (
            <li key={k} class={i.severity}><Icon name={ICON[i.severity]} />
              {i.groups.length ? <button type="button" onClick={() => { chosenGroup.value = i.groups[0] }}>{say(i, type, s)}</button> : <span>{say(i, type, s)}</span>}
            </li>
          ))}
          <TightNote p={p} v={v} />
          <TripNotes s={{ load: p.load, plan: v, type, index: active.value }} fine={s.issues.length || unknown.length ? null : s.axles.length ? w.fine : w.fineNoAxles} />
        </ul>
      </div>
    </div>
  )
}

/** Reminds of blocks that were put in place by hand and stay there. */
function HandMade() {
  const w = words()
  return (
    <div class="by-hand">
      <Icon name="hand" /><p>{w.byHand}</p>
      <div><Button small onClick={startEditing}>{w.goOn}</Button><Button small look="bare" onClick={backToAutomatic}>{w.auto}</Button></div>
    </div>
  )
}

function Left({ p }: { p: Planned }) {
  const w = words()
  return (
    <div class="findings">
      <h3>{w.left}</h3>
      <ul>{leftLines(p).map(l => <li key={l.key} class="error"><Icon name="error" /><span><strong class="n">{l.qty}</strong> {l.rest}</span></li>)}</ul>
    </div>
  )
}

/** Every vehicle as a side view of its own load. */
function Fleet({ p }: { p: Planned }) {
  const w = words()
  return (
    <ol class="fleet-strip">
      {p.plan.vehicles.map((v, i) => (
        <li key={i}>
          <button type="button" aria-pressed={i === active.value} onClick={() => { active.value = i }}>
            <SideView p={p} v={v} />
            <span class="n"><b>{i + 1}</b> {pct(v.stats.fill)}</span>
            <span class="sr">{w.vehicleNo(i + 1)}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export function SideView({ p, v }: { p: Planned; v: VehiclePlan }) {
  const inner = p.load.fleet[v.fleet].vehicle.inner
  const [W, H] = flatSize('side', inner)
  return (
    <svg viewBox={`-60 -60 ${W + 120} ${H + 120}`} aria-hidden="true" class="side-view">
      {flat('side', v.groups, inner).map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={ink(p.load.items[r.item].color)} />)}
      <rect x="0" y="0" width={W} height={H} fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
    </svg>
  )
}

function StopTable({ p, v }: { p: Planned; v: VehiclePlan }) {
  const w = words()
  const sums = p.load.stops.map(() => ({ n: 0, m3: 0, kg: 0 }))
  for (const g of v.groups) {
    const it = p.load.items[g.item], s = sums[it.stop], n = count(g)
    if (!s) continue
    s.n += n
    s.m3 += (n * it.size[0] * it.size[1] * it.size[2]) / 1e9
    s.kg += n * it.weight
  }
  return (
    <table class="table">
      <caption>{w.stops}</caption>
      <tbody>
        {p.load.stops.map((s, i) => sums[i].n > 0 && <tr key={i}><th scope="row"><span class="stop-no n">{i + 1}</span> {s.name}</th><td class="n">{num(sums[i].n)}</td><td class="n">{cubic(sums[i].m3)}</td><td class="n">{sums[i].kg > 0 ? kg(sums[i].kg) : words().noWeight}</td></tr>)}
      </tbody>
    </table>
  )
}

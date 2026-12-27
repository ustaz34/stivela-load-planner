// Weight distribution: axle loads against the limits of the law, at departure and after
// every stop, the load distribution curve and the centre of gravity.
import { useComputed } from '@preact/signals'
import { useMemo, useRef } from 'preact/hooks'
import { AS_OF, asBuilt, legalLimits } from '../../data/legal'
import { kg, metres, num, pct } from '../../format'
import { lang } from '../../i18n'
import type { Stats, Vehicle } from '../../model'
import { doc, edit, type Legal } from '../../state/doc'
import { planned, pulse, step } from '../../state/plan'
import { shown, type Shown } from '../../state/stage'
import { openDialog } from '../../state/ui'
import { AxleRows } from '../balance/axles'
import { Curve } from '../balance/curve'
import { OnStage } from '../balance/onstage'
import { Centre } from '../balance/sides'
import { advise, ALONG, askedShare, bare, stacks, driveShare, findings, groupOf, lean, loosen, roomy, rowsOf, shift, SPARE, STEERED, steerShare, unweighed, type Advice, type By, type Finding, type Limits, type Line } from '../balance/statics'
import { broken, isNewest, nameOf, short, slideLoad, useLeg, useLines, useTrip, type Leg } from '../balance/trip'
import { called, far, listed, low, tie, way, words, type Name } from '../balance/words'
import { Icon } from '../icons'
import { Button, Segmented } from '../primitives'
import '../../styles/balance.css'

type Stop = Leg & { stats: Stats | null }

export default function Panel() {
  const w = words(), s = shown.value
  const now = useTrip(s), known = useLines(s?.type ?? null)
  const [chosen, setAt] = useLeg(s, now)
  // The last complete picture stays until the next one is, so that a field somebody is typing
  // in keeps its place while the engine works. An engine that is gone vouches for nothing.
  const last = useRef<{ s: Shown; legs: Stop[]; at: number; lines: Line[] } | null>(null)
  if (s && known && now[chosen].stats) last.current = { s, legs: now, at: chosen, lines: known }
  else if (!s || broken.value) last.current = null
  if (!s) return <p class="panel-empty" role="status">{pulse.value.running ? w.waiting : planned.value ? w.unloaded : w.nothing}</p>
  if (!last.current) return <p class="panel-empty" role="status">{broken.value ? w.broken : w.working}</p>
  return <Balance {...last.current} choose={setAt} />
}

function Balance({ s, legs, at, lines, choose }: { s: Shown; legs: Stop[]; at: number; lines: Line[]; choose: (i: number) => void }) {
  const w = words(), stats = legs[at].stats!, legal = doc.value.legal, live = describedNow(s), law = legalLimits(live, legal)
  // The engine leaves out axles whose data describe no vehicle, such as both supports in one place.
  const strict = !!law.drive?.firm, m = useMemo(() => ({ lines, strict }), [lines, strict]), axles = stats.axles.length > 0, bound = axles && !!law.drive
  if (stats.weight <= 0) return <p class="panel-empty">{w.weightless}</p>
  return (
    <div class="balance">
      {broken.value && <p class="findings-line error" role="alert"><Icon name="error" /><span>{w.broken}</span></p>}
      {legs.length > 1 && <Legs s={s} legs={legs} at={at} m={m} onChange={choose} />}
      <OnStage s={s} stats={stats} lines={lines} />
      <Verdict s={s} live={live} legs={legs} at={at} stats={stats} m={m} onChange={choose} />
      {axles && <AxleRows type={s.type} live={live} stats={stats} />}
      {bound && <LawChoice legal={legal} />}
      {axles && <Curve type={s.type} limits={m} now={legs.slice(0, at).filter(l => l.stats).length} spots={legs.flatMap(l => (l.stats ? [{ no: l.stop === null ? 0 : l.stop + 1, stats: l.stats }] : []))} />}
      <Centre type={s.type} stats={stats} />
      <p class="hint">{w.note}{bound && ' ' + w.asOf(new Intl.DateTimeFormat(lang.value, { dateStyle: 'long' }).format(new Date(AS_OF + 'T12:00')).replace(/ /g, '\u00a0'))}</p>
    </div>
  )
}

/** The vehicle as the document has it at this moment: a limit may just have been typed in
 *  while the plan on the stage is still the one before. */
function describedNow(s: Shown): Vehicle {
  const now = doc.value.fleet.filter(f => f.count !== 0)[s.plan.fleet]?.vehicle
  return now?.id === s.type.id ? now : asBuilt(s.type)
}

// ------------------------------------------------------------------ the point of the trip

const breaks = (m: Limits, l: Stop) => (l.stats ? findings(m, l.stats).filter(f => f.firm) : [])

function Legs({ s, legs, at, m, onChange }: { s: Shown; legs: Stop[]; at: number; m: Limits; onChange: (i: number) => void }) {
  const w = words(), few = legs.length < 4, l = legs[at]
  // Numbers stand in a grid of up to seven columns, of which the departure takes two.
  const cells = legs.length + 1, cols = Math.min(7, cells), rest = (cols - (cells % cols)) % cols
  const all = useComputed(() => step.value === Infinity)
  return (
    <div class="balance-legs">
      <div class={`seg${few ? '' : ' many'}`} role="group" aria-label={w.legs} style={{ '--legs': cols }}>
        {legs.map((x, i) => (
          <button type="button" key={i} aria-pressed={i === at} onClick={() => onChange(i)}>
            {breaks(m, x).length > 0 && <><Icon name="error" size={16} /><span class="sr">{w.wrong}</span></>}
            {x.stop === null ? w.start : few ? w.after(x.stop + 1) : <><span aria-hidden="true" class="n">{num(x.stop + 1)}</span><span class="sr">{w.after(x.stop + 1)}</span></>}
          </button>
        ))}
        {!few && rest > 0 && <i style={{ gridColumn: `span ${rest}` }} />}
      </div>
      <p>{tie(l.stop === null ? w.startLoad(kg(l.stats!.weight)) : w.legLoad(l.stop + 1, nameOf(s, l.stop), kg(l.stats!.weight)))}{l.stop !== null && all.value && ' ' + w.allShown}</p>
    </div>
  )
}

// ------------------------------------------------------------------ the answer

function Verdict({ s, live, legs, at, stats, m, onChange }: { s: Shown; live: Vehicle; legs: Stop[]; at: number; stats: Stats; m: Limits; onChange: (i: number) => void }) {
  const w = words(), box = s.type.kind === 'container', axles = stats.axles.length > 0, L = s.type.inner[0]
  const law = legalLimits(live, doc.value.legal), rows = rowsOf(s.type, stats, law)
  const name = (by: By | 'load') => {
    if (by === 'payload' || by === 'load') return called(by)
    const pin = by === 'kingpin' && rows.find(r => r.by === 'tractor'), g = groupOf(by, stats.axles)
    return pin ? called('tractor') : called(g?.group as Name, g?.axles, box)
  }
  const lifted = (f: Finding) => f.by.startsWith('lift-')
  const asked = law.drive && askedShare(stats, law.drive.share)
  const say = (f: Finding) => {
    if (f.by === 'forward' || f.by === 'back') return w.off
    if (f.by === 'payload') return w.overLoad(kg(f.over))
    if (lifted(f)) return w.lifted(name(f.by))
    return f.by === 'leastDrive' || f.by === 'leastSteer' ? w.light(name(f.by)) : w.over(name(f.by), kg(f.over))
  }
  /** What a limit asks for. Empty where the first sentence says it all: too much on an axle. */
  const more = (f: Finding) => {
    if (f.by === 'forward' || f.by === 'back') return w.offMore(far(Math.abs(stats.cog[0] - L / 2)), far(ALONG * L), f.by === 'forward')
    if (lifted(f)) return w.liftedMore
    if (f.by === 'leastDrive') {
      const share = pct(driveShare(stats)!.value, 1)
      return (asked!.short ? w.lightShort(share, pct(asked!.empty, 1), kg(f.over)) : w.lightMore(share, pct(law.drive!.share), kg(f.over))) + (f.firm ? '' : ' ' + w.lightSoft)
    }
    if (f.by !== 'leastSteer') return ''
    const { value, tractor } = steerShare(stats)!
    return w.steerMore(pct(value, 1), pct(STEERED), kg(f.over), tractor)
  }

  const { aside, lopsided, high } = lean(s.type, stats)
  const found = findings(m, stats), hard = found.filter(f => f.firm), soft = found.filter(f => !f.firm)
  const later = at ? [] : legs.map((l, i) => ({ l, i, bad: breaks(m, l) })).filter(x => x.i && x.bad.length), waiting = legs.some(l => !l.stats)
  const groups = legs[at].groups, front = groups.reduce((x, g) => Math.min(x, g.pos[0]), Infinity)
  // Best is what puts the whole trip right in one go, before anything is unloaded.
  const easy = roomy(m, rows), trip = waiting ? [] : legs.map(l => l.stats!)
  const early = later.length > 0 && !waiting ? shift(m, trip, s.type, front, easy) : null
  const pieces = stacks(groups, s.load.items)
  const advice = early === null ? advise(m, stats, s.type, front, easy, pieces) : { do: 'shift' as const, by: early }
  /** A piece as the reader finds it: by its goods, weight and place. */
  const piece = (i: number) => {
    const p = pieces![i]
    return words().piece(short(s.load.items[p.item!].name.trim()), kg(p.kg), p.x < 50 ? '' : metres(p.x, 1))
  }
  const unknown = unweighed(s.load.items, groups).map(n => short(n) || '?')

  // Nobody can vouch for a load whose weights are not all known, however good the rest looks.
  const naked = bare(stats), missing = (naked || unknown.length > 0) && <>
    {unknown.length > 0 && <li key="goods" class="warning"><Icon name="warning" /><span>{w.unweighed(unknown.slice(0, 3).join(', ') + (unknown.length > 3 ? ` +${num(unknown.length - 3)}` : ''))}</span></li>}
    {naked && <li key="vehicle" class="warning"><Icon name="warning" /><span>{w.bare} <button type="button" onClick={() => openDialog('vehicles')}>{w.openVehicles}</button></span></li>}
  </>
  const title = hard.length > 1 ? w.overs(hard.length) : hard.length ? say(hard[0]) : missing ? w.unsure : later.length ? w.notLater(later[0].l.stop! + 1) : axles ? w.fine : w.fineLoad
  /** What every limit still has free, also once the whole load has slid by `by` mm. */
  const free = (st: Stats, by = 0) => [...rowsOf(s.type, st, law), { by: 'payload' as const, axles: 1, load: st.weight, max: s.type.payload }].map(r => {
    const line = m.lines.find(l => l.by === (r.by === 'tractor' ? 'kingpin' : r.by)), left = r.max - r.load - (line ? line.perMoment * st.weight * by : 0)
    return { name: called(r.by, r.axles, box), left: Math.max(0, left), part: left / r.max }
  })
  const room = free(stats), near = room.reduce((a, b) => (b.left < a.left ? b : a)), thinnest = room.reduce((a, b) => (b.part < a.part ? b : a))
  const tight = (r: { part: number }) => r.part < SPARE - 1e-6, thin = !hard.length && tight(thinnest)
  /** The stop after which the least is left, if that is too little to rely on. */
  const narrow = at || hard.length || later.length ? undefined : legs.flatMap((l, i) => (i && l.stats ? free(l.stats).filter(tight).map(r => ({ ...r, i, l })) : [])).sort((a, b) => a.part - b.part)[0]
  const loose = (thin || narrow) && !advice && !missing && !at && !later.length && trip.length ? loosen(easy, trip, s.type, front) : null, then = loose === null ? [] : trip.flatMap(t => free(t, loose))
  // A load that is wrong from the start is put right first; the later stops are only counted.
  const told = hard.length ? [] : later.slice(0, 2)
  const over = hard.filter(f => !more(f)), other = hard.filter(more)
  /** The program can carry out itself what concerns the load as it leaves. */
  const apply = (by: number) => !at && isNewest(s) && <> <button type="button" onClick={() => slideLoad(s, by)}>{w.apply}</button></>
  const todo = advice && <li key="todo"><Icon name="next" /><span><Advised advice={advice} rest={at > 0} piece={piece} single={pieces?.length === 1} firm={hard.length > 0} />{(advice.do === 'slide' || advice.do === 'shift') && apply(advice.by)}</span></li>
  return (
    <div class="balance-verdict">
      <h2 class="result">{title}</h2>
      <div class="findings">
        <ul>
          {hard.length > 1 && over.length > 0 && <li class="error"><Icon name="error" /><span>{over.map(f => <span class="balance-over" key={f.by}>{name(f.by === 'payload' ? 'load' : f.by)} <span>{tie(w.tooMuch(kg(f.over)))}</span></span>)}</span></li>}
          {other.map(f => <li key={f.by} class="error"><Icon name="error" /><span>{tie((hard.length > 1 ? say(f) + '. ' : '') + more(f))}</span></li>)}
          {hard.length > 0 && todo}
          {!hard.length && missing}
          {told.map(({ l, i, bad }) => <li key={i} class="error"><Icon name="error" /><span>{tie(w.later(l.stop! + 1, nameOf(s, l.stop!), bad.map(f => low(say(f))).join(', ')))} <button type="button" onClick={() => onChange(i)}>{w.show}</button></span></li>)}
          {later.length > told.length && <li class="error"><Icon name="error" /><span>{w.alsoLater(listed(later.slice(told.length).map(x => x.l.stop! + 1)), later.length - told.length > 1)}</span></li>}
          {!hard.length && early !== null && todo}
          {!hard.length && <li class={missing ? '' : 'ok'}><Icon name={missing ? 'note' : 'check'} /><span>{axles && law.drive && w.legal(doc.value.legal, later.length > 0) + ' '}{!axles ? tie(w.loaded(kg(stats.weight), kg(s.type.payload))) : !thin && tie(w.nearest(low(near.name), kg(near.left)))}{!at && legs.length > 1 && !later.length && !waiting && ' ' + w.laterFine}</span></li>}
          {thin && <li class="warning"><Icon name="warning" /><span>{tie(thinnest.left < 0.5 ? w.none(thinnest.name) : w.thin(thinnest.name, kg(thinnest.left)))} {w.weigh}</span></li>}
          {narrow && <li class="warning"><Icon name="warning" /><span>{tie(w.thinLater(narrow.l.stop! + 1, nameOf(s, narrow.l.stop!), low(narrow.name), kg(narrow.left)))} <button type="button" onClick={() => onChange(narrow.i)}>{w.show}</button></span></li>}
          {loose !== null && !then.some(tight) && <li><Icon name="next" /><span>{tie(w.loosen(way(Math.abs(loose)), loose > 0, kg(Math.floor(Math.min(...then.map(r => r.left)) / 10) * 10)))}{apply(loose)}</span></li>}
          {soft.map(f => <li key={f.by} class="warning"><Icon name="warning" /><span>{tie(`${say(f)}. ${more(f)}`)}</span></li>)}
          {axles && asked?.short && <li><Icon name="note" /><span>{tie(w.emptyShort(pct(asked.empty, 1), pct(law.drive!.share)))}</span></li>}
          {lopsided && <li class="warning"><Icon name="warning" /><span>{tie(w.lopsided(aside < 0, far(Math.abs(aside))))}</span></li>}
          {high && <li class="warning"><Icon name="warning" /><span>{tie(w.topHeavy(metres(stats.cog[2]), metres(s.type.inner[2] / 2)))}</span></li>}
          {!hard.length && early === null && todo}
          {hard.length > 0 && missing}
          {!doc.value.rules.useAxles && hard.length + later.length > 0 && <li><Icon name="note" /><span>{w.rule} <button type="button" onClick={() => edit(d => ({ ...d, rules: { ...d.rules, useAxles: true } }))}>{w.ruleOn}</button></span></li>}
        </ul>
      </div>
      {!axles && <div class="balance-none"><p>{w.noAxles}. {s.type.axles.type === 'none' ? w.noAxlesMore : w.oddAxles} {w.onlyLoad}</p><Button icon="truck" small onClick={() => openDialog('vehicles')}>{w.openVehicles}</Button></div>}
    </div>
  )
}

function Advised({ advice: a, rest, piece, single, firm }: { advice: Advice | { do: 'shift'; by: number }; rest: boolean; piece: (i: number) => string; single: boolean; /** A limit of the road is missed. */ firm: boolean }) {
  const w = words(), m = (mm: number) => `${num(Math.abs(mm) / 1000, 1)} m`
  return <>{tie(
    a.do === 'shift' ? w.shift(way(Math.abs(a.by)), a.by > 0)
    : a.do === 'slide' ? w.slide(way(Math.abs(a.by)), a.by > 0, rest)
    : a.do === 'move' ? w.move(kg(a.kg), m(a.by), a.by > 0, a.kg2 ? kg(a.kg2) : '', m(a.by2))
    : a.do === 'piece' ? w.one(w.moveIt(piece(a.piece)), way(Math.abs(a.by)), a.by > 0)
    : a.do === 'swap' ? w.swap(piece(a.a), piece(a.b))
    : a.do === 'order' ? w.order(a.pieces.map(piece).join('; '), a.from ? way(a.from) : '')
    : a.do === 'stuck' ? w.stuck(single, !!a.sure, firm)
    : w.less(kg(a.kg), kg(Math.floor(a.most)), metres(a.from, 1), metres(a.to, 1)),
  )}</>
}

function LawChoice({ legal }: { legal: Legal }) {
  const w = words()
  return (
    <section class="balance-law">
      <h3>{w.limits}</h3>
      <Segmented value={legal} label={w.limits} options={(['TR', 'EU', 'TR+EU'] as const).map(l => [l, w.law[l]] as const)} onChange={l => edit(d => ({ ...d, legal: l }))} />
      {legal !== 'TR' && <p class="hint">{w.abroad}</p>}
    </section>
  )
}

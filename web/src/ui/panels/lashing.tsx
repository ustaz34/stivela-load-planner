// Cargo securing: how many straps hold the load and why, on what the number rests, where the
// straps go, and the calculation line by line.
import { useEffect, useState } from 'preact/hooks'
import { num } from '../../format'
import { doc } from '../../state/doc'
import { planned, pulse } from '../../state/plan'
import { shown, type Shown } from '../../state/stage'
import { legalLimits, asBuilt } from '../../data/legal'
import { aboard as laden, unweighed, worsens } from '../balance/statics'
import { nameOf, useLeg, useLines } from '../balance/trip'
import { Icon } from '../icons'
import { aboard, beside, FILL, holds, lashable, leansOn, type Dir, type Leg, type Securing, type State, type Tables } from '../lashing/answer'
import { changes, useBare, useSecuring, useWay } from '../lashing/ask'
import { Basis } from '../lashing/basis'
import { strange } from '../lashing/choices'
import { brace, corners, failing, offered } from '../lashing/helps'
import { Full, Hand, Lists, Stops } from '../lashing/more'
import { OnStage } from '../lashing/onstage'
import { choices, choose, measure } from '../lashing/options'
import { Places } from '../lashing/places'
import { ahead, firstOf, measures, pushed, type Pushed } from '../lashing/verdict'
import type { Found, Way } from '../lashing/together'
import { long, tie, words } from '../lashing/words'
import '../../styles/lashing.css'

export default function Panel() {
  const w = words(), s = shown.value, { last, lost, tables } = useSecuring(s)
  const [at, go] = useLeg(s, last?.value.states.map(t => ({ first: firstOf(t) })) ?? [])
  const say = (text: string) => <p class="panel-empty" role="status">{text}</p>
  if (!s) return say(pulse.value.running ? w.waiting : planned.value ? w.unloaded : w.nothing)
  if (!s.plan.groups.length) return say(w.unloaded)
  if (lost) return say(w.broken)
  if (!last || !tables) return say(w.working)
  if (!(last.value.states[at]?.kg > 0)) return say(w.weightless)
  return <Lashing key={last.s.index} s={last.s} value={last.value} at={at} go={go} tables={tables} />
}

interface Props { s: Shown; value: Securing; at: number; go: (i: number) => void }

function Lashing({ s, value, at, go, tables }: Props & { tables: Tables }) {
  const t = value.states[at], [picked, pick] = useState<number | null>(null), found = useWay({ s, value })
  useEffect(() => pick(null), [at, t.sections.length])
  const section = picked !== null && picked < t.sections.length ? picked : null
  return (
    <div class="lashing">
      {value.states.length > 1 && <Legs value={value} at={at} go={go} />}
      <Verdict s={s} value={value} at={at} go={go} found={found} />
      <Basis s={s} value={value} t={t} tables={tables} />
      <Places s={s} t={t} pairs={value.pairs} section={section} pick={pick} />
      {value.states.length > 1 && <Stops s={s} value={value} at={at} go={go} />}
      {t.count > 1 && holds(t) && <Hand t={t} />}
      <Lists value={value} t={t} />
      <Full value={value} t={t} />
      <Foot value={value} />
      <OnStage s={s} t={t} pairs={value.pairs} section={section} />
    </div>
  )
}

function Legs({ value, at, go }: Omit<Props, 's'>) {
  const w = words(), n = value.states.length, few = n < 4
  // Numbers stand in a grid of up to seven columns, of which the departure takes two.
  const cells = n + 1, cols = Math.min(7, cells), rest = (cols - (cells % cols)) % cols
  return (
    <div class={`seg lashing-legs${few ? '' : ' many'}`} role="group" aria-label={w.legs} style={{ '--legs': cols }}>
      {value.states.map((t, i) => (
        <button type="button" key={t.after} aria-pressed={i === at} onClick={() => go(i)}>
          {!lashable(t, value.pairs) && <><Icon name="error" size={16} /><span class="sr">{w.wrong}</span></>}
          {!t.after ? w.start : few ? w.after(t.after) : <><span aria-hidden="true" class="n">{num(t.after)}</span><span class="sr">{w.after(t.after)}</span></>}
        </button>
      ))}
      {!few && rest > 0 && <i style={{ gridColumn: `span ${rest}` }} />}
    </div>
  )
}

// ------------------------------------------------------------------ the answer

function Verdict({ s, value, at, go, found }: Props & { found: Found | null }) {
  const w = words(), t = value.states[at], ok = holds(t), able = lashable(t, value.pairs), near = beside(t), way = found && (found.trip ?? found.legs[at]), p = ok ? pushed(t) : null, next = ahead(value, at)
  const late = (x: State) => w.late(x.after, nameOf(s, x.after - 1))
  const how = (leg: Leg, dir: Dir) => (leg === 'road' ? w.how.road[dir] : leg === 'rail' ? w.how.rail : w.how.sea)
  const why = p ? (p.kind === 'tilt' ? w.tilts[p.dir](how(p.leg, p.dir)) : (p.kind === 'upper' ? w.lifts : w.pushes)(w.what[p.kind][p.dir], how(p.leg, p.dir), `${num(p.force)} daN`))
    : !ok ? null : w.because[t.by !== 'none' ? t.by as 'least' : !t.enclosed ? 'free' : t.checks.some(c => c.by === 'bar') ? 'brace' : 'none']
  const held = value.states.every(x => lashable(x, value.pairs)), all = held && value.states.length > 1 && value.most !== t.count
  const then = (n: number, fits = true) => `${!n ? w.thenNone : held ? w.instead(num(value.most), num(n), all) : w.then(num(n))}${n > value.pairs ? `, ${w.overPoints(num(value.pairs), value.frame)}` : !fits ? `, ${w.overBeside}` : n === value.pairs ? `. ${w.needsPoints(num(n), value.frame).replace(/\.$/, '')}` : ''}.`
  const offers = [
    ...(way ? [{ id: 'way', change: changes(way.steps, choices()), say: offered(way.steps, found!.trip ? then(way.most) : w.partly(way.most ? w.then(num(way.most)) : w.thenNone, t.after ? late(t) : w.leaving)) }] : []),
    ...measures(value).map(a => ({ id: a.id, change: measure(a.id, a.value, choices()), say: offered([a], then(a.most, a.fits)) })),
  ]
  const note = (code: string) => t.notes.find(n => n.code === code), hollow = note('hollow'), front = !ok || p?.dir === 'front'
  const unknown = unweighed(s.load.items, t.groups.flatMap(g => s.plan.groups[g] ?? [])).map(n => n || '?')
  const odd = strange(doc.value.securing).length > 0, around = t.loops.reduce((n, l) => n + l.n, 0)
  const title = !ok ? w.fails : !able ? w.noPoints
    : unknown.length ? (t.count && around ? w.atLeastBoth(num(t.count), num(around)) : t.count ? w.atLeast(num(t.count)) : w.unsure)
    : t.count && around ? w.needBoth(num(t.count), num(around)) : t.count ? w.need(num(t.count)) : !at && (next.more || next.fails.length) ? w.noNeedNow : w.noNeed
  return (
    <div class="lashing-verdict">
      <h2 class="result" aria-live="polite">{title}{able && t.count > 0 && <> <span class="n">STF {num(value.ft)} daN</span></>}</h2>
      {ok && !able && <p>{tie(near ? w.tooManyBeside(num(near.need), num(near.have), value.frame) : w.tooMany(num(t.count), num(value.pairs), value.frame))}</p>}
      {unknown.length > 0 && <p class="findings-line warning"><Icon name="warning" /><span>{w.unweighed(unknown.slice(0, 3).join(', ') + (unknown.length > 3 ? ` +${num(unknown.length - 3)}` : ''))}</span></p>}
      <FrontWall s={s} value={value} counted={able} />
      {why && t.count > 0 && <p>{tie(why)}</p>}
      {t.count > 0 && (s.type.kind === 'semi' || s.type.kind === 'rigid') && <div class="hint">{tie(w.counted(`${num(value.point)} daN`, value.frame))}</div>}
      {p && <Holders p={p} />}
      <div class="findings">
        <ul>
          {odd && <li class="warning"><Icon name="warning" /><span>{w.odd} <button type="button" onClick={() => choose(Object.fromEntries(strange(doc.value.securing).map(k => [k, null])))}>{w.drop}</button></span></li>}
          {!ok && <Fails t={t} way={way} point={value.point} />}
          {ok && !able && !way && <Diagonals t={t} point={value.point} />}
          {ok && !t.count && !unknown.length && <li class="ok"><Icon name="check" /><span>{why}</span></li>}
          {next.fails.slice(0, 2).map(x => <li key={x.after} class="error"><Icon name="error" /><span>{tie(w.failsLater(late(x)))} <button type="button" onClick={() => go(value.states.indexOf(x))}>{w.show}</button></span></li>)}
          {ok && next.more && <li class="warning"><Icon name="strap" /><span>{w.take(num(aboard(next.more)), late(next.more))} <button type="button" onClick={() => go(value.states.indexOf(next.more!))}>{w.show}</button></span></li>}
          {offers[0] && (
            <li>
              <Icon name="next" />
              <div>
                <Offer {...offers[0]} />
                {offers.length > 1 && (
                  <details class="lashing-fold">
                    <summary><Icon name="down" size={18} />{w.betterMore(num(offers.length - 1))}</summary>
                    {offers.slice(1).map(o => <p key={o.id}><Offer {...o} /></p>)}
                  </details>
                )}
              </div>
            </li>
          )}
          {front && t.front.why === 'gap' && t.front.gap > 0 && <GapAdvice s={s} value={value} at={at} unknown={unknown.length > 0} />}
          {front && t.front.why === 'narrow' && <li class="warning"><Icon name="warning" /><span>{w.narrowMore}</span></li>}
          {front && t.front.why === 'low' && <li class="warning"><Icon name="warning" /><span>{tie(w.lowMore(long(t.front.height), long(t.front.least)))}</span></li>}
          {hollow && <li class="warning"><Icon name="warning" /><span>{tie(w.note.hollow(long(hollow.value)))}</span></li>}
          {note('nearTilt') && !(ok && t.count) && <li class="warning"><Icon name="warning" /><span>{tie(w.note.nearTilt(''))}</span></li>}
        </ul>
      </div>
    </div>
  )
}

/** The front wall counts by default, as certified bodies are the rule. Said next to the number,
 *  with what the number would be without and one press to have it so. */
function FrontWall({ s, value, counted }: { s: Shown; value: Securing; /** Whether a number of straps stands above. */ counted: boolean }) {
  const w = words(), bare = useBare({ s, value })
  if (!leansOn(value.states).includes('front')) return null
  const daN = `${num(Math.max(...value.states.map(t => t.front.force)) * 100)} daN`
  const without = bare && (bare.states.every(t => lashable(t, bare.pairs)) ? w.wallWithout(num(bare.most)) : w.wallWithoutFails)
  return (
    <p class="findings-line warning lashing-wall">
      <Icon name="warning" />
      <span>{tie(counted ? `${w.wall(daN, w.bodies[value.walls.id])}${without ? ` ${without}` : ''}` : w.wallPlain(daN, w.bodies[value.walls.id]))} <button type="button" onClick={() => choose({ walls: 'none' })}>{w.noWall}</button></span>
    </p>
  )
}

/** A gap at the front wall. Sliding the goods up to it is only advised when the axles bear that,
 *  now and after every later stop. */
function GapAdvice({ s, value, at, unknown }: { s: Shown; value: Securing; at: number; unknown: boolean }) {
  const w = words(), t = value.states[at], lines = useLines(s.type), strict = !!legalLimits(asBuilt(s.type), doc.value.legal).drive?.firm
  // Without every weight, the empty vehicle's included, there is no telling.
  const slide = !lines || unknown || s.plan.stats.axles.some(a => a.axles > 0 && a.empty <= 0) ? null
    : !value.states.slice(at).some(x => worsens({ lines, strict }, laden(x.groups.flatMap(g => s.plan.groups[g] ?? []), s.load.items, s.load.rules.gap, s.plan.stats.axles, lines), -t.front.gap))
  return <li class="warning"><Icon name="warning" /><span>{tie(w.gapMore(long(t.front.gap), t.front.gap <= FILL, slide))}</span></li>
}

/** Who holds the push that decides: friction, a wall, and the straps for what is left. */
function Holders({ p }: { p: Pushed }) {
  const w = words(), names = w.holders
  const parts = ([['own', p.own, names[p.kind === 'tilt' ? 'tilt' : 'slide']], ['block', p.block, names[p.by === 'bar' || p.by === 'loops' ? p.by : p.dir]], ['straps', p.straps, names.straps]] as const).filter(x => x[1] > 0)
  return (
    <div class="lashing-push">
      <div aria-hidden="true">{parts.map(([k, n]) => <i key={k} class={k} style={{ flexGrow: n }} />)}</div>
      <ul>
        {parts.map(([k, n, name]) => <li key={k}><i class={k} />{name} <b class="n">{num(n)} daN</b></li>)}
        {!p.block && <li class="quiet">{p.kind === 'upper' ? w.openAbove : w.open[p.dir]}</li>}
      </ul>
    </div>
  )
}

/** Why straps over the top do not hold, and what would. */
function Fails({ t, way, point }: { t: State; way: Way | null; point: number }) {
  const back = !way && brace(t)
  return (
    <>
      <li class="error"><Icon name="error" /><span>{tie(failing(t))}</span></li>
      {back && <li><Icon name="next" /><span>{tie(back)}</span></li>}
      {!way && <Diagonals t={t} point={point} />}
    </>
  )
}

const Diagonals = ({ t, point }: { t: State; point: number }) => <>{corners(t, point).map(c => <li key={c}><Icon name="next" /><span>{tie(c)}</span></li>)}</>

/** What would help, how much, and a button that puts it into the calculation. */
const Offer = ({ say, change }: { say: string; change: Parameters<typeof choose>[0] }) => (
  <span>{tie(say)} <button type="button" onClick={() => choose(change)}>{words().apply}</button></span>
)

// ------------------------------------------------------------------ the end

function Foot({ value }: { value: Securing }) {
  const w = words()
  const basis = tie(`${w.basis[value.rules]} ${w.route(value.legs.map(l => w.leg[l]).join(', '))} ${w.aid}`)
  return (
    <section class="lashing-foot">
      {/* The name of a standard stays on one line. */}
      <p class="hint">{basis.split(/(EN\u00a0[\d:-]*\d)/).map((x, i) => (i % 2 ? <span key={i} class="name">{x}</span> : x))}</p>
      <p><Icon name="paper" /><span>{w.reported}</span></p>
    </section>
  )
}

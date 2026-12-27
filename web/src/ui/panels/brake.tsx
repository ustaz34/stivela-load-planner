// The braking test: shakes the plan by braking, a bend or a start, and compares the load
// without straps with the same load under straps and, where straps over the top are not enough,
// with what the securing calculation offers instead.
import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { cm, num, pct } from '../../format'
import type { Kind } from '../../model'
import { drive, radius, RISE, turns, type Move } from '../../physics/drive'
import { enough, instead, lashed, usable, type Lashed } from '../../physics/lashed'
import { live } from '../../physics/live'
import { FlatFilm } from '../../physics/flat'
import { MOVED, VOID, type Found } from '../../physics/measure'
import { ask, close, fetchAhead, follow, hold, length, LIMITS, movers, onStage, optionsOf, parts, play, progress, ready, rolling, RUNS, seek, slow, start, test, time, trouble, USUAL, waiting, which, type Ask, type Mover, type Run, type Test } from '../../physics/run'
import { floorOf, GROUNDS, walled, wallsKnown, weak, type Ground, type Side } from '../../physics/setup'
import { BEND, FPS, LC, STRETCHED } from '../../physics/sim'
import { edit } from '../../state/doc'
import { pulse } from '../../state/plan'
import { shown, stage, type Shown } from '../../state/stage'
import { chosen, chosenGroup, tab } from '../../state/ui'
import { unweighed } from '../balance/statics'
import { Key, nameIn, Runs, terms, Verdict, Why } from '../brake/outcome'
import { limit, nameOf, up, words } from '../brake/words'
import { Icon } from '../icons'
import { Button, Cell, NumberField, Segmented, Select } from '../primitives'
import '../../styles/brake.css'

const MOVES: Move[] = ['brake', 'start', 'left', 'right']

export default function Panel() {
  useEffect(live, [])
  useEffect(follow, [])
  useEffect(() => { void fetchAhead() }, [])
  const w = words(), s = shown.value, t = test.value
  if (t) return ready.value ? <Result t={t} /> : <Working />
  if (waiting.value) return <Working />
  if (!s?.plan.groups.length) return <p class="panel-empty" role="status">{pulse.value.running ? w.waiting : w.nothing}</p>
  return <Form s={s} />
}

// ------------------------------------------------------------------ what is asked

function Form({ s }: { s: Shown }) {
  const w = words(), a = ask.value, o = optionsOf(s, a), l = lashed.value, why = trouble.value, from = origin(l, a, unweighed(s.load.items, s.plan.groups).length > 0)
  const set = (n: Partial<Ask>) => { ask.value = { ...a, ...n } }
  return (
    <div class="brake">
      <p class="brake-intro">{w.intro}</p>
      {why && <p class={`findings-line ${why === 'changed' ? 'note' : 'error'}`} role="status"><Icon name={why === 'changed' ? 'note' : 'error'} /><span>{w.trouble[why]}</span></p>}
      <div class="brake-moves"><Segmented label={w.move} value={a.move} options={MOVES.map(m => [m, w.moves[m]] as const)} onChange={move => set({ move, ...USUAL[move] })} /></div>
      <div class="form">
        <NumberField label={w.acc} unit="g" digits={2} min={LIMITS.acc[0]} max={LIMITS.acc[1]} value={a.acc} onChange={v => set({ acc: v! })} />
        <NumberField label={w.speed} unit={w.kmh} min={LIMITS.speed[0]} max={LIMITS.speed[1]} value={a.speed} onChange={v => set({ speed: v! })} />
        <Select wide label={w.ground} value={o.ground} options={GROUNDS.map(g => [g, w.grounds[g]] as const)} onChange={(g: Ground) => set({ ground: g })} />
        {/* Emptied, these two go back to what the program suggests. */}
        <NumberField optional label={w.straps} min={LIMITS.straps[0]} max={LIMITS.straps[1]} value={o.straps} onChange={straps => set({ straps })} />
        <NumberField optional label={w.tension} unit="daN" min={LIMITS.tension[0]} max={LIMITS.tension[1]} value={o.tension} onChange={tension => set({ tension })} />
      </div>
      <p class="hint">{means(a)} {w.mu(factors(s, floorOf(o)))}.</p>
      {from && <p class="brake-why">{from}</p>}
      <Button look="main" icon="brake" onClick={() => { start() }}>{w.go}</Button>
      {!wallsKnown(walled(s.type, o.walls)) && <p class="hint">{w.unknown}</p>}
    </div>
  )
}

/** Where the number of straps comes from, and what is tried when they are not enough. `open`:
 *  goods lack their weight, and of no load like that can it be said that it needs no straps. */
function origin(l: Lashed | null, a: Ask, open: boolean) {
  const w = words().from, other = instead.value?.[0]
  if (!l) return [a.straps === null && w.rule, open && w.unweighed].filter(Boolean).join(' ')
  return [
    open && w.unweighed, enough(l) ? a.straps === null && (l.count ? w.calc : !open && w.none) : limit(l),
    a.straps === null && (!enough(l) || l.count > LIMITS.straps[1]) && usable(l) > 0 && w.test(num(Math.min(usable(l), LIMITS.straps[1]))), other && w.instead(nameOf(other)),
  ].filter(Boolean).join(' ')
}

/** Friction factors of the goods on the stage; kinds with the same one share it. */
function factors(s: Shown, of: Record<Kind, number>) {
  const w = words(), by = new Map<number, string[]>()
  for (const k of new Set(s.plan.groups.map(g => s.load.items[g.item].kind))) by.set(of[k], [...(by.get(of[k]) ?? []), w.kinds[k]])
  return [...by].map(([mu, kinds]) => `${kinds.join(', ')}\u00a0${num(mu, 2, true)}`).join('; ')
}

/** What the figures come to on the road. */
function means(a: Ask) {
  const w = words(), d = drive(a.move, a.acc, a.speed), took = num(d.to - d.from, 1), v = num(a.speed)
  if (turns(a.move)) return w.bend(num(radius(a.acc, a.speed)), v)
  if (a.move === 'start') return w.starts(num(d.at(d.to).v * 3.6), took)
  if (d.at(d.to).v > 0.1) return w.cut(took)
  let way = 0
  for (let t = d.from; t < d.to; t += 0.01) way += d.at(t).v * 0.01
  return w.stops(v, took, num(way))
}

function Working() {
  const w = words(), part = progress.value, ref = useRef<HTMLDivElement>(null)
  useFocus(ref, '.btn')
  return (
    <div class="brake" ref={ref}>
      <div class="brake-work">
        <div class="brake-work-line" role="status"><strong>{waiting.value ? w.waiting : w.working}</strong>{part > 0 && <span class="n">{pct(part)}</span>}</div>
        <div class="brake-bar" role="progressbar" aria-label={w.working} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><i style={{ width: `${part * 100}%` }} /></div>
        {!part && !waiting.value && <p class="hint">{w.firstUse}</p>}
      </div>
      <Button onClick={close}>{w.cancel}</Button>
    </div>
  )
}

/** Keyboard users keep their place when the form gives way to something else. */
function useFocus(ref: { current: HTMLElement | null }, on: string) {
  useEffect(() => { if (document.activeElement === document.body) ref.current?.querySelector<HTMLElement>(on)?.focus({ preventScroll: true }) }, [])
}

// ------------------------------------------------------------------ what came out

function Result({ t }: { t: Test }) {
  const w = words(), ref = useRef<HTMLDivElement>(null), o = t.options, run = onStage(t, which.value)
  const open = unweighed(t.shown.load.items, t.shown.plan.groups).length > 0
  const all = t.loose.pieces.body.length, early = t.loose.found?.before ?? 0, pulled = early ? 0 : t.tied?.found?.before ?? 0
  useFocus(ref, '.brake-tools .btn')
  return (
    <div class="brake" ref={ref}>
      <div class="brake-top">
        <Button small icon="back" onClick={close}>{w.back}</Button>
        <span>{w.moves[o.move]}, <span class="n">{num(o.acc, 2)} g</span>, <span class="n">{num(o.speed)} {w.kmh}</span></span>
      </div>
      {open && <p class="findings-line warning"><Icon name="warning" /><span>{w.from.unweighed}</span></p>}
      <Verdict t={t} />
      {early > 0 && <p class="findings-line warning"><Icon name="warning" /><span>{w.early(num(early))}</span></p>}
      {pulled > 0 && <p class="findings-line warning"><Icon name="warning" /><span>{w.pulled(num(pulled))}</span></p>}
      <Runs t={t} />
      <Why t={t} />
      <Also t={t} />
      <Film t={t} />
      <Now t={t} />
      <Counts t={t} />
      <Farthest t={t} />
      {t.held && <Take t={t} />}
      <section class="brake-others">
        <h3>{w.others}</h3>
        <div>{MOVES.filter(m => m !== o.move).map(m => <Button key={m} onClick={() => { ask.value = { ...ask.peek(), move: m, ...USUAL[m] }; start() }}>{w.moves[m]}</Button>)}</div>
        <p class="hint">{w.othersMore}</p>
      </section>
      {run.setup.bodies.length < all && <p class="hint">{w.joined(num(all), num(run.setup.bodies.length))}</p>}
      {!wallsKnown(walled(t.shown.type, run.options.walls)) && <p class="hint">{w.unknown}</p>}
      <Basis t={t} run={run} />
      <p class="hint">{w.note} <button type="button" class="brake-link" onClick={() => { tab.value = 'lashing' }}>{w.decide}</button></p>
    </div>
  )
}

/** Other measures that hold by the calculation; a tap computes them as the third run. */
function Also({ t }: { t: Test }) {
  const others = (t.remedies ?? []).map((r, i) => ({ r, i })).filter(({ i }) => i !== t.remedy)
  return others.length ? <div class="brake-also"><p class="hint">{words().also}</p>{others.map(({ r, i }) => <Button small key={i} onClick={() => hold(i)}>{up(nameOf(r))}</Button>)}</div> : null
}

/** Hands the measures of the third run over to the lashing calculation. */
function Take({ t }: { t: Test }) {
  const w = words(), r = t.remedies![t.remedy]
  return (
    <section class="brake-others">
      <h3>{up(nameOf(r))}</h3>
      <p class="hint">{terms(t, 'held')}</p>
      <Button onClick={() => { edit(d => ({ ...d, securing: r.choices })); tab.value = 'lashing' }}>{w.take}</Button>
    </section>
  )
}

/** The curve is the time line as well: drag along it. */
function Film({ t }: { t: Test }) {
  const w = words(), bar = useRef<HTMLDivElement>(null), all = length.value
  const to = (e: PointerEvent) => { const r = bar.current!.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * all) }
  const key = (e: KeyboardEvent) => {
    const by: Record<string, number> = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 0.5, PageDown: -0.5, Home: -99, End: 99 }
    if (e.key === ' ') toggle()
    else if (e.key in by) { rolling.value = false; seek(time.peek() + by[e.key]) } else return
    e.preventDefault()
  }
  const toggle = () => { if (rolling.peek()) rolling.value = false; else play() }
  return (
    <div class="brake-film">
      {!stage.value && <FlatFilm t={t} label={w.film} />}
      <div class="brake-tools">
        <Button look="main" icon={rolling.value ? 'pause' : 'play'} label={rolling.value ? w.pause : w.play} onClick={toggle} />
        <Button aria-pressed={slow.value} onClick={() => { slow.value = !slow.value }}>{w.slow}</Button>
        <span class="n">{w.at(num(time.value, 1, true), num(all, 1, true))}</span>
      </div>
      <div class="brake-line" ref={bar} role="slider" tabIndex={0} aria-label={w.film} aria-valuemin={0} aria-valuemax={+all.toFixed(1)} aria-valuenow={+time.value.toFixed(1)} aria-valuetext={w.seconds(num(time.value, 1, true))}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); rolling.value = false; to(e) }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) to(e) }} onKeyDown={key}>
        <Curves t={t} />
        <b style={{ left: `${all ? (time.value / all) * 100 : 0}%` }} />
      </div>
    </div>
  )
}

/** Acceleration above, moved pieces below, on one time axis. Drawn once, not with every frame. */
function Curves({ t }: { t: Test }) {
  const w = words(), runs = RUNS.flatMap(k => { const f = t[k]?.found; return f ? [{ k, f }] : [] })
  if (!runs.length) return null
  const n = runs[0].f.moved.length, most = Math.max(...runs.map(r => r.f.moved.reduce((a, b) => Math.max(a, b))))
  const path = (y: (i: number) => number) => Array.from({ length: n }, (_, i) => `${i ? 'L' : 'M'}${i} ${y(i).toFixed(2)}`).join('')
  const pull = path(i => 100 - (t.drive.at(i / FPS).a / t.options.acc) * 92)
  return (
    <>
      <div class="brake-pull"><span>{w.pullCurve}</span>
        <svg viewBox={`0 0 ${n - 1} 100`} preserveAspectRatio="none" aria-hidden="true"><path class="area" d={`${pull}L${n - 1} 100L0 100Z`} /></svg>
      </div>
      <div class="brake-moved"><span>{w.curve(cm(MOVED * 1000))}</span>{most > 0 && <span class="n">{num(most)}</span>}
        <svg viewBox={`0 0 ${n - 1} 100`} preserveAspectRatio="none" aria-hidden="true">
          {runs.map(({ k, f }) => <path key={k} class={k} d={path(i => 92.5 + RUNS.indexOf(k) * 3 - (f.moved[i] / (most || 1)) * 90)} />)}
        </svg>
      </div>
    </>
  )
}

function Now({ t }: { t: Test }) {
  const w = words(), { a, v } = t.drive.at(time.value)
  return (
    <div class="form">
      <Cell label={w.speed}>{num(v * 3.6)} <small>{w.kmh}</small></Cell>
      <Cell label={w.acc}>{num(a, 2, true)} <small>g</small></Cell>
    </div>
  )
}

const SIDES: Side[] = ['front', 'left', 'right', 'rear']

/** How far each wall has given way up to every frame, metres. Kept with the run. */
const ways = new WeakMap<Found, Record<Side, Float32Array>>()
function givenWay({ found, rec, setup }: Run) {
  if (!found || !rec) return null
  let out = ways.get(found)
  if (!out) {
    const n = setup.panels.length
    ways.set(found, (out = Object.fromEntries(SIDES.map(s => [s, new Float32Array(rec.frames)])) as Record<Side, Float32Array>))
    for (let f = 0; f < rec.frames; f++) for (const s of SIDES) {
      let v = f ? out[s][f - 1] : 0
      for (let i = 0; i < n; i++) if (setup.panels[i].side === s) { const w = rec.panels[f * n + i]; v = Math.max(v, Number.isNaN(w) ? Infinity : w) }
      out[s][f] = v
    }
  }
  return out
}

function Counts({ t }: { t: Test }) {
  const w = words(), f = Math.round(time.value * FPS), runs = RUNS.filter(k => t[k])
  const found = runs.map(k => t[k]!.found), gave = runs.map(k => givenWay(t[k]!))
  const cell = (i: number, draw: (f: Found) => ComponentChildren): JSX.Element => <td key={i} class="n">{found[i] ? draw(found[i]!) : <span class="quiet">{pct(parts.value[runs[i]])}</span>}</td>
  const rows = (['moved', 'tipped', 'left', 'off'] as const).filter(k => k !== 'off' || found.some(q => q?.off.some(n => n > 0)))
  // A wall is worth a line when it gave way by more than it does under any firm load.
  const walls = SIDES.filter(s => found.some(q => q && q.walls[s] > 0.05))
  return (
    <table class={`table brake-counts${runs.length > 2 ? ' three' : ''}`}>
      <thead><tr><th scope="col">{w.now}</th>{runs.map(k => <th scope="col" key={k}><Key of={k} />{k === 'held' ? w.instead : nameIn(t, k)}</th>)}</tr></thead>
      <tbody>
        {rows.map(k => <tr key={k}><th scope="row">{w[k]}</th>{found.map((_, i) => cell(i, q => num(q[k][Math.min(q[k].length - 1, f)])))}</tr>)}
        {walls.map(s => <tr key={s} class="wall"><th scope="row">{w.walls[s]}</th>{found.map((_, i) => cell(i, () => { const v = gave[i]![s][Math.min(gave[i]![s].length - 1, f)]; return v === Infinity ? w.broke : v > 0.05 ? w.bent(cm(v * 1000)) : w.held }))}</tr>)}
      </tbody>
    </table>
  )
}

/** Every figure the outcome hangs on. */
function Basis({ t, run }: { t: Test; run: Run }) {
  const w = words(), { setup, options: o } = run
  const wall = (side: Side) => {
    const p = setup.panels.filter(q => q.side === side), f = p.reduce((a, q) => a + q.force, 0)
    return f === Infinity ? w.firm : weak(p[0]) ? w.nothingHeld : w.upTo(num(Math.round(f / 1000) * 100))
  }
  const rows = [
    [w.muFloor, factors(t.shown, setup.floor)], [w.muPiece, factors(t.shown, setup.piece)], [w.walls.front, wall('front')], [w.sides, wall('left')], [w.walls.rear, wall('rear')],
    ...SIDES.flatMap(side => { const most = Math.max(0, ...setup.panels.map(p => (p.side === side ? p.fill ?? 0 : 0))); return most ? [[w.filled, `${w.walls[side]}, ${cm(Math.round(most * 100) * 10)} cm`]] : [] }),
    ...(o.straps ? [[w.strap, w.strapMore(num(o.tension), num(LC / 10), pct(STRETCHED))]] : []), [w.rise, w.riseMore(num(RISE, 1))], [w.shifted, w.shiftedMore(cm(MOVED * 1000), cm(VOID * 1000), cm(BEND * 1000))],
  ]
  return (
    <details class="brake-basis">
      <summary><Icon name="down" />{w.basis}</summary>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </details>
  )
}

function Farthest({ t }: { t: Test }) {
  const w = words(), r = onStage(t, which.value)
  if (!r.found) return null
  const list = movers(t, r)
  const pick = (m: Mover) => {
    chosenGroup.value = m.group
    chosen.value = t.shown.load.items[m.item].id
    // From just before it lets go.
    seek(m.since - 0.4)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) play()
  }
  return (
    <section class="brake-far">
      <h3>{w.movers}</h3>
      {!list.length && <p class="hint">{w.moversNone}</p>}
      <ol>
        {list.map((m, i) => (
          <li key={m.group}>
            <button type="button" aria-pressed={chosenGroup.value === m.group} onClick={() => pick(m)}>
              <span class="brake-no n">{i + 1}</span>
              <span class="brake-name">{t.shown.load.items[m.item].name}<small class="n">{w.of(m.moved, m.of)}</small></span>
              <span class="n">{num(m.way, m.way < 10 ? 2 : 1, true)} m</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

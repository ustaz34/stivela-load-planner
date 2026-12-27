// The stage inside the page: feeds it with plans, reports what the pointer touches and
// offers the views.
import { effect, signal } from '@preact/signals'
import { useEffect, useRef, useState } from 'preact/hooks'
import { ink } from '../data/palette'
import { num, pct, size as sizeText, kg } from '../format'
import { strings } from '../i18n'
import type { Vehicle } from '../model'
import { count } from '../model'
import { dragOn } from '../edit/drag'
import { DARK, LIGHT, Stage, type ViewName } from '../scene/stage'
import { editing, flying, moveTo, roomOf, startEditing, stopEditing } from '../state/edit'
import type { GoodsLoad } from '../state/doc'
import { active, gains, planned, playing, pulse, searchLonger, step, stopSearch, vehicle, vehicleType } from '../state/plan'
import { instead, marked, shown, stage } from '../state/stage'
import { chosen, chosenGroup, dark, tab, view } from '../state/ui'
import { Drawing, useFilm } from './drawing'
import { Icon, type IconName } from './icons'

const words = strings({
  tr: {
    front: 'ÖN', doors: 'KAPI', views: 'Görünüm',
    view: { iso: 'Genel', side: 'Yan', top: 'Üst', rear: 'Arka', inside: 'İçeriden' },
    searching: 'Daha iyisi aranıyor', tries: (n: string) => `${n} deneme`, stop: 'Durdur', done: (s: string) => `${s} saniyede bulundu`, longer: 'Uzun ara', known: 'Daha önce bulunan plan',
    group: (n: number) => `${num(n)} adetlik blok`, no3d: '3B görünüm açılamadı, plan düz çizimle gösteriliyor.',
    canvas: 'Yüklü aracın üç boyutlu görünümü. Sürükleyerek döndürebilir, tekerlekle yakınlaştırabilirsiniz.',
    hand: 'Elle düzenle', byHand: 'Elle düzenleniyor', finish: 'Bitti',
  },
  en: {
    front: 'FRONT', doors: 'DOORS', views: 'View',
    view: { iso: 'Overview', side: 'Side', top: 'Top', rear: 'Rear', inside: 'Inside' },
    searching: 'Looking for a better one', tries: n => `${n} tries`, stop: 'Stop', done: s => `Found in ${s} seconds`, longer: 'Search longer', known: 'Plan found before',
    group: n => `Block of ${num(n)}`, no3d: 'This browser could not open the 3D view, so the plan is shown as a flat drawing.',
    canvas: 'Three-dimensional view of the loaded vehicle. Drag to turn, use the wheel to zoom.',
    hand: 'Move by hand', byHand: 'Moving by hand', finish: 'Done',
  },
  de: {
    front: 'VORN', doors: 'TÜREN', views: 'Ansicht',
    view: { iso: 'Übersicht', side: 'Seite', top: 'Oben', rear: 'Hinten', inside: 'Innen' },
    searching: 'Suche nach einem besseren Plan', tries: n => `${n} Versuche`, stop: 'Anhalten', done: s => `In ${s} Sekunden gefunden`, longer: 'Länger suchen', known: 'Früher gefundener Plan',
    group: n => `Block mit ${num(n)} Stück`, no3d: 'Dieser Browser konnte die 3D-Ansicht nicht öffnen; der Plan erscheint als Zeichnung.',
    canvas: 'Dreidimensionale Ansicht des beladenen Fahrzeugs. Ziehen zum Drehen, Mausrad zum Zoomen.',
    hand: 'Von Hand ordnen', byHand: 'Wird von Hand geordnet', finish: 'Fertig',
  },
})

const VIEWS: [ViewName, IconName][] = [['iso', 'iso'], ['side', 'side'], ['top', 'top'], ['rear', 'rear'], ['inside', 'inside']]
const hover = signal<{ piece: number; x: number; y: number } | null>(null)

/** Shortest time between two rearrangements on the stage, so the eye can follow. */
const CALM = 900

/** What is to be loaded, whatever the plan makes of it. */
const goodsOf = (l: GoodsLoad) => { let k = keys.get(l); if (!k) keys.set(l, k = JSON.stringify(l.items.map(i => [i.id, i.size, i.qty, i.stop]))); return k }
const keys = new WeakMap<GoodsLoad, string>()

export function connect(s: Stage) {
  let last = -CALM, timer = 0, opening = true, on: Vehicle | null = null, other = instead.peek()
  const colours = (items: { color: number }[]) => items.map(i => ink(i.color))

  const refresh = () => {
    clearTimeout(timer)
    const p = planned.peek(), v = vehicle.peek(), type = vehicleType.peek()
    if (!type || other) return
    if (type !== on) {
      const first = !on
      on = type
      s.setVehicle(type)
      s.fly(view.peek() ?? 'iso', first ? 0 : 0.8)
    }
    if (!p || !v) {
      shown.value = null
      s.setCargo([], [], [], false)
      return
    }
    const was = shown.peek()
    const now = performance.now()
    if (was?.plan === v && was.load === p.load) return
    // Do not pull the rug from under a running film or a step under inspection.
    const sameVehicle = was && was.index === active.peek() && was.type === type
    if (sameVehicle && (playing.peek() || step.peek() !== Infinity)) {
      if (goodsOf(was.load) === goodsOf(p.load)) return
      // Other goods: nobody wants to see the rest of the old ones being loaded.
      film = 0
      playing.value = false
      step.value = Infinity
    }
    if (sameVehicle && now - last < CALM && !editing.peek()) { timer = window.setTimeout(refresh, CALM - (now - last) + 10); return }
    last = now
    shown.value = { load: p.load, plan: v, type, index: active.peek() }
    s.setCargo(p.load.items, v.groups, colours(p.load.items), !!sameVehicle)
    if (opening) {
      opening = false
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { film = 3; step.value = 0; playing.value = true }
    }
  }

  /** Length of the film in seconds; 0 lets it follow the number of blocks. */
  let film = 0
  const roll = (dt: number) => {
    if (!playing.peek()) return false
    const n = shown.peek()?.plan.groups.length ?? 0
    const t = (step.peek() === Infinity ? 0 : step.peek()) + dt * (film ? n / film : Math.max(1.2, n / 18))
    if (t >= n) { film = 0; playing.value = false; step.value = Infinity } else step.value = t
    return true
  }
  s.tickers.add(roll)

  const off = [
    effect(() => s.theme(dark.value ? DARK : LIGHT)),
    effect(() => { const w = words(); s.setNames(w.front, w.doors) }),
    effect(() => { planned.value; active.value; vehicle.value; vehicleType.value; playing.value; step.value; refresh() }),
    effect(() => {
      const o = instead.value
      if (o === other) return
      other = o
      if (o) { s.setCargo(o.items, o.groups, o.colors, false); return }
      const p = shown.peek()
      if (p) s.setCargo(p.load.items, p.plan.groups, colours(p.load.items), false)
      refresh()
    }),
    effect(() => { s.cargo.setStep(step.value); s.touch() }),
    effect(() => { if (playing.value) s.invalidate() }),
    effect(() => {
      shown.value
      const item = marked.value, group = chosenGroup.value
      const over = hover.value ? s.cargo.pieces[hover.value.piece]?.group : -1
      const away = flying.value !== null
      s.cargo.mark(q => (group !== null && q.group === group ? 2 : away || (group === null && item >= 0 && q.item !== item) ? -1 : q.group === over ? 1 : 0))
      s.invalidate()
    }),
    effect(() => { if (view.value && view.value !== s.view) s.fly(view.value) }),
  ]
  s.controls.addEventListener('start', () => { view.value = null })
  s.events = {
    onHover: (piece, x, y) => { hover.value = piece < 0 ? null : { piece, x, y } },
    onPick: piece => {
      const p = s.cargo.pieces[piece]
      if (editing.peek()) { chosenGroup.value = p ? p.group : null; return }
      if (!p || chosenGroup.peek() === p.group) { chosenGroup.value = null; chosen.value = null; return }
      chosenGroup.value = p.group
      chosen.value = shown.peek()?.load.items[p.item].id ?? null
    },
  }
  // Blocks can be dragged only while the plan is being arranged by hand.
  let undrag: (() => void) | null = null
  off.push(effect(() => {
    if (editing.value && !undrag) undrag = dragOn(s, {
      blocks: () => { const p = shown.peek(); return p && { groups: p.plan.groups, room: roomOf(p.load, p.type) } },
      held: () => chosenGroup.peek(),
      over: (group, place) => { if (place && chosenGroup.peek() !== group) chosenGroup.value = group; flying.value = place; hover.value = null },
      drop: (group, place) => moveTo(group, place.pos),
      tap: group => { chosenGroup.value = group },
    })
    else if (!editing.value && undrag) { undrag(); undrag = null }
  }))
  return () => { clearTimeout(timer); off.forEach(f => f()); undrag?.(); s.tickers.delete(roll) }
}

export function Viewport() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    let s: Stage
    try { s = new Stage(canvas.current!) } catch (e) { console.warn(e); setBroken(true); return }
    s.insets = { top: 60, bottom: canvas.current!.clientHeight > 480 ? 54 : 40 }
    stage.value = s
    const off = connect(s)
    return () => { off(); stage.value = null; s.dispose() }
  }, [])
  const w = words()
  return (
    <div class="stage" id="stage" data-tour="stage">
      <canvas ref={canvas} aria-label={w.canvas} role="img" hidden={broken} />
      {broken && <Flat />}
      {!broken && <Views />}
      <Hand />
      <Search />
      <Tip />
    </div>
  )
}

/** The stage without WebGL. */
export function Flat({ quiet }: { /** Says nothing about the missing 3D view. */ quiet?: boolean }) {
  useFilm()
  useEffect(() => effect(() => {
    const p = planned.value, v = vehicle.value, type = vehicleType.value
    if (playing.value || step.value !== Infinity) return
    shown.value = p && v && type ? { load: p.load, plan: v, type, index: active.value } : null
  }), [])
  return <><Drawing label={words().canvas} />{!quiet && <p class="no3d">{words().no3d}</p>}</>
}

function Views() {
  const w = words()
  return (
    <div class="views" role="group" aria-label={w.views}>
      {VIEWS.map(([v, icon]) => (
        <button type="button" key={v} aria-pressed={view.value === v} aria-label={w.view[v]} onClick={() => { view.value = v; stage.value?.fly(v) }}>
          <Icon name={icon} /><span>{w.view[v]}</span>
        </button>
      ))}
    </div>
  )
}

/** Starts and ends arranging by hand. */
function Hand() {
  const w = words()
  const on = editing.value
  // The button that was pressed gives way to the others, wherever it stood. What had the
  // focus is then nowhere, and the one that undoes the step takes it.
  const button = useRef<HTMLButtonElement>(null)
  const was = useRef(on)
  useEffect(() => {
    if (was.current === on) return
    was.current = on
    if (document.activeElement === document.body) button.current?.focus()
  }, [on])
  if (!on) return planned.value?.plan.vehicles.length ? <button type="button" class="hand" title={w.hand} ref={button} onClick={startEditing}><Icon name="hand" /><span>{w.hand}</span></button> : null
  return (
    <div class="hand on">
      <button type="button" onClick={() => { tab.value = 'edit' }}><Icon name="hand" /><span>{w.byHand}</span></button>
      <button type="button" ref={button} onClick={stopEditing}>{w.finish}</button>
    </div>
  )
}

/** When the last search ended. */
const ended = { at: 0 }

function Search() {
  const w = words()
  const p = pulse.value
  if (editing.value || (!planned.value && !p.running)) return null
  const g = gains.value
  // "Stop" pressed just as the search ends by itself must not start a longer one: the other
  // button stands in the same place.
  if (p.running) ended.at = Infinity
  else if (ended.at === Infinity) ended.at = performance.now()
  return (
    <div class="search">
      <Curve points={g} seconds={p.seconds} />
      <div>
        <div class="search-line">{p.running ? w.searching : p.rollouts ? w.done(num(Math.max(0.1, g.length ? g[g.length - 1].at : 0), 1)) : w.known}</div>
        {p.rollouts > 0 && <div class="search-line n">{w.tries(num(p.rollouts))}</div>}
      </div>
      {p.running ? <button type="button" onClick={stopSearch}>{w.stop}</button> : <button type="button" onClick={() => { if (performance.now() - ended.at > 700) searchLonger() }}>{w.longer}</button>}
    </div>
  )
}

/** Fill over time: how the plan got better. */
function Curve({ points, seconds }: { points: { at: number; fill: number }[]; seconds: number }) {
  if (points.length < 2) return null
  const W = 84, H = 34
  const end = Math.max(seconds, 1)
  const lo = Math.min(...points.map(p => p.fill)) - 0.01, hi = Math.max(...points.map(p => p.fill)) + 0.004
  const x = (t: number) => 2 + (t / end) * (W - 4), y = (f: number) => H - 3 - ((f - lo) / (hi - lo)) * (H - 6)
  let d = `M${x(points[0].at).toFixed(1)} ${H - 2}`
  points.forEach((p, i) => { d += `V${y(p.fill).toFixed(1)}H${x(points[i + 1]?.at ?? end).toFixed(1)}` })
  const top = points[points.length - 1]
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label={pct(top.fill, 1)} role="img">
      <path d={`M1 ${H - 1}H${W - 1}`} stroke="currentColor" stroke-width="1" opacity=".5" />
      <path d={d} fill="none" stroke="currentColor" stroke-width="2" />
    </svg>
  )
}

function Tip() {
  const h = hover.value, s = shown.value, st = stage.value
  if (!h || !s || !st) return null
  const piece = st.cargo.pieces[h.piece]
  if (!piece) return null
  const it = s.load.items[piece.item], g = s.plan.groups[piece.group]
  if (!it || !g) return null
  const box = st.canvas.getBoundingClientRect()
  const x = h.x - box.left, y = h.y - box.top
  const left = x > box.width - 230
  return (
    <div class="tip" style={{ transform: `translate(${left ? x - 14 : x + 16}px, ${y + 14}px)${left ? ' translateX(-100%)' : ''}` }}>
      <strong>{it.name}</strong>
      <span class="n">{sizeText(it.size)}, {kg(it.weight, 1)}</span>
      <span class="n">{words().group(count(g))}{s.load.stops[it.stop] && `, ${s.load.stops[it.stop].name}`}</span>
    </div>
  )
}

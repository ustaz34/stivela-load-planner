// The scrolling part: one stage that stays, chapters that pass over it. Every chapter tells
// the stage what to show; the numbers on the forms are those of the plan on the stage.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { cm, kg, num, pct } from '../format'
import { open as sample, TILES } from '../data/demo'
import { ink } from '../data/palette'
import { lang } from '../i18n'
import { count } from '../model'
import type { Shot, ViewName } from '../scene/stage'
import { Stage } from '../scene/stage'
import { doc, load, type Doc } from '../state/doc'
import { failure, gains, planned, playing, step, vehicleType } from '../state/plan'
import { instead, shown, stage } from '../state/stage'
import { chosenGroup, view } from '../state/ui'
import { Lazy } from '../ui/lazy'
import { panels } from '../ui/registry'
import { connect, Flat } from '../ui/viewport'
import { Start } from './parts'
import { SAMPLE_FILE } from './sample-file'
import { beside, file, program } from './to'
import { words } from './words'

type Name = 'hero' | 'list' | 'fit' | 'axle' | 'strap' | 'brake' | 'carton' | 'dock'
const CHAPTERS: { name: Name; view: ViewName | Shot; /** How much of the load is in: all, nothing, along with the scrolling, or as the chapter says. */ load: 1 | 0 | 'scroll' | 'own' }[] = [
  { name: 'hero', view: 'iso', load: 1 },
  { name: 'list', view: 'iso', load: 0 },
  { name: 'fit', view: 'iso', load: 'scroll' },
  { name: 'axle', view: 'side', load: 1 },
  { name: 'strap', view: 'iso', load: 1 },
  { name: 'brake', view: 'side', load: 1 },
  { name: 'carton', view: 'rear', load: 1 },
  { name: 'dock', view: 'iso', load: 'own' },
]
/** Cartons fill the trailer long before its axles or straps are a question. The chapters about
 *  these show pallets of tiles instead, as the program plans them. */
const HEAVY: Name[] = ['axle', 'strap', 'brake']
const carton = () => import('./carton-chapter')
const phone = () => import('./phone')
const brake = () => import('./brake-chapter')

/** Narrow screens keep the stage above the text instead of behind it. */
const NARROW = '(max-width: 960px)'
/** The chapter that crosses this line gives the tone: the middle of the free part of the screen. */
const line = () => innerHeight * (matchMedia(NARROW).matches ? 0.74 : 0.5)

export function Story() {
  const w = words()
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<Name>('hero')
  const [broken, setBroken] = useState(false)
  const now = useRef<Name>('hero')
  // Parts that were opened stay, so that the page keeps its length.
  const seen = useRef(new Set<Name>()).current
  seen.add(at)

  useEffect(() => {
    let s: Stage
    try { s = new Stage(canvas.current!) } catch (e) { console.warn(e); setBroken(true); return }
    const narrow = matchMedia(NARROW)
    const fit = () => { s.insets = room(canvas.current!.clientWidth, narrow.matches, now.current) }
    const refit = () => { fit(); if (view.peek()) s.fly(view.peek()!, 0) }
    fit()
    addEventListener('resize', refit)
    // Turning and zooming would get in the way of scrolling the page.
    s.controls.enabled = false
    stage.value = s
    const off = connect(s)
    // The chapters say what is marked; a click on the vehicle has no meaning here.
    s.events = {}
    return () => { removeEventListener('resize', refit); off(); stage.value = null; s.dispose() }
  }, [])

  useEffect(() => {
    const all = [...box.current!.querySelectorAll<HTMLElement>('.chapter')]
    let frame = 0
    const look = () => {
      frame = 0
      const y = line(), now = all.find(c => { const r = c.getBoundingClientRect(); return r.top <= y && r.bottom > y })
      const name = (now?.dataset.name ?? (all[0].getBoundingClientRect().top > y ? 'hero' : 'dock')) as Name
      setAt(name)
      const c = CHAPTERS.find(x => x.name === name)!, n = shown.peek()?.plan.groups.length ?? 0
      if (c.load === 'scroll' && now && n) {
        const r = now.getBoundingClientRect(), t = (y - r.top) / r.height
        glide(Math.max(0.001, Math.min(1, (t - 0.12) / 0.62)) * n)
      }
    }
    const soon = () => { frame ||= requestAnimationFrame(look) }
    addEventListener('scroll', soon, { passive: true })
    addEventListener('resize', soon)
    look()
    return () => { removeEventListener('scroll', soon); removeEventListener('resize', soon); cancelAnimationFrame(frame) }
  }, [])

  useEffect(() => bring(HEAVY.includes(at)), [at])

  /** Moves the page until this chapter gives the tone. On a phone its button is still in view
   *  when the next one has taken over. Its load comes at once, before anything is asked of it. */
  const call = (name: Name) => {
    bring(HEAVY.includes(name))
    const r = box.current!.querySelector(`.chapter[data-name='${name}']`)!.getBoundingClientRect(), y = line(), edge = 24
    scrollBy({ top: r.top > y - edge ? r.top - y + edge : r.bottom < y + edge ? r.bottom - y - edge : 0, behavior: 'instant' })
  }

  useEffect(() => {
    const c = CHAPTERS.find(x => x.name === at)!, s = stage.peek()
    if (at !== 'hero' && playing.peek()) playing.value = false
    now.current = at
    if (s) s.insets = room(s.canvas.clientWidth, matchMedia(NARROW).matches, at)
    const to = c.view
    if (typeof to !== 'string') { view.value = null; s?.fly(to) }
    // The same view may still need another place on the screen.
    else if (view.peek() === to) s?.fly(to)
    else view.value = to
    if (c.load === 1) glide(Infinity)
    else if (c.load === 0) glide(0.001)
  }, [at])

  return (
    <div class={`story${broken ? ' flat' : ''}`} data-at={at} ref={box}>
      <div class="story-stage on-stage"><div class="stage"><canvas ref={canvas} aria-hidden="true" hidden={broken} />{broken && <Flat quiet />}</div></div>
      <section class="chapter hero" data-name="hero">
        <div class="hero-text">
          <h1>{w.hero.title}</h1>
          <p>{w.hero.text}</p>
          <Start />
          <p class="hero-note">{w.hero.note}</p>
          <Live />
        </div>
      </section>
      <Chapter name="list" id="how" title={w.list.title} text={w.list.text}>
        {/* The mark at the end opens the program's window for pasting a list at once. */}
        <p class="leaf-link"><a href={program('#liste')} {...beside}>{w.list.own}</a></p>
        <Rows on={at === 'list'} />
      </Chapter>
      <Chapter name="fit" title={w.fit.title} text={w.fit.text}><Counter on={!HEAVY.includes(at)} /></Chapter>
      <Chapter name="axle" title={w.axle.title} text={w.axle.text}>
        <p>{w.axle.tiles(num(TONNES.pieces), num(TONNES.weight, 1))}</p>
        <Real on={at === 'axle'} name="balance" onCall={() => call('axle')} />
        <Whole />
      </Chapter>
      <Chapter name="strap" title={w.strap.title} text={w.strap.text}>
        <p class="leaf-link"><a href={file(SAMPLE_FILE[lang.value])} type="application/pdf">{w.sample}</a></p>
        <Real on={at === 'strap'} name="lashing" onCall={() => call('strap')} />
        <Whole />
      </Chapter>
      <Chapter name="brake" title={w.brake.title} text={w.brake.text}><div class="leaf-brake">{seen.has('brake') && <Lazy load={brake} props={{ on: at === 'brake', onCall: () => call('brake') }} />}</div></Chapter>
      <Chapter name="carton" title={w.carton.title}><div class="leaf-carton">{seen.has('carton') && vehicleType.value && <Lazy load={carton} props={{ on: at === 'carton', onLoad: refill, onCall: () => call('carton') }} />}</div></Chapter>
      <Chapter name="dock" title={w.dock.title} text={w.dock.text}><div class="phone-set">{seen.has('dock') && <Lazy load={phone} props={{ on: at === 'dock', onAt: follow }} />}</div></Chapter>
    </div>
  )
}

function Chapter({ name, id, title, text, children }: { name: Name; id?: string; title: string; text?: string; children: ComponentChildren }) {
  return (
    <section class="chapter" data-name={name} id={id}>
      <div class="leaf">
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {children}
      </div>
    </section>
  )
}

/** The part of the stage that no text covers. */
function room(wide: number, narrow: boolean, at: Name) {
  if (narrow) return { top: 8, bottom: 8, left: 0, right: 0 }
  return { top: 72, bottom: 24, left: Math.min(wide * 0.42, 560) + (at === 'dock' && wide >= 1200 ? 260 : 0), right: 52 }
}

/** The stage shows the block that is on the phone. */
function follow(at: number | null) {
  chosenGroup.value = at
  if (at === null) return
  glide(at + 1)
}

const TONNES = { pieces: TILES.rows.reduce((n, r) => n + r[3], 0), weight: TILES.rows.reduce((n, r) => n + r[2] * r[3], 0) / 1000 }

/** The load that is not on the stage, with what the visitor may have changed about it. */
let other: Doc | null = null, heavy = false, waiting: (() => void) | null = null
/** Changes between the two loads. The planner knows the finished plan of the one that comes back. */
function bring(tiles: boolean) {
  if (tiles === heavy) return
  heavy = tiles
  const now = doc.peek(), next = other ?? { ...sample(TILES), fleet: now.fleet }
  other = now
  doc.value = next
  waiting?.()
  waiting = planned.subscribe(p => {
    if (p?.load !== load.peek()) return
    queueMicrotask(() => { waiting?.(); waiting = null })
    refill()
  })
}

/** Another load goes in from the front wall to the doors. */
function refill() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  step.value = 0.001
  glide(Infinity)
}

/** A panel of the program itself, alive while its chapter is on. When the next one takes the
 *  stage, a picture of it stays: it is still in view, and somebody may be reading it. A tap on
 *  the picture calls the chapter back. */
function Real({ on, name, onCall }: { on: boolean; name: 'balance' | 'lashing'; onCall: () => void }) {
  const box = useRef<HTMLDivElement>(null), left = useRef<Node[]>([])
  // The panel is still there while this is worked out, and gone right after.
  if (!on && box.current && !left.current.length) left.current = [...box.current.cloneNode(true).childNodes]
  if (on) left.current = []
  return <div class="leaf-panel" ref={box} onClick={on ? undefined : onCall}>{on ? <Lazy load={panels[name]!} /> : <Picture of={left.current} />}</div>
}

/** The panels show their beginning; the way to the rest. */
const Whole = () => <p class="leaf-link"><a href={program()} {...beside}>{words().whole}</a></p>

function Picture({ of }: { of: Node[] }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => ref.current!.replaceChildren(...of), [of])
  return <div ref={ref} inert />
}

/** Moves the loading progress towards `to` instead of jumping there. */
let goal = Infinity, frame = 0, last = 0
function glide(to: number) {
  goal = to
  if (frame) return
  last = performance.now()
  const go = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const n = (instead.peek()?.groups ?? shown.peek()?.plan.groups)?.length ?? 0
    const end = Math.min(goal, n), at = Math.min(step.peek(), n)
    const next = at + (end - at) * Math.min(1, dt * 7)
    const there = Math.abs(end - next) < 0.02 || !n
    step.value = there ? goal : next
    frame = there ? 0 : requestAnimationFrame(go)
  }
  frame = requestAnimationFrame(go)
}

function Live() {
  const w = words().hero, [mine] = useState(() => load.peek().name), p = planned.value, last = gains.value.at(-1), said = useRef<string | null>(null)
  const v = p?.plan.vehicles[0]
  // Later chapters bring another load, and this one comes back from memory: what was said
  // about its search stays.
  if (v && last && p.load.name === mine && !(other && said.current)) said.current = w.live(num(v.stats.pieces), pct(v.stats.fill, 1), num(Math.max(0.1, last.at), 1))
  return <p class="hero-live" role={said.current ? undefined : 'status'}>{said.current ?? (failure.value ? w.stopped : w.working)}</p>
}

/** The rows as they come out of a spreadsheet. */
function Rows({ on }: { on: boolean }) {
  const w = words().list, [l] = useState(() => load.peek())
  return (
    <table class={`cells${on ? ' on' : ''}`}>
      <thead><tr>{w.head.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>
        {l.items.map((i, k) => (
          <tr key={i.id} style={{ '--k': k }}>
            <td><i style={{ background: ink(i.color) }} />{i.name}</td><td class="n">{i.size.map(cm).join('x')}</td><td class="n">{num(i.weight, 1)}</td><td class="n">{num(i.qty)}</td><td>{l.stops[i.stop]?.name}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Pieces, weight and filling of what is on board at this point of the scrolling. It keeps the
 *  numbers of the cartons when the pallets take the stage. */
function Counter({ on }: { on: boolean }) {
  const w = words().fit, s = shown.value, last = useRef<[number, number, number] | null>(null)
  if (!s) return null
  if (on || !last.current) {
    const all = s.plan.groups, n = Math.min(step.value, all.length), inner = s.type.inner
    let pieces = 0, weight = 0, volume = 0
    all.forEach((g, i) => {
      const part = Math.round(Math.max(0, Math.min(1, n - i)) * count(g)), it = s.load.items[g.item]
      pieces += part
      weight += part * it.weight
      volume += part * it.size[0] * it.size[1] * it.size[2]
    })
    last.current = [pieces, volume / (inner[0] * inner[1] * inner[2]), weight]
  }
  const [pieces, filled, weight] = last.current
  return (
    <div class="form counter" style={{ '--cols': 3 }}>
      <div class="cell"><div class="label">{w.loaded}</div><div class="value">{num(pieces)}</div></div>
      <div class="cell"><div class="label">{w.fill}</div><div class="value">{pct(filled)}</div></div>
      <div class="cell"><div class="label">{w.weight}</div><div class="value">{kg(weight)}</div></div>
    </div>
  )
}


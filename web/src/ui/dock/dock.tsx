// The loading dock: one block at a time, made for gloves, bright sun and one free hand.
import { signal } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { DOCK, TONGUES, type Tongue } from '../../data/dock-words'
import { ink } from '../../data/palette'
import type { Parcel } from '../../io/link'
import { count, type Vec3 } from '../../model'
import { keep, kept } from '../../state/storage'
import { dark, setTheme } from '../../state/ui'
import '../../styles/dock.css'
import { Icon } from '../icons'
import { Pile } from '../pile'
import { Text } from '../primitives'
import { buzz, hush, speak, useAwake, voice } from './device'
import { Figure, Marks } from './diagram'
import { End } from './end'
import { blockSizes, elapsed, finish, go, jobId, jobs, loaded, missing, move, note, stop, store, WHYS, type Job, type Short } from './job'
import { safe, setTongue, Tap, tongue, useTalk, type Work } from './parts'
import { Flat, HEAVY, Solid } from './picture'
import { firstTongue } from './say'
import { Start } from './start'
import { NEAR, stepOf, type Step } from './steps'

export const flatOnly = signal(kept<boolean>('dock.flat') === true)
const aloud = signal(kept<boolean>('dock.aloud') === true)
type Screen = 'start' | 'step' | 'list' | 'end'
/** Taps closer together than this are one tap, ms. */
const TWICE = 500

interface Props {
  /** The plan at hand; null when only jobs begun earlier can go on. */
  parcel: Parcel | null
  /** It came with a link or a file, so it goes before loadings begun earlier. */
  given?: boolean
  /** Language of the program around it. */
  office: Tongue
  onClose?: () => void
  /** Loading begins: the plan must not change any more. */
  onStart?: () => void
  /** Opens the shared plan in the whole program. */
  onOpen?: () => void
}

export function Dock({ parcel, given = false, office, onClose, onStart, onOpen }: Props) {
  const first = useRef(true)
  if (first.current) { first.current = false; tongue.value = firstTongue(kept('dock.lang'), navigator.languages ?? [], office) }
  const [screen, setScreen] = useState<Screen>('start')
  const [work, setWork] = useState<{ job: Job; p: Parcel } | null>(null)
  const [brought, bring] = useState<Parcel | null>(null)
  const latest = useRef(work)
  latest.current = work
  const t = useTalk()
  const root = useRef<HTMLDivElement>(null)

  const set = (job: Job, p = latest.current!.p) => {
    latest.current = { job, p }
    setWork(latest.current)
    safe.value = store(job)
  }
  const running = !!work && work.job.since !== null
  useAwake(running)
  useEffect(() => {
    if (!running) return
    const beat = () => { const w = latest.current; if (w && w.job.since !== null) set({ ...w.job, beat: Date.now() }) }
    const timer = setInterval(beat, 15000)
    addEventListener('pagehide', beat)
    document.addEventListener('visibilitychange', beat)
    return () => { clearInterval(timer); removeEventListener('pagehide', beat); document.removeEventListener('visibilitychange', beat) }
  }, [running])
  useEffect(() => () => {
    hush()
    const w = latest.current
    if (w && w.job.since !== null) store(stop(w.job))
  }, [])
  useEffect(() => { root.current?.focus() }, [screen])
  const settling = useSettling(screen + (work && work.job.since === null))
  useModal(root, () => (screen === 'list' ? setScreen('step') : onClose?.()))

  const begin = (job: Job, own: Parcel) => {
    onStart?.()
    set(job, own)
    setScreen(job.ended ? 'end' : 'step')
  }
  const to = (at: number) => {
    const w = latest.current!
    hush()
    set(move(w.job, at))
    setScreen(at >= w.job.blocks ? 'end' : 'step')
  }
  return (
    <div class="dock" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t.w.list} dir={t.w.rtl ? 'rtl' : 'ltr'} lang={t.w.tag} onClickCapture={settling}>
      {screen === 'start' && <Start key={brought} parcel={brought ?? parcel} given={given || !!brought} onBegin={begin} onBring={onOpen ? undefined : bring} onClose={onClose} onOpen={onOpen} />}
      {work && screen === 'step' && <Working {...work} set={set} to={to} onList={() => setScreen('list')} />}
      {work && screen === 'list' && <List {...work} set={set} to={to} onClose={() => setScreen('step')} onEnd={() => { set(finish(work.job)); setScreen('end') }} onLeave={onClose} />}
      {work && screen === 'end' && <End {...work} set={set} next={vehicleLeft(parcel, work.job.id)} onNext={() => { latest.current = null; setWork(null); setScreen('start') }} onBack={() => (work.job.at >= work.job.blocks ? to(work.job.blocks - 1) : to(work.job.at))} onClose={onClose} onOpen={onOpen} />}
    </div>
  )
}

/** The number of the first vehicle of this plan that is still to be loaded, for somebody who
 *  has just finished another one of the same plan. */
function vehicleLeft(p: Parcel | null, done: string) {
  if (!p) return undefined
  const ids = p.plan.vehicles.map((v, i) => (v.groups.length ? jobId(p, i) : ''))
  if (!ids.includes(done)) return undefined
  const ended = new Set(jobs().filter(j => j.ended).map(j => j.id))
  const i = ids.findIndex(id => id && id !== done && !ended.has(id))
  return i < 0 ? undefined : p.nos[i]
}

/** A glove often taps twice. When a screen has just changed, the second tap would land on a
 *  button nobody has seen yet: "Loaded" after "Start", "Back" after the last block. */
function useSettling(screen: string) {
  const last = useRef(screen), since = useRef(-Infinity)
  useLayoutEffect(() => {
    if (last.current !== screen) since.current = performance.now()
    last.current = screen
  }, [screen])
  return (e: Event) => { if (performance.now() - since.current < TWICE) { e.preventDefault(); e.stopPropagation() } }
}

/** Keeps the focus inside and lets Escape go one step back. */
function useModal(root: { current: HTMLElement | null }, back: () => void) {
  const last = useRef(back)
  last.current = back
  // From the moment it is seen: a key pressed before the next frame counts too.
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const key = (e: KeyboardEvent) => {
      // A sheet lies over the screen: Escape closes it first, and Tab stays in it.
      const sheet = root.current!.querySelector<HTMLElement>('.dock-sheet')
      if (e.key === 'Escape') { e.stopPropagation(); if (sheet) sheet.querySelector<HTMLElement>('header button')!.click(); else last.current(); return }
      if (e.key !== 'Tab') return
      const scope = sheet ?? root.current!
      const all = [...scope.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')].filter(n => !n.hasAttribute('disabled') && n.offsetParent)
      const edge = e.shiftKey ? all[0] : all[all.length - 1]
      if (all.length && (document.activeElement === edge || !scope.contains(document.activeElement) || document.activeElement === scope)) { (e.shiftKey ? all[all.length - 1] : all[0]).focus(); e.preventDefault() }
    }
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('keydown', key, true); before?.focus?.() }
  }, [])
}

// ------------------------------------------------------------------ one block

type Go = { to: (at: number) => void }

/** One block: what, where, and the button that says it is in. */
export function Working({ job, p, set, to, onList }: Work & Go & { onList: () => void }) {
  const t = useTalk(), w = t.w
  const [short, setShort] = useState(false)
  const v = p.plan.vehicles[0], inner = p.load.fleet[v.fleet].vehicle.inner
  const at = Math.min(job.at, job.blocks - 1)
  const step = useMemo(() => stepOf(p.load, v.groups, inner, at), [p, at])
  const stamp = useRef(0)
  const next = () => {
    // A glove often taps twice; the second tap must not skip a block.
    const now = performance.now()
    if (now - stamp.current < TWICE) return
    stamp.current = now
    buzz()
    to(at + 1)
  }
  useEffect(() => { if (aloud.value && job.since !== null) speak(t.aloud(step), w.tag) }, [at, aloud.value, job.since === null])
  if (job.since === null) return <Paused job={job} p={p} onGo={() => set(go(job))} onList={onList} />
  return (
    <>
      <Bar job={job} p={p} onList={onList} onPause={() => { hush(); set(stop(job)) }} />
      <div class="dock-step">
        <Picture p={p} at={at} step={step} />
        <Info p={p} step={step} short={job.short[at]} />
        <nav class="dock-hands">
          <Tap icon="back" look="side" disabled={at === 0} onClick={() => to(at - 1)}>{w.back}</Tap>
          <Tap icon="check" look="main" onClick={next}>{w.loaded}</Tap>
          <Tap icon="warning" look="side" onClick={() => setShort(true)}>{w.missing}</Tap>
        </nav>
      </div>
      {short && <Shortage step={step} was={job.short[at]} onClose={() => setShort(false)} onSave={s => { stamp.current = performance.now(); set(note(job, at, s)); setShort(false) }} />}
    </>
  )
}

function Bar({ job, p, onList, onPause }: { job: Job; p: Parcel; onList: () => void; onPause: () => void }) {
  const t = useTalk(), w = t.w
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 10000); return () => clearInterval(i) }, [])
  const sizes = useMemo(() => blockSizes(p), [p])
  const share = loaded(job, sizes) / Math.max(1, job.pieces)
  return (
    <header class="dock-bar">
      <Tap icon="menu" look="bare" label={w.list} onClick={onList} />
      <div class="dock-count">
        <strong class="n">{w.block} {t.of(Math.min(job.at + 1, job.blocks), job.blocks)}</strong>
        <span class="n">{t.of(loaded(job, sizes), job.pieces)} {t.form('piece', job.pieces)}</span>
      </div>
      <div class="dock-count end">
        <strong class="n">{t.share(loaded(job, sizes), job.pieces)}</strong>
        <span class="n">{t.time(elapsed(job))}</span>
      </div>
      <Tap icon="pause" look="bare" label={w.pause} onClick={onPause} />
      <Strip job={job} p={p} sizes={sizes} share={share} />
    </header>
  )
}

/** The load as a band: every block in its colour, as wide as it has pieces. */
function Strip({ job, p, sizes, share }: { job: Job; p: Parcel; sizes: number[]; share: number }) {
  if (job.blocks > 160) return <div class="dock-strip plain"><i style={{ flexGrow: share }} /><i style={{ flexGrow: 1 - share }} /></div>
  return <div class="dock-strip" aria-hidden="true">{p.plan.vehicles[0].groups.map((g, k) => <i key={k} class={k < job.at ? 'in' : k === job.at ? 'on' : ''} style={{ flexGrow: sizes[k], background: ink(p.load.items[g.item].color) }} />)}</div>
}

function Picture({ p, at, step }: { p: Parcel; at: number; step: Step }) {
  const t = useTalk(), w = t.w
  const [broken, setBroken] = useState(false)
  const heavy = p.plan.vehicles[0].stats.pieces > HEAVY
  const flat = flatOnly.value || broken || heavy
  const can = voice(w.tag)
  return (
    <section class="dock-picture">
      {flat ? <Flat p={p} at={at} t={t} /> : <Solid p={p} at={at} t={t} onBroken={() => setBroken(true)} />}
      <div class="dock-over">
        {can && <Tap icon="sound" look="over" label={w.speak} onClick={() => speak(t.aloud(step), w.tag)} />}
        {!broken && !heavy && <Tap look="over" label={flat ? '3D' : w.drawing} onClick={() => { flatOnly.value = !flat; keep('dock.flat', flatOnly.value) }}>{flat ? '3D' : w.drawing}</Tap>}
      </div>
    </section>
  )
}

const ACROSS = { left: 'M3 3.500v13M17 10H6.500M10 6.500 6.500 10l3.500 3.500', right: 'M17 3.500v13M3 10h10.500M10 6.500l3.500 3.500-3.500 3.500', both: 'M2.500 3.500v13M17.500 3.500v13M5.500 10h9M8 7.500 5.500 10 8 12.500M12 7.500l2.500 2.500-2.500 2.500' }
const PLACE = [ACROSS.left, 'M3.500 3h13M10 17V6.500M6.500 10 10 6.500l3.500 3.500', 'M3.500 17h13M10 3v10.500M6.500 10l3.500 3.500 3.500-3.500']

function Info({ p, step: s, short }: { p: Parcel; step: Step; short?: Short }) {
  const t = useTalk(), w = t.w, it = s.item
  const stops = p.load.stops, own = it.size, n = s.group.n
  const place = t.place(s)
  const across = s.left <= NEAR && s.right <= NEAR ? ACROSS.both : s.left <= s.right ? ACROSS.left : ACROSS.right
  const cm = (mm: number) => t.num(mm / 10, 1)
  // One piece as it stands in the block, without the free space around it.
  const unit = s.size.map((v, a) => (a < 2 && n[a] > 1 ? s.group.unit[a] : v / n[a])) as Vec3
  const fromRight = s.left > s.right
  const figure = { color: it.color, kind: it.kind, fromRight }
  const box = useRef<HTMLElement>(null)
  const more = useMore(box)
  return (
    <section class="dock-info" ref={box} key={p.nos[0] + ':' + s.front + s.left + s.base}>
      <div class="dock-goods" aria-live="polite">
        <output class="dock-amount n">{t.num(s.pieces)}</output>
        <div>
          <p class="dock-noun">{t.form(it.kind, s.pieces)}</p>
          <h2><i style={{ background: ink(it.color) }} /><bdi>{t.goods(it)}</bdi></h2>
          <p class="dock-more">
            {it.weight > 0 && <span class="n">{t.put(w.each, t.kg(it.weight))}</span>}
            {stops.length > 1 && <span class="dock-stop"><b class="n">{it.stop + 1}</b><bdi>{stops[it.stop].name}</bdi></span>}
          </p>
        </div>
      </div>
      {short && <p class="dock-short"><Icon name="warning" /><span>{[short.n ? t.put(w.short, t.count(it.kind, short.n)) + (short.why ? ` (${w[short.why]})` : '') : '', short.note].filter(Boolean).join('. ')}</span></p>}
      <div class={`dock-figures${s.pieces === 1 ? ' one' : ''}`}>
        <figure>
          <Figure {...figure} small unit={unit} n={[1, 1, 1]} labels={[cm(unit[0]), cm(unit[1]), cm(unit[2])]} w={136} h={96} label={s.face ? t.put(w.face, t.sides(s.face)) : t.sides(own)} />
          {s.face && <figcaption>{t.sentence(t.put(w.face, '').replace(/\s*:?\s*$/, ''))}</figcaption>}
        </figure>
        {s.pieces > 1 && (
          <figure>
            <Figure {...figure} unit={s.group.unit} n={n} labels={[t.num(n[0]), t.num(n[1]), t.num(n[2])]} w={176} h={96} label={t.stack(n)} />
            <figcaption class="dock-stack">{t.sentence(t.stack(n))}</figcaption>
          </figure>
        )}
      </div>
      <ul class="dock-place">
        {place.map((text, i) => <li key={i}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={i ? PLACE[i] : across} /></svg><span>{t.sentence(text)}</span></li>)}
      </ul>
      <Marks step={s} t={t} />
      {it.built && (
        <div class="dock-on">
          <Pile size={own} built={it.built} />
          <ul>{it.built.goods.map(g => <li key={g.id}><i style={{ background: ink(g.color) }} /><b class="n">{t.num(g.qty)} ×</b> <bdi>{t.goods(g)}</bdi></li>)}</ul>
        </div>
      )}
      {more && <i class="dock-cue" aria-hidden="true"><Icon name="down" /></i>}
    </section>
  )
}

/** Whether something of a box lies below its lower edge. */
function useMore(box: { current: HTMLElement | null }) {
  const [more, setMore] = useState(false)
  useLayoutEffect(() => {
    const el = box.current!
    const look = () => setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 4)
    const sizes = new ResizeObserver(look)
    sizes.observe(el)
    for (const child of el.children) sizes.observe(child)
    el.addEventListener('scroll', look, { passive: true })
    look()
    return () => { sizes.disconnect(); el.removeEventListener('scroll', look) }
  })
  return more
}

function Paused({ job, p, onGo, onList }: { job: Job; p: Parcel; onGo: () => void; onList: () => void }) {
  const t = useTalk(), w = t.w
  const sizes = useMemo(() => blockSizes(p), [p])
  const done = loaded(job, sizes)
  return (
    <div class="dock-page dock-paused">
      <div class="dock-body">
        <h1>{w.paused}</h1>
        <p class="dock-amount n">{t.share(done, job.pieces)}</p>
        <p class="n">{t.put(w.left, t.count('piece', job.pieces - done))}</p>
        <p class="n">{w.time}: {t.time(elapsed(job))}</p>
        <p class="hint">{safe.value ? w.kept : w.unkept}</p>
      </div>
      <nav class="dock-hands">
        <Tap icon="menu" look="side" onClick={onList}>{w.list}</Tap>
        <Tap icon="play" look="main" onClick={onGo}>{w.resume}</Tap>
      </nav>
    </div>
  )
}

// ------------------------------------------------------------------ something is missing

function Shortage({ step, was, onSave, onClose }: { step: Step; was?: Short; onSave: (s: Short) => void; onClose: () => void }) {
  const t = useTalk(), w = t.w
  const [s, change] = useState<Short>(was ?? { n: 0, why: null, note: '' })
  const n = (v: number) => change(o => ({ ...o, n: Math.max(0, Math.min(step.pieces, v)) }))
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    sheet.current!.focus()
    return () => before?.focus?.()
  }, [])
  return (
    <div class="dock-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <section class="dock-sheet" role="group" aria-label={w.ask} ref={sheet} tabIndex={-1}>
        <header><h2>{w.ask}</h2><Tap icon="close" look="bare" label={w.close} onClick={onClose} /></header>
        <div class="dock-body">
          <div class="dock-stepper">
            <Repeat label="−" disabled={s.n === 0} onStep={k => n(s.n - k)}>−</Repeat>
            <input class="n" inputMode="numeric" aria-label={w.ask} value={s.n || ''} placeholder="0" onInput={e => {
              const v = Math.min(step.pieces, Number(e.currentTarget.value.replace(/\D/g, '').slice(0, 7)))
              e.currentTarget.value = v ? String(v) : ''
              n(v)
            }} />
            <Repeat label="+" disabled={s.n >= step.pieces} onStep={k => n(s.n + k)}>+</Repeat>
          </div>
          <p class="dock-of n">/ {t.count(step.item.kind, step.pieces)}{t.comma()}<bdi>{t.goods(step.item)}</bdi></p>
          <div class="dock-whys" role="group">
            {WHYS.map(y => <button type="button" key={y} aria-pressed={s.why === y} onClick={() => change(o => ({ ...o, why: o.why === y ? null : y, n: o.n || 1 }))}>{w[y]}</button>)}
          </div>
          {/* Before the note: below it, a low screen would not show it, and Save would not wait. */}
          {s.n > 0 && <p class="dock-short"><Icon name="warning" /><span>{w.gap}</span></p>}
          <div class="form"><Text wide label={w.note} rows={2} value={s.note} onInput={v => change(o => ({ ...o, note: v.slice(0, 500) }))} /></div>
        </div>
        <nav class="dock-hands"><Tap icon="check" look="main" onClick={() => onSave(s)}>{w.save}</Tap></nav>
      </section>
    </div>
  )
}

/** Counts on while it is held, faster and faster. */
function Repeat({ label, children, disabled, onStep }: { label: string; children: ComponentChildren; disabled: boolean; onStep: (by: number) => void }) {
  const step = useRef(onStep), timer = useRef(0), held = useRef(false)
  step.current = onStep
  const end = () => clearTimeout(timer.current)
  useEffect(() => end, [])
  useEffect(() => { if (disabled) end() }, [disabled])
  const down = () => {
    held.current = false
    let i = 0
    const on = () => { held.current = true; step.current(i++ < 10 ? 1 : 5); timer.current = window.setTimeout(on, 130) }
    timer.current = window.setTimeout(on, 450)
  }
  return <button type="button" aria-label={label} disabled={disabled} onPointerDown={down} onPointerUp={end} onPointerLeave={end} onPointerCancel={end} onContextMenu={e => e.preventDefault()} onClick={() => { if (!held.current) onStep(1); held.current = false }}>{children}</button>
}

// ------------------------------------------------------------------ all blocks

const ROWS = 300

function List({ job, p, set, to, onClose, onEnd, onLeave }: Work & Go & { onClose: () => void; onEnd: () => void; onLeave?: () => void }) {
  const t = useTalk(), w = t.w
  const [open, setOpen] = useState<number | null>(null)
  const [short, setShort] = useState<Step | null>(null)
  const v = p.plan.vehicles[0], inner = p.load.fleet[v.fleet].vehicle.inner
  const list = useRef<HTMLOListElement>(null)
  // Of thousands of blocks only a part is drawn.
  const [from, setFrom] = useState(() => Math.max(0, Math.min(job.at - 100, v.groups.length - ROWS)))
  const range = (a: number, b: number) => <li class="more"><button type="button" onClick={() => setFrom(a)}><span class="n">{t.num(a + 1)} – {t.num(b)}</span></button></li>
  useEffect(() => { (list.current?.querySelector('.now') ?? list.current?.firstElementChild)?.scrollIntoView({ block: 'center' }) }, [from])
  const can = voice(w.tag)
  return (
    <div class="dock-page">
      <header class="dock-head"><h1>{w.list}</h1><Tap icon="close" look="bare" label={w.close} onClick={onClose} /></header>
      <ol class="dock-list" ref={list}>
        {from > 0 && range(Math.max(0, from - ROWS), from)}
        {v.groups.slice(from, from + ROWS).map((g, i) => {
          const k = from + i, item = p.load.items[g.item], n = missing(job, k), s = open === k ? stepOf(p.load, v.groups, inner, k) : null
          return (
            <li key={k} class={k < job.at ? 'done' : k === job.at ? 'now' : ''}>
              <button type="button" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                <span class="n">{k < job.at ? <Icon name="check" size={22} /> : t.num(k + 1)}</span>
                <i style={{ background: ink(item.color) }} />
                <span class="dock-name"><bdi>{t.goods(item)}</bdi>{n > 0 && <em>{t.put(w.short, t.num(n))}</em>}{!n && job.short[k] && <em>{w.note}</em>}</span>
                <strong class="n">{t.num(count(g))}</strong>
              </button>
              {s && (
                <div class="dock-detail">
                  <p>{t.sentence(t.stack(g.n))}. {t.sentence(t.list(t.place(s)))}.</p>
                  {job.short[k]?.note && <p class="hint"><bdi>{job.short[k].note}</bdi></p>}
                  <div>
                    <button type="button" class="btn" onClick={() => setShort(s)}><Icon name="warning" />{w.missing}</button>
                    {k !== job.at && <button type="button" class="btn main" onClick={() => to(k)}>{w.fromHere}</button>}
                  </div>
                </div>
              )}
            </li>
          )
        })}
        {from + ROWS < v.groups.length && range(from + ROWS, Math.min(v.groups.length, from + 2 * ROWS))}
      </ol>
      <footer class="dock-tools">
        <label class="dock-tap"><Icon name="globe" size={26} /><span>{w.name}</span><select aria-label={w.language} value={tongue.value} onChange={e => setTongue(e.currentTarget.value as Tongue)}>{TONGUES.map(l => <option key={l} value={l} lang={DOCK[l].tag}>{DOCK[l].name}</option>)}</select></label>
        <Tap icon="sound" disabled={!can} pressed={!!can && aloud.value} onClick={() => { aloud.value = !aloud.value; keep('dock.aloud', aloud.value) }}>{w.speak}</Tap>
        <Tap icon={dark.value ? 'sun' : 'moon'} onClick={() => setTheme(dark.value ? 'light' : 'dark')}>{dark.value ? w.bright : w.dim}</Tap>
        <Tap icon="paper" look="wide" onClick={onEnd}>{w.finish}</Tap>
        {onLeave && <Tap icon="close" onClick={onLeave}>{w.close}</Tap>}
        {!can && <p class="hint">{w.noVoice}.</p>}
      </footer>
      {short && <Shortage step={short} was={job.short[v.groups.indexOf(short.group)]} onClose={() => setShort(null)} onSave={s => { set(note(job, v.groups.indexOf(short.group), s)); setShort(null) }} />}
    </div>
  )
}

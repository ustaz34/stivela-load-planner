// The loading order as a strip: one segment per block, as wide as its number of pieces.
// Dragging along it loads and unloads the vehicle on the stage.
import { useComputed } from '@preact/signals'
import { useRef } from 'preact/hooks'
import { ink } from '../data/palette'
import { num } from '../format'
import { strings } from '../i18n'
import { count } from '../model'
import { editing, playing, step } from '../state/plan'
import { shown } from '../state/stage'
import { chosenGroup, chosen, openDialog } from '../state/ui'
import { Button } from './primitives'

const words = strings({
  tr: {
    title: 'Yükleme sırası', play: 'Yüklemeyi izle', pause: 'Duraklat', prev: 'Önceki blok', next: 'Sonraki blok', all: 'Tamamı yüklü', film: 'Yükleme videosu',
    at: (i: number, n: number) => `${i} / ${n}`, how: (side: number, high: number, rows: number) => [side > 1 && `${side} yan yana`, high > 1 && `${high} kat`, rows > 1 && `${rows} sıra`].filter(Boolean).join(', ') || 'tek parça', blocks: (n: number, p: string) => `${n} blok, ${p} parça`,
  },
  en: {
    title: 'Loading order', play: 'Watch loading', pause: 'Pause', prev: 'Previous block', next: 'Next block', all: 'All loaded', film: 'Loading video',
    at: (i, n) => `${i} / ${n}`, how: (side, high, rows) => [side > 1 && `${side} side by side`, high > 1 && `${high} high`, rows > 1 && `${rows} rows`].filter(Boolean).join(', ') || 'single piece', blocks: (n, p) => `${n} ${n === 1 ? 'block' : 'blocks'}, ${p} ${p === '1' ? 'piece' : 'pieces'}`,
  },
  de: {
    title: 'Ladereihenfolge', play: 'Beladung ansehen', pause: 'Pause', prev: 'Voriger Block', next: 'Nächster Block', all: 'Alles geladen', film: 'Ladevideo',
    at: (i, n) => `${i} / ${n}`, how: (side, high, rows) => [side > 1 && `${side} nebeneinander`, high > 1 && `${high} hoch`, rows > 1 && `${rows} Reihen`].filter(Boolean).join(', ') || 'Einzelstück', blocks: (n, p) => `${n} ${n === 1 ? 'Block' : 'Blöcke'}, ${p} Stück`,
  },
})

export const howTo = (n: [number, number, number]) => words().how(n[1], n[2], n[0])

export function Sequence() {
  const s = shown.value
  const w = words()
  const bar = useRef<HTMLDivElement>(null)
  const groups = s?.plan.groups ?? []
  const sizes = groups.map(count)
  const total = sizes.reduce((a, b) => a + b, 0)
  // Small blocks keep a visible width.
  const grow = sizes.map(n => Math.pow(n, 0.6))
  const sum = grow.reduce((a, b) => a + b, 0) || 1
  const ends: number[] = []
  grow.reduce((a, g) => { ends.push(a + g / sum); return a + g / sum }, 0)
  const place = useComputed(() => {
    const t = step.value
    if (!(shown.value?.plan.groups.length) || t === Infinity) return 1
    const i = Math.min(ends.length - 1, Math.floor(t))
    const a = i ? ends[i - 1] : 0
    return a + (ends[i] - a) * (t - i)
  })
  const index = useComputed(() => (step.value === Infinity ? -1 : Math.floor(step.value)))
  // While blocks are moved by hand they must all be on the stage, so there is nothing to scrub.
  if (editing.value) return null
  if (!s || !groups.length) return <div class="sequence empty" data-tour="sequence" />
  const now = index.value
  const g = now >= 0 ? groups[Math.min(now, groups.length - 1)] : null
  const item = g && s.load.items[g.item]

  const go = (i: number) => {
    playing.value = false
    step.value = i >= groups.length ? Infinity : Math.max(0, i) + 0.999
    chosenGroup.value = null
    chosen.value = null
  }
  const drag = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect()
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    playing.value = false
    if (f >= 0.999) { step.value = Infinity; return }
    const i = ends.findIndex(x => f < x)
    const a = i ? ends[i - 1] : 0
    step.value = i + (f - a) / (ends[i] - a)
  }
  return (
    <section class="sequence" data-tour="sequence" aria-label={w.title}>
      <div class="seq-tools">
        <Button icon="back" look="bare" label={w.prev} onClick={() => go(now < 0 ? groups.length - 2 : now - 1)} disabled={now === 0} />
        <Button icon={playing.value ? 'pause' : 'play'} look="main" label={playing.value ? w.pause : w.play}
          onClick={() => { if (playing.value) playing.value = false; else { if (step.value === Infinity) step.value = 0; playing.value = true } }} />
        <Button icon="next" look="bare" label={w.next} onClick={() => go(now + 1)} disabled={now < 0} />
        <Button icon="film" look="bare" label={w.film} onClick={() => openDialog('film')} />
      </div>
      <div class="seq-main">
        <div class="seq-text">
          {g && item ? <><strong>{item.name}</strong><span class="n">{num(count(g))}</span><span>{howTo(g.n)}</span><span class="n quiet">{w.at(now + 1, groups.length)}</span></> : <><strong>{w.title}</strong><span class="n quiet">{w.blocks(groups.length, num(total))}</span></>}
        </div>
        <div class="seq-bar" ref={bar} role="slider" tabIndex={0} aria-label={w.title} aria-valuemin={0} aria-valuemax={groups.length} aria-valuenow={now < 0 ? groups.length : now + 1}
          aria-valuetext={item ? `${item.name}, ${howTo(g!.n)}` : w.all}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag(e) }} onPointerMove={e => { if (e.buttons) drag(e) }}
          onKeyDown={e => {
            if (e.key === 'ArrowRight') go(now < 0 ? groups.length : now + 1)
            else if (e.key === 'ArrowLeft') go(now < 0 ? groups.length - 2 : now - 1)
            else if (e.key === 'Home') go(0)
            else if (e.key === 'End') go(groups.length)
            else return
            e.preventDefault()
          }}>
          {groups.map((q, i) => <i key={i} class={i === chosenGroup.value ? 'on' : ''} style={{ flexGrow: grow[i], background: ink(s.load.items[q.item].color) }} />)}
          <b style={{ left: `${place.value * 100}%` }} />
          <em style={{ left: `${place.value * 100}%` }} />
        </div>
      </div>
    </section>
  )
}

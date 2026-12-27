// What has to stand ready before the vehicle comes: every kind of finished pallet, with its
// layers drawn one above the other just as they will stand. Pictures and numbers, few words.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { ink } from '../../data/palette'
import { layers, ranges, type Layer } from '../../draw/pile'
import type { Parcel } from '../../io/link'
import { count, type Built, type Vec3 } from '../../model'
import type { Goods } from '../../state/doc'
import { Icon } from '../icons'
import { Pile } from '../pile'
import { keepStacked, stacked } from './job'
import { Tap, useTalk } from './parts'

export interface Stack { item: Goods & { built: Built }; qty: number }

/** The finished pallets of all vehicles in the parcel. */
export function stacksOf(p: Parcel): Stack[] {
  const n = p.load.items.map(() => 0)
  for (const v of p.plan.vehicles) for (const g of v.groups) n[g.item] += count(g)
  return p.load.items.flatMap((item, i) => (item.built && n[i] ? [{ item: item as Stack['item'], qty: n[i] }] : []))
}

export function Stacks({ p, id, onClose }: { p: Parcel; id: string; onClose: () => void }) {
  const t = useTalk(), w = t.w
  const all = useMemo(() => stacksOf(p), [p])
  const [ready, setReady] = useState(() => stacked(id))
  const room = all.reduce<Vec3>((m, s) => m.map((v, k) => Math.max(v, s.item.size[k])) as Vec3, [1, 1, 1])
  useEffect(() => {
    // Comes before the dock's own handling of the key, which would leave the dock.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose() } }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [])
  const toggle = (i: number) => {
    const now = ready.includes(i) ? ready.filter(k => k !== i) : [...ready, i]
    setReady(now)
    keepStacked(id, now)
  }
  return (
    <div class="dock-page dock-stacks">
      <header class="dock-head">
        <h1>{w.stack}</h1>
        <Tap icon="close" look="bare" label={w.close} onClick={onClose} />
      </header>
      <div class="dock-body">
        <ol>
          {all.map(({ item, qty }, i) => {
            // "Palet 3: 40 × Çorap": what stands on it is listed below.
            const on = ready.includes(i), name = item.name.split(':')[0].trim() || t.goods(item), several = item.built.goods.length > 1
            return (
              <li key={i} class={on ? 'ready' : ''}>
                <header>
                  <output class="dock-amount n">{t.num(qty)}</output>
                  <div><h2><i style={{ background: ink(item.color) }} /><bdi>{name}</bdi></h2><p class="n">{t.sides(item.size)}</p><p class="n">{t.put(w.each, t.kg(item.weight))}</p></div>
                  <Tap icon="check" pressed={on} label={`${w.done}: ${name}`} onClick={() => toggle(i)} />
                </header>
                {!on && (
                  <div class="dock-build">
                    <div>
                      <Pile size={item.size} built={item.built} room={room} />
                      <ul>{item.built.goods.map((g, k) => <li key={k}><i style={{ background: ink(g.color) }}>{several ? t.num(k + 1) : ''}</i><b class="n">{t.num(g.qty)} ×</b> <bdi>{t.goods(g)}</bdi></li>)}</ul>
                    </div>
                    <ol>{layers(item.built.groups).reverse().map(l => <Plan key={l.no[0]} item={item} layer={l} numbers={several} label={ranges(l.no)} t={t} />)}</ol>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </div>
      <nav class="dock-hands"><Tap icon="back" look="main" onClick={onClose}>{w.back}</Tap></nav>
    </div>
  )
}

/** One layer from above. Numbers tell the goods apart where there are several. */
function Plan({ item, layer, numbers, label, t }: { item: Stack['item']; layer: Layer; numbers: boolean; label: string; t: ReturnType<typeof useTalk> }) {
  const [L, W] = item.size, { deck, pallet, goods } = item.built
  return (
    <li>
      <span class="n" dir="ltr">{label}</span>
      <svg viewBox={`-8 -8 ${L + 16} ${W + 16}`} role="img" aria-label={`${label}: ${t.count('piece', layer.pieces.length)}`}>
        <rect x={deck[0]} y={deck[1]} width={pallet.size[0]} height={pallet.size[1]} class="dock-deck" />
        {layer.pieces.map((q, i) => (
          <g key={i}>
            <rect x={q.x} y={q.y} width={q.w} height={q.h} fill={ink(goods[q.item].color)} class="dock-piece" />
            {numbers && Math.min(q.w, q.h) > 170 && <text x={q.x + q.w / 2} y={q.y + q.h / 2 + 52} text-anchor="middle">{t.num(q.item + 1)}</text>}
          </g>
        ))}
      </svg>
    </li>
  )
}

/** The way there from the first screen, with how many already stand ready. */
export function StacksButton({ all, id, onClick }: { all: Stack[]; id: string; onClick: () => void }) {
  const t = useTalk(), ready = stacked(id)
  const total = all.reduce((s, k) => s + k.qty, 0), done = all.reduce((s, k, i) => s + (ready.includes(i) ? k.qty : 0), 0)
  return (
    <button type="button" class="dock-tap dock-to-stacks" onClick={onClick}>
      <Icon name="pallet" size={28} /><span>{t.w.stack}</span><b class="n">{t.of(done, total)}</b>
    </button>
  )
}

// What stands below the places of the straps: the trip stop by stop, what the straps at hand
// are worth, how to lash, what nobody can calculate, and the whole calculation.
import { useState } from 'preact/hooks'
import { cm, kg, num, pct } from '../../format'
import type { Shown } from '../../state/stage'
import { nameOf } from '../balance/trip'
import { Icon } from '../icons'
import { NumberField } from '../primitives'
import { filled, heldWith, lashable, type Securing, type State } from './answer'
import { calculation, symbols, type Block } from './lines'
import { choices } from './options'
import { listed, tie, words } from './words'

export function Stops({ s, value, at, go }: { s: Shown; value: Securing; at: number; go: (i: number) => void }) {
  const w = words()
  return (
    <section>
      <h3>{w.stops}</h3>
      <table class="table lashing-table lashing-stops">
        <thead><tr><th scope="col"><span class="sr">{w.legs}</span></th><th scope="col">{w.left}</th><th scope="col">{w.count}</th></tr></thead>
        <tbody>
          {value.states.map((t, i) => {
            const name = t.after ? nameOf(s, t.after - 1) : '', ok = lashable(t, value.pairs)
            return (
              <tr key={t.after} class={i === at ? 'on' : ''} onClick={() => go(i)}>
                <td><button type="button" aria-pressed={i === at} onClick={e => { e.stopPropagation(); go(i) }}>{t.after ? w.after(t.after) : w.start}</button><small>{name && `${name}, `}{ok ? w.reason[t.by] : w.noFit}</small></td>
                <td class="n">{kg(t.kg)}</td>
                <td class={`n${ok ? '' : ' bad'}`}>{ok ? num(t.count) : <Icon name="error" />}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p class="hint">{w.stopsMore}</p>
    </section>
  )
}

/** Fewer straps in the vehicle than the plan asks for: what they hold, and what an inspector
 *  would say to that. */
export function Hand({ t }: { t: State }) {
  const w = words(), [n, setN] = useState<number | null>(null)
  const share = n === null ? 1 : Math.floor(heldWith(t, n) * 100 + 1e-6) / 100
  const tone = n === null ? 'quiet' : n >= t.count ? 'ok' : share >= 1 ? 'warning' : 'error'
  return (
    <section class="lashing-hand">
      <div class="form"><NumberField label={w.hand} value={n} optional max={999} placeholder={num(t.count)} onChange={setN} /></div>
      <p class={tone} role="status">{n === null ? w.handAsk : (n >= t.count ? w.handGood : share >= 1 ? w.handRule(num(t.count)) : `${w.handSay(num(n), pct(share))} ${share < 2 / 3 ? w.handGrave : w.handMajor}`)}</p>
    </section>
  )
}

export function Lists({ value, t }: { value: Securing; t: State }) {
  const w = words(), daN = (n: number) => `${num(n)} daN`, noted = (code: string) => t.notes.some(n => n.code === code)
  const o = choices(), profile = Math.max(...t.sections.map(x => x.profile)), around = t.loops.reduce((n, l) => n + l.n, 0)
  const [first, ...rest] = w.ties(daN(value.ft), daN(Math.min(value.ft, Math.ceil(t.tension)))), fills = filled(t, o).counts
  const all = !lashable(t, value.pairs) ? [] : [
    o.mats && o.mats !== 'none' && w.lay[o.mats],
    fills.length > 0 && w.fill(listed(fills.map(k => w.fills[k]))), t.checks.some(c => c.by === 'bar') && w.put(daN(o.bar ?? 0)),
    around > 0 && w.around(num(around), daN(Math.ceil(Math.max(...t.loops.map(l => l.lc))))),
    ...(t.count ? [first, profile > 0 && w.profile(`${cm(profile)} cm`), ...rest, noted('soft') && w.note.soft(''), noted('nearTilt') && w.note.nearTilt('')] : []),
  ].filter((x): x is string => !!x)
  return (
    <>
      {all.length > 0 && (
        <section>
          <h3>{t.count || around ? w.tie : w.before}</h3>
          <ul class="lashing-list">{all.map(x => <li key={x}>{tie(x)}</li>)}</ul>
        </section>
      )}
      <section>
        <h3>{w.unknown}</h3>
        <ul class="lashing-list">{w.unknowns.map(x => <li key={x}>{tie(x)}</li>)}</ul>
      </section>
    </>
  )
}

export function Full({ value, t }: { value: Securing; t: State }) {
  const w = words(), [open, setOpen] = useState(false)
  return (
    <details class="lashing-fold lashing-full" onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open) }}>
      <summary><Icon name="down" size={18} />{w.full}</summary>
      {open && <Blocks value={value} t={t} />}
    </details>
  )
}

function Blocks({ value, t }: { value: Securing; t: State }) {
  const all = calculation(value, t), first = all.find(b => !b.ok) ?? all.find(b => b.main)
  return (
    <>
      {all.map(b => <One key={b.key} b={b} open={b === first} />)}
      <dl class="lashing-symbols">{symbols(all).map(([k, means]) => <div key={k}><dt class="n">{lowered(k)}</dt><dd>{means}</dd></div>)}</dl>
    </>
  )
}

function One({ b, open }: { b: Block; open: boolean }) {
  return (
    <details class="lashing-block" open={open}>
      <summary><span>{tie(b.title)}{b.said && <small class={b.ok ? '' : 'bad'}>{b.said}</small>}</span><Icon name="down" size={18} /></summary>
      {b.on && <p class="n">{lowered(b.on)}</p>}
      {b.steps.map((s, i) => (
        <div class="lashing-step" key={i}>
          <p>{lowered(s.what)}</p>
          {s.eq && <p class="n eq">{lowered(s.eq)}</p>}
          {s.sums.map((x, k) => <p class="n sum" key={k}>{x.of && <span>{x.of}</span>}{x.text && `${x.text} = `}<b>{x.is}</b></p>)}
        </div>
      ))}
      {b.clause && <cite>{b.clause}</cite>}
    </details>
  )
}

/** c_z with its index below the line. */
const lowered = (s: string) => s.split(/(\p{L})_(\p{L})/u).map((x, i) => (i % 3 === 2 ? <sub key={i}>{x}</sub> : x))

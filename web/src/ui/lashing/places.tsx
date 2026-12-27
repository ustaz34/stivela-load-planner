// Where the straps go: the hold from above, and a table with one row for every section of the
// load. A row that is open shows where its straps lie; its straps light up on the stage.
import { Fragment } from 'preact'
import { useState } from 'preact/hooks'
import { flat, flatSize } from '../../draw/flat'
import { cm, kg, metres, num } from '../../format'
import { stage, type Shown } from '../../state/stage'
import { lashable, type State } from './answer'
import { wallSays } from './basis'
import { firstOf } from './verdict'
import { span, tie, words } from './words'

/** Rows shown at first. */
const FEW = 8

type Picked = { section: number | null; pick: (i: number | null) => void }

export function Places({ s, t, pairs, section, pick }: { s: Shown; t: State; pairs: number } & Picked) {
  const w = words(), ok = lashable(t, pairs), [all, setAll] = useState(false)
  const rows = t.sections.map((x, i) => ({ x, i })), few = !all && rows.length > FEW + 1
  const list = few ? rows.filter(r => r.i < FEW || r.i === section) : rows
  const place = (a: number, b: number) => `${num(a / 1000, 2, true)}–${metres(b)}`
  return (
    <section class="lashing-places">
      <h3>{ok && !t.count ? w.parts : w.places}</h3>
      <Sketch s={s} t={t} ok={ok} section={section} pick={pick} />
      {t.after > 0 && stage.value && firstOf(t) === null && <p class="hint">{w.noDrawing}</p>}
      <table class="table lashing-table">
        <thead><tr><th scope="col"><span class="sr">{w.section}</span></th><th scope="col">{w.positions}</th><th scope="col">{w.load}</th><th scope="col">{w.count}</th></tr></thead>
        <tbody>
          {list.map(({ x, i }) => (
            <Fragment key={i}>
              <tr class={i === section ? 'on' : ''} onClick={() => pick(i === section ? null : i)}>
                <td><button type="button" aria-expanded={i === section} aria-label={`${w.section} ${num(i + 1)}`} onClick={e => { e.stopPropagation(); pick(i === section ? null : i) }}>{num(i + 1)}</button></td>
                <td class="n">{place(x.from, x.to)}<small>{x.count ? w.reason[x.by] : x.enclosed ? w.enclosed : w.reason.none}</small></td>
                <td class="n">{kg(x.kg)}</td>
                <td class="n">{ok ? num(x.count) : '–'}</td>
              </tr>
              {i === section && <tr class="lashing-open"><td colSpan={4}><Detail t={t} i={i} ok={ok} /></td></tr>}
            </Fragment>
          ))}
        </tbody>
        {rows.length > 1 && <tfoot><tr><th scope="row" colSpan={2}>{w.all}</th><td class="n">{kg(t.kg)}</td><td class="n">{ok ? num(t.count) : '–'}</td></tr></tfoot>}
      </table>
      {few && <button type="button" class="lashing-link" onClick={() => setAll(true)}>{w.allRows(num(rows.length))}</button>}
    </section>
  )
}

function Detail({ t, i, ok }: { t: State; i: number; ok: boolean }) {
  const w = words(), x = t.sections[i], straps = ok ? t.straps.map((k, n) => ({ ...k, no: n + 1 })).filter(k => k.section === i) : []
  return (
    <div class="lashing-detail">
      {straps.length > 0 && <ol>{straps.map(k => <li key={k.no} class="n"><b>{num(k.no)}</b> {metres(k.x)}</li>)}</ol>}
      <dl>
        <div><dt>{w.height}</dt><dd class="n">{metres(x.top)}</dd></div>
        <div><dt>{w.angle}</dt><dd class="n">{span([x.alpha], 0)}°</dd></div>
        <div><dt>{w.factor}</dt><dd class="n">{num(x.mu, 2)}</dd></div>
        <div><dt>{w.walls.side}</dt><dd class="n">{tie(wallSays(x.side))}</dd></div>
      </dl>
      {ok && x.profile > 0 && <p>{tie(w.profile(`${cm(x.profile)} cm`))}</p>}
    </div>
  )
}

/** The hold from above, to scale, front wall on the left. */
function Sketch({ s, t, ok, section, pick }: { s: Shown; t: State; ok: boolean } & Picked) {
  const w = words(), inner = s.type.inner, [W, H] = flatSize('top', inner), aboard = new Set(t.groups)
  const every = W > 7000 ? 2 : 1, marks = Array.from({ length: Math.floor(W / 1000 / every) + 1 }, (_, i) => i * every), X = (mm: number) => `${(mm / W) * 100}%`
  const straps = ok ? t.straps : []
  return (
    <div class="lashing-sketch">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={w.drawing(num(straps.length))}>
        {flat('top', s.plan.groups, inner).map(r => aboard.has(r.group) && <rect key={r.group} class="goods" x={r.x} y={r.y} width={r.w} height={r.h} />)}
        {section !== null && t.sections[section] && <rect class="on" x={t.sections[section].from} width={t.sections[section].to - t.sections[section].from} height={H} />}
        {t.loops.map((l, i) => <path key={i} class="strap" d={`M${l.path.map(p => `${p[0]} ${H - p[1]}`).join('L')}`} />)}
        {straps.map((k, i) => <path key={i} class={`strap${section !== null && k.section !== section ? ' off' : ''}`} d={`M${k.x} ${-H * 0.03}V${H * 1.03}`} />)}
        <rect class="hold" width={W} height={H} />
        {t.sections.map((x, i) => <rect key={i} class="hit" x={x.from} width={x.to - x.from} height={H} onClick={() => pick(i === section ? null : i)} />)}
      </svg>
      {t.sections.length > 1 && t.sections.map((x, i) => ((x.to - x.from) / W > 0.09 || i === section) && <b key={i} class={i === section ? 'on' : ''} style={{ left: X((x.from + x.to) / 2) }} aria-hidden="true">{num(i + 1)}</b>)}
      <div class="lashing-rule n" aria-hidden="true">{marks.map((m, i) => <span key={m} class={m * 1000 > W * 0.94 ? 'end' : ''} style={{ left: X(m * 1000) }}>{num(m)}{i === marks.length - 1 && ' m'}</span>)}</div>
    </div>
  )
}

// What came out of the braking test: a sentence, a row for every run of the same load, and what
// the calculation says to it. The panel and the opening page of the site show the same.
import { cm, num, pct } from '../../format'
import { enough } from '../../physics/lashed'
import { MOVED } from '../../physics/measure'
import { onStage, parts, RUNS, shifted, USUAL, which, type Run, type Test, type Which } from '../../physics/run'
import { weak } from '../../physics/setup'
import { limit, nameOf, up, words } from './words'

/** The line that stands for a run in the curve and in the table. */
export const Key = ({ of }: { of: Which }) => <i class={`brake-key ${of}`} aria-hidden="true" />

/** Moved pieces of a run; null while it is computed or when there is none. */
export const count = (r: Run | null) => (r?.found ? shifted(r) : null)

/** The wall the goods are pushed against. */
const AGAINST = { brake: 'front', start: 'rear', left: 'right', right: 'left' } as const

/** The outcome in one sentence, and a second one that goes with it. */
export function verdict(t: Test): string[] {
  const w = words(), { options: { straps: n, move }, lashed: l } = t, all = t.loose.pieces.body.length, [a, b, c] = [t.loose, t.tied, t.held].map(count), side = AGAINST[move]
  if (a === null) return [w.working]
  // A curtain that bulges has not held anything.
  const held = () => t.loose.found!.walls[side] > 0.002 && t.loose.setup.panels.some(p => p.side === side && !weak(p))
  if (!a && !b) return [w.still, held() ? w.leant(w.walls[side]) : w.stillMore(cm(MOVED * 1000))]
  if (b === null) return [`${w.verdict(all, a)}.`]
  if (!a) return [w.onlyTied(num(n), num(b))]
  if (b) return [w.even(n, num(b)), ...(c === 0 ? [w.keptBy(nameOf(t.remedies![t.remedy]))] : [])]
  return [l && (!enough(l) || n < l.count) ? w.keptOnly(n) : w.kept(n), `${w.verdict(all, a)}.`]
}

export function Verdict({ t }: { t: Test }) {
  const [first, more] = verdict(t)
  return <p class="brake-verdict" role="status">{first} {more && <span>{more}</span>}</p>
}

/** What has to be true for a run besides its name: the certificate, the profiles. */
export function terms(t: Test, k: Which) {
  const w = words(), r = k === 'held' ? t.remedies![t.remedy] : null, long = Math.max(0, ...t[k]!.setup.profiles)
  return [r && w.byCalc, r?.means.includes('xl') && w.certificate, long > 0.1 && w.profile(cm(Math.round(long * 100) * 10))].filter(Boolean).join(' ')
}

export const nameIn = (t: Test, k: Which) => { const w = words(); return k === 'loose' ? w.loose : k === 'tied' ? w.tied(t.options.straps) : up(nameOf(t.remedies![t.remedy])) }

/** All runs with their outcome. A tap puts one on the stage, at the same moment. */
export function Runs({ t, onPick = k => { which.value = k } }: { t: Test; onPick?: (k: Which) => void }) {
  const w = words(), on = onStage(t, which.value), all = t.loose.pieces.body.length, list = RUNS.filter(k => t[k])
  if (list.length < 2) return null
  return (
    <div class="brake-runs" role="group" aria-label={w.runs}>
      <p><span>{w.runs}</span><span>{w.shifted}</span></p>
      {list.map(k => {
        const n = count(t[k])
        return (
          <button type="button" key={k} aria-pressed={t[k] === on} disabled={n === null} onClick={() => onPick(k)}>
            <Key of={k} />
            <span>{nameIn(t, k)}{terms(t, k) && <small>{terms(t, k)}</small>}</span>
            {n === null ? <span class="n quiet">{pct(parts.value[k])}</span> : <b class="n">{num(n)}</b>}
            <i class={`brake-share ${k}`}><i style={{ width: `${((n ?? 0) / all) * 100}%` }} /></i>
          </button>
        )
      })}
    </div>
  )
}

/** What the calculation says to this outcome. */
export function remarks(t: Test): string[] {
  const w = words(), { lashed: l, options: { straps, move, acc } } = t, b = count(t.tied), usual = USUAL[move].acc
  if (!l || !t.loose.found) return []
  const ok = enough(l), less = straps < l.count, hard = acc > usual + 1e-6
  // Goods that go although the calculation holds them, with straps alone or with a remedy.
  const gone = hard ? null : ok ? (less ? null : t.tied) : t.held, odd = !!gone && !!count(gone)
  return [
    ok ? less && (b !== null || !straps) && w.asks(num(l.count)) : limit(l), b === 0 && (less || !ok) && w.counts, hard && w.harder(num(usual, 2)),
    odd && w.block, odd && gone.setup.bodies.some((q, i) => q.round === 2 && gone.found!.way[i] > MOVED) && w.rolls, !ok && t.remedies?.length === 0 && w.nothingHolds,
  ].filter(s => typeof s === 'string')
}

export function Why({ t }: { t: Test }) {
  const says = remarks(t)
  return says.length ? <p class="brake-why">{says.join(' ')}</p> : null
}

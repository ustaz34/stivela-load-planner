// The centre of gravity across, along and above the floor. Across it is drawn as a scale
// beam as wide as the hold, seen in driving direction.
import { cm, kg, metres, num, pct } from '../../format'
import type { Stats, Vehicle } from '../../model'
import { Cell } from '../primitives'
import { ALONG, ASIDE, lean } from './statics'
import { far, tie, words } from './words'

export function Centre({ type, stats }: { type: Vehicle; stats: Stats }) {
  const w = words()
  const [L, W, H] = type.inner, [x, y, z] = stats.cog, box = type.kind === 'container'
  const { aside, lopsided, high } = lean(type, stats), along = x - L / 2
  const right = Math.round((y / W) * 1000) / 1000, [value, unit] = far(Math.abs(along)).split(' ')
  return (
    <section class="balance-centre">
      <h3>{w.centre}</h3>
      <div class="balance-sides">
        <Side name={w.left} share={1 - right} weight={stats.weight} />
        <Side name={w.right} share={right} weight={stats.weight} />
        <Beam off={aside / W} warn={lopsided} />
        <p>{tie(Math.abs(aside) < 5 ? w.centred : w.aside(cm(Math.abs(aside)), aside < 0))}, {tie(w.suggest(num((ASIDE * W) / 10)))} <span class="quiet">{w.asideMore}</span></p>
      </div>
      <div class="form">
        <Cell label={w.fromWall} more={tie(w.length(metres(L)))}>{num(x / 1000, 2, true)} <small>m</small></Cell>
        <Cell label={w.fromFloor} tone={high ? 'warn' : undefined} more={tie(w.half(metres(H / 2)))}>{num(z / 1000, 2, true)} <small>m</small></Cell>
        {box && <Cell wide label={w.fromMiddle} tone={Math.abs(along) > 2 * ALONG * L ? 'bad' : Math.abs(along) > ALONG * L ? 'warn' : undefined} more={tie(w.most(far(ALONG * L)))}>{value} <small>{unit} {Math.abs(along) < 5 ? '' : along < 0 ? w.ahead : w.behind}</small></Cell>}
      </div>
    </section>
  )
}

function Side({ name, share, weight }: { name: string; share: number; weight: number }) {
  return <div class="balance-side"><span class="label">{name}</span><b class="n">{pct(share, 1)}</b><span class="n quiet">{kg(share * weight)}</span></div>
}

/** `off`: distance from the middle as a share of the width. */
function Beam({ off, warn }: { off: number; warn: boolean }) {
  const half = 132, tilt = Math.max(-2.2, Math.min(2.2, off / ASIDE)) * 3.4
  const block = (side: -1 | 1) => { const h = 34 * (0.5 + side * off); return <rect x={side * (half - 15) - 15} y={-h - 1.5} width="30" height={h} /> }
  return (
    <svg class={`balance-beam${warn ? ' warn' : ''}`} viewBox="-150 -44 300 74" aria-hidden="true">
      <path class="stand" d="M0 3L13 26H-13ZM-40 26H40" />
      <g class="arm" style={{ transform: `rotate(${tilt.toFixed(2)}deg)` }}>
        <rect class="zone" x={-ASIDE * 2 * half} y="-13" width={ASIDE * 4 * half} height="11" />
        {block(-1)}{block(1)}
        <path class="bar" d={`M${-half} 0H${half}`} />
        <path class="middle" d="M0 -19V0" />
        <circle cx={off * 2 * half} cy="-8" r="5.5" />
      </g>
    </svg>
  )
}

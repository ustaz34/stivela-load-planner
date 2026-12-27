// Pages of reference: a hold drawn to scale with its sizes written on it, and a table that
// compares vehicles side by side. Both are part of the written page and need no script.
import type { ComponentChildren } from 'preact'
import { num } from '../../format'
import type { Vec3, Vehicle } from '../../model'

/** Millimetres as metres with three decimals, the way size plates and data sheets give them. */
export const m = (mm: number) => num(mm / 1000, 3, true)

/** Units of the drawing per millimetre: the longest hold, 13,7 m, fills the width. */
const K = 310 / 13_700
const LEFT = 30

export function Outline({ name, inner, door, blocked = [] }: { name: string; inner: Vec3; door: [number, number] | null; /** Room that cannot be used, such as wheel arches. */ blocked?: Vehicle['blocked'] }) {
  const [L, W, H] = inner.map(v => v * K), rear = H + 34
  const height = rear + H + 22
  return (
    <figure class="outline">
      <figcaption>{name}</figcaption>
      <svg viewBox={`0 0 360 ${Math.ceil(height)}`} role="img" aria-label={`${name}: iç boy ${m(inner[0])} m, iç en ${m(inner[1])} m, iç yükseklik ${m(inner[2])} m${door ? `, kapı ${m(door[0])} × ${m(door[1])} m` : ''}`}>
        <g transform={`translate(${LEFT} 2)`}>
          <rect class="outline-hold" width={L} height={H} />
          {blocked.map((b, i) => <rect key={i} class="outline-blocked" x={b[0] * K} y={H - (b[2] + b[5]) * K} width={b[3] * K} height={b[5] * K} />)}
          <path class="outline-line" d={`M0 ${H + 6}h${L}M0 ${H + 2}v8M${L} ${H + 2}v8M-6 0v${H}M-10 0h8M-10 ${H}h8`} />
          <text x={L / 2} y={H + 19} text-anchor="middle">{m(inner[0])} m</text>
          <text transform={`translate(-12 ${H / 2}) rotate(-90)`} text-anchor="middle">{m(inner[2])}</text>
        </g>
        <g transform={`translate(${LEFT} ${rear})`}>
          <rect class="outline-hold" width={W} height={H} />
          {door && <rect class="outline-door" x={(W - door[0] * K) / 2} y={H - door[1] * K} width={door[0] * K} height={door[1] * K} />}
          {blocked.map((b, i) => <rect key={i} class="outline-blocked" x={b[1] * K} y={H - (b[2] + b[5]) * K} width={b[4] * K} height={b[5] * K} />)}
          <text x={W + 10} y={14}>İç en {m(inner[1])} m</text>
          <text x={W + 10} y={30}>İç yükseklik {m(inner[2])} m</text>
          {door && <text x={W + 10} y={46}>Arka kapı {m(door[0])} × {m(door[1])} m</text>}
        </g>
      </svg>
    </figure>
  )
}

/** A table with one column for every vehicle and one row for every figure. The first column
 *  stays in view while the others are scrolled. */
export function Across({ label, heads, rows }: { label: string; heads: { name: string; full: string }[]; rows: [name: ComponentChildren, values: ComponentChildren[]][] }) {
  return (
    <div class="scroll across" role="region" aria-label={label} tabIndex={0}>
      <table class="figures">
        <thead><tr><td />{heads.map(h => <th key={h.full} scope="col" class="n"><abbr title={h.full}>{h.name}</abbr></th>)}</tr></thead>
        <tbody>{rows.map(([name, values], i) => <tr key={i}><th scope="row">{name}</th>{values.map((v, k) => <td key={k} class="n">{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

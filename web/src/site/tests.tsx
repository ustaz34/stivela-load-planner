// Our results beside the best published ones: one row per test group, two marks on one scale.
import { num, pct } from '../format'
import { RESULTS } from './results'
import { words } from './words'

export function Tests() {
  const w = words().tests
  const { groups, loads, seconds } = RESULTS
  if (!groups.length) return null
  const all = groups.flatMap(g => [g.ours, g.best])
  const lo = Math.floor(Math.min(...all) - 0.5), hi = Math.ceil(Math.max(...all) + 0.2)
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  return (
    <section class="sheet-in tests" id="tests">
      <h2>{w.title}</h2>
      <p class="lead">{w.text}</p>
      <div class="tests-key"><span><i class="ours" />{w.ours}</span><span><i class="best" />{w.best}</span></div>
      <div class="tests-plot">
        <div class="tests-scale" aria-hidden="true"><em>{w.kinds}</em>{Array.from({ length: hi - lo + 1 }, (_, i) => <span key={i} style={{ left: `${x(lo + i)}%` }}>{pct((lo + i) / 100)}</span>)}</div>
        <ul>
          {groups.map(g => (
            <li key={g.set} title={`${g.set}: ${w.ours} ${num(g.ours, 2)}, ${w.best} ${num(g.best, 2)} (${g.by})`}>
              <span class="tests-set">{g.set}<small>{num(g.kinds)}</small></span>
              <span class="tests-line"><i class="bar" style={{ left: `${x(Math.min(g.ours, g.best))}%`, width: `${Math.abs(x(g.ours) - x(g.best))}%` }} /><i class="best" style={{ left: `${x(g.best)}%` }} /><i class="ours" style={{ left: `${x(g.ours)}%` }} /></span>
              <b class="n">{num(g.ours, 1, true)}</b><span class="n">{num(g.best, 1, true)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p class="hint">{w.how(num(loads), num(seconds))}</p>
      <details>
        <summary>{w.table}</summary>
        <div class="scroll">
          <table>
            <thead><tr><th>{w.set}</th><th>{w.kinds}</th><th>{w.ours}</th><th>{w.best}</th><th /></tr></thead>
            <tbody>{groups.map(g => <tr key={g.set}><td>{g.set}</td><td>{num(g.kinds)}</td><td>{num(g.ours, 2, true)}</td><td>{num(g.best, 2, true)}</td><td>{g.by}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

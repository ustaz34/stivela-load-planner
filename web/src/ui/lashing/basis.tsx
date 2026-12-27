// What the calculation rests on: body, surfaces, mats and straps, and the rarer choices. All
// of them are kept in the shipment.
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { kg, num } from '../../format'
import { doc } from '../../state/doc'
import type { Shown } from '../../state/stage'
import { Icon } from '../icons'
import { Cell, NumberField, Select, Tick } from '../primitives'
import { FILL, filled, FILLS, framed, type Dir, type Floor, type Leg, type RuleSet, type Securing, type State, type Tables, type Wall } from './answer'
import { LIMITS } from './choices'
import { bodies, choices, choose, classOf, ownMu, STRAPS, surfaces, usualRules } from './options'
import { long, span, tie, words } from './words'

const DIRS: Dir[] = ['front', 'side', 'rear']
const FLOORS: Floor[] = ['plywood', 'aluminium', 'steel']
/** Force of a wall in daN, or why it does not count. */
export function wallSays(x: Wall) {
  const { why } = words()
  return x.force > 0 ? `${num(x.force * 100)} daN` : x.why === 'gap' ? why.gap(long(x.gap)) : x.why === 'narrow' ? why.narrow : x.why === 'low' ? why.low : why.weak
}

export function Basis({ s, value, t, tables }: { s: Shown; value: Securing; t: State; tables: Tables }) {
  const w = words(), o = choices(), v = s.type, usual = classOf(v, tables), given = bodies(v.kind)
  const body = o.walls && given.includes(o.walls) && (o.walls === 'own' || o.walls !== usual) ? o.walls : '', shares = value.walls
  const sides = t.sections.map(x => x.side), held = sides.reduce((sum, x) => sum + x.force, 0)
  const walls: Record<Dir, Wall> = { front: t.front, side: { ...sides[0], force: held }, rear: t.rear }
  const more = (d: Dir) =>
    walls[d].why === 'part' && walls[d].force > 0 ? w.why.part : d === 'rear' && o.bar ? tie(w.why.brace(`${num(o.bar)} daN`)) : d === 'front' && t.loops.length > 0 ? w.holders.loops : undefined

  const known = surfaces(tables, value.rules), pair = o.pair === 'own' || known.some(p => p.id === o.pair) ? o.pair! : value.floor
  const setPair = (p: string) => choose(
    p === 'own' ? { pair: 'own', mu: ownMu(t.sections.map(x => x.mu), o.mats) } : (FLOORS as string[]).includes(p) ? { pair: null, mu: null, floor: p as Floor } : { pair: p, mu: null },
  )
  const stf = o.stf ?? STRAPS[0][0], lc = o.lc ?? STRAPS[0][1], [free, setFree] = useState(false)
  const strap = free ? -1 : STRAPS.findIndex(x => x[0] === stf && x[1] === lc)
  const note = (code: string) => t.notes.find(n => n.code === code)
  const assumed = note('assumed'), tension = note('tension')
  return (
    <section class="lashing-basis">
      <h3>{w.options} <small>{w.rule[value.rules]}</small></h3>
      <div class="form">
        <Select wide label={body ? w.body : `${w.body}, ${w.usual}`} value={body} onChange={b => choose(b === 'own' ? { walls: b, front: shares.front, side: shares.side, rear: shares.rear } : { walls: b || null, front: null, side: null, rear: null })}
          options={[['', usual === 'own' ? w.ofVehicle : w.bodies[usual] + (body ? ` (${w.usual})` : '')], ...given.filter(b => b === 'own' || b !== usual).map(b => [b, w.bodies[b]] as const)]} />
        <div class="lashing-walls">
          {DIRS.map(d => body === 'own'
            ? <NumberField key={d} label={w.share[d]} value={o[d] ?? 0} digits={2} min={LIMITS.share[0]} max={LIMITS.share[1]} onChange={x => choose({ [d]: x ?? 0 }, d)} />
            : <Cell key={d} label={w.walls[d]} more={more(d)}>{tie(wallSays(walls[d]))}</Cell>)}
        </div>
        <Select wide label={w.surface} value={pair} onChange={setPair}
          options={[...FLOORS.map(f => [f as string, w.byKind(w.floors[f])] as const), ...known.map(p => [p.id, `${w.pairs[p.id] ?? p.id}, μ ${num(p.mu, 2)}`] as const), ['own', w.ownMu]]} />
        {pair === 'own' && <NumberField wide label={w.mu} value={o.mu ?? null} digits={2} min={LIMITS.mu[0]} max={LIMITS.mu[1]} onChange={x => x !== null && choose({ mu: x }, 'mu')} />}
        <Select wide label={w.mats} value={o.mats ?? 'none'} onChange={m => choose({ mats: m === 'none' ? null : m })} options={(['none', 'floor', 'all'] as const).map(m => [m, w.mat[m]] as const)} />
        <Select wide label={w.strap} value={strap < 0 ? 'own' : String(strap)} onChange={i => { setFree(i === 'own'); if (i !== 'own') choose({ stf: STRAPS[+i][0], lc: STRAPS[+i][1] }) }}
          options={[...STRAPS.map(([a, b], i) => [String(i), `${num(a)} / ${num(b)}${w.straps[i] ? `, ${w.straps[i]}` : ''}`] as const), ['own', w.ownStrap]]} />
        {strap < 0 && <>
          <NumberField label={w.stf} unit="daN" value={stf} min={LIMITS.stf[0]} max={LIMITS.stf[1]} onChange={x => x !== null && choose({ stf: x, lc }, 'stf')} />
          <NumberField label={w.lc} unit="daN" value={lc} min={LIMITS.lc[0]} max={LIMITS.lc[1]} onChange={x => x !== null && choose({ stf, lc: x }, 'lc')} />
        </>}
        {framed(v) && <Select wide label={w.points} value={o.frame ? 'frame' : 'rings'} onChange={x => choose({ frame: x === 'frame' || null })}
          options={(['rings', 'frame'] as const).map(k => [k, w.pointKinds[k]] as const)} />}
        <Cell label={w.factor} more={w.factorMore}>{span(t.sections.map(x => x.mu), 2)}</Cell>
        <Cell label={w.angle} more={w.angleMore}>{span(t.sections.map(x => x.alpha), 0)}°</Cell>
      </div>
      <Tick checked={o.clean !== false} onChange={c => choose({ clean: c ? null : false })}>{w.clean}</Tick>
      {body === 'own' && <p class="hint">{tie(w.ownMore(kg(value.testLoad)))}</p>}
      {assumed && <Note>{tie(w.note.assumed(num(assumed.value, 2)))}</Note>}
      {tension && <Note>{tie(w.note.tension(num(tension.value)))}</Note>}
      {o.mats && o.mats !== 'none' && <p class="hint">{w.matNote}</p>}
      {o.stf === undefined && value.most > 0 && <p class="hint">{w.unread}</p>}
      <More s={s} value={value} t={t} tables={tables} />
    </section>
  )
}

const Note = ({ children }: { children: ComponentChildren }) => <p class="findings-line warning"><Icon name="warning" /><span>{children}</span></p>

/** Choices few people need, each of them counted on the closed line. */
const RARE = ['rules', 'legs', 'testLoad', 'lowFront', 'lowSide', 'old', 'loops', 'bar', 'point', 'fillFront', 'fillSide', 'fillRear'] as const
const SEAS = ['seaA', 'seaB', 'seaC'] as const

function More({ s, value, t, tables }: { s: Shown; value: Securing; t: State; tables: Tables }) {
  const w = words(), o = choices(), usual = usualRules(s.type), { rules, walls } = value, made = RARE.filter(k => o[k] !== undefined).length
  const legs = value.legs, sea = SEAS.find(l => legs.includes(l)) ?? '', kept = doc.value.securing
  const travel = (rail: boolean, by: string) => {
    const next = ['road', rail && 'rail', by].filter(Boolean) as Leg[], plain: Leg[] = rules === 'ctu' ? ['road', 'seaC'] : ['road']
    choose({ legs: next.join() === plain.join() ? null : next })
  }
  // Every rule set has its own route to begin with, and may have no value for the surface.
  const setRules = (r: RuleSet | '') => {
    const fits = !o.pair || o.pair === 'own' || surfaces(tables, r || usual).some(p => p.id === o.pair)
    choose({ rules: r || null, legs: null, ...(!fits && { pair: null }) })
  }
  return (
    <details class="lashing-fold">
      <summary><Icon name="down" size={18} />{w.more}{made > 0 && <span class="n">{num(made)}</span>}</summary>
      <div class="form">
        <Select wide label={w.rules} value={o.rules && o.rules !== usual ? o.rules : ''} onChange={setRules}
          options={[['', `${w.rule[usual]} (${w.usual})`], ...(['en', 'ctu', 'vdi'] as const).filter(r => r !== usual).map(r => [r, w.rule[r]] as const)]} />
        {rules !== 'vdi' && <Select wide label={w.sea} value={sea} onChange={l => travel(legs.includes('rail'), l)} options={[['', w.noSea], ...SEAS.map(l => [l, w.seas[rules][l]] as const)]} />}
        <Select wide label={w.loops} value={String(o.loops ?? 0)} onChange={n => choose({ loops: +n || null })} options={['0', '1', '2'].map(n => [n, n === '0' ? w.mat.none : num(+n)] as const)} />
        <NumberField label={w.bar} unit="daN" optional value={o.bar ?? null} max={LIMITS.force[1]} onChange={x => choose({ bar: x || null }, 'bar')} />
        <NumberField label={w.point} unit="daN" optional value={o.point ?? null} placeholder={num(value.point)} max={LIMITS.force[1]} onChange={x => choose({ point: x || null }, 'point')} />
        {walls.tall && <>
          <NumberField wide label={w.testLoad} unit="kg" optional value={o.testLoad ?? null} placeholder={num(value.testLoad)} min={Math.ceil(s.type.payload / 2)} max={Math.floor(s.type.payload * 1.5)} onChange={x => choose({ testLoad: x || null }, 'testLoad')} />
          <NumberField label={w.lowFront} optional digits={2} value={o.lowFront ?? null} max={LIMITS.share[1]} onChange={x => choose({ lowFront: x || null }, 'lowFront')} />
          <NumberField label={w.lowSide} optional digits={2} value={o.lowSide ?? null} max={LIMITS.share[1]} onChange={x => choose({ lowSide: x || null }, 'lowSide')} />
        </>}
      </div>
      {walls.tall && <p class="hint">{w.certificate}</p>}
      {rules !== 'vdi' && <Tick checked={legs.includes('rail')} onChange={r => travel(r, sea)}>{w.rail}</Tick>}
      {FILLS.map(k => <Tick key={k} checked={o[k] === true} onChange={f => choose({ [k]: f || null })}>{w.filled[k]}</Tick>)}
      {filled(t, o).vain.length > 0 && <p class="hint">{tie(w.tooWide(long(FILL)))}</p>}
      {walls.frontMost !== null && <Tick checked={o.old === true} onChange={f => choose({ old: f || null })}>{w.old}</Tick>}
      {Object.keys(kept).length > 0 && <button type="button" class="lashing-link" onClick={() => choose(Object.fromEntries(Object.keys(kept).map(k => [k, null])))}>{w.reset}</button>}
    </details>
  )
}

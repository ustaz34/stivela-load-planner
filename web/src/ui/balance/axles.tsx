// Every axle group with its empty weight, its share of the load and its limit, and on demand
// the text of the law that sets the limit.
import { useState } from 'preact/hooks'
import { AXLE_ROWS, legalLimits, SPACING, type Bound, type Limits as Law, type Need, type Rule } from '../../data/legal'
import { cm, kg, metres, num, pct } from '../../format'
import type { Axles, Stats, Vehicle } from '../../model'
import { doc, edit } from '../../state/doc'
import { ownVehicles, saveVehicle } from '../../state/vehicles'
import { Icon } from '../icons'
import { NumberField, Tick } from '../primitives'
import { askedShare, driveShare, rowsOf, type Row } from './statics'
import { called, tie, words, type Name } from './words'

export function AxleRows({ type, live, stats }: { type: Vehicle; /** The vehicle as the document describes it now. */ live: Vehicle; stats: Stats }) {
  const w = words()
  const [open, setOpen] = useState<string | null>(null)
  const law = legalLimits(live, doc.value.legal), box = type.kind === 'container', share = driveShare(stats)
  const toggle = (k: string) => setOpen(open === k ? null : k)
  return (
    <section class="balance-axles">
      <h3>{w.axles}</h3>
      <ul>
        {rowsOf(type, stats, law).map(r => {
          const over = r.load - r.max, name = called(r.by, r.axles, box)
          // A group with nothing left on it leaves the road, if its empty weight is known.
          const up = r.axles > 0 && r.load < -0.5 && stats.axles.some(a => a.group === 'gross' && a.empty > 0), bad = up || over > 0.5
          return (
            <li key={r.by}>
              <button type="button" class="balance-row" aria-expanded={open === r.by} title={w.why(name)} onClick={() => toggle(r.by)}>
                <Heading name={name} />
                <span class={`n balance-value${bad ? ' over' : ''}`}><b>{num(r.load)}</b> / {kg(r.max)}</span>
                <Bar r={r} />
                <span class="n balance-under">
                  {/* Goods behind the trailer's axles lift the tractor. */}
                  <span>{w.empty} {num(r.empty)} {r.load < r.empty - 0.5 ? '−' : '+'} {w.load} {num(Math.abs(r.load - r.empty))}</span>
                  <span class={`balance-room${bad ? ' over' : ''}`}>{up ? w.lifts : over > 0.5 ? w.tooMuch(kg(over)) : over > -0.5 ? w.full : w.room(kg(-over))}</span>
                </span>
              </button>
              {open === r.by && <Source by={r.by} empty={r.empty} live={live} law={law} />}
            </li>
          )
        })}
        {share && law.drive && <ShareRow share={share} asked={askedShare(stats, law.drive.share)} law={law} live={live} open={open === 'share'} onToggle={() => toggle('share')} />}
      </ul>
    </section>
  )
}

/** The arrow stays with the last word. */
function Heading({ name }: { name: string }) {
  const cut = name.lastIndexOf(' ') + 1
  return <span class="balance-name">{name.slice(0, cut)}<span>{name.slice(cut)}<Icon name="down" size={13} /></span></span>
}

/** Limits of all rows stand under each other at the same place. */
const LIMIT = 84

function Bar({ r }: { r: Row }) {
  const k = LIMIT / r.max, end = Math.max(0, Math.min(100, r.load * k)), empty = Math.max(0, Math.min(end, r.empty * k)), over = r.load - r.max > 0.5
  return (
    <span class="balance-bar" aria-hidden="true">
      <i class="empty" style={{ width: `${empty}%` }} />
      <i class="load" style={{ left: `${empty}%`, width: `${(over ? LIMIT : end) - empty}%` }} />
      {over && <i class="over" style={{ left: `${LIMIT}%`, width: `${Math.max(1, end - LIMIT)}%` }} />}
      <i class="limit" style={{ left: `${LIMIT}%` }} />
    </span>
  )
}

function ShareRow({ share, asked, law, live, open, onToggle }: { share: NonNullable<ReturnType<typeof driveShare>>; asked: ReturnType<typeof askedShare>; law: Law; live: Vehicle; open: boolean; onToggle: () => void }) {
  const w = words(), drive = law.drive!
  const missing = asked.share * share.gross - share.load, name = called(share.by, share.axles)
  const tone = missing > 0.5 ? (drive.firm ? ' over' : ' warn') : ''
  return (
    <li>
      <button type="button" class="balance-row" aria-expanded={open} title={w.why(w.share(name))} onClick={onToggle}>
        <Heading name={w.share(name)} />
        <span class={`n balance-value${tone}`}><b>{pct(Math.max(0, share.value), 1)}</b></span>
        <span class="n balance-under">
          <span>{w.atLeast(asked.short ? pct(asked.share, 1) : pct(drive.share))}</span>
          {missing > 0.5 && <span class={`balance-room${tone}`}>{w.missing(kg(missing))}</span>}
        </span>
      </button>
      {open && (
        <div class="balance-source">
          <dl>{drive.rules.map(r => <div key={r.id}><dt>{w.laws[r.law]}</dt><dd class="n">{pct(drive.share)}</dd><dd><Cite at={r.at} /></dd></div>)}</dl>
          {asked.short && <p>{w.emptyShort(pct(asked.empty, 1), pct(drive.share))}</p>}
          <p>{w.leastMore(share.axles > 1)}{live.axles.type !== 'none' && !drive.firm && ` ${w.lightSoft}`}</p>
        </div>
      )}
    </li>
  )
}

// ------------------------------------------------------------------ where a limit comes from

/** "KTY 128/1-d/1" in words. */
function Cite({ at }: { at: string }) {
  const cut = at.indexOf(' ')
  return <cite>{words().texts[at.slice(0, cut)]}<span>{at.slice(cut + 1)}</span></cite>
}

/** The case a rule speaks of. */
function caseOf(r: Rule, live: Vehicle, by: Name) {
  const w = words(), row = Object.values(AXLE_ROWS).flat().find(x => x.id === r.id), a = live.axles
  if (row) {
    if (row.n === 1) return w.single(!!row.driven)
    const { from, to } = row, m = (mm: number) => metres(mm)
    // The tables say "less than 1.3 m" and "over 1.3 m"; whole millimetres hide the difference.
    const range = !from ? (to! % 100 === 99 ? w.range.below(m(to! + 1)) : w.range.upTo(m(to!))) : !to ? w.range.from(m(from)) : w.range.between(m(Math.floor(from / 100) * 100), m(Math.ceil(to / 100) * 100))
    return w.group(row.n, range) + (row.needs ? `, ${w.exception}` : '')
  }
  if (a.type === 'none') return ''
  const motor = a.type === 'semi' ? 1 + (a.driveAxles ?? 1) : (a.frontAxles ?? 1) + (a.rearAxles ?? 1), trailer = a.type === 'semi' && by !== 'tractor' ? a.groupAxles ?? 3 : 0
  if (/-REQ-/.test(r.id)) return w.perMetre(metres((r.kg / 5000) * 1000))
  const extra = r.id === 'TR-GR-ISO40' ? w.box40 : /IM4/.test(r.id) ? w.combined : /-26$|A4-38$|M4$/.test(r.id) ? w.exception : ''
  return w.whole(motor, trailer) + (extra && `, ${extra}`)
}

/** Fields of the vehicle's own limits, by row. */
const OWN: Partial<Record<Name, string>> = { steer: 'maxSteer', drive: 'maxDrive', trailer: 'maxGroup', kingpin: 'maxKingpin', front: 'maxFront', rear: 'maxRear', gross: 'maxGross' }

/** Bounds of what can be typed in: mm between axles, kg on one group. */
const APART = [500, 9000], HEAVIEST = 200000

function Source({ by, empty, live, law }: { by: Name; empty: number; live: Vehicle; law: Law }) {
  const w = words(), a = live.axles as unknown as Record<string, number | boolean | undefined>
  const b: Bound | undefined = by === 'tractor' ? law.tractor : by === 'kingpin' ? undefined : law.groups[by as keyof Law['groups']]
  const field = OWN[by], own = field ? (a[field] as number | undefined) : undefined
  const set = (part: Record<string, unknown>, key: string) => {
    const vehicle = { ...live, axles: { ...live.axles, ...part } as Axles }
    edit(d => ({ ...d, fleet: d.fleet.map(f => (f.vehicle === live ? { ...f, vehicle } : f)) }), `${live.id}.${key}`)
    // What the papers say belongs to the vehicle, what kind of trip it is does not.
    if (key !== 'intermodal' && ownVehicles.value.some(o => o.id === live.id)) saveVehicle({ ...vehicle, axles: { ...vehicle.axles, intermodal: undefined } as Axles })
  }
  const least = Math.min(b?.kg ?? Infinity, own ?? Infinity)
  const four = live.axles.type === 'rigid' && (live.axles.frontAxles ?? 1) + (live.axles.rearAxles ?? 1) === 4
  const ask: Record<Need, string> = { eased: four ? w.easedFour : w.eased, intermodal: w.intermodal }
  const spacing = b?.spacing && (a[b.spacing] as number | undefined), lightest = Math.max(100, Math.ceil(empty))
  return (
    <div class="balance-source">
      <dl>
        {b?.rules.map(r => (
          <div key={r.id} class={r.kg === least ? 'on' : ''}><dt>{w.laws[r.law]}</dt><dd class="n">{kg(r.kg)}</dd><dd>{tie(caseOf(r, live, by))}. <Cite at={r.at} /></dd></div>
        ))}
        {b?.silent.map(l => <div key={l}><dt>{w.laws[l]}</dt><dd class="n">–</dd><dd>{w.silent}</dd></div>)}
      </dl>
      {by === 'tractor' && <p>{w.tractorMore}</p>}
      {(field || b?.spacing) && (
        <div class="form" style={{ '--cols': b?.spacing && field ? 2 : 1 }}>
          {b?.spacing && <NumberField label={w.spacing} unit="cm" digits={1} min={APART[0] / 10} max={APART[1] / 10} optional placeholder={cm(SPACING[b.spacing])} value={spacing ? spacing / 10 : null} onChange={v => set({ [b.spacing!]: v === null ? undefined : Math.round(v * 10) }, b.spacing!)} />}
          {field && <NumberField label={w.own} unit="kg" min={lightest} max={HEAVIEST} value={own ?? null} onChange={v => v && set({ [field]: v }, field)} />}
        </div>
      )}
      {field && (
        <div class="balance-note" role="status">
          <p>{tie(w.least(kg(least)))}{b?.spacing && !spacing && ' ' + tie(w.assumed(cm(SPACING[b.spacing])))}</p>
          {b?.spacing && <p class="wrong spacing">{tie(w.wrongSpacing(cm(APART[0]), cm(APART[1])))}</p>}
          <p class="wrong own">{tie(w.wrongOwn(kg(lightest), kg(HEAVIEST)))}</p>
        </div>
      )}
      {b?.needs.map(n => <Tick key={n} checked={!!a[n]} onChange={v => set({ [n]: v || undefined }, n)}>{ask[n]}</Tick>)}
    </div>
  )
}

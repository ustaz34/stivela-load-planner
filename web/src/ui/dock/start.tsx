// First screen of the dock: language, vehicle, and a look at the empty hold.
import { useMemo, useState } from 'preact/hooks'
import { NAME } from '../../brand'
import { DOCK, TONGUES } from '../../data/dock-words'
import { onlyVehicle, type Parcel } from '../../io/link'
import { kept } from '../../state/storage'
import { dark, setTheme } from '../../state/ui'
import { Icon } from '../icons'
import { Logo } from '../logo'
import { Text, Tick } from '../primitives'
import { begin, go, jobId, jobs, planOf, type Checks, type Job } from './job'
import { PlanFile, safe, setTongue, Tap, tongue, useTalk } from './parts'
import { Stacks, StacksButton, stacksOf } from './stacks'

interface Entry { id: string; index: number | null; name: string; no: number; type: string; blocks: number; pieces: number; weight: number; job?: Job }

interface Props {
  parcel: Parcel | null
  given: boolean
  onBegin: (j: Job, p: Parcel) => void
  onBring?: (p: Parcel) => void
  onClose?: () => void
  onOpen?: () => void
}

export function Start({ parcel, given, onBegin, onBring, onClose, onOpen }: Props) {
  const t = useTalk(), w = t.w
  const saved = useMemo(() => jobs(), [])
  const entries = useMemo(() => {
    const able = (j?: Job) => (j && planOf(j) ? j : undefined)
    const own = parcel ? parcel.plan.vehicles.map((v, i): Entry => {
      const id = jobId(parcel, i)
      return { id, index: i, name: parcel.load.name, no: parcel.nos[i], type: parcel.load.fleet[v.fleet].vehicle.name, blocks: v.groups.length, pieces: v.stats.pieces, weight: v.stats.weight, job: able(saved.find(j => j.id === id)) }
    }).filter(e => e.blocks) : []
    // Loadings begun on this device with a plan that is no longer the one at hand.
    const others = saved.filter(j => !j.ended && !own.some(e => e.id === j.id) && able(j)).map((j): Entry => ({ id: j.id, index: null, name: j.name, no: j.no, type: '', blocks: j.blocks, pieces: j.pieces, weight: 0, job: j }))
    return given ? [...own, ...others] : [...others, ...own]
  }, [parcel, saved])
  const [picked, pick] = useState<string | null>(null)
  const likely = given ? entries.filter(e => e.index !== null) : entries
  const now = entries.find(e => e.id === picked) ?? likely.find(e => e.job && !e.job.ended) ?? likely.find(e => !e.job) ?? entries[0]
  const [who, setWho] = useState(saved[0]?.who ?? '')
  // The papers name one vehicle; with several in the plan nobody knows which.
  const [plate, setPlate] = useState(parcel?.nos.length === 1 && parcel.nos[0] === 1 ? parcel.papers.trailerPlate || parcel.papers.plate : '')
  const [checks, setChecks] = useState<Checks>([false, false, false])
  const [asked, setAsked] = useState<{ id: string; at: number } | null>(null)
  const [allTongues, setAllTongues] = useState(!kept('dock.lang'))
  const [empty, setEmpty] = useState(false)
  const [stacking, setStacking] = useState(false)
  const own = useMemo(() => (!now ? null : now.job ? planOf(now.job) : onlyVehicle(parcel!, now.index!)), [now?.id])
  const stacks = useMemo(() => (own ? stacksOf(own) : []), [own])

  const fresh = () => { const j = begin(parcel!, now.index!, { who: who.trim(), plate: plate.trim(), checks }); onBegin(j, planOf(j) ?? onlyVehicle(parcel!, now.index!)) }
  if (!now) return null
  if (stacking && own) return <Stacks p={own} id={now.id} onClose={() => setStacking(false)} />
  // The second tap of a double tap comes while the buttons are still moving into their new
  // places: it must neither delete the record nor go on with it.
  const meant = () => !asked || performance.now() - asked.at > 600
  const sure = () => { if (meant()) fresh() }
  const further = () => { const j = now.job!; if (meant()) onBegin(j.ended ? j : go(j), planOf(j)!) }
  const old = now.job
  return (
    <div class="dock-page dock-start">
      <header class="dock-head">
        <span class="dock-logo" aria-label={NAME}><Logo /></span>
        <Tap icon={dark.value ? 'sun' : 'moon'} look="bare" label={dark.value ? w.bright : w.dim} onClick={() => setTheme(dark.value ? 'light' : 'dark')} />
        {onClose && <Tap icon="close" look="bare" label={w.close} onClick={onClose} />}
      </header>
      <div class="dock-body">
        <section class="dock-tongues" aria-label={w.language}>
          {allTongues
            ? <div>{TONGUES.map(l => <button type="button" key={l} lang={DOCK[l].tag} aria-pressed={l === tongue.value} onClick={() => { setTongue(l); setAllTongues(false) }}>{DOCK[l].name}</button>)}</div>
            : <button type="button" class="dock-tongue" onClick={() => setAllTongues(true)}><Icon name="globe" size={24} /><span>{w.name}</span><Icon name="down" size={20} /></button>}
        </section>
        <section class={`dock-cargo${entries.length > 5 ? ' many' : ''}`}>
          <h1><bdi>{now.name || NAME}</bdi></h1>
          <ul>
            {entries.map(e => (
              <li key={e.id}>
                <button type="button" aria-pressed={entries.length > 1 ? e.id === now.id : undefined} disabled={entries.length < 2} onClick={() => { pick(e.id); setAsked(null) }}>
                  <strong>{t.put(w.vehicle, e.no)}</strong>
                  <span>{e.index === null && e.name !== now.name ? <bdi>{e.name}</bdi> : <bdi>{e.type}</bdi>}</span>
                  <span class="n">{t.list([t.count('piece', e.pieces), ...(e.weight ? [t.kg(e.weight)] : [])])}</span>
                  {e.job && <em class={`n${e.job.ended ? ' done' : ''}`}>{e.job.ended ? <Icon name="check" /> : <Icon name="pause" />}{t.of(e.job.at, e.blocks)}</em>}
                </button>
              </li>
            ))}
          </ul>
        </section>
        {stacks.length > 0 && <StacksButton all={stacks} id={now.id} onClick={() => setStacking(true)} />}
        {!old && (
          <section class="dock-before">
            <h2>{w.before}</h2>
            <Tick checked={checks[0]} onChange={v => setChecks([v, checks[1], false])}>{w.clean}</Tick>
            <Tick checked={checks[1]} onChange={v => setChecks([checks[0], v, false])}>{w.sound}</Tick>
            <p>{w.stopRule}</p>
            <div class="form"><Text label={w.who} value={who} onInput={v => setWho(v.slice(0, 80))} /><Text label={w.plate} value={plate} onInput={v => setPlate(v.slice(0, 40))} /></div>
          </section>
        )}
        <p class="hint">{w.aid} {safe.value ? w.kept : w.unkept}</p>
        {onOpen && <button type="button" class="dock-link" onClick={onOpen}>{t.put(w.open, NAME)}</button>}
        {onBring && <PlanFile class="dock-link" onPlan={p => (p ? onBring(p) : setEmpty(true))}>{w.openFile}</PlanFile>}
        {empty && <p class="dock-short" role="alert"><Icon name="warning" /><span>{w.noPlan}</span></p>}
      </div>
      <nav class="dock-hands">
        {old && now.index !== null && (asked?.id === now.id ? <Tap look="danger" onClick={sure}>{w.sure}</Tap> : <Tap look="side" onClick={() => setAsked({ id: now.id, at: performance.now() })}>{w.again}</Tap>)}
        {old ? <Tap icon={old.ended ? 'check' : 'play'} look="main" onClick={further}>{old.ended ? w.done : w.resume}</Tap> : <Tap icon="play" look="main" onClick={fresh}>{w.start}</Tap>}
      </nav>
    </div>
  )
}

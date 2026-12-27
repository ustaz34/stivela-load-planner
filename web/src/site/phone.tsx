// The loading dock on a phone, held beside the trailer: the real screen, block by block.
// The stage follows it.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { DOCK, TONGUES } from '../data/dock-words'
import { lang } from '../i18n'
import { onlyVehicle } from '../io/link'
import { shown } from '../state/stage'
import { flatOnly, Working } from '../ui/dock/dock'
import { here } from '../ui/dock/here'
import { begin, move, type Job } from '../ui/dock/job'
import { tongue, useTalk } from '../ui/dock/parts'
import '../styles/dock.css'

flatOnly.value = true

/** The film starts with this share of the blocks on board. */
const FROM = 0.6

export default function Phone({ on, onAt }: { on: boolean; onAt: (at: number | null) => void }) {
  const t = useTalk(), s = shown.value
  const parcel = useMemo(() => (s ? onlyVehicle(here({ load: s.load, plan: { vehicles: [s.plan], left: [] } }), 0) : null), [s])
  const [job, setJob] = useState<Job | null>(null)
  // The phone speaks the language of the page until the visitor picks another one.
  useEffect(() => { tongue.value = lang.value }, [lang.value])
  useEffect(() => {
    if (!parcel) return
    const j = begin(parcel, 0, { who: '', plate: '', checks: [false, false, false] })
    setJob(move(j, Math.floor(j.blocks * FROM)))
  }, [parcel])
  useEffect(() => {
    if (!on || !job) return
    onAt(job.at)
    return () => onAt(null)
  }, [on, job?.at])
  return (
    <>
      <div class="phone-tongues">
        {TONGUES.map(l => <button type="button" key={l} lang={DOCK[l].tag} dir={DOCK[l].rtl ? 'rtl' : 'ltr'} aria-pressed={tongue.value === l} onClick={() => { tongue.value = l }}>{DOCK[l].name}</button>)}
      </div>
      <div class="phone">
        <div class="phone-glass">
          <div class="dock" dir={t.w.rtl ? 'rtl' : 'ltr'} lang={t.w.tag}>
            {parcel && job && job.blocks === parcel.plan.vehicles[0].groups.length && <Working job={job} p={parcel} set={setJob} to={at => setJob(move(job, at % job.blocks))} onList={() => {}} />}
          </div>
        </div>
      </div>
    </>
  )
}

// What all screens of the dock share.
import { computed, signal } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import type { Tongue } from '../../data/dock-words'
import type { Parcel } from '../../io/link'
import { keep } from '../../state/storage'
import { Icon, type IconName } from '../icons'
import { hush } from './device'
import { fromFile } from './here'
import type { Job } from './job'
import { talk } from './say'

export const tongue = signal<Tongue>('tr')
const talking = computed(() => talk(tongue.value))
export const useTalk = () => talking.value
export const setTongue = (t: Tongue) => { hush(); tongue.value = t; keep('dock.lang', t) }

/** False once the browser has refused to keep the job. */
export const safe = signal(true)

/** A running job, its plan and how to change it. */
export interface Work { job: Job; p: Parcel; set: (j: Job) => void }

interface TapProps {
  icon?: IconName
  children?: ComponentChildren
  look?: 'main' | 'bare' | 'side' | 'over' | 'wide' | 'danger'
  /** Name for screen readers; needed when there is no text. */
  label?: string
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
}

/** Takes a plan out of a file; null when there is none in it. Any file can be picked, because
 *  phones grey out the ones whose ending they do not know. */
export function PlanFile({ children, class: look, onPlan }: { children: ComponentChildren; class: string; onPlan: (p: Parcel | null) => void }) {
  return (
    <label class={look}>
      <input class="sr" type="file" onChange={async e => {
        const box = e.currentTarget, file = box.files?.[0]
        box.value = ''
        if (!file) return
        onPlan(await fromFile(file))
      }} />
      {children}
    </label>
  )
}

/** Large button for gloves. */
export function Tap({ icon, children, look, label, onClick, disabled, pressed }: TapProps) {
  // "Back" points against the direction of reading.
  const symbol = icon === 'back' && useTalk().w.rtl ? 'next' : icon
  return (
    <button type="button" class={`dock-tap${look ? ' ' + look : ''}`} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      {symbol && <Icon name={symbol} size={26} />}{children && <span>{children}</span>}
    </button>
  )
}

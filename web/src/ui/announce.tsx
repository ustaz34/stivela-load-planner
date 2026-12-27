// What a screen reader is told without being asked: the result of the planner, and while goods
// are arranged by hand, whether they still keep the rules.
import { useEffect, useState } from 'preact/hooks'
import { strings } from '../i18n'
import { editing } from '../state/edit'
import { planned, pulse } from '../state/plan'
import { shown } from '../state/stage'
import { say } from './issues'
import { headline, leftLines } from './summary'

const words = strings({
  tr: { searching: 'Plan aranıyor', fine: 'Kurallara aykırı bir şey yok.' },
  en: { searching: 'Looking for a plan', fine: 'Nothing against the rules.' },
  de: { searching: 'Plan wird gesucht', fine: 'Keine Regel verletzt.' },
})

/** The sentence about things as they stand. */
function news() {
  const fault = (v: NonNullable<typeof shown.value>) => {
    const i = v.plan.stats.issues.find(i => i.severity !== 'note')
    return i && say(i, v.type, v.plan.stats)
  }
  if (editing.value) return shown.value ? (fault(shown.value) ?? words().fine) : ''
  const p = planned.value
  if (!p) return pulse.value.running ? words().searching : ''
  return [headline(p), ...leftLines(p).map(l => `${l.qty} ${l.rest}`), shown.value && fault(shown.value)].filter(Boolean).map(s => String(s).replace(/\.$/, '')).join('. ')
}

export function Announcer() {
  const text = news()
  const [said, tell] = useState('')
  // Only what has stood for a moment: the search improves its plan many times a second.
  useEffect(() => {
    const timer = setTimeout(() => tell(text), 1000)
    return () => clearTimeout(timer)
  }, [text])
  return <p class="sr announcer" role="status">{said}</p>
}

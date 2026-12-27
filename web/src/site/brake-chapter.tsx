// Braking on the opening page: one button, and the trailer on the stage brakes. It is the
// program's own test with the program's own result; the physics engine is fetched when the
// button is pressed.
import { useEffect, useRef, useState } from 'preact/hooks'
import { pct } from '../format'
import { FlatFilm } from '../physics/flat'
import { live } from '../physics/live'
import { close, follow, play, progress, ready, rolling, start, test, trouble, waiting, which, type Test, type Which } from '../physics/run'
import { stage } from '../state/stage'
import { Runs, Verdict, Why } from '../ui/brake/outcome'
import { Button } from '../ui/primitives'
import '../styles/brake.css'
import { words } from './words'

/** `onCall` moves the page until this chapter has the stage. */
export default function BrakeChapter({ on, onCall }: { on: boolean; onCall: () => void }) {
  const w = words().brake, t = test.value, box = useRef<HTMLDivElement>(null), asked = useRef(false)
  // The stage goes on to the next chapter while the outcome is still in view, on a phone right
  // under the eyes of the reader. So it stays, and the page keeps its length.
  const last = useRef<Test | null>(null), [tall, setTall] = useState(0)
  if (t && ready.value) last.current = t
  useEffect(() => {
    if (!on) return
    const off = [live(), follow()]
    if (asked.current) start()
    asked.current = false
    return () => { close(); off.forEach(f => f()) }
  }, [on])
  const go = () => {
    setTall(box.current!.offsetHeight)
    last.current = null
    if (on) start()
    else { asked.current = true; onCall() }
  }
  const show = (k: Which) => { which.value = k; play() }

  const out = last.current
  return (
    <div class="brake-box" ref={box} style={{ minHeight: `${tall}px` }}>
      {waiting.value || (t && !ready.value) ? (
        <div class="brake-work">
          <div class="brake-work-line" role="status"><strong>{w.working}</strong>{progress.value > 0 && <span class="n">{pct(progress.value)}</span>}</div>
          <div class="brake-bar" aria-hidden="true"><i style={{ width: `${progress.value * 100}%` }} /></div>
        </div>
      ) : out ? (
        <div class="brake">
          <Verdict t={out} />
          <Runs t={out} onPick={t ? show : go} />
          <Why t={out} />
          {!stage.value && <FlatFilm t={out} label={w.title} />}
          <Button icon="play" disabled={rolling.value} onClick={t ? play : go}>{w.again}</Button>
        </div>
      ) : (
        <>
          <Button look="main" icon="brake" onClick={go}>{w.go}</Button>
          <p class="hint" role="status">{trouble.value === 'failed' ? w.failed : w.about}</p>
        </>
      )}
    </div>
  )
}

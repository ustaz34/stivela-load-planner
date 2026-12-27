// Last screen of the dock: what is in, what is not, and a summary for the office.
import { useRef, useState } from 'preact/hooks'
import { NAME } from '../../brand'
import { fileName, save } from '../../io/save'
import { Icon } from '../icons'
import { Cell, Text, Tick } from '../primitives'
import { copyText } from './device'
import { blockSizes, elapsed, loaded, type Job } from './job'
import { Tap, useTalk, type Work } from './parts'
import { remarks, reportText, tally, vehicleName } from './report'
import { talk } from './say'

export function End({ job, p, set, next, onNext, onBack, onClose, onOpen }: Work & { /** Number of a vehicle still to be loaded. */ next?: number; onNext: () => void; onBack: () => void; onClose?: () => void; onOpen?: () => void }) {
  const t = useTalk(), w = t.w
  const [copied, setCopied] = useState<boolean | null>(null)
  const plain = useRef<HTMLTextAreaElement>(null)
  const done = loaded(job, blockSizes(p)), end = job.ended ?? job.beat
  const left = tally(job, p).filter(r => r.done < r.planned)
  const notes = remarks(job, p, t)
  // The file is for the office and speaks its language.
  const text = () => reportText(job, p, talk(p.lang))
  const change = (part: Partial<Job>) => set({ ...job, ...part })
  /** Where nothing else works, the text stands there to be copied by hand. */
  const show = () => { setCopied(false); requestAnimationFrame(() => plain.current?.select()) }
  const copy = async () => {
    if (!await copyText(text())) { show(); return }
    setCopied(true)
    setTimeout(() => setCopied(null), 2500)
  }
  const keep = () => save(fileName([job.name, t.num(job.no), job.plate].filter(Boolean).join(' '), 'txt'), '\ufeff' + text(), 'text/plain;charset=utf-8').catch(e => { console.error(e); show() })
  // Under the thumb, unless the next vehicle is waiting there.
  const saveTap = <Tap icon="export" look="main" onClick={keep}>{w.file}</Tap>
  return (
    <div class="dock-page dock-end">
      <header class="dock-head"><h1>{w.done}</h1>{onClose && <Tap icon="close" look="bare" label={w.close} onClick={onClose} />}</header>
      <div class="dock-body">
        <div class="dock-for">{job.name && <strong><bdi>{job.name}</bdi></strong>}<p>{vehicleName(job, p, t)}</p></div>
        <div class="form">
          <Cell label={w.loaded} more={t.share(done, job.pieces)}>{t.num(done)} <small>/ {t.count('piece', job.pieces)}</small></Cell>
          <Cell label={w.time} more={t.span(job.began, end)}>{t.time(elapsed(job, end))}</Cell>
        </div>
        {left.length === 0 ? <p class="dock-fine"><Icon name="check" size={22} />{w.complete}</p> : (
          <section class="dock-left">
            <h2>{w.notLoaded}</h2>
            <ul>{left.map(r => <li key={r.item.id}><strong class="n">{t.count(r.item.kind, r.planned - r.done)}</strong><bdi>{t.goods(r.item)}</bdi></li>)}</ul>
          </section>
        )}
        {notes.length > 0 && <section class="dock-left plain"><h2>{w.note}</h2><ul>{notes.map(n => <li key={n}><bdi>{n}</bdi></li>)}</ul></section>}
        <Tick checked={job.checks[2]} onChange={v => change({ checks: [job.checks[0], job.checks[1], v] })}>{w.doorCheck}</Tick>
        <div class="form">
          <Text label={w.who} value={job.who} onInput={v => change({ who: v.slice(0, 80) })} />
          <Text label={w.plate} value={job.plate} onInput={v => change({ plate: v.slice(0, 40) })} />
          <Text wide label={w.seal} value={job.seal} onInput={v => change({ seal: v.slice(0, 80) })} />
        </div>
        <div class="dock-send">
          {next !== undefined && saveTap}
          {'share' in navigator && <Tap icon="share" onClick={() => { navigator.share({ title: job.name || NAME, text: text() }).catch(() => { /* closed without sending */ }) }}>{w.send}</Tap>}
          <Tap icon={copied ? 'check' : 'copy'} onClick={copy}>{copied ? w.copied : w.copy}</Tap>
        </div>
        {copied === false && <textarea class="dock-plain" ref={plain} readOnly rows={8} value={text()} />}
        {onOpen && <button type="button" class="dock-link" onClick={onOpen}>{t.put(w.open, NAME)}</button>}
      </div>
      <nav class="dock-hands">
        <Tap icon="back" look="side" onClick={onBack}>{w.back}</Tap>
        {next === undefined ? saveTap : <Tap icon="next" look="main" onClick={onNext}>{t.put(w.vehicle, next)}</Tap>}
      </nav>
    </div>
  )
}

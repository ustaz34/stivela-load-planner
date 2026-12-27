// The user guide: one chapter at a time, beginning with the one about what is on screen.
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { NAME } from '../../brand'
import { CHAPTERS, guide, type ChapterId, type Part } from '../../data/guide'
import { strings } from '../../i18n'
import { closeDialog, tab, type Tab } from '../../state/ui'
import '../../styles/guide.css'
import { Icon } from '../icons'
import { Button, Select, Sheet } from '../primitives'

const words = strings({
  tr: { title: `${NAME} kılavuzu`, chapters: 'Konular', next: 'Sonraki', back: 'Önceki', close: 'Kapat' },
  en: { title: `${NAME} guide`, chapters: 'Chapters', next: 'Next', back: 'Previous', close: 'Close' },
  de: { title: `Anleitung für ${NAME}`, chapters: 'Themen', next: 'Weiter', back: 'Zurück', close: 'Schließen' },
})

const ABOUT: Record<Tab, ChapterId> = { goods: 'goods', summary: 'start', balance: 'balance', lashing: 'lashing', carton: 'carton', brake: 'brake', edit: 'plan' }

/** Names that are on screen look like names. */
const text = (s: string): ComponentChildren => s.split(/[«»]/).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))


function Piece({ part }: { part: Part }) {
  if (typeof part === 'string') return <p>{text(part)}</p>
  if ('steps' in part) return <ol>{part.steps.map(s => <li key={s}>{text(s)}</li>)}</ol>
  if ('note' in part) return <p class="findings-line"><Icon name="note" /><span>{text(part.note)}</span></p>
  return <dl>{part.list.map(([name, about]) => <div key={name}><dt>{text(name)}</dt><dd>{text(about)}</dd></div>)}</dl>
}

export default function Dialog({ onClose = closeDialog, at }: { onClose?: () => void; at?: ChapterId }) {
  const w = words(), g = guide()
  const [now, setNow] = useState<ChapterId>(() => at ?? ABOUT[tab.peek()])
  const page = useRef<HTMLElement>(null), i = CHAPTERS.indexOf(now), first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    // A new chapter begins at its top, for the eye and for a screen reader.
    page.current!.closest('.body')!.scrollTop = 0
    page.current!.focus({ preventScroll: true })
  }, [now])
  return (
    <Sheet title={w.title} width={860} onClose={onClose} footer={<>
      <Button disabled={!i} onClick={() => setNow(CHAPTERS[i - 1])}>{w.back}</Button>
      {i < CHAPTERS.length - 1 ? <Button look="main" onClick={() => setNow(CHAPTERS[i + 1])}>{w.next}</Button> : <Button look="main" onClick={onClose}>{w.close}</Button>}
    </>}>
      <div class="guide">
        <nav aria-label={w.chapters}>{CHAPTERS.map(c => <button key={c} type="button" aria-current={c === now ? 'page' : undefined} onClick={() => setNow(c)}>{g[c].title}</button>)}</nav>
        <Select label={w.chapters} value={now} options={CHAPTERS.map(c => [c, g[c].title] as const)} onChange={setNow} />
        <article ref={page} tabIndex={-1} aria-label={g[now].title}>
          <h3>{g[now].title}</h3>
          {g[now].parts.map((p, k) => <Piece key={k} part={p} />)}
        </article>
      </div>
    </Sheet>
  )
}

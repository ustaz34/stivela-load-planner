// The opening page without its script: what search engines read and what is on screen until
// the script has started. Everything in here is replaced by <Page/>.
import { lang } from '../i18n'
import { Film } from './film'
import type { Home } from './home'
import { Source, Start, Tools } from './parts'
import { SAMPLE_FILE } from './sample-file'
import { file } from './to'
import { words } from './words'

export function Still({ home }: { home: Home }) {
  const w = words()
  const part = (title: string, ...text: string[]) => <section key={title}><h2>{title}</h2>{text.map(t => <p key={t}>{t}</p>)}</section>
  return (
    <>
      <div class="story">
        <section class="chapter hero">
          <div class="hero-text">
            <h1>{w.hero.title}</h1>
            <p>{w.hero.text}</p>
            <Start />
            <p class="hero-note">{w.hero.note}</p>
          </div>
        </section>
      </div>
      <Film />
      <Tools home={home} />
      <div class="still sheet-in" id="how">
        {[w.list, w.fit, w.axle, w.strap, w.brake, w.dock, w.data].map(p => part(p.title, p.text))}
        <p><a href={file(SAMPLE_FILE[lang.value])} type="application/pdf">{w.sample}</a></p>
        {part(w.ask.title, ...w.ask.list.flat())}
      </div>
      <Source />
    </>
  )
}

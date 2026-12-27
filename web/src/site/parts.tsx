// The parts of the opening page that stand in the written page too (still.tsx): the buttons of
// the first screen, the way to the calculators, and under which terms the source can be read.
import { LICENCE, SOURCE } from '../brand'
import { Icon } from '../ui/icons'
import type { Home } from './home'
import { beside, program, to } from './to'
import { words } from './words'

const out = { target: '_blank', rel: 'noopener' }

export function Start() {
  const w = words()
  return (
    <div class="hero-do">
      <a class="btn call" href={program()} {...beside}>{w.open}</a>
      <a class="btn ghost" href={SOURCE} {...out}>{w.source.look}</a>
    </div>
  )
}

export function Tools({ home }: { home: Home }) {
  const w = words().tools
  if (!home.tools.length) return null
  return (
    <section class="sheet-in home-tools" id="tools">
      <h2>{w.title}</h2>
      <ul>{home.tools.map(t => <li key={t.path}><a href={to(t.path)}><b>{t.name}</b>{t.line && <span>{t.line}</span>}<Icon name="next" size={18} /></a></li>)}</ul>
      {home.list && <p><a href={to(home.list)}>{w.all}</a></p>}
    </section>
  )
}

export function Source() {
  const w = words().source
  return (
    <section class="sheet-in source" id="source">
      <h2>{w.title}</h2>
      <p>{w.text}</p>
      <p><a href={SOURCE} {...out}>{w.look}</a> <a href={LICENCE.text} {...out}>{w.terms} ({LICENCE.name})</a></p>
    </section>
  )
}

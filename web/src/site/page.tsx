import { Film } from './film'
import type { Home } from './home'
import { Source, Tools } from './parts'
import { Story } from './story'
import { Tests } from './tests'
import { words } from './words'

export function Page({ home }: { home: Home }) {
  return (
    <>
      <Story />
      <Film />
      <Tools home={home} />
      <Tests />
      <Data />
      <Questions />
      <Source />
    </>
  )
}

function Data() {
  const w = words().data
  return (
    <section class="band-section data" id="data">
      <div class="sheet-in data-in">
        <h2>{w.title}</h2>
        <p>{w.text}</p>
        <Picture />
      </div>
    </section>
  )
}

/** The way of a packing list: from the file into the browser and no further. */
function Picture() {
  return (
    <svg class="data-way" viewBox="0 0 560 170" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="1.6">
        <path d="M14 34h62l22 22v80H14z" /><path d="M76 34v22h22" /><path d="M26 74h58M26 90h58M26 106h58M26 122h36M48 66v62" opacity=".7" />
        <path d="M110 86h52" /><path d="M154 79l9 7-9 7" />
        <rect x="176" y="18" width="216" height="134" /><path d="M176 40h216" /><path d="M186 29h.1M196 29h.1M206 29h.1" stroke-width="4" stroke-linecap="round" />
        <path d="M196 124h176M196 66h176v58H196z" /><path d="M196 85h70M196 104h70M231 66v58M266 66v58M301 85v39M266 85h106M336 66v58M301 104h71" opacity=".75" />
        <path d="M404 86h34" stroke-dasharray="5 6" /><path d="M446 76l20 20M466 76l-20 20" stroke-width="2.6" />
        <rect x="482" y="50" width="64" height="20" /><rect x="482" y="76" width="64" height="20" /><rect x="482" y="102" width="64" height="20" /><path d="M490 60h.1M490 86h.1M490 112h.1" stroke-width="4" stroke-linecap="round" />
      </g>
    </svg>
  )
}

function Questions() {
  const w = words().ask
  return (
    <section class="sheet-in questions" id="ask">
      <h2>{w.title}</h2>
      {/* Nine answers are two screens of a phone: there every one opens by itself. */}
      {matchMedia('(max-width: 960px)').matches
        ? w.list.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)
        : <dl>{w.list.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>}
    </section>
  )
}

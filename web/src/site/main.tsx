// The opening page. The plan on it is not a film: the program itself runs in the visitor's
// browser on a sample shipment. Bar and foot are part of the file (shell.tsx).
import '../styles/fonts.css'
import '../styles/tokens.css'
import '../styles/base.css'
import '../styles/app.css'
import './frame.css'
import './site.css'
import { render } from 'preact'
import { demo } from '../data/demo'
import { lang, type Lang } from '../i18n'
import { restore } from '../state/doc'
import { startPlanning } from '../state/plan'
import { guest, keep, kept } from '../state/storage'
import { startTheme } from '../state/ui'
import './anew'
import { line, otherTongue } from './elsewhere'
import type { Home } from './home'
import { Page } from './page'
import { settle } from './settle'

const doc = document.documentElement
settle()
// What a visitor tries here must not touch the shipment they may have in the program.
guest()
// Every language has an address of its own, so the file says which one this is.
lang.value = doc.lang as Lang
// The theme set for the first picture (first.js) must not pass for the wish of a page around this one.
if (doc.dataset.first) delete doc.dataset.theme
startTheme()
restore(demo())

const faces = ['700 40px "Sofia Sans Condensed"', '800 40px "Sofia Sans Condensed"', '800 40px "Sofia Sans"']
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
await Promise.race([Promise.all(faces.map(f => document.fonts.load(f, 'Ağİş0123'))), wait(1200)]).catch(() => {})

// The page comes with its text in it, for readers without scripts (still.tsx).
const root = document.getElementById('site')!
const home = JSON.parse(root.dataset.home!) as Home
root.replaceChildren()
render(<Page home={home} />, root)
// The browser had gone to the place named in the address, on the written page that is gone now.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
offerTongue()
startPlanning()
doc.dataset.ready = 'yes'

/** The line above the page for a browser that asks for another language (elsewhere.ts). */
function offerTongue() {
  const other = otherTongue(lang.peek(), navigator.languages ?? [])
  // The bar knows the address of this page in the other language.
  const there = other && document.querySelector<HTMLAnchorElement>(`.top-lang a[hreflang="${other}"]`)
  if (!there || kept('hint')) return
  const [text, close] = line(other!), at = root.parentElement!.insertBefore(document.createElement('div'), root)
  render(
    <div class="elsewhere" lang={other!}>
      <a href={there.href} hreflang={other!}>{text}</a>
      <button type="button" aria-label={close} onClick={() => { keep('hint', 'closed'); at.remove() }}>×</button>
    </div>,
    at,
  )
}

if (import.meta.env.DEV) {
  const parts = await Promise.all([import('../state/doc'), import('../state/plan'), import('../state/ui'), import('../state/stage')])
  Object.assign(window, { loadplan: Object.assign({}, ...parts) })
}

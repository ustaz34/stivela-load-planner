import { render } from 'preact'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/app.css'
import { demo, isSample } from './data/demo'
import { lang } from './i18n'
import { watchTables } from './io/csv'
import { startOffline } from './offline'
import { doc, restore } from './state/doc'
import { startEditor } from './state/edit'
import { startFilling } from './state/fill'
import { startPlanning } from './state/plan'
import { kept } from './state/storage'
import { dialog, openDialog, startTheme } from './state/ui'
import { App } from './ui/app'

document.documentElement.lang = lang.value
startTheme()
restore(demo())

// The cartons are printed with the program's own type, so it has to be there first.
const faces = ['700 40px "Sofia Sans Condensed"', '800 40px "Sofia Sans Condensed"', '800 40px "Sofia Sans"']
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
await Promise.race([Promise.all(faces.map(f => document.fonts.load(f, 'Ağİş0123'))), wait(1500)]).catch(() => {})

// A link of the site that says «paste your list» ends in #liste: whoever follows it should not
// have to look for the window. The mark is taken off, so that a reload is an ordinary visit.
const wantsList = () => {
  if (location.hash !== '#liste') return
  history.replaceState(null, '', location.pathname + location.search)
  openDialog('import')
}

const root = document.getElementById('app')!
const program = () => {
  render(<App />, root)
  startPlanning()
  startEditor()
  startFilling()
  // Rows copied from a spreadsheet can be pasted anywhere on the page, and files dropped.
  watchTables(what => { if (['import', 'files', 'tour'].includes(dialog.value?.name ?? 'import')) openDialog('import', what) })
}
// An address with a plan in it opens on the loading dock (#y=…); the planner stays off until the
// plan is opened in the program. Links from the site ask for that at once (#p=…).
const shared = () => /^#[yp]=/.test(location.hash)
addEventListener('hashchange', () => { if (shared()) location.reload() })
if (shared()) await (await import('./ui/dock/shared')).openShared(root, program, location.hash.startsWith('#p='))
else {
  program()
  wantsList()
  // Whoever comes for the first time finds a sample on the table and has to be told.
  if (!dialog.value && !kept('tour') && isSample(doc.peek())) openDialog('tour')
}
addEventListener('hashchange', wantsList)
document.documentElement.dataset.ready = 'yes'
startOffline()

// Handles for tests and the console; not part of the built program.
if (import.meta.env.DEV) {
  const parts = await Promise.all([import('./state/doc'), import('./state/plan'), import('./state/ui'), import('./state/stage'), import('./state/edit'), import('./state/fill')])
  Object.assign(window, { loadplan: Object.assign({}, ...parts) })
}

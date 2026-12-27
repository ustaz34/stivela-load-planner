// One panel or dialog on its own, with a recorded plan, without the 3D view and without
// the engine: /dev/part.html?panel=summary&w=360&theme=dark&lang=de&vehicle=1
//             /dev/part.html?dialog=import   /dev/part.html?part=goods   (&row=1 opens a row)
// Add &stage=1 to see the panel next to the 3D view, as in the program. ?part=app is the
// whole program with the recorded plan; without WebGL it shows the flat drawing.
import { render } from 'preact'
import '../src/styles/fonts.css'
import '../src/styles/tokens.css'
import '../src/styles/base.css'
import '../src/styles/app.css'
import { LANGS, lang, type Lang } from '../src/i18n'
import type { Plan } from '../src/model'
import * as docs from '../src/state/doc'
import * as plans from '../src/state/plan'
import * as stages from '../src/state/stage'
import * as ui from '../src/state/ui'
import { App } from '../src/ui/app'
import { GoodsList } from '../src/ui/goods'
import { Lazy } from '../src/ui/lazy'
import { dialogs, panels } from '../src/ui/registry'
import { Sequence } from '../src/ui/sequence'
import { RulesForm, Stops, Vehicles } from '../src/ui/setup'
import { Summary } from '../src/ui/summary'
import { Viewport } from '../src/ui/viewport'

const q = new URLSearchParams(location.search)
const l = q.get('lang')
if (l && l in LANGS) lang.value = l as Lang
ui.startTheme()
if (q.has('theme')) { document.documentElement.dataset.theme = q.get('theme')!; ui.dark.value = q.get('theme') === 'dark' }

const fixture: { doc: unknown; plan: Plan } = await (await fetch(`./${q.get('fixture') ?? 'fixture'}.json`)).json()
docs.doc.value = docs.revive(fixture.doc)!
const load = docs.load.value
plans.planned.value = { load, plan: fixture.plan }
plans.active.value = Number(q.get('vehicle') ?? 0)
const whole = q.get('part') === 'app'
if (!q.has('stage') && !whole) stages.shown.value = { load, plan: plans.vehicle.value!, type: plans.vehicleType.value!, index: plans.active.value }

const box = document.getElementById('part')!
if (q.has('stage')) {
  const host = document.createElement('div')
  document.body.prepend(host)
  Object.assign(document.body.style, { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', height: '100vh' })
  Object.assign(host.style, { display: 'grid', gridTemplateRows: 'minmax(0, 1fr) auto', minWidth: '0' })
  Object.assign(box.style, { overflow: 'auto', minHeight: '0', height: '100vh' })
  document.body.style.setProperty('--part', '360px')
  render(<><Viewport /><Sequence /></>, host)
}
if (q.has('w')) box.style.setProperty('--part', q.get('w') + 'px')
const parts: Record<string, () => any> = {
  app: () => <App />,
  goods: () => <GoodsList />, setup: () => <><Vehicles /><Stops /><RulesForm /></>, sequence: () => <Sequence />, summary: () => <Summary />,
}
const panel = q.get('panel') as ui.Tab | null
const dialog = q.get('dialog')
if (whole) { box.removeAttribute('class'); box.id = 'app'; if (q.has('tab')) ui.tab.value = q.get('tab') as ui.Tab }
if (q.get('part')) render(parts[q.get('part')!](), box)
else if (panel) render(panels[panel] ? <Lazy load={panels[panel]!} /> : <Summary />, box)
function Over() {
  const d = ui.dialog.value
  return d && dialogs[d.name] ? <Lazy key={d.name} load={dialogs[d.name]} props={{ ...(d.props as object), onClose: ui.closeDialog }} /> : null
}
if (!whole) render(<Over />, document.getElementById('over')!)
if (dialog) ui.openDialog(dialog, { id: load.items[0]?.id })
if (q.has('row')) ui.chosen.value = load.items[Number(q.get('row'))]?.id ?? null
Object.assign(window, { loadplan: { ...docs, ...plans, ...ui, ...stages } })
document.documentElement.dataset.ready = 'yes'

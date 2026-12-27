import { useEffect } from 'preact/hooks'
import { strings } from '../i18n'
import { failure } from '../state/plan'
import { redo, undo } from '../state/doc'
import { closeDialog, dialog, openDialog, tab, type Tab } from '../state/ui'
import { Announcer } from './announce'
import { GoodsList } from './goods'
import { Icon, type IconName } from './icons'
import { Lazy } from './lazy'
import { refusal } from './refusal'
import { dialogs, panels } from './registry'
import { Sequence } from './sequence'
import { RulesForm, Stops, Vehicles } from './setup'
import { Summary } from './summary'
import { Toasts } from './toasts'
import { TopBar } from './topbar'
import { Viewport } from './viewport'

const words = strings({
  tr: { tabs: { goods: 'Yük', summary: 'Özet', balance: 'Denge', lashing: 'Bağlama', carton: 'Koli', brake: 'Fren' }, panel: 'Sonuçlar', input: 'Yük ve araçlar' },
  en: { tabs: { goods: 'Goods', summary: 'Summary', balance: 'Balance', lashing: 'Lashing', carton: 'Carton', brake: 'Braking' }, panel: 'Results', input: 'Goods and vehicles' },
  de: { tabs: { goods: 'Ladung', summary: 'Übersicht', balance: 'Achslast', lashing: 'Sicherung', carton: 'Karton', brake: 'Bremsen' }, panel: 'Ergebnisse', input: 'Ladung und Fahrzeuge' },
})

const TABS: [Exclude<Tab, 'edit'>, IconName][] = [['goods', 'box'], ['summary', 'truck'], ['balance', 'scale'], ['lashing', 'strap'], ['carton', 'grid'], ['brake', 'brake']]

export function App() {
  const w = words()
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'F1' && !dialog.value) { openDialog('guide'); e.preventDefault(); return }
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select')
      if ((e.ctrlKey || e.metaKey) && !typing && !dialog.value) {
        const k = e.key.toLowerCase()
        if (k === 'z' && !e.shiftKey) { undo(); e.preventDefault() }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { redo(); e.preventDefault() }
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  const open = tab.value
  const d = dialog.value
  return (
    <>
      <div class="app" data-tab={open}>
        <TopBar />
        <aside class="left" aria-label={w.input}>
          <GoodsList />
          <Vehicles />
          <Stops />
          <RulesForm />
        </aside>
        <main class="centre">
          <Viewport />
          <Sequence />
        </main>
        <nav class="tabs" data-tour="tabs" role="tablist" aria-label={w.panel}>
          {TABS.map(([t, icon]) => (
            <button type="button" role="tab" id={`tab-${t}`} key={t} class={t === 'goods' ? 'narrow-only' : ''} aria-selected={open === t} aria-controls="panel" onClick={() => { tab.value = t }}>
              <Icon name={icon} /><span>{w.tabs[t]}</span>
            </button>
          ))}
        </nav>
        <div class="right" id="panel" role="tabpanel" aria-labelledby={`tab-${open}`}>
          {failure.value && <p class="failure" role="alert">{refusal(failure.value)}</p>}
          {open === 'summary' || open === 'goods' || !panels[open] ? <Summary /> : <Lazy key={open} load={panels[open]!} />}
        </div>
      </div>
      {d && dialogs[d.name] && <Lazy key={d.name} load={dialogs[d.name]} props={{ ...(d.props as object), onClose: closeDialog }} />}
      <Announcer />
      <Toasts />
    </>
  )
}

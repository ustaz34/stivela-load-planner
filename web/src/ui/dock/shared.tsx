// An address with a plan in it: opens on the loading dock (#y=…) or, when the link comes from the
// site, in the program (#p=…). On the dock no planner runs and nothing is fetched. The part after
// the # has never left the browser.
import { render } from 'preact'
import { NAME } from '../../brand'
import { docOf, LinkError, MARK, unpack, type Parcel } from '../../io/link'
import { lang, setLang, strings } from '../../i18n'
import type { Plan } from '../../model'
import { swap } from '../../io/library'
import { undo, type Doc } from '../../state/doc'
import { kept } from '../../state/storage'
import { toast } from '../../state/ui'
import '../../styles/dock.css'
import { Logo } from '../logo'
import { Dock } from './dock'
import { hasLoad } from './here'
import { Tap } from './parts'
import { firstTongue, talk } from './say'

const words = strings({
  tr: { opened: 'Bağlantıdaki plan açıldı. Yükü değiştirmediğiniz sürece aynı kalır.', undo: 'Geri al' },
  en: { opened: 'The plan from the link is open. It stays as it is until you change the goods.', undo: 'Undo' },
  de: { opened: 'Der Plan aus dem Link ist geöffnet. Er bleibt so, bis Sie die Ladung ändern.', undo: 'Rückgängig' },
})

export async function openShared(root: HTMLElement, program: () => void, atOnce = false) {
  let leaving = false
  const leave = async (d: Doc | null, plan?: Plan) => {
    if (leaving) return
    leaving = true
    history.replaceState(null, '', location.pathname + location.search)
    document.title = NAME
    // What was on the table before stays one step back, and as a draft under "Files".
    if (d) {
      await swap({ ...d, plan })
      toast(words().opened, { action: { label: words().undo, run: undo }, time: 10000 })
    }
    render(null, root)
    program()
  }
  const it = given()
  if (atOnce && 'p' in it) {
    // Whoever comes from a page in Turkish reads on in Turkish, unless they have chosen before.
    if (!kept('lang')) setLang(it.p.lang)
    return leave(docOf(it.p), it.p.plan)
  }
  if ('p' in it) document.title = it.p.load.name || NAME
  render(<Shared it={it} onProgram={leave} />, root)
}

/** Both marks are of one length. */
function given(): { p: Parcel } | { fault: 'broken' | 'newer' } {
  try {
    const p = unpack(location.hash.slice(MARK.length))
    return hasLoad(p) ? { p } : { fault: 'broken' }
  } catch (e) {
    return { fault: e instanceof LinkError ? e.fault : 'broken' }
  }
}

function Shared({ it, onProgram }: { it: ReturnType<typeof given>; onProgram: (d: Doc | null, plan?: Plan) => void }) {
  if ('p' in it) return <Dock parcel={it.p} given office={it.p.lang} onOpen={() => onProgram(docOf(it.p), it.p.plan)} />
  const t = talk(firstTongue(kept('dock.lang'), navigator.languages ?? [], lang.value))
  return (
    <div class="dock" dir={t.w.rtl ? 'rtl' : 'ltr'} lang={t.w.tag}>
      <div class="dock-page dock-fault">
        <header class="dock-head"><span class="dock-logo"><Logo /></span></header>
        <div class="dock-body"><h1>{t.w[it.fault]}</h1></div>
        <nav class="dock-hands">
          {it.fault === 'newer' && <Tap look="main" onClick={() => location.reload()}>{t.w.reload}</Tap>}
          <Tap onClick={() => onProgram(null)}>{t.put(t.w.program, NAME)}</Tap>
        </nav>
      </div>
    </div>
  )
}

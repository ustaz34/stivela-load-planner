// Parts of the program that load when they are first opened.
import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { strings } from '../i18n'
import { toast } from '../state/ui'

const words = strings({
  tr: { loading: 'Açılıyor', failed: 'Bu bölüm açılamadı. Sayfayı yenileyip yeniden deneyin.', reload: 'Yenile', offline: 'İnternet bağlantısı yok. Bu bölüm ilk açılışında bağlantı ister.' },
  en: { loading: 'Opening', failed: 'This part could not be opened. Reload the page and try again.', reload: 'Reload', offline: 'There is no internet connection. This part needs one when it is first opened.' },
  de: { loading: 'Wird geöffnet', failed: 'Dieser Teil konnte nicht geöffnet werden. Bitte die Seite neu laden.', reload: 'Neu laden', offline: 'Keine Internetverbindung. Dieser Teil braucht sie beim ersten Öffnen.' },
})
const reason = () => (navigator.onLine ? words().failed : words().offline)
/** Says that a part did not come. After an update this is the usual case: the parts of the old
 *  page are gone, and a reload brings the new ones. */
export const sorry = () => toast(reason(), { tone: 'error', time: 20000, action: navigator.onLine ? { label: words().reload, run: () => location.reload() } : undefined })

export type Loader = () => Promise<{ default: ComponentType<any> }>
const loaded = new Map<Loader, ComponentType<any>>()

export function Lazy({ load, props }: { load: Loader; props?: { onClose?: () => void; [more: string]: unknown } }) {
  const [, redraw] = useState(0)
  const [failed, setFailed] = useState(false)
  const Part = loaded.get(load)
  useEffect(() => {
    if (loaded.has(load)) return
    let here = true
    load().then(m => { loaded.set(load, m.default); if (here) redraw(n => n + 1) }, e => {
      console.error(e)
      if (!here) return
      setFailed(true)
      // A dialog that never opened has no place to say so.
      if (props?.onClose) { props.onClose(); sorry() }
    })
    return () => { here = false }
  }, [load])
  if (Part) return <Part {...props} />
  return <p class="panel-empty" role="status">{failed ? reason() : words().loading}</p>
}

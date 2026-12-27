// Keeps the program usable without internet where browser and address allow it: a service
// worker holds all files of a version (tools/sw.js). A newer version waits until its user
// agrees, so nothing changes in the middle of work.
import { signal } from '@preact/signals'
import { strings } from './i18n'
import { toast } from './state/ui'

const words = strings({
  tr: { newer: 'Yeni sürüm hazır. Yenileyince açılır, çalışmanız kaybolmaz.', reload: 'Yenile', file: 'Bu dosya açılamadı.' },
  en: { newer: 'A new version is ready. It opens after a reload; your work is kept.', reload: 'Reload', file: 'This file could not be opened.' },
  de: { newer: 'Eine neue Version ist bereit. Sie öffnet sich nach dem Neuladen; Ihre Arbeit bleibt erhalten.', reload: 'Neu laden', file: 'Diese Datei konnte nicht geöffnet werden.' },
})

/** Installs the program like any other one. Null while the browser does not offer it. */
export const install = signal<(() => Promise<void>) | null>(null)

interface Offer extends Event { prompt: () => Promise<unknown> }
interface Launch { files?: { getFile: () => Promise<File> }[] }

export function startOffline() {
  // Pages inside other pages own no address that could be kept.
  if (!import.meta.env.PROD || import.meta.env.MODE === 'page' || !isSecureContext || top !== self || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    install.value = async () => { install.value = null; await (e as Offer).prompt() }
  })
  addEventListener('appinstalled', () => { install.value = null })

  let agreed = false
  sw.addEventListener('controllerchange', () => { if (agreed) location.reload() })
  const tell = (w: ServiceWorker) => {
    if (sw.controller) toast(words().newer, { time: 30 * 60e3, action: { label: words().reload, run: () => { agreed = true; w.postMessage('now') } } })
  }
  // The very first version has nobody to ask. Safari reports it as installed only after it has
  // taken over the page, so it does not count that somebody is in charge by then.
  const first = !sw.controller
  sw.register(new URL('sw.js', document.baseURI), { scope: new URL('./', document.baseURI).pathname }).then(r => {
    let known = !first
    const seen = new Set<ServiceWorker>()
    const watch = (w: ServiceWorker | null) => {
      if (!w || seen.has(w)) return
      seen.add(w)
      const newer = known
      known = true
      if (!newer) return
      if (w.state === 'installed') tell(w)
      else w.addEventListener('statechange', () => { if (w.state === 'installed') tell(w) })
    }
    const look = () => {
      watch(r.waiting)
      watch(r.installing)
      known ||= !!r.active
    }
    look()
    r.addEventListener('updatefound', look)
    // A version that Safari finds while it answers here is announced by nothing.
    setTimeout(look, 10e3)
    // Offices leave the page open for days.
    setInterval(() => { r.update().then(look, () => {}) }, 4 * 3600e3)
  }, console.warn)

  // An installed program is also started by a double click on one of its files.
  const launches = (globalThis as { launchQueue?: { setConsumer: (f: (l: Launch) => void) => void } }).launchQueue
  launches?.setConsumer(async l => {
    const file = await l.files?.[0]?.getFile()
    if (!file) return
    const own = await import('./io/open').then(o => o.ownFile(file))
    if (own) await own.open()
    else toast(words().file, { tone: 'error' })
  })
}

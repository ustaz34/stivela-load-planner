// After a new version of the site has been uploaded, a page that was open before asks for
// files that are gone. It then loads itself anew, by itself once: a mark in the tab keeps it
// from going on for ever, and a failure soon after is only said.
import { SLUG } from '../brand'
import type { Lang } from '../i18n'

const MARK = `${SLUG}.anew`
/** Longer than a page takes to load and fail once more. */
const SOON = 5 * 60e3
/** Within this time after loading anew, the page says why. */
const FRESH = 60e3

const WORDS: Record<Lang, { again: string; failed: string; reload: string; ok: string }> = {
  tr: { again: 'Sayfa yeniden yüklendi. Yazdıklarınızı kontrol edip bir daha deneyin.', failed: 'Bu bölüm yüklenemedi. Bağlantınızı kontrol edip sayfayı yenileyin.', reload: 'Yenile', ok: 'Tamam' },
  en: { again: 'The page was loaded again. Check what you had typed and try once more.', failed: 'This part could not be loaded. Check your connection and reload the page.', reload: 'Reload', ok: 'OK' },
  de: { again: 'Die Seite wurde neu geladen. Bitte Ihre Eingaben prüfen und noch einmal versuchen.', failed: 'Dieser Teil konnte nicht geladen werden. Bitte die Verbindung prüfen und die Seite neu laden.', reload: 'Neu laden', ok: 'OK' },
}
const words = () => WORDS[document.documentElement.lang as Lang] ?? WORDS.tr

/** `typed`: the visitor had done something on the page, which loading anew takes away. */
interface Mark { at: number; typed: boolean }

/** Throws where the browser allows no storage. */
const read = (): Mark | null => JSON.parse(sessionStorage.getItem(MARK) ?? 'null')
const write = (m: Mark) => sessionStorage.setItem(MARK, JSON.stringify(m))

let box: HTMLElement | null = null
/** A message of its own: the parts that show messages may be the ones that did not come. */
function say(kind: 'plain' | 'error', text: string, label: string, act: () => void) {
  box?.remove()
  box = document.body.appendChild(document.createElement('div'))
  box.className = 'toasts anew'
  box.setAttribute('role', 'alert')
  const line = box.appendChild(document.createElement('div'))
  line.className = `toast ${kind}`
  line.append(text)
  const button = line.appendChild(document.createElement('button'))
  button.type = 'button'
  button.textContent = label
  button.onclick = act
}

let going = false
addEventListener('vite:preloadError', () => {
  if (going) return
  const failed = () => { going = false; say('error', words().failed, words().reload, () => location.reload()) }
  try {
    const last = read()
    if (last && Date.now() - last.at < SOON) return failed()
  } catch { return failed() }
  going = true
  // Without the server, loading anew would leave the browser's own page in place of this one.
  fetch(location.href, { method: 'HEAD', cache: 'no-store' }).then(r => {
    if (!r.ok) return failed()
    try { write({ at: Date.now(), typed: navigator.userActivation?.hasBeenActive ?? false }) } catch { return failed() }
    location.reload()
  }, failed)
})

try {
  const last = read()
  if (last?.typed && Date.now() - last.at < FRESH) {
    write({ ...last, typed: false })
    say('plain', words().again, words().ok, () => box?.remove())
  }
} catch { /* no storage: nothing was marked */ }

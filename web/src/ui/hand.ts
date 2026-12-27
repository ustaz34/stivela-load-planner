// Hands a file over from a button and says so when that did not work.
import { strings } from '../i18n'
import { save } from '../io/save'
import { toast } from '../state/ui'

const words = strings({
  tr: { unsaved: 'Dosya kaydedilemedi. Diskte yer olup olmadığına bakıp yeniden deneyin.' },
  en: { unsaved: 'The file could not be saved. Check that there is room on the disk and try again.' },
  de: { unsaved: 'Die Datei konnte nicht gespeichert werden. Prüfen Sie, ob auf dem Datenträger Platz ist, und versuchen Sie es noch einmal.' },
})

/** True when it did. */
export const hand = (...file: Parameters<typeof save>) => save(...file).then(() => true, e => {
  console.error(e)
  toast(words().unsaved, { tone: 'error' })
  return false
})

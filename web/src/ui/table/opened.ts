// What is said after another shipment was opened, and what became of the one before.
import { strings } from '../../i18n'
import type { Left } from '../../io/library'
import { undo } from '../../state/doc'
import { chosen, chosenGroup, toast } from '../../state/ui'

const words = strings({
  tr: { undo: 'Geri al', draft: 'Önceki sevkiyat, “Dosyalar” altında taslak olarak duruyor.', lost: 'Önceki sevkiyat saklanamadı, ona yalnızca “Geri al” ile dönebilirsiniz.' },
  en: { undo: 'Undo', draft: 'The shipment before it is kept as a draft under “Files”.', lost: 'The shipment before it could not be kept; only “Undo” leads back to it.' },
  de: { undo: 'Rückgängig', draft: 'Die vorige Sendung liegt als Entwurf unter „Dateien“.', lost: 'Die vorige Sendung konnte nicht aufbewahrt werden; nur „Rückgängig“ führt zu ihr zurück.' },
})

export function opened(text: string, { draft, lost }: Left) {
  const w = words()
  chosen.value = chosenGroup.value = null
  toast(draft ? `${text}. ${w.draft}` : lost ? `${text}. ${w.lost}` : text, { action: { label: w.undo, run: undo }, ...(lost ? { tone: 'error', time: 20000 } : {}) })
}

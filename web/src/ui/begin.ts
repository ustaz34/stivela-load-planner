// From the sample to a shipment of one's own.
import { strings } from '../i18n'
import { doc, newGoods } from '../state/doc'
import { chosen, tab } from '../state/ui'
import { sorry } from './lazy'

const words = strings({
  tr: { begun: 'Boş sevkiyat açıldı' },
  en: { begun: 'An empty shipment is open' },
  de: { begun: 'Eine leere Sendung ist geöffnet' },
})

let under: Promise<void> | null = null
/** An empty shipment whose first row is open to be filled in. One «undo» leads back. A second
 *  press while it is on its way changes nothing. */
export const beginEmpty = () => (under ??= begin().catch(e => { console.error(e); sorry() }).finally(() => { under = null }))

async function begin() {
  const [{ fresh, swap }, { opened }] = await Promise.all([import('../io/library'), import('./table/opened')])
  const first = newGoods([])
  const left = await swap({ ...fresh(doc.peek()), items: [first] })
  opened(words().begun, left)
  chosen.value = first.id
  // On a phone the goods have a tab of their own; elsewhere they always stand on the left.
  if (matchMedia(NARROW).matches) tab.value = 'goods'
}

/** One column, as in styles/app.css. */
export const NARROW = '(max-width: 860px), (orientation: landscape) and (max-height: 500px)'

// Rows of a table pasted from a spreadsheet, read the way the program reads it. Fetched only
// when something is pasted.
import { gather } from '../../../io/detect'
import { lists, read } from '../../../io/lists'
import { copied } from '../../../io/xlsx'
import type { Row } from './count'

/** The rows, and whether the weight of a line was taken for that of all its pieces together
 *  though its heading does not say so. */
export function tableOf(text: string, html = ''): { rows: Row[]; divided: boolean } {
  const list = lists(copied(text, html)[0])[0], { rows, notes } = gather(list.grid, read(list))
  return {
    rows: rows.flatMap(({ good: g }) => (g ? [{ size: g.size.map(Math.round) as Row['size'], qty: g.qty, weight: g.weight }] : [])),
    divided: notes.some(n => n.code === 'totalGuess'),
  }
}

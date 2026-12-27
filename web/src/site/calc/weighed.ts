// Goods may be written down without a weight. Their sum is then less than the whole, and a
// forwarder who is sent it has to see that.
import { kg } from '../../format'

export type Weighed = 'all' | 'some' | 'none'

export function weighed(rows: { weight: number }[]): Weighed {
  const known = rows.filter(r => r.weight > 0).length
  return known === rows.length ? 'all' : known ? 'some' : 'none'
}

/** The sum as it may be written: "6.000 kg", "en az 6.000 kg" or `none`. */
export const massOf = (known: Weighed, sum: number, none: string) => (known === 'none' ? none : `${known === 'some' ? 'en az ' : ''}${kg(sum)}`)

// A supplier's list has the same columns next week. What the user corrected is kept with the
// words of the heading, and the next list with the same heading is read that way.
import { hash } from '../state/memory'
import { keep, kept } from '../state/storage'
import { fold, hasSize, hasWeight, type Column, type Decimal, type Role, type Setup, type Value } from './detect'

interface Habit {
  /** The words of the heading, and how many rows they fill. */
  head: string
  deep: number
  /** The user pointed at the heading, because the program had taken another row for it. */
  moved?: boolean
  /** All columns in use. A unit that was only guessed is guessed again. */
  columns: [at: number, role: Role, unit?: Column['unit']][]
  decimal?: Decimal
}
const MOST = 60

const habits = () => { const h = kept<Habit[]>('tables'); return Array.isArray(h) ? h.filter(x => Array.isArray(x?.columns)) : [] }

/** Nothing for a heading with too few words to know it again. */
function headOf(rows: Value[][], heading: number[]): string {
  const cells = heading.map(r => (rows[r] ?? []).map(v => (typeof v === 'string' ? fold(v).replace(/\s+/g, ' ').trim() : String(v ?? ''))))
  return cells.flat().filter(Boolean).length < 3 ? '' : hash(cells.map(c => c.join('|').replace(/\|+$/, '')).join('\n'))
}

const alike = (a: Setup, b: Setup) => a.decimal === b.decimal && a.columns.every((c, i) => c.role === b.columns[i]?.role && c.unit === b.columns[i].unit)

/** Where a heading stands that the user once had to point at. */
export function pointedAt(rows: Value[][]): number | undefined {
  const all = habits().filter(h => h.moved)
  for (let r = 0; all.length && r < Math.min(rows.length, 40); r++) if (all.some(h => h.head === headOf(rows, Array.from({ length: h.deep }, (_, k) => r + k)))) return r
}

/** The setup of the last list with this heading; null when there was none or it is the same. */
export function recall(rows: Value[][], own: Setup): Setup | null {
  const head = headOf(rows, own.heading), h = head ? habits().find(x => x.head === head) : undefined
  if (!h) return null
  const size = own.columns.find(c => hasSize(c.role))
  const columns = own.columns.map((c, i): Column => {
    const [, role, unit] = h.columns.find(x => x[0] === i) ?? [i, 'skip' as const]
    if (role === c.role) return unit || hasWeight(role) ? { ...c, unit: unit ?? c.unit, guessed: undefined } : c
    return { role, ...(unit ? { unit } : hasSize(role) ? { unit: size?.unit ?? 'cm', guessed: true } : hasWeight(role) ? { unit: 'kg' as const } : {}) }
  })
  const setup = { ...own, columns, decimal: h.decimal ?? own.decimal }
  // Whether a weight is that of one piece or of the row is not in doubt any more.
  return alike(setup, own) && !own.columns.some(c => c.guessed && hasWeight(c.role)) ? null : setup
}

/** Keeps what the user changed, or forgets it when the program's own reading was taken. */
export function remember(rows: Value[][], own: Setup, taken: Setup, moved: boolean) {
  const head = headOf(rows, taken.heading), all = habits(), others = all.filter(h => h.head !== head)
  if (!head) return
  if (moved || !alike(own, taken)) others.push({
    head, deep: taken.heading.length, ...(moved ? { moved } : {}), ...(taken.decimal !== own.decimal ? { decimal: taken.decimal } : {}),
    columns: taken.columns.flatMap((c, i): Habit['columns'] => (c.role === 'skip' ? [] : [c.unit && !(c.guessed && hasSize(c.role)) ? [i, c.role, c.unit] : [i, c.role]])),
  })
  else if (others.length === all.length) return
  keep('tables', others.slice(-MOST))
}

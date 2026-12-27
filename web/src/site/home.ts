// What the opening page takes from the other pages of its language. It is worked out while the
// site is built and travels to the browser with the page: a page that does not exist gets no
// link.
import type { Lang } from '../i18n'
import { pathOf, type Sheet } from './sheet'

export interface Home {
  /** Address from the root of the page that lists the calculators; missing where there is none. */
  list?: string
  /** The calculators themselves. */
  tools: { path: string; name: string; line?: string }[]
}

export function homeOf(lang: Lang, sheets: Sheet[]): Home {
  const tools = sheets.filter(s => !s.hidden && s.group === 'tool')
  const home: Home = { tools: tools.filter(s => s.order > 0).map(s => ({ path: pathOf(lang, s.path), name: s.name, line: s.line })) }
  const list = tools.find(s => s.order === 0)
  if (list) home.list = pathOf(lang, list.path)
  return home
}

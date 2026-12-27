// One page of the site besides the opening page. Every folder in pages/ holds one:
//   page.tsx     export default { tr: { path, title, … , Body } } satisfies Sheets
//   island.tsx   the part that calculates in the browser, if there is one (island.tsx here)
//   style.css    rules only this page needs; linked by itself, never imported
import type { FunctionComponent } from 'preact'
import type { Lang } from '../i18n'

export interface Sheet {
  /** Folder below the root, without slashes: 'tira-kac-palet-sigar'. What people type into a
   *  search, in small letters without ç, ğ, ı, ö, ş, ü. Never changed once it is published. */
  path: string
  /** For the tab and for search results, at most 60 characters. */
  title: string
  /** For search results, 70 to 155 characters. */
  about: string
  /** Short name in lists of links. */
  name: string
  /** One sentence below the name in the list of calculators. */
  line?: string
  /** tool: a calculator. paper: what has to be known about the site. */
  group: 'tool' | 'paper'
  /** Place among its group, smallest first. */
  order: number
  /** Not for search engines. */
  hidden?: boolean
  /** Questions with their answers, shown at the end and handed to search engines. */
  asked?: [question: string, answer: string][]
  /** `sheets` are all pages in the language of this one. */
  Body: FunctionComponent<{ sheets: Sheet[] }>
}

export type Sheets = Partial<Record<Lang, Sheet>>

/** Turkish stands at the root, the other languages in a folder of their own. */
export const pathOf = (lang: Lang, path = '') => [lang === 'tr' ? '' : lang, path].filter(Boolean).join('/')

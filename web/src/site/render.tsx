// Writes the pages of the site as plain HTML while it is built (tools/site.mjs): what search
// engines read, and what is on the screen before any script has started.
import { renderToString } from 'preact-render-to-string'
import { LICENCE, NAME, SOURCE } from '../brand'
import { lang, type Lang } from '../i18n'
import { ADDRESS } from './config'
import { Article } from './article'
import { filmFiles, LENGTH, MADE } from './film'
import { homeOf } from './home'
import { pathOf, type Sheet, type Sheets } from './sheet'
import { Shell } from './shell'
import { Still } from './still'
import { standAt, upFrom } from './to'
import { words } from './words'

// A page may write numbers into its texts as soon as it is read. Node would write them the
// English way, so the language comes first and the pages after it.
lang.value = 'tr'
const found = import.meta.glob<{ default: Sheets }>('./pages/*/page.tsx')
const folders = await Promise.all(Object.entries(found).map(async ([file, read]) => ({ folder: file.split('/').at(-2)!, sheets: (await read()).default })))
const ORDER = { tool: 0, paper: 1 }
const inLang = (l: Lang) => folders.flatMap(f => f.sheets[l] ?? []).toSorted((a, b) => ORDER[a.group] - ORDER[b.group] || a.order - b.order)

export interface Page {
  /** Folder below the root; '' for the opening page. */
  path: string
  /** The way from the page to the root. */
  up: string
  lang: Lang
  title: string
  about: string
  hidden: boolean
  /** Folder in pages/, whose style and script belong to the page; null for the opening page. */
  folder: string | null
  /** The same page in all languages, itself among them. */
  langs: Partial<Record<Lang, string>>
  body: string
  /** For search engines, schema.org. */
  facts: object[]
}

/** The way up from the page for addresses that do not exist. It is shown at any depth, so it
 *  cannot be relative: the folder of the site's address, or the root without one. */
const ROOT = URL.canParse(ADDRESS) ? new URL(`${ADDRESS}/`).pathname : '/'

/** Schema.org wants whole addresses. */
const whole = (path: string) => (ADDRESS ? `${ADDRESS}/${path ? `${path}/` : ''}` : undefined)

function homeFacts(): object[] {
  const w = words()
  return [{
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: NAME, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: ['tr', 'en', 'de'],
    description: w.hero.text, url: whole(pathOf(lang.value)),
    license: LICENCE.text, sameAs: SOURCE,
  }, ...(ADDRESS ? [{
    '@context': 'https://schema.org', '@type': 'VideoObject', name: w.film.title, description: w.film.text, inLanguage: lang.value, uploadDate: MADE, duration: `PT${LENGTH}S`,
    contentUrl: `${ADDRESS}/${filmFiles(lang.value).large}`, thumbnailUrl: `${ADDRESS}/${filmFiles(lang.value).still}`,
  }] : [])]
}

const factsOf = (s: Sheet): object[] => [
  ...(s.group === 'tool' && s.order ? [{ '@context': 'https://schema.org', '@type': 'WebApplication', name: s.name, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: lang.value, description: s.about, url: whole(pathOf(lang.value, s.path)), license: LICENCE.text }] : []),
  ...(s.asked?.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: s.asked.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) }] : []),
]

/** All pages. `file` is what a folder needs behind it where nobody looks for its index.html. */
export function pages(file = ''): Page[] {
  const all: Page[] = []
  const draw = (l: Lang, folder: string | null, sheet: Sheet | null, langs: Page['langs']) => {
    lang.value = l
    const path = langs[l]!, others = Object.fromEntries(Object.entries(langs).filter(([k]) => k !== l)), w = words()
    const up = path === '404' ? ROOT : upFrom(path)
    standAt(up, file)
    const home = sheet ? null : homeOf(l, inLang(l))
    const body = renderToString(<Shell sheets={inLang(l)} others={others} here={sheet?.path ?? ''}>{sheet ? <Article sheet={sheet} sheets={inLang(l)} /> : <div id="site" data-home={JSON.stringify(home)}><Still home={home!} /></div>}</Shell>)
    all.push({ path, up, lang: l, title: sheet ? `${sheet.title} | ${NAME}` : w.title, about: sheet?.about ?? w.about, hidden: !!sheet?.hidden, folder, langs, body, facts: sheet ? factsOf(sheet) : homeFacts() })
  }
  const languages: Lang[] = ['tr', 'en', 'de']
  const home = Object.fromEntries(languages.map(l => [l, pathOf(l)]))
  for (const l of languages) draw(l, null, null, home)
  for (const { folder, sheets } of folders) {
    const langs = Object.fromEntries((Object.entries(sheets) as [Lang, Sheet][]).map(([l, s]) => [l, pathOf(l, s.path)]))
    for (const [l, s] of Object.entries(sheets) as [Lang, Sheet][]) draw(l, folder, s, langs)
  }
  return all
}

export { ADDRESS, NAME }
export { samples } from './sample'

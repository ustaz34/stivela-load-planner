// What stands around every page of the site: bar, menu and foot. Drawn once, while the site
// is built; nothing in here waits for a script.
import type { ComponentChildren } from 'preact'
import { SOURCE } from '../brand'
import { LANGS, lang, strings, type Lang } from '../i18n'
import { Icon } from '../ui/icons'
import { Logo } from '../ui/logo'
import { pathOf, type Sheet } from './sheet'
import { beside, program, to } from './to'

const words = strings({
  tr: {
    skip: 'İçeriğe geç', menu: 'Menü', pages: 'Sayfalar', language: 'Dil', open: 'Programı aç', openShort: 'Aç',
    how: 'Nasıl çalışır', ask: 'Sorular', code: 'Kaynak kodu', tools: 'Hesaplar', papers: 'Bilgi',
    aid: 'Hesaplar yalnız yardımcıdır; yükleme ve bağlamadan sorumlu kişinin denetiminin yerini tutmaz.',
    source: 'Açık kaynak parçaların lisansları programın “Hakkında” bölümündedir.',
  },
  en: {
    skip: 'Skip to content', menu: 'Menu', pages: 'Pages', language: 'Language', open: 'Open the program', openShort: 'Open',
    how: 'How it works', ask: 'Questions', code: 'Source code', tools: 'Calculators', papers: 'Information',
    aid: 'All calculations are an aid. They do not replace the check by the person responsible for loading and securing.',
    source: 'The licences of open source parts are in the program under “About”.',
  },
  de: {
    skip: 'Zum Inhalt', menu: 'Menü', pages: 'Seiten', language: 'Sprache', open: 'Programm öffnen', openShort: 'Öffnen',
    how: 'So funktioniert es', ask: 'Fragen', code: 'Quellcode', tools: 'Rechner', papers: 'Angaben',
    aid: 'Alle Berechnungen sind eine Hilfe. Sie ersetzen nicht die Prüfung durch die für Beladung und Sicherung verantwortliche Person.',
    source: 'Die Lizenzen der Open-Source-Teile stehen im Programm unter „Über“.',
  },
})

export interface Around {
  /** Every page in the language of this one, in its order. */
  sheets: Sheet[]
  /** This page in other languages: address from the root. */
  others: Partial<Record<Lang, string>>
  /** Folder of this page; '' for the opening page. */
  here: string
}

export function Shell({ sheets, others, here, children }: Around & { children: ComponentChildren }) {
  const w = words(), l = lang.value, home = here === ''
  const link = (s: Sheet) => <a key={s.path} href={to(pathOf(l, s.path))} aria-current={s.path === here ? 'page' : undefined}>{s.name}</a>
  const list = sheets.find(s => s.group === 'tool' && s.order === 0)
  const nav = [
    home && <a href="#how">{w.how}</a>,
    list && link(list),
    home && <a href="#ask">{w.ask}</a>,
    <a href={SOURCE} target="_blank" rel="noopener">{w.code}</a>,
  ].filter(Boolean)
  const langs = (Object.keys(LANGS) as Lang[]).filter(k => k === l || others[k] !== undefined)
  return (
    <>
      <a class="skip" href="#main">{w.skip}</a>
      <header class="top">
        <a class="top-mark" href={home ? '#main' : to(pathOf(l))}><Logo size={36} /></a>
        <nav aria-label={w.pages}>{nav}</nav>
        {langs.length > 1 && (
          <div class="top-lang" role="group" aria-label={w.language}>
            {langs.map(k => k === l
              ? <span key={k} aria-current="true" title={LANGS[k]}>{k.toUpperCase()}</span>
              : <a key={k} href={to(others[k]!)} hreflang={k} lang={k} title={LANGS[k]}>{k.toUpperCase()}</a>)}
          </div>
        )}
        <a class="btn call" href={program()} {...beside} aria-label={w.open}><span class="roomy">{w.open}</span><span class="tight">{w.openShort}</span></a>
        <details class="top-menu">
          <summary aria-label={w.menu}><Icon name="menu" size={24} /></summary>
          <div>{nav}</div>
        </details>
      </header>
      <main id="main">{children}</main>
      <Foot sheets={sheets} link={link} />
    </>
  )
}

function Foot({ sheets, link }: { sheets: Sheet[]; link: (s: Sheet) => ComponentChildren }) {
  const w = words()
  const groups = (['tool', 'paper'] as const).map(g => [g, sheets.filter(s => s.group === g && !s.hidden)] as const).filter(([, s]) => s.length)
  const titles = { tool: w.tools, paper: w.papers }
  return (
    <footer class="foot">
      <div class="sheet-in">
        {groups.map(([g, all]) => {
          // The page that lists the others stands in the heading.
          const list = all.find(s => s.order === 0), rest = all.filter(s => s !== list)
          return <nav key={g} aria-label={titles[g]}><h2>{list ? link(list) : titles[g]}</h2><ul>{rest.map(s => <li key={s.path}>{link(s)}</li>)}</ul></nav>
        })}
        <div class="foot-mark">
          <Logo size={40} />
          <p><a href={SOURCE} target="_blank" rel="noopener">{w.code}</a></p>
        </div>
        <div class="foot-small"><p>{w.aid}</p><p>{w.source}</p></div>
      </div>
    </footer>
  )
}

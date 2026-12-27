// The frame of every page besides the opening page: heading, content, questions, and where to
// go from here.
import { lang, strings } from '../i18n'
import { Icon } from '../ui/icons'
import { pathOf, type Sheet } from './sheet'
import { beside, program, to } from './to'

const words = strings({
  tr: { asked: 'Sık sorulanlar', more: 'Diğer hesaplar', all: 'Bütün hesaplar', try: 'Bütün yükü birlikte planlayın', text: 'Karışık koliler, birden çok durak, dingil yükü, kayış sayısı ve yükleme sırası programda tek planda çıkar. Ücretsiz deneyebilirsiniz, üyelik gerekmez.', open: 'Programı aç' },
  en: { asked: 'Common questions', more: 'Other calculators', all: 'All calculators', try: 'Plan the whole load at once', text: 'Mixed cartons, several stops, axle loads, straps and the loading order come out of the program as one plan. You can try it free of charge and without an account.', open: 'Open the program' },
  de: { asked: 'Häufige Fragen', more: 'Weitere Rechner', all: 'Alle Rechner', try: 'Die ganze Ladung auf einmal planen', text: 'Gemischte Kartons, mehrere Stopps, Achslasten, Gurte und Ladereihenfolge ergeben im Programm einen Plan. Sie können es kostenlos und ohne Konto testen.', open: 'Programm öffnen' },
})

export function Article({ sheet, sheets }: { sheet: Sheet; sheets: Sheet[] }) {
  const w = words(), tools = sheets.filter(s => s.group === 'tool' && !s.hidden)
  const list = tools.find(s => s.order === 0), rest = tools.filter(s => s.order && s.path !== sheet.path)
  return (
    <article class={`page page-${sheet.group}`}>
      <sheet.Body sheets={sheets} />
      {sheet.asked && sheet.asked.length > 0 && (
        <section class="sheet-in page-asked">
          <h2>{w.asked}</h2>
          <dl>{sheet.asked.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
        </section>
      )}
      {sheet.group === 'tool' && (
        <aside class="page-next">
          <div class="sheet-in">
            <div><h2>{w.try}</h2><p>{w.text}</p></div>
            <a class="btn" href={program()} {...beside}>{w.open}</a>
          </div>
        </aside>
      )}
      {sheet.group === 'tool' && sheet !== list && rest.length > 0 && (
        <nav class="sheet-in page-more" aria-label={w.more}>
          <h2>{w.more}</h2>
          <ul>{rest.map(s => <li key={s.path}><a href={to(pathOf(lang.value, s.path))}><b>{s.name}</b>{s.line && <span>{s.line}</span>}<Icon name="next" size={18} /></a></li>)}</ul>
          {list && <p><a href={to(pathOf(lang.value, list.path))}>{w.all}</a></p>}
        </nav>
      )}
    </article>
  )
}

// All calculators on one page.
import { lang } from '../../../i18n'
import { Icon } from '../../../ui/icons'
import { pathOf, type Sheet, type Sheets } from '../../sheet'
import { to } from '../../to'

function Body({ sheets }: { sheets: Sheet[] }) {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Yükleme hesapları</h1>
          <p>Kaç koli, kaç palet, kaç kayış, dingile kaç ton? Hesaplar tarayıcınızda yapılır, yazdıklarınız bir yere gönderilmez. Üyelik yok.</p>
        </div>
      </header>
      <div class="sheet-in prose">
        <ul class="tool-list wide">
          {sheets.filter(s => s.group === 'tool' && s.order > 0 && !s.hidden).map(s => (
            <li key={s.path}><a href={to(pathOf(lang.value, s.path))}><b>{s.name}</b>{s.line && <span>{s.line}</span>}<Icon name="next" size={18} /></a></li>
          ))}
        </ul>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'hesaplar', group: 'tool', order: 0, name: 'Hesaplar',
    title: 'TIR ve konteyner yükleme hesapları',
    about: 'Konteynere kaç koli, TIR’a kaç palet sığar; kaç spanzet gerekir, dingile kaç ton biner? Üyeliksiz, tarayıcıda çalışan yükleme hesapları.',
    Body,
  },
} satisfies Sheets

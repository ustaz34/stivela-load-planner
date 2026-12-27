// What stands at an address that does not exist.
import type { Sheets } from '../../sheet'
import { to } from '../../to'

const Body = () => (
  <>
    <header class="page-head">
      <div class="sheet-in">
        <h1>Bu adreste sayfa yok</h1>
        <p>Adres değişmiş ya da yanlış yazılmış olabilir. <a href={to('')}>Ana sayfadan</a> ya da <a href={to('hesaplar')}>hesaplardan</a> devam edebilirsiniz.</p>
        {/* A web host has one such page for the whole site, so it speaks to all visitors. */}
        <p lang="en">There is no page at this address. <a href={to('en')}>Go to the English home page</a>.</p>
        <p lang="de">Unter dieser Adresse gibt es keine Seite. <a href={to('de')}>Zur deutschen Startseite</a>.</p>
      </div>
    </header>
    {/* Paper between the blue head and the blue foot, and a way on for a thumb. */}
    <div class="sheet-in prose">
      <div class="tool-do"><a class="btn main" href={to('')}>Ana sayfa</a><a class="btn" href={to('hesaplar')}>Hesaplar</a></div>
    </div>
  </>
)

export default {
  tr: { path: '404', group: 'paper', order: 99, hidden: true, name: 'Sayfa bulunamadı', title: 'Sayfa bulunamadı', about: 'Bu adreste sayfa yok.', Body },
} satisfies Sheets

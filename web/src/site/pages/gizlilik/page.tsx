// What becomes of what a visitor types. Every statement must hold for the program and the site.
import { NAME } from '../../../brand'
import type { Sheets } from '../../sheet'

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Gizlilik</h1>
          <p>Programa ve hesaplara yazdıklarınız cihazınızdan çıkmaz. Bu sitede form, üyelik ve sayaç yoktur.</p>
        </div>
      </header>
      <div class="sheet-in prose">
        <h2>Program ve hesaplar</h2>
        <p>{NAME} ve bu sitedeki hesaplar tarayıcınızda çalışır. Yazdığınız ölçüler, listeler, müşteri adları, planlar ve raporlar hiçbir sunucuya gönderilmez.</p>
        <ul>
          <li>Kayıtlı yükleriniz, ayarlarınız ve açık ya da koyu görünüm tercihiniz tarayıcınızın kendi deposunda durur. Tarayıcı verilerini silerseniz bunlar da silinir.</li>
          <li>Planı bir bağlantıyla paylaşırsanız planın içeriği adresin # işaretinden sonraki bölümündedir; tarayıcılar bu bölümü hiçbir sunucuya göndermez. Bağlantıyı alan herkes planı görür.</li>
          <li>Çerez kullanılmaz. Başka sitelerden kod, yazı tipi ya da reklam yüklenmez.</li>
        </ul>
        <h2>Sunucunun erişim kaydı</h2>
        <p>Sayfaları sunan sunucu, her internet sitesinde olduğu gibi erişim kaydı tutabilir: IP adresiniz, saat, açtığınız sayfa ve tarayıcınızın adı. Kaydı siteyi barındıran tutar; bu yazılım ona bir şey eklemez.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'gizlilik', group: 'paper', order: 1, name: 'Gizlilik',
    title: 'Gizlilik: yazdıklarınız cihazınızda kalır',
    about: 'Programa ve hesaplara yazılanlar cihazınızdan çıkmaz. Neyin tarayıcınızda saklandığı ve sunucunun neyi kaydedebileceği.',
    Body,
  },
} satisfies Sheets

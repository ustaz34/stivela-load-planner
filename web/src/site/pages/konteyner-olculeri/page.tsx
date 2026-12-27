// "Konteyner ölçüleri": the table first, then drawings to scale and where the real figure of
// one box stands.
import { num } from '../../../format'
import { evenMost } from '../../calc/even'
import { listed } from '../../calc/fleet'
import { Across, m, Outline } from '../../calc/outline'
import type { Sheet, Sheets } from '../../sheet'
import { to } from '../../to'
import { CARTON, containers, TRITON } from './data'

const all = await containers()
const of = (id: string) => all.find(c => c.id === id)!
const c20 = of('cnt-20dc'), c40 = of('cnt-40dc'), hc = of('cnt-40hc')
const volume = (v: number) => num(v, 1, true)
/** Where the cooling unit of a 20’ reefer makes an even load miss the share on the driven axles, t. */
const reefer = num(Math.floor((await evenMost('cnt-20rf')).kg / 100) / 10, 1, true)
const box = CARTON.size.map(v => v / 10).join(' × ')
/** Calculators that follow from this page, shown when they are there. */
const NEXT = ['konteynere-kac-koli-sigar', 'konteynere-kac-palet-sigar', 'cbm-hesaplama']

function Body({ sheets }: { sheets: Sheet[] }) {
  return (
    <>
      <header class="page-head facts-head">
        <div class="sheet-in">
          <h1>Konteyner ölçüleri</h1>
          <p>İç ölçü, kapı, hacim, yük ve palet sayısı: 20’, 40’, 45’ ve soğutmalı.</p>
        </div>
      </header>
      <div class="sheet-in facts-table">
        <Across
          label="Konteyner ölçüleri tablosu"
          heads={all.map(c => ({ name: c.short, full: listed(c.id).name }))}
          rows={[
            ['İç boy, m', all.map(c => m(c.inner[0]))],
            ['İç en, m', all.map(c => m(c.inner[1]))],
            ['İç yükseklik, m', all.map(c => m(c.inner[2]))],
            ['Kapı eni, m', all.map(c => m(c.door[0]))],
            ['Kapı yüksekliği, m', all.map(c => m(c.door[1]))],
            ['Hacim, m³', all.map(c => volume(c.volume))],
            ['Dara, kg', all.map(c => num(c.tare))],
            ['En çok yük (plaka), kg', all.map(c => num(c.payload))],
            ['Türkiye karayolunda yük, kg', all.map(c => num(c.road))],
            ['Euro palet, 80 × 120', all.map(c => num(c.euro))],
            ['Sanayi paleti, 100 × 120', all.map(c => num(c.industrial))],
            [`${box} cm koli, adet`, all.map(c => num(c.cartons))],
            ['Bu kolilerin hacmi, m³', all.map(c => volume((c.cartons * CARTON.size[0] * CARTON.size[1] * CARTON.size[2]) / 1e9))],
            ['Dış boy, m', all.map(c => m(c.outer[0]))],
            ['Dış en, m', all.map(c => m(c.outer[1]))],
            ['Dış yükseklik, m', all.map(c => m(c.outer[2]))],
          ]}
        />
        <p>Paletler tek kat ve aralarında boşluk bırakılmadan, koliler {num(CARTON.weight)} kg, dik ve paletsiz olarak sayıldı.</p>
        <div class="tool-do">{sheets.filter(s => NEXT.includes(s.path)).toSorted((a, b) => NEXT.indexOf(a.path) - NEXT.indexOf(b.path)).map((s, i) => <a key={s.path} class={i ? 'btn' : 'btn main'} href={to(s.path)}>{s.name}</a>)}</div>
      </div>
      <div class="sheet-in prose">
        <h2>Ölçekli çizim</h2>
        <p>Üstte yandan, altta kapıdan bakış. Kesik çizgi kapı açıklığıdır. Bütün çizimler aynı ölçektedir, sayılar iç ölçüdür.</p>
        <div class="wide outlines">{all.slice(0, 5).map(c => <Outline key={c.id} name={listed(c.id).name} inner={c.inner} door={c.door} />)}</div>

        <h2>Gerçek ölçü ve ağırlık nerede yazar?</h2>
        <p>
          Dara ve en çok brüt ağırlık konteynerin kapısında yazar (TARE, MAX GROSS), çoğunda iç hacim de (CU.CAP). Sol kapıdaki CSC
          plakası en çok brüt ağırlığı gösterir. İç boy, en ve yükseklik plakada yoktur; hesapta yalnız birkaç santim pay kalıyorsa boş konteyneri ölçün.
        </p>
        <p>Tablodaki iç ölçüler, üretici ve armatör belgelerindeki en küçük değerlerdir. Belgeler arasında şu farklar görülür:</p>
        <ul>
          <li>20’: başka bir üreticinin konteynerinde dara {num(c20.tare)} yerine 2.100 kg, iç yükseklik {m(c20.inner[2])} yerine 2,393 m.</li>
          <li>45’ PW: iç boy {m(of('cnt-45hcpw').inner[0])} ile 13,555 m arasında değişir.</li>
          <li>20’ soğutmalı: iç yükseklik {m(of('cnt-20rf').inner[2])} ya da 2,276 m, dara {num(of('cnt-20rf').tare)} ya da 2.830 kg.</li>
        </ul>

        <h2>Plakada yazan yük karayoluna neden çıkamaz?</h2>
        <p>
          Türkiye’de beş ve daha çok dingilli katarın toplam ağırlığı en çok 40 t olabilir. Çekici, şasi ve boş konteyner düşülünce 40’ konteynerin
          yüküne yaklaşık {num(c40.road / 1000, 1)} t kalır; plakadaki {num(c40.payload / 1000, 1)} t deniz taşımasında geçerlidir. Tablodaki karayolu değeri 4×2
          çekici (DAF XF) ve üç dingilli konteyner şasisiyle hesaplandı; daha ağır bir çekiciyle yaklaşık 1 t azalır. Üç dingilli çekiciyle
          40’ ISO konteyner taşınıyorsa sınır 44 t’dur.
        </p>
        <p>
          20’ soğutmalıda soğutma ünitesi öndedir, bu yüzden yükleme alanı kapıya daha yakındır. Tabana eşit yayılan yük {reefer} t’u geçerse çeker dingile toplam
          ağırlığın %25’inden azı biner. Program bunu dingil uyarısı olarak yazar.
        </p>
        <p>
          Araç yüksekliği yükle birlikte 4,00 m’yi geçemez. HC konteynerin dış yüksekliği {m(hc.outer[2])} m’dir; şasinin konteyneri taşıyan
          yüzeyi yerden en çok {num((4000 - hc.outer[2]) / 1000, 2)} m yüksekte olmalıdır.
        </p>
        <p class="sources">
          Kaynaklar: iç ölçü ve ağırlıklar <a href="https://www.textainer.com/equipment/dry-freight" rel="noopener">Textainer</a>,{' '}
          <a href="https://www.one-line.com/en/container-information" rel="noopener">ONE</a> ve{' '}
          <a href="https://seacoglobal.com/?p=942" rel="noopener">Seaco</a> belgeleri; dış ölçü ve karşılaştırma{' '}
          <a href={TRITON} rel="noopener">Triton</a>; CSC plakası <a href="https://www.wnti.co.uk/wp-content/uploads/2021/03/How-to-interpret-the-information-displayed-on-the-CSC-plate-of-an-ISO-general-purpose-container-final.pdf" rel="noopener">WNTI bilgi notu</a>;{' '}
          ağırlık ve yükseklik sınırı <a href="https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik/7.5.8182.pdf" rel="noopener">Karayolları Trafik Yönetmeliği m.128</a>. Aralık 2026’da okundu.
        </p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'konteyner-olculeri', group: 'tool', order: 20, name: 'Konteyner ölçüleri',
    line: '20’, 40’, HC, 45’ ve soğutmalı konteynerin iç ölçüsü, kapısı, hacmi, yükü.',
    title: 'Konteyner ölçüleri: 20’, 40’, 40’ HC iç ölçü ve m³',
    about: '20’, 40’, 40’ HC, 45’ ve soğutmalı konteynerin iç ölçüsü, kapı ölçüsü, m³ hacmi, darası, taşıyacağı yük ve alacağı palet sayısı.',
    // Numbers are written when the page is drawn: only then is the language of the page set.
    get asked(): [string, string][] {
      return [
      ['20’lik konteynerin iç ölçüsü nedir?', `İç boy ${m(c20.inner[0])} m, en ${m(c20.inner[1])} m, yükseklik ${m(c20.inner[2])} m. Kapı ${m(c20.door[0])} × ${m(c20.door[1])} m, hacim ${volume(c20.volume)} m³.`],
      ['40’lık konteyner kaç m³?', `Standart 40’ konteyner ${volume(c40.volume)} m³, 40’ yüksek (HC) konteyner ${volume(hc.volume)} m³’tür. Koliler bu hacmin hepsini dolduramaz: ${box} cm koliden 40’ konteynere ${num(c40.cartons)} adet sığar.`],
      ['40’ HC ile standart 40’ konteynerin farkı nedir?', `Boy ve en aynıdır. HC ${num((hc.inner[2] - c40.inner[2]) / 10, 1)} cm daha yüksektir: iç yükseklik ${m(hc.inner[2])} m, kapı yüksekliği ${m(hc.door[1])} m.`],
      ['20’lik ve 40’lık konteyner kaç palet alır?', `Tek kat istifte, paletlerin arasında boşluk bırakılmazsa 20’ konteyner ${num(c20.euro)} euro palet ya da ${num(c20.industrial)} sanayi paleti, 40’ konteyner ${num(c40.euro)} euro palet ya da ${num(c40.industrial)} sanayi paleti alır.`],
      ['40’lık konteyner kaç ton yük alır?', `Plakada ${num(c40.payload)} kg yazar. Türkiye karayolunda 40 t sınırı nedeniyle yaklaşık ${num(c40.road)} kg yüklenebilir; bu, çekicinin ve şasinin ağırlığına göre değişir.`],
      ]
    },
    Body,
  },
} satisfies Sheets

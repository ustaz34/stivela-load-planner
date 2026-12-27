// "LDM hesaplama": the formula for many rows of goods, the length they really take up in a
// curtainsider, and what a haulier charges by. Numbers are worked out while the site is built.
import { cm, metres, num } from '../../../format'
import { now } from '../../calc/now'
import { Island } from '../../island'
import type { Sheet, Sheets } from '../../sheet'
import { to } from '../../to'
import { alone, FIRST, floor, ldmOf, sum, WIDE, type Row } from './count'
import Ldm from './island'

const told = await alone(FIRST.rows[0], now)
const wide = await alone(WIDE, now)

const pallet = (length: number, width: number, part: Partial<Row> = {}): Row => ({ length, width, height: null, weight: 0, qty: 1, stack: 1, ...part })
const PALLETS = [['80 × 120 cm (euro palet)', 1200, 800], ['100 × 120 cm', 1200, 1000], ['110 × 110 cm', 1100, 1100], ['120 × 120 cm', 1200, 1200]] as const
/** The weight above which one floor spot is charged by the scales, not by the metres. */
const heavier = (r: Row, perLdm: number) => Math.round(ldmOf(r) * perLdm)
const euro = pallet(1200, 800)
const high = floor().inner[2]
const six = sum(FIRST)
const reachOf = (lay: typeof told) => lay.trailers[0].length

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>LDM hesaplama</h1>
          <p>Parça ölçülerini ve adedini yazın: yükleme metresi, ücrete esas ağırlık ve yükün dorsede gerçekten kapladığı boy çıkar.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="ldm-hesaplama" is={Ldm} ask={{ question: FIRST, told }} /></div></section>
      <div class="sheet-in prose">
        <h2>LDM nasıl hesaplanır?</h2>
        <p>
          Yükleme metresi (lademetre, LDM), yükün dorse tabanında 2,40 m’lik genişlikte kapladığı boydur. Parçanın boyu ile enini metre
          olarak çarpıp 2,4’e bölün, adetle çarpın. Parçalar üst üste konuyorsa sonucu kat sayısına bölün. Dorsenin {metres(high)} yük
          yüksekliğine sığmayan kat sayılmaz.
        </p>
        <p>
          Örnek: 6 euro palet, üst üste konmuyor. 1,20 × 0,80 ÷ 2,4 = {num(ldmOf(euro), 2, true)} ldm; altı palet {num(six.ldm, 2, true)} ldm.
          Yüklü haliyle {cm(high / 2)} cm’yi geçmeyen paletler iki kat istiflenirse {num(ldmOf({ ...euro, stack: 2 }) * 6, 2, true)} ldm olur.
        </p>

        <h2>Sık kullanılan paletlerin LDM değeri</h2>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Palet</th><th scope="col" class="n">1 kat</th><th scope="col" class="n">2 kat</th><th scope="col" class="n">10 adet</th><th scope="col" class="n">1.750 kg/ldm’de eşik</th></tr></thead>
            <tbody>
              {PALLETS.map(([name, l, w]) => {
                const r = pallet(l, w)
                return (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td class="n">{num(ldmOf(r), 2, true)}</td>
                    <td class="n">{num(ldmOf({ ...r, stack: 2 }), 2, true)}</td>
                    <td class="n">{num(ldmOf({ ...r, qty: 10 }), 2, true)}</td>
                    <td class="n">{num(heavier(r, 1750))} kg</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          Eşikten hafif palet LDM üzerinden, ağır palet tartıdaki kilo üzerinden faturalanır: euro palet {num(heavier(euro, 1750))} kg’dan hafifse
          {' '}{num(ldmOf(euro), 2, true)} ldm ödersiniz. “2 kat” sütunu yüklü yüksekliği en çok {cm(high / 2)} cm olan paletler içindir. Kendi
          nakliyecinizin katsayısını yukarıdaki alana yazabilirsiniz.
        </p>

        <h2>Formül ne zaman yanıltır?</h2>
        <p>
          Formül yükü 2,40 m genişliğe yayılmış sayar. Eni {cm(WIDE.width)} cm olan parçalar ise dorsede yan yana iki sıra konamaz: iki sıra
          {' '}{cm(2 * WIDE.width)} cm eder, dorsenin iç eni {cm(floor().inner[1])} cm’dir. {cm(WIDE.length)} × {cm(WIDE.width)} cm’lik {num(WIDE.qty)} parça için formül
          {' '}{num(ldmOf(WIDE), 2, true)} ldm der, oysa yük dorsede {metres(reachOf(wide))} yer tutar. Yük dorsede 1 m yer tutarken formül yalnız
          {' '}{num(WIDE.width / 2400, 2, true)} ldm sayar.
        </p>
        <p>
          Yanda kalan {cm(floor().inner[1] - WIDE.width)} cm’ye dar bir yük konabiliyorsa yer paylaşılır. Teklif isterken yalnız LDM rakamını vermeyin,
          parçaların ölçülerini de yazın; yoksa fiyat yükleme sırasında değişebilir.
        </p>

        <h2>TIR kaç LDM’dir?</h2>
        <p>
          13,6 m’lik tenteli dorse 13,6 ldm sayılır. 34 euro palet tam {num(sum({ ...FIRST, rows: [{ ...euro, qty: 34 }] }).ldm, 2, true)} ldm eder, ama paletler arasında pay
          bırakınca 33 palet girer: {num(ldmOf({ ...euro, qty: 33 }), 2, true)} ldm. Ayrıntısı <a href={to('tira-kac-palet-sigar')}>TIR’a kaç palet sığar</a> sayfasında.
        </p>

        <h2>LDM, m³ ve ücrete esas ağırlık</h2>
        <p>
          Nakliyeci gerçek ağırlığı, LDM’den ve hacimden hesapladığı ağırlıklarla karşılaştırır, en büyüğünü faturalar. Hafif ve hacimli yükte
          hacim, ağır yükte tartı, istiflenemeyen paletli yükte LDM belirleyici olur. Katsayılar firmadan firmaya değişir:
        </p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Kimin şartı</th><th scope="col" class="n">1 ldm</th><th scope="col" class="n">1 m³</th></tr></thead>
            <tbody>
              <tr><th scope="row"><a href="https://parsiyol.com/kullanim-kosullari" rel="noopener">Parsiyol, kullanım koşulları</a></th><td class="n">1.750 kg</td><td class="n">333 kg</td></tr>
              <tr><th scope="row"><a href="https://interlojistik.com/blog/ldm-nedir-nasil-hesaplanir" rel="noopener">İnter Lojistik</a></th><td class="n">1.750 – 1.850 kg</td><td class="n">333 kg</td></tr>
              <tr><th scope="row"><a href="https://assets.kuehne-nagel.com/f/331466/x/2cc77015ff/general-conditions-kuehne-nagel-2026.pdf" rel="noopener">Kuehne+Nagel, Hollanda 2026</a></th><td class="n">1.850 kg</td><td class="n">333 kg</td></tr>
              <tr><th scope="row"><a href="https://www.mainfreight.com/getcontentasset/3df956fe-0b7c-4119-aaca-55760359bd07/dfc3d011-8f63-43f6-9ed8-4b444333a1d0/mf-forwarding-nl-general-conditions-2025.pdf" rel="noopener">Mainfreight, Hollanda 2025, AB ülkeleri</a></th><td class="n">1.750 kg</td><td class="n">330 kg</td></tr>
              <tr><th scope="row">Aynı belge, İskandinav ülkeleri</th><td class="n">1.850 kg</td><td class="n">333 kg</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          İstifli fiyatın da koşulu olabilir: Mainfreight’ın Hollanda şartlarında üst üste konacak palet en çok 500 kg ağırlığında ve 1,20 m
          yüksekliğinde olabilir. Aynı belgede 2 ldm’yi aşan parsiyelde palet boyu ve eni 0,8, 1,2, 1,6 ya da 2,4 m’ye yukarı yuvarlanır.
          Kuehne+Nagel, ölçüsü bildirilmeyen palet için en az 0,4 ldm yazar.
        </p>

        <h2>Nakliyeciden fiyat isterken</h2>
        <ul>
          <li>Parça sayısı, her parçanın boy, en, yükseklik ve brüt ağırlığı.</li>
          <li>Parçaların üst üste konup konamayacağı, kaç kat konabileceği ve alttakinin üsttekinin ağırlığını taşıyıp taşımadığı.</li>
          <li>Hesapladığınız LDM ve m³. Katsayıyı da sorun (1 ldm kaç kg, 1 m³ kaç kg?) ve cevabı teklife yazdırın.</li>
          <li>Yükleme ve teslim adresi, hazır olacağı gün, varsa ADR sınıfı ve sıcaklık şartı, yükleme rampası ya da kuyruk liftli araç ihtiyacı.</li>
        </ul>
        <p>Birden çok çeşit yükün dorsedeki yerleşimini ve dingil yüklerini <a href={to('program')}>programda</a> görebilirsiniz.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'ldm-hesaplama', group: 'tool', order: 7, name: 'LDM hesaplama',
    line: 'Yükleme metresi, ücrete esas ağırlık ve yükün dorsede gerçekten tuttuğu boy.',
    title: 'LDM hesaplama: yükleme metresi, ücrete esas ağırlık',
    about: 'Parça ölçüsü ve adediyle LDM, hacim ve ücrete esas ağırlığı hesaplayın; yükün 13,6 m dorsede gerçekte kaç metre tuttuğunu görün.',
    // Read when the page is written: numbers take the decimal mark of the language set then.
    get asked(): Sheet['asked'] {
      return [
        ['LDM nasıl hesaplanır?', `Parçanın boyu ile enini metre olarak çarpıp 2,4’e bölün, üst üste koyuyorsanız kat sayısına da bölün, sonra adetle çarpın. 6 euro palet, üst üste konmadan: ${num(six.ldm, 2, true)} ldm.`],
        ['1 LDM kaç kg’dır?', 'Nakliyeciye göre değişir. Sık kullanılan değerler 1.750 ve 1.850 kg’dır; teklifte hangisinin geçerli olduğunu sorun.'],
        ['1 euro palet kaç LDM eder?', `${num(ldmOf(euro), 2, true)} ldm (1,20 × 0,80 ÷ 2,4). İki palet üst üste konabiliyorsa palet başına ${num(ldmOf({ ...euro, stack: 2 }), 2, true)} ldm.`],
        ['TIR kaç LDM yük alır?', `13,6 m tenteli dorse 13,6 ldm sayılır. Euro palette uygulamada 33 adet sığar, yani ${num(ldmOf({ ...euro, qty: 33 }), 2, true)} ldm.`],
        ['Karayolunda 1 m³ kaç kg sayılır?', 'Parsiyel tariflerde çoğunlukla 333 kg. Bazı şartlarda 330 kg kullanılır. Ücrete esas ağırlık, gerçek ağırlık ile hacim ve LDM ağırlığının en büyüğüdür.'],
      ]
    },
    Body,
  },
} satisfies Sheets

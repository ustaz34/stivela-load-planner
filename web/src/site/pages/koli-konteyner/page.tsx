// "Konteynere kaç koli sığar?": the calculator, counts for common cartons, and why the number
// on paper and the number on the ramp differ. Every count on the page is worked out while the
// site is built.
import { kg, metres, num, pct, size as sizeText, tonnes } from '../../../format'
import type { Vec3 } from '../../../model'
import { RULES } from '../../../data/rules'
import { listed, vehicle } from '../../calc/fleet'
import { now } from '../../calc/now'
import { tie } from '../../calc/tie'
import { Island } from '../../island'
import type { Sheets } from '../../sheet'
import { program, to } from '../../to'
import { answer, cartonOf, FIRST, fits, volumeOf, type Question } from './count'
import Cartons from './island'

const told = await answer(FIRST, now)
const plain = (size: Vec3, weight = 8): Question => ({ ...FIRST, size, weight })
const count = async (id: string, size: Vec3, weight?: number) => (await fits(now, id, plain(size, weight))).count

const COMMON: Vec3[] = [[600, 400, 400], [600, 400, 300], [500, 400, 400], [400, 300, 300], [600, 500, 500], [800, 600, 400]]
const ACROSS = [['cnt-20dc', '20’'], ['cnt-40dc', '40’'], ['cnt-40hc', '40’ HC'], ['semi-tente-136', 'TIR']] as const
const table = await Promise.all(COMMON.map(async size => ({ size, counts: await Promise.all(ACROSS.map(([id]) => count(id, size))) })))

const box = vehicle('cnt-40dc'), carton = FIRST.size, here = told.here.count
/** All cartons facing one way: what most people work out on paper. */
const rows = (l: number, w: number) => Math.floor(box.inner[0] / l) * Math.floor(box.inner[1] / w) * Math.floor(box.inner[2] / carton[2])
const oneWay = Math.max(rows(carton[0], carton[1]), rows(carton[1], carton[0]))
/** A full carton bulges: a centimetre more on every side. */
const bulged = await count('cnt-40dc', carton.map(s => s + 10) as Vec3)
const layers = (h: number) => Math.floor(box.inner[2] / h)
const lower = { height: carton[2] - 5, count: await count('cnt-40dc', [carton[0], carton[1], carton[2] - 5]) }
const heavy = await now<{ count: number; limitedByWeight: boolean }>('capacity', box, RULES, cartonOf(plain(carton, 60)))
const small20 = await count('cnt-20dc', carton), high = await count('cnt-40hc', carton)

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Konteynere kaç koli sığar?</h1>
          <p>Kolinizin ölçüsünü yazın; kaç adet sığdığını ve nasıl dizildiğini görün. Üyelik yok, yazdıklarınız bir yere gönderilmez.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="koli-konteyner" is={Cartons} ask={{ question: FIRST, told }} /></div></section>
      <div class="sheet-in prose">
        <h2>Sık kullanılan koliler</h2>
        <p>Tabloda araca tek çeşit koli, dik olarak yüklenir; ağırlık sınırı sayıyı düşürmez. TIR, 13,6 m tenteli dorsedir.</p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Koli</th>{ACROSS.map(([id, name]) => <th key={id} scope="col" class="n"><abbr title={listed(id).name}>{name}</abbr></th>)}</tr></thead>
            <tbody>{table.map(r => <tr key={r.size.join()}><th scope="row" class="size">{sizeText(r.size)}</th>{r.counts.map((c, i) => <td key={ACROSS[i][0]} class="n">{num(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>

        <h2>Sayı nasıl bulunuyor?</h2>
        <p>
          Elle hesapta bütün koliler aynı yöne dizilir: {tie(sizeText(carton))} koliden 40’ konteynere {num(oneWay)} adet çıkar. Buradaki hesap
          kolileri iki yönde dizer: bir kısmı boyuna, bir kısmı enine durur ve sayı {num(here)} olur. Yukarıdaki çizim bu dizilimi gösterir;
          rampada aynen uygulanabilir.
        </p>
        <p>
          Hesapta 40’ konteynerin iç ölçüsü {tie(`${box.inner.map(s => num(s / 1000, 3)).join(' × ')} m`)} alınır. Üreticiler arasında birkaç santim fark
          olur; üretici ve armatör belgelerindeki en küçük değer kullanılır. Konteynerin kapısında ağırlıklar yazar, iç ölçü
          yazmaz: hesapta yalnız birkaç santim pay kalıyorsa boş konteyneri ölçün.
        </p>

        <h2>Rampada neden daha az sığar?</h2>
        <ul>
          <li><b>Dolu koli şişer.</b> Aynı koli her ölçüde 1 cm büyürse {num(here)} yerine {num(bulged)} adet sığar. Boş kutunun değil, dolu kolinin ölçüsünü yazın.</li>
          <li><b>Kapı, iç yükseklikten alçaktır.</b> 40’ konteynerde iç yükseklik {metres(box.inner[2])}, kapı {metres(box.door![1])}. Kapıdan yüksek istif forkliftle giremez; son kat içeride elle dizilir.</li>
          <li><b>Ağırlık önce dolabilir.</b> Aynı koli 60 kg olsaydı {num(heavy.count)} adette dururdu: karayolunda çekici, şasi, konteyner ve yük birlikte 40 tonu geçemez; yüke yaklaşık {tonnes(box.payload)} kalır.</li>
          <li><b>Alttaki koli ezilebilir.</b> {layers(carton[2])} katlı istifte en alttaki kolinin üstünde {num(layers(carton[2]) - 1)} koli durur; 12 kg’lık kolide bu {kg((layers(carton[2]) - 1) * 12)} eder. Kutu bunu taşımıyorsa daha az kat dizin.</li>
        </ul>

        <h2>Birkaç milimetre neden bu kadar fark eder?</h2>
        <p>
          40’ konteynerin iç yüksekliği {num(box.inner[2] / 10, 1)} cm. 40 cm yüksekliğindeki koliden {layers(carton[2])} kat çıkar ve üstte
          {' '}{num((box.inner[2] - layers(carton[2]) * carton[2]) / 10, 1)} cm boş kalır. Koli {num(lower.height / 10, 1)} cm olsaydı {layers(lower.height)} kat
          sığardı: {num(here)} yerine {num(lower.count)} adet, yani {pct(lower.count / here - 1)} fazla. Koli ölçüsünü kesinleştirmeden
          önce yakın ölçüleri deneyin. Kutunun küçülüp küçülemeyeceğini ürün belirler; yeni ölçüyü ambalajcınızla konuşun.
        </p>
        <p>Koliler paletle yüklenecekse sayı değişir; önce <a href={to('palete-koli-dizme')}>palete kaç koli sığdığını</a> hesaplayın. Birden çok çeşit koliniz varsa listeyi <a href={program('#liste')}>programa</a> yapıştırın; program hepsini birlikte yerleştirir.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'konteynere-kac-koli-sigar', group: 'tool', order: 1, name: 'Konteynere kaç koli sığar?',
    line: 'Koli ölçüsünden adet, dizilim çizimi ve daha çok sığan yakın ölçüler.',
    title: 'Konteynere kaç koli sığar? Hesaplama',
    about: 'Koli ölçünüzü yazın; 20’lik, 40’lık ve HC konteynere ya da TIR’a kaç adet sığdığını dizilim çizimiyle görün. Ücretsiz, üyeliksiz hesaplama.',
    asked: [
      ['40’lık konteyner kaç koli alır?', `Koli ölçüsüne bağlıdır. 60 × 40 × 40 cm koliden standart 40’ konteynere ${num(here)}, 40’ yüksek (HC) konteynere ${num(high)} adet sığar. Kendi ölçünüzü yukarıya yazabilirsiniz.`],
      ['20’lik konteynere kaç koli sığar?', `60 × 40 × 40 cm koliden ${num(small20)} adet sığar. 20’ konteynerin iç hacmi yaklaşık ${num(volumeOf(vehicle('cnt-20dc').inner), 0)} m³, 40’ konteynerin ${num(volumeOf(box.inner), 0)} m³’tür.`],
      ['Hacmi koli hacmine bölmek yeter mi?', `Hayır. 40’ konteynerin hacmi 60 × 40 × 40 cm kolinin hacmine bölününce ${num(Math.floor(volumeOf(box.inner) / volumeOf(carton)))} çıkar, gerçekte ${num(here)} adet sığar. Fark, koliye yetmeyen kenar ve tavan boşluklarıdır.`],
      ['Koliler yan yatırılabilir mi?', 'Ürün ve kutu izin veriyorsa evet; kutuda “bu yüz yukarı” işareti varsa hayır. Yan yatan kutu üstünde daha az yük taşır. Hesapta “Koli yan yatırılabilir” kutusunu işaretlerseniz bütün yönler denenir.'],
    ],
    Body,
  },
} satisfies Sheets

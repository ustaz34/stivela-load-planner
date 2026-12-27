// "CBM hesaplama": volume and chargeable weight of a list of goods, and whether it really goes
// into a vehicle. Every figure on the page is worked out while the site is built.
import { cubic, kg, num, pct, size as sizeText } from '../../../format'
import type { Vec3 } from '../../../model'
import { RULES } from '../../../data/rules'
import type { Capacity } from '../../../state/advice'
import { listed, vehicle } from '../../calc/fleet'
import { now } from '../../calc/now'
import { planNow } from '../../calc/plan-now'
import { tie, unbroken } from '../../calc/tie'
import { Island } from '../../island'
import type { Sheets } from '../../sheet'
import { to } from '../../to'
import { AIR, charged, COURIER, FIRST, loadOf, sums, VEHICLES, volumeOf } from './count'
import Volume from './island'

const plans = VEHICLES.map(id => planNow(loadOf(FIRST, id, r => `Koli ${sizeText(r.size)}`)))
const total = sums(FIRST.rows), pays = charged(FIRST.rows, FIRST.road)
const need20 = plans[0].vehicles.length
const [big, second] = FIRST.rows
const one = (s: Vec3) => (s[0] * s[1] * s[2]) / 1e9

/** Cartons that are common, each loaded alone, upright, too light for the weight to decide. */
const USUAL: Vec3[] = [[600, 400, 400], [600, 400, 300], [500, 400, 400], [400, 300, 300], [600, 500, 500], [800, 600, 400]]
const REACHED = await Promise.all(VEHICLES.map(async id => {
  const filled = await Promise.all(USUAL.map(async size => {
    const c = await now<Capacity>('capacity', vehicle(id), RULES, { size, weight: 8, turn: 'upright', topLoad: null, floorOnly: false })
    return c.count * one(size)
  }))
  return { id, least: Math.min(...filled), most: Math.max(...filled) }
}))
const inside = (id: string) => vehicle(id).inner.map(s => num(s / 1000, 3)).join(' × ')
const ex: Vec3 = [600, 400, 400]

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>CBM (m³) hesaplama</h1>
          <p>Koli ölçülerini yazın: toplam m³, ücrete esas ağırlık ve yükün konteynere ya da TIR’a gerçekten sığıp sığmadığı çıkar.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="cbm-hesaplama" is={Volume} ask={{ question: FIRST, told: plans }} /></div></section>
      <div class="sheet-in prose">
        <h2>CBM nasıl hesaplanır?</h2>
        <p>
          CBM, metreküptür (m³). Santimetreyle ölçtüyseniz boy × en × yükseklik ÷ 1.000.000 yapın, sonra adetle çarpın. {tie(sizeText(ex))} koli
          {' '}{num(one(ex), 3)} m³ eder. Yukarıdaki örnekte bu koliden {num(big.qty)} adet {cubic(big.qty * one(big.size), 2)}, {tie(sizeText(second.size))} koliden
          {' '}{num(second.qty)} adet {cubic(second.qty * one(second.size), 2)} tutar: toplam {cubic(total.volume, 2)}. Ölçüyü dolu kolinin dışından alın; şişen koli daha çok yer tutar.
        </p>

        <h2>Ücrete esas ağırlık: hangi taşımada hangi katsayı?</h2>
        <p>Taşıyıcı, tartıdaki kilo ile hacmin kilo karşılığından büyük olanı faturalar. Hafif ve hacimli yükte büyük olan hacimdir.</p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Taşıma</th><th scope="col">Hacmin karşılığı</th><th scope="col" class="n">Örnek yük</th></tr></thead>
            <tbody>
              <tr><th scope="row">Denizyolu, parsiyel (LCL)</th><td>1 m³ = 1.000 kg; faturada W/M olarak yazılır</td><td class="n">{num(pays.sea, 2)} W/M</td></tr>
              <tr><th scope="row">Karayolu, parsiyel</th><td>1 m³ = {num(FIRST.road)} kg yaygındır; sözleşmeye göre değişir</td><td class="n">{kg(pays.road)}</td></tr>
              <tr><th scope="row">Havayolu</th><td>cm³ ÷ {num(AIR)} (1 m³ yaklaşık 167 kg); yarım kiloya yukarı yuvarlanır</td><td class="n">{kg(pays.air, 1)}</td></tr>
              <tr><th scope="row">Kurye (ekspres)</th><td>cm³ ÷ {num(COURIER)} (1 m³ = 200 kg); her koli ayrı hesaplanır</td><td class="n">{kg(pays.courier, 1)}</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          İstiflenemeyen karayolu yükünde hesap m³ yerine yükleme metresine (ldm) göre yapılır: DSV 1 ldm için 1.750 kg, DHL Freight’in Norveç
          belgesi kıta Avrupası için 1.850 kg yazıyor. Teklifinizde hangisinin kullanıldığını sorun.
        </p>
        <p class="sources">
          Kaynaklar: <a href="https://www.dhl.com/tr-tr/home/global-forwarding/freight-forwarding-egitim-merkezi/ucrete-tabi-agirlik-hesaplama.html" rel="noopener">DHL Global Forwarding, ücrete tabi ağırlık</a> (deniz, hava),{' '}
          <a href="https://www.iata.org/contentassets/e9cb5a72b88f4f68a5cfc572a50b60c9/cah801-47-en-final.pdf" rel="noopener">IATA Resolution 801</a> (hava, 6.000 cm³),{' '}
          <a href="https://dhl.com/discover/en-gb/ship-with-dhl/products-and-services/weight-and-dimensions" rel="noopener">DHL Express</a> (kurye, 5.000),{' '}
          <a href="https://www.dsv.com/fr-fr/aide/faq/poids-et-volume-de-vos-envois/calculer-poids-et-volume-envois-routiers" rel="noopener">DSV</a> (karayolu 333 kg, ldm),{' '}
          <a href="https://dhl.com/content/dam/dhl/local/no/dhl-freight/documents/pdf/no-freight-payload-calculation-en.pdf" rel="noopener">DHL Freight Norveç</a> (333 kg, ldm).
        </p>

        <h2>Hacim yetiyor görünürken yük neden sığmıyor?</h2>
        <p>
          Örnek yük {cubic(total.volume)}, {listed('cnt-20dc').name} iç hacmi {cubic(volumeOf('cnt-20dc'))}: kâğıt üstünde {pct(total.volume / volumeOf('cnt-20dc'))} doluluk.
          Program kolileri tek tek yerleştirince {num(need20)} adet 20’ konteyner gerekiyor. Koli ölçüleri aracın iç ölçülerini tam bölmez, sıraların yanında ve
          tavanda boşluk kalır. Yük hacmini araç hacmine bölmek en az kaç araç gerektiğini söyler; o kadar araca sığacağını göstermez.
        </p>
        <p>Tek çeşit koli yüklüyorsanız <a href={to('konteynere-kac-koli-sigar')}>konteynere kaç koli sığar</a> sayfasında adedi ve daha çok sığan yakın koli ölçülerini görürsünüz.</p>

        <h2>Araçların iç hacmi ve ulaşılan doluluk</h2>
        <p>“Kolilerin kapladığı” için {USUAL.map(s => tie(sizeText(s))).join('; ')} kolilerinin her biri araca tek başına, dik ve 8 kg olarak yüklendi; en düşük ve en yüksek sonuç yazılı.</p>
        <div class="scroll">
          <table class="figures cbm-holds">
            <thead><tr><th scope="col">Araç</th><th scope="col" class="cbm-size">İç ölçü, m</th><th scope="col" class="n">İç hacim</th><th scope="col" class="n">Kolilerin kapladığı</th></tr></thead>
            <tbody>
              {REACHED.map(r => (
                <tr key={r.id}>
                  <th scope="row">{unbroken(listed(r.id).name)}<small class="cbm-under">{unbroken(`${inside(r.id)} m`)}</small></th><td class="size cbm-size">{inside(r.id)}</td><td class="n">{cubic(volumeOf(r.id))}</td>
                  <td class="n">{num(r.least, 1, true)}-{cubic(r.most)}<small>{pct(r.least / volumeOf(r.id))}-{pct(r.most / volumeOf(r.id))}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Paletli yükte oran daha düşüktür: paletin kendisi yer tutar, üstünde de boş yükseklik kalır. <a href={to('palete-koli-dizme')}>Palete kaç koli sığar</a> sayfasında farkı görün.</p>

        <h2>LCL, FCL ve W/M ne demek?</h2>
        <p>
          <b>LCL</b> (parsiyel yük): malınız başka göndericilerin mallarıyla aynı konteynere konur, navlunu W/M üzerinden ödersiniz. <b>FCL</b> (tam konteyner):
          konteyner yalnız sizin malınız içindir. <b>W/M</b>: ton ve m³ sayılarından büyük olanı. LCL faturasında navluna ek olarak çıkış ve varış masrafları da
          W/M üzerinden yazılır.
        </p>
        <p>
          DHL’e göre yük 20 m³’ün altındaysa ve doğrudan LCL servisi olan bir hatta gidiyorsa LCL büyük olasılıkla FCL’den ucuzdur. Hacminiz bu sınıra
          yaklaştığında iki teklifi birden isteyin.
        </p>
        <p class="sources">Kaynak: <a href="https://www.dhl.com/tr-tr/home/global-forwarding/freight-forwarding-egitim-merkezi/lcl-oranlarinin-maliyet-etkenleri.html" rel="noopener">DHL, LCL oranlarının maliyet etkenleri</a>.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'cbm-hesaplama', group: 'tool', order: 4, name: 'CBM (m³) hesaplama',
    line: 'Toplam m³, ücrete esas ağırlık ve konteynere ya da TIR’a gerçekten sığıyor mu.',
    title: 'CBM hesaplama: m³, navlun ağırlığı, sığar mı',
    about: 'Koli ölçülerini yazın: toplam m³, deniz, kara ve hava için ücrete esas ağırlık ve yükün konteynere ya da TIR’a sığıp sığmadığı çıkar.',
    // Read while the page is written in its language; the numbers follow it.
    get asked(): [string, string][] {
      return [
        ['CBM nasıl hesaplanır?', `Boy, en ve yüksekliği metre cinsinden çarpın, sonucu adetle çarpın. ${sizeText(ex)} koli ${num(one(ex), 3)} m³’tür; 100 adedi ${cubic(100 * one(ex))} eder.`],
        ['1 CBM kaç kilogram sayılır?', `Taşımaya göre değişir: parsiyel denizyolunda 1.000 kg, karayolunda yaygın olarak 333 kg, havayolunda yaklaşık 167 kg (cm³ ÷ 6.000), ekspres kuryede 200 kg (cm³ ÷ 5.000). Gerçek ağırlık daha büyükse o faturalanır.`],
        ['40’lık konteyner kaç m³?', `İç hacmi: standart 40’ konteyner ${cubic(volumeOf('cnt-40dc'))}, 40’ yüksek (HC) ${cubic(volumeOf('cnt-40hc'))}. Sık kullanılan kolilerle standart 40’lığa ${num(REACHED[1].least, 0)}-${num(REACHED[1].most, 0)} m³ yük sığar.`],
        ['20’lik konteyner kaç m³?', `İç hacmi ${cubic(volumeOf('cnt-20dc'))}. Sık kullanılan kolilerle ${num(REACHED[0].least, 0)}-${num(REACHED[0].most, 0)} m³ yük sığar.`],
        ['Havayolunda hacim ağırlığı nasıl bulunur?', `cm cinsinden boy × en × yükseklik ÷ 6.000 = kg. ${sizeText(ex)} koli ${num((ex[0] * ex[1] * ex[2]) / 1000 / AIR, 1)} kg sayılır. Gönderinin tartılan ağırlığı daha büyükse o alınır, sonuç yarım kiloya yukarı yuvarlanır.`],
      ]
    },
    Body,
  },
} satisfies Sheets

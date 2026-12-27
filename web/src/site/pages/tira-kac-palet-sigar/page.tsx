// "TIR’a kaç palet sığar?": the calculator, a table of pallets and vehicles, why 33 and 34 are
// both said, and what weight does. Every count is worked out while the site is built.
import { cm, kg, metres, num, tonnes } from '../../../format'
import { listed, vehicle } from '../../calc/fleet'
import { Floor } from '../../calc/floor'
import { now } from '../../calc/now'
import { answer, fits, PALLETS, twoHigh, type PalletKind, type Question } from '../../calc/pallet-count'
import { unbroken } from '../../calc/tie'
import { Island } from '../../island'
import type { Sheet, Sheets } from '../../sheet'
import { to } from '../../to'
import { blockAt, goodStarts, HEAVY } from './count'
import Pallets from './island'

const IDS = ['semi-tente-136', 'semi-mega-136', 'semi-frigo-1331', 'semi-kutu-1362', 'rigid-2ax-18t', 'van-transit-jumbo-yt-rwd']
const SHORT = ['Tenteli', 'Mega', 'Frigo', 'Kapalı', '18\u00a0t', 'Panelvan']
const FIRST: Question = { pallet: 'euro', own: [1200, 800], height: 1500, weight: 500, stack: false, gap: 10, vehicle: 'semi-tente-136', ids: IDS }

const told = await answer(FIRST, now)
const light = (pallet: PalletKind, part: Partial<Question> = {}): Question => ({ ...FIRST, pallet, weight: 100, ...part })
const get = (id: string, pallet: PalletKind, gap: number, part?: Partial<Question>) => fits(now, id, light(pallet, part), gap)
const count = async (id: string, pallet: PalletKind, gap: number, part?: Partial<Question>) => (await get(id, pallet, gap, part)).count

const table = await Promise.all(PALLETS.map(async p => ({ ...p, cells: await Promise.all(IDS.map(async id => [await count(id, p.kind, 10), await count(id, p.kind, 0)])) })))
const [euro, sanayi] = table
const of = (row: typeof euro, id: string) => row.cells[IDS.indexOf(id)]

const semi = vehicle('semi-tente-136'), L = semi.inner[0], W = semi.inner[1]
const three = await get('semi-tente-136', 'euro', 10), two = await get('semi-tente-136', 'euro', 0)
const frigo = vehicle('semi-frigo-1331'), frigoLoad = await get('semi-frigo-1331', 'euro', 10)
const frigo2 = await count('semi-frigo-1331', 'euro', 20), frigo5 = await count('semi-frigo-1331', 'euro', 50)
const wide5 = await count('semi-tente-136', 'euro', 50)
const stacked = await count('semi-tente-136', 'euro', 10, { stack: true, height: 1200 })
const heavy1000 = await count('semi-tente-136', 'euro', 10, { weight: 1000 })

const truck = vehicle('rigid-2ax-18t'), van = vehicle('van-transit-jumbo-yt-rwd')
const [trucks] = of(euro, truck.id), [vans] = of(euro, van.id)

const front = await blockAt(now, 0), starts = await goodStarts(now)
const load = (axle: string) => front.axles.find(a => a.group === axle)!
const drive = load('drive'), kingpin = load('kingpin')

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>TIR’a kaç palet sığar?</h1>
          <p>Palet ölçüsünü, paletli yüksekliği ve ağırlığı yazın; kaç palet sığdığını ve dorse tabanında nasıl durduklarını görün.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="tira-kac-palet-sigar" is={Pallets} ask={{ question: FIRST, told }} /></div></section>
      <div class="sheet-in prose">
        <h2>Palet ve araç tablosu</h2>
        <p>Büyük sayı paletler arasında 1 cm boşluk bırakılarak, altındaki küçük sayı boşluksuz dizilerek bulundu; küçük sayı yoksa ikisi aynıdır. Paletler tek kat ve 100 kg alındı.</p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Palet</th>{IDS.map((id, i) => <th key={id} scope="col" class="n"><abbr title={listed(id).name}>{SHORT[i]}</abbr></th>)}</tr></thead>
            <tbody>
              {table.map(r => (
                <tr key={r.kind}>
                  <th scope="row">{unbroken(r.name)}</th>
                  {r.cells.map(([a, b], i) => <td key={IDS[i]} class="n">{num(a)}{b !== a && <small>{num(b)}</small>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>TIR 33 mü, 34 mü palet alır?</h2>
        <p>
          İkisi de doğru; fark paletler arasındaki boşluktadır. Boşluk bırakmazsanız euro paletler dorseye enine, yan yana ikişer girer:
          2 × 120 = {cm(2400)} cm, dorsenin iç eni {cm(W)} cm. Arka arkaya {num(two.length / 800)} sıra {metres(two.length)} tutar, dorsenin boyu {metres(L)}: geriye {cm(L - two.length)} cm kalır.
        </p>
        <p>
          Paletlerin arasına 1 cm girince aynı {num(two.length / 800)} sıra {metres(two.length + 10 * (two.length / 800 - 1))} olur ve sığmaz.
          Bu durumda paletler boyuna çevrilip üçer dizilir: {num(three.length / 1210 + 1 / 121, 0)} sıra {metres(three.length)} tutar, {num(three.count)} palet yüklenir.
          Streç film, taşan koli ya da eğri duran palet o santimi kolayca yer; siparişi {num(three.count)} palet üzerinden planlayın.
        </p>
        <p>
          Boşluk 5 cm olursa {num(wide5)} palet sığar. Paletli yüksekliği 120 cm olan euro paletler üst üste konabiliyorsa ve her biri {kg(Math.floor(semi.payload / stacked))}’ı geçmiyorsa iki katta {num(stacked)} adet yüklenir.
        </p>

        <h2>Üçlü boyuna ve ikili enine dizilim</h2>
        <div class="wide pallet-pair">
          <figure class="pallet-plan">
            <Floor inner={semi.inner} groups={three.layout} gap={10} label="Üçlü boyuna dizilim" />
            <figcaption>Üç palet yan yana, uzun kenarları dorse boyunca: 3 × 80 cm ve aradaki iki boşlukla {cm(2420)} cm. {num(three.count)} palet.</figcaption>
          </figure>
          <figure class="pallet-plan">
            <Floor inner={semi.inner} groups={two.layout} gap={0} label="İkili enine dizilim" />
            <figcaption>İki palet yan yana, uzun kenarları enine: 2 × 120 cm = {cm(2400)} cm. Boşluksuz {num(two.count)} palet.</figcaption>
          </figure>
        </div>
        <p>
          100 × 120 cm sanayi paletinden tenteli ve mega dorseye {num(of(sanayi, semi.id)[0])} adet sığar.
          Forklift çatalı yalnız iki yüzünden giren palet her yöne çevrilemez; dizilime karar vermeden paletin çatal giriş yönüne bakın.
        </p>

        <h2>Frigo dorsede pay kalmaz</h2>
        <p>
          Yalıtımlı duvarlar içeriyi küçültür: frigo dorsenin içi {metres(frigo.inner[0])} × {metres(frigo.inner[1])}. Euro palet 1 cm boşlukla yine {num(frigoLoad.count)} adet sığar, ama
          arkada yalnız {cm(frigo.inner[0] - frigoLoad.length)} cm kalır. Boşluk 2 cm olunca sayı {num(frigo2)}, 5 cm olunca {num(frigo5)} palete iner.
          Yükünüz paletler arasında hava payı istiyorsa o payı “Boşluk” alanına yazın.
        </p>

        <h2>Yandan yükleme ve tente</h2>
        <p>
          Tenteli dorsede tente açılır, forklift paleti yandan koyar; yerleşim aynı kalır. Tente yükü tutmaz: EN 12642 L sınıfı gövdede tente,
          yük emniyeti hesabına katılmaz. XL belgeli gövde yana doğru kuvvetin bir kısmını karşılar, ama bunun için palet ile tente arasında büyük boşluk
          kalmamalı. İngiltere Ulaştırma Bakanlığı bu boşluğun 8 cm’yi geçmemesini ister.
        </p>
        <p class="sources">Kaynak: <a href="https://www.transportengineer.org.uk/content/features/the-en-12642-xl-curtainsider-design-standard" rel="noopener">Transport Engineer, EN 12642 XL tentesi</a>.</p>

        <h2>Ağırlık sınırı yerden önce dolabilir</h2>
        <p>
          Nakliyeci {tonnes(24_000, 0)} yük sınırı veriyorsa {num(three.count)} palette palet başına en çok {kg(Math.floor(24_000 / three.count))} düşer.
          Hesaptaki tenteli dorsenin yük sınırı {tonnes(semi.payload, 2)}, yani palet başına {kg(semi.payload / three.count)}. Paletler {kg(1000)} olursa {num(heavy1000)} palet yüklenir.
        </p>
        <h3>Az sayıda ağır paleti ön duvara dayamayın</h3>
        <p>
          {num(HEAVY.pallets)} palet × {kg(HEAVY.weight)} = {tonnes(HEAVY.pallets * HEAVY.weight, 0)}. İkişer enine dizip ön duvara dayarsanız çekicinin arka dingiline {tonnes(drive.load)}
          {' '}biner (sınır {tonnes(drive.max)}), beşinci tekerleğe {tonnes(kingpin.load)} (sınır {tonnes(kingpin.max)}). Aynı blok ön duvardan {num(starts[0] / 1000, 1)} ile
          {' '}{metres(starts.at(-1)!, 1)} arasında bir mesafeden başlarsa hiçbir dingil sınırı aşılmaz. Önde boş kalan yeri doldurun ya da yükü bağlayın.
        </p>

        <h2>18 ton kamyon ve panelvan</h2>
        <p>
          {metres(truck.inner[0])} kasalı 18 tonluk kamyon {num(trucks)} euro palet alır. Taşıma sınırı {tonnes(truck.payload)} olduğundan
          {' '}{num(trucks)} palet de yüklenecekse palet başına en çok {kg(Math.floor(truck.payload / trucks))} olabilir. Jumbo panelvana (yük boyu {metres(van.inner[0])}) {num(vans)} euro
          palet sığar; {kg(van.payload)} taşıma sınırı yüzünden palet başına {kg(Math.floor(van.payload / vans))}’ı geçmeyin.
        </p>

        <h2>Yükseklik ve forklift</h2>
        <p>
          İki palet üst üste konacaksa paletli yükseklik tenteli dorsede en çok {cm(twoHigh(semi))} cm, mega dorsede {cm(twoHigh(vehicle('semi-mega-136')))} cm olabilir.
          Kasanın içine forkliftle giriyorsanız direğin inik yüksekliği kapıdan alçak olmalı. İkinci katı içeride koymak için direği uzamadan
          çatalı kaldıran (serbest kaldırmalı) forklift gerekir.
        </p>
        <p>Konteynerde sayılar farklıdır: <a href={to('konteynere-kac-palet-sigar')}>konteynere kaç palet sığar?</a> Koli ve paletten oluşan karışık yükü <a href={to('program')}>programda</a> birlikte yerleştirebilirsiniz.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'tira-kac-palet-sigar', group: 'tool', order: 2, name: 'TIR’a kaç palet sığar?',
    line: 'Euro ve sanayi paleti, ağırlık ve istif ile: adet, yüklenen boy ve taban çizimi.',
    title: 'TIR’a kaç palet sığar? 13,60 dorse palet hesabı',
    about: 'Palet ölçüsünü, paletli yüksekliği ve ağırlığı yazın: tenteli, mega ve frigo TIR’a, 18 t kamyona ve panelvana kaç palet sığdığını görün.',
    // Read when the page is written: numbers take the decimal mark of the language set then.
    get asked(): Sheet['asked'] {
      return [
        ['TIR kaç euro palet alır?', `13,6 m tenteli dorseye paletler arasında 1 cm boşlukla ${num(of(euro, semi.id)[0])}, hiç boşluk bırakmadan ${num(of(euro, semi.id)[1])} euro palet sığar. Uygulamada ${num(of(euro, semi.id)[0])} palet üzerinden planlayın.`],
        ['13,60 TIR kaç 100 × 120 palet alır?', of(sanayi, semi.id)[0] === of(sanayi, semi.id)[1]
          ? `${num(of(sanayi, semi.id)[0])} adet; paletler arasında 1 cm boşluk olsa da olmasa da sayı aynıdır.`
          : `1 cm boşlukla ${num(of(sanayi, semi.id)[0])} adet, boşluksuz ${num(of(sanayi, semi.id)[1])} adet.`],
        ['Frigo TIR kaç palet alır?', `13,31 m frigorifik dorseye 1 cm boşlukla ${num(of(euro, frigo.id)[0])} euro palet ya da ${num(of(sanayi, frigo.id)[0])} sanayi paleti sığar. Hava payı için 2 cm bırakırsanız ${num(frigo2)} euro palet sığar.`],
        ['TIR’da palet başına ağırlık en fazla kaç kg?', `${tonnes(24_000, 0)} yükte ${num(three.count)} palete palet başına ${kg(Math.floor(24_000 / three.count))} düşer. Az sayıda ağır paletiniz varsa toplam ağırlığın yanında dingil yüklerine de bakın.`],
        ['18 tonluk kamyon kaç palet alır?', `7,28 m kasalı kamyona ${num(trucks)} euro palet ya da ${num(of(sanayi, truck.id)[0])} sanayi paleti sığar. Palet başına ağırlık ${kg(Math.floor(truck.payload / trucks))}’ı geçerse sayı düşer.`],
        ['Panelvan kaç euro palet alır?', `Yüksek tavanlı jumbo panelvana (yük boyu 4,26 m) ${num(vans)} euro palet sığar; toplam yük ${kg(van.payload)}’ı geçemez.`],
      ]
    },
    Body,
  },
} satisfies Sheets

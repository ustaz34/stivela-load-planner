// "Konteynere kaç palet sığar?": the calculator, a table of pallets and containers, why 23, 24
// and 25 are all said, and whether 22 industrial pallets go into 40 feet. Every count is worked
// out while the site is built.
import { cm, kg, metres, num, tonnes } from '../../../format'
import { listed, vehicle } from '../../calc/fleet'
import { Floor } from '../../calc/floor'
import { now } from '../../calc/now'
import { answer, fits, PALLETS, twoHigh, twoHighRule, type PalletKind, type Question } from '../../calc/pallet-count'
import { unbroken } from '../../calc/tie'
import { Island } from '../../island'
import type { Sheet, Sheets } from '../../sheet'
import { to } from '../../to'
import Pallets from './island'

const IDS = ['cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'cnt-45hc', 'cnt-45hcpw', 'cnt-20rf', 'cnt-40hcrf']
const SHORT = ['20’', '40’', '40’ HC', '45’ HC', '45’ PW', '20’ frigo', '40’ frigo']
const FIRST: Question = { pallet: 'euro', own: [1200, 800], height: 1500, weight: 500, stack: false, gap: 10, vehicle: 'cnt-40dc', ids: IDS }

const told = await answer(FIRST, now)
const light = (pallet: PalletKind, part: Partial<Question> = {}): Question => ({ ...FIRST, pallet, weight: 100, ...part })
const get = (id: string, pallet: PalletKind, gap: number, part?: Partial<Question>) => fits(now, id, light(pallet, part), gap)
const count = async (id: string, pallet: PalletKind, gap: number, part?: Partial<Question>) => (await get(id, pallet, gap, part)).count

const table = await Promise.all(PALLETS.map(async p => ({ ...p, cells: await Promise.all(IDS.map(async id => [await count(id, p.kind, 10), await count(id, p.kind, 0)])) })))
const [euro, sanayi] = table
const of = (row: typeof euro, id: string) => row.cells[IDS.indexOf(id)]

const GAPS = [0, 10, 50, 100]
const byGap = await Promise.all(['cnt-20dc', 'cnt-40dc'].map(async id => ({ id, counts: await Promise.all(GAPS.map(g => count(id, 'euro', g))) })))

const box = vehicle('cnt-40dc'), high = vehicle('cnt-40hc'), wide = vehicle('cnt-45hcpw')
const bare25 = await get('cnt-40dc', 'euro', 0), with24 = await get('cnt-40dc', 'euro', 10)
const s22 = await get('cnt-40dc', 'sanayi', 0), s21 = await get('cnt-40dc', 'sanayi', 10)
const wide2 = await count('cnt-45hcpw', 'euro', 20), wide3 = await count('cnt-45hcpw', 'euro', 30)
/** Two high into the high cube, as tall as the rule allows. */
const highest = twoHigh(high), stackedHc = await count('cnt-40hc', 'euro', 10, { stack: true, height: highest })
const heavy = await get('cnt-40dc', 'euro', 10, { weight: 1500 })
/** By how much each of the eleven pallets of a row may be too long before the last one stays out, mm. */
const spill = Math.floor((box.inner[0] - s22.length) / 11) + 1

const perPallet = (id: string, pallets: number) => Math.floor(vehicle(id).payload / pallets)

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Konteynere kaç palet sığar?</h1>
          <p>Palet ölçüsünü, paletli yüksekliği ve ağırlığı yazın; konteynere kaç palet sığdığını ve tabanda nasıl durduklarını görün.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="konteynere-kac-palet-sigar" is={Pallets} ask={{ question: FIRST, told }} /></div></section>
      <div class="sheet-in prose">
        <h2>Palet ve konteyner tablosu</h2>
        <p>Büyük sayı paletler arasında 1 cm boşluk bırakılarak, altındaki küçük sayı boşluksuz dizilerek bulundu; küçük sayı yoksa ikisi aynıdır. Paletler tek kat ve 100 kg alındı. PW, palet genişliğindeki 45’ konteynerdir.</p>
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

        <h2>23, 24 ya da 25 euro palet: fark nereden geliyor?</h2>
        <p>
          40’ konteynerin içi {metres(box.inner[0], 3)} × {metres(box.inner[1], 3)}. Boşluksuz {num(bare25.count)} euro palet boyda {metres(bare25.length)} tutar,
          geriye {cm(box.inner[0] - bare25.length)} cm kalır; paletlerin arasına pay girince sayı düşer. Konteynerde üç euro palet yan yana
          sığmaz (3 × 80 = 240 cm). Bu yüzden dorsedeki üçlü dizilim burada olmaz: yan yana duran iki paletten biri boyuna, biri enine gelir.
        </p>
        <div class="scroll">
          <table class="figures">
            <caption>Boşluğa göre euro palet sayısı</caption>
            <thead><tr><th scope="col">Konteyner</th>{GAPS.map(g => <th key={g} scope="col" class="n">{g === 0 ? 'Boşluksuz' : `${cm(g)}\u00a0cm`}</th>)}</tr></thead>
            <tbody>{byGap.map(r => <tr key={r.id}><th scope="row">{unbroken(listed(r.id).name)}</th>{r.counts.map((c, i) => <td key={GAPS[i]} class="n">{num(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p>Siparişi 1 cm boşluklu sayıya ({num(with24.count)} palet) göre verin. {num(bare25.count)} palet ancak ölçüsü tam, streç filmi taşmayan paletlerle girer.</p>

        <h2>40’ konteynere 22 sanayi paleti girer mi?</h2>
        <p>
          100 × 120 cm palet için çoğu zaman 20 ya da 21 denir. Ölçü olarak {num(s22.count)} de sığar: paletler iki sıra dizilir, bir sırada 6 palet
          enine ve 5 palet boyuna, öteki sırada tersi durur. Her sıra 6 × 1,00 + 5 × 1,20 = {metres(s22.length)} tutar; konteynerin boyu {metres(box.inner[0], 3)}.
          Yan yana iki palet her noktada 1,20 + 1,00 = 2,20 m eder.
        </p>
        <figure class="pallet-plan wide">
          <Floor inner={box.inner} groups={s22.layout} gap={0} label="40’ konteynerde 22 sanayi paletinin yeri" />
          <figcaption>Üstten görünüş, boşluksuz {num(s22.count)} palet. Koyu paletlerin uzun kenarı konteyner boyunca, açık olanlarınki enine.</figcaption>
        </figure>
        <p>
          Bu dizilimin iki koşulu var. Boyda yalnız {cm(box.inner[0] - s22.length)} cm kalır: 11 paletlik sırada her palet {num(spill)} mm taşarsa son palet
          dışarıda kalır. Yarısı 90° dönük girdiği için paletler iki yönden de çatalla alınabilmelidir. Paletlerin arasında 1 cm pay
          bırakırsanız sayı {num(s21.count)} olur; planı buna göre yapın.
        </p>

        <h2>45’ palet genişliğinde konteyner (PW)</h2>
        <p>
          PW konteynerin iç eni {cm(wide.inner[1])} cm’dir: üç euro palet yan yana girer, geriye toplam {cm(wide.inner[1] - 2400)} cm pay kalır.
          Paletler arasında 1 cm boşlukla {num(of(euro, wide.id)[0])}, 2 cm ile {num(wide2)}, 3 cm ile {num(wide3)} palet sığar.
        </p>

        <h2>Frigo konteynere neden daha az palet sığar?</h2>
        <p>
          Yalıtım yüzünden iç ölçü küçülür: 40’ HC frigonun içi {metres(vehicle('cnt-40hcrf').inner[0])} × {metres(vehicle('cnt-40hcrf').inner[1])}. Euro palet 1 cm boşlukla
          20’ frigoya {num(of(euro, 'cnt-20rf')[0])}, 40’ HC frigoya {num(of(euro, 'cnt-40hcrf')[0])} adet sığar.
        </p>
        <ul>
          <li>Yük kırmızı çizgiyi ve T tabanın bittiği yeri aşmasın: hava dolaşımı bozulur.</li>
          <li>Soğutulmuş (donmamış) yükte paletlerin ortasında kalan boşluğu dolguyla kapatın; hava yükün içinden geçer.</li>
        </ul>
        <p class="sources">Kaynak: <a href="https://www.seatrade.com/content/uploads/2022/01/Seatrade_container_loading_instructions_.pdf" rel="noopener">Seatrade, soğutmalı konteyner yükleme talimatı</a>.</p>

        <h2>Kapı, yükseklik ve forklift</h2>
        <p>
          Standart konteyner arkadaki kapıdan yüklenir, paletler sırayla içeri sürülür. Kapı yüksekliği 40’ konteynerde {metres(box.door![1])},
          40’ HC’de {metres(high.door![1])}’dir. {twoHighRule()} Paletli yüksekliği {cm(highest)} cm’yi geçmeyen euro paletlerden 40’ HC’ye
          iki katta {num(stackedHc)} adet yüklenir; alttaki palet üsttekini taşıyabilmelidir.
        </p>
        <p>
          Konteynere forkliftle giriyorsanız direğin inik yüksekliği kapıdan alçak olmalı. İkinci katı içeride koymak için direği uzamadan
          çatalı kaldıran (serbest kaldırmalı) forklift gerekir. Yandan açılan konteynerlerin iç ölçüleri farklıdır; ölçüyü armatörden isteyin.
        </p>

        <h2>Ağırlık ve dingil yükü</h2>
        <p>
          Karayolunda çekici, şasi, konteyner ve yük birlikte 40 t’u geçemez. 40’ konteynere yaklaşık {tonnes(box.payload)} yük kalır;
          {' '}{num(with24.count)} palette palet başına {kg(perPallet(box.id, with24.count))} düşer. 20’ konteynerde {num(of(euro, 'cnt-20dc')[0])} palete
          palet başına {kg(perPallet('cnt-20dc', of(euro, 'cnt-20dc')[0]))} düşer. Paletler {kg(1500)} ise 40’ konteynere {num(heavy.count)} palet yüklenir.
        </p>
        <p>
          Az sayıda ağır paleti ön duvara dayarsanız çekicinin arka dingili aşırı yüklenir. Paletleri boyda ortaya toplayıp bağlayın.
          Dorse için hesaplı bir dingil örneği: <a href={to('tira-kac-palet-sigar')}>TIR’a kaç palet sığar?</a>
        </p>
        <p class="sources">İç ölçüler, üretici ve armatör belgelerindeki değerlerin en küçüğüdür. Konteynerin kapısında iç ölçü yazmaz; pay azsa boş konteyneri ölçün.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'konteynere-kac-palet-sigar', group: 'tool', order: 3, name: 'Konteynere kaç palet sığar?',
    line: '20’, 40’, HC ve 45’ konteynere euro ve sanayi paleti: adet ve taban çizimi.',
    title: 'Konteynere kaç palet sığar? 20’, 40’ ve 40’ HC',
    about: 'Palet ölçünüzü yazın: 20’, 40’, 40’ HC ve 45’ konteynere kaç euro ya da sanayi paleti sığdığını, boşluklu ve boşluksuz çizimle görün.',
    // Read when the page is written: numbers take the decimal mark of the language set then.
    get asked(): Sheet['asked'] {
      return [
        ['20’lik konteynere kaç euro palet sığar?', `Paletler arasında 1 cm boşlukla ${num(of(euro, 'cnt-20dc')[0])} euro palet ya da ${num(of(sanayi, 'cnt-20dc')[0])} adet 100 × 120 sanayi paleti sığar.`],
        ['40’lık konteynere kaç euro palet sığar?', `1 cm boşlukla ${num(of(euro, 'cnt-40dc')[0])}, boşluk bırakmadan ${num(of(euro, 'cnt-40dc')[1])} euro palet. 40’ HC yalnızca daha yüksektir; tabana sığan sayı aynıdır.`],
        ['40’lık konteynere kaç 100 × 120 palet sığar?', `Paletler arasında 1 cm boşlukla ${num(s21.count)} adet. Boşluksuz ${num(s22.count)} adet de sığar, ama boyda yalnız ${cm(box.inner[0] - s22.length)} cm pay kalır.`],
        ['40’ HC konteynere paletler üst üste konursa kaç adet sığar?', `${twoHighRule()} Paletli yüksekliği en çok ${cm(highest)} cm olan euro paletlerden 40’ HC’ye iki katta ${num(stackedHc)} adet sığar; alttaki palet üsttekini taşıyabilmelidir.`],
        ['45’ palet genişliğinde konteynere kaç euro palet sığar?', `Paletler arasında 1 cm boşlukla ${num(of(euro, wide.id)[0])} adet; aynı uzunluktaki standart 45’ HC’ye ${num(of(euro, 'cnt-45hc')[0])} adet sığar.`],
      ]
    },
    Body,
  },
} satisfies Sheets

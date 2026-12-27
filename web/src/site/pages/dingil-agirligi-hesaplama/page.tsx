// "Dingil ağırlığı hesaplama": the calculator, the legal limits of Turkey, why a legal total
// can sit wrong on an axle, the same sum by hand, and what an overload costs.
import { AXLE_ROWS, GROSS_ROWS } from '../../../data/legal'
import { num } from '../../../format'
import { now } from '../../calc/now'
import { Island } from '../../island'
import type { Sheets } from '../../sheet'
import { base, evaluate, FIRST, FIRST_LOADS } from './axle'
import Axles from './island'

const told = await base(FIRST, now)
const full = evaluate(told, FIRST_LOADS)
/** After the first stop: the load by the doors is off. */
const later = evaluate(told, FIRST_LOADS.slice(0, 1))
const of = (a: typeof full, by: string) => Math.ceil(a.rows.find(r => r.by === by)!.load - 1e-6)

// The same sum by hand, for the vehicle and the loads the page starts with. The test holds it
// against the engine.
const [one, two] = FIRST_LOADS
const KINGPIN = 1668, GROUP = 9298, WHEELBASE = 3800, FIFTH = 770, TARE = { steer: 5322, drive: 3497, trailer: 4830 }
/** Of the empty trailer, what rests on the king pin, kg. It is part of the tractor's figures above. */
const ON_PIN = 1780
export const byHand = (() => {
  const W = one.weight + two.weight, x = (one.weight * (one.at + one.length / 2) + two.weight * (two.at + two.length / 2)) / W
  const pin = (W * (GROUP - x)) / (GROUP - KINGPIN), front = FIFTH / WHEELBASE
  // The tractor of two axles may weigh 18 t with what rests on it.
  const most = 18000 - TARE.steer - TARE.drive
  return { W, x, pin, empty: ON_PIN, steer: TARE.steer + pin * front, drive: TARE.drive + pin * (1 - front), trailer: TARE.trailer + W - pin, least: GROUP - (most * (GROUP - KINGPIN)) / W, most }
})()

const AXLE_NAMES: Record<string, string> = {
  'TR-AX-1-ND': 'Tek dingil, tahriksiz', 'TR-AX-1-D': 'Tek dingil, tahrikli',
  'TR-AX-2M-A': 'Motorlu araçta iki dingilli grup, aralık 1 m’den az', 'TR-AX-2M-B': 'Motorlu araçta iki dingilli grup, 1 m ile 1,3 m arası', 'TR-AX-2M-C': 'Motorlu araçta iki dingilli grup, 1,3 m ile 1,8 m arası',
  'TR-AX-2T-A': 'Römorkta iki dingilli grup, aralık 1 m’den az', 'TR-AX-2T-B': 'Römorkta iki dingilli grup, 1 m ile 1,3 m arası', 'TR-AX-2T-C': 'Römorkta iki dingilli grup, 1,3 m ile 1,8 m arası', 'TR-AX-2T-D': 'Römorkta iki dingilli grup, 1,8 m ve üstü',
  'TR-AX-3-A': 'Üç dingilli grup, aralık en çok 1,3 m', 'TR-AX-3-B': 'Üç dingilli grup, 1,3 m üstü, en çok 1,4 m',
}
const GROSS_NAMES: Record<string, string> = {
  'TR-GR-2': 'İki dingilli motorlu araç ya da römork', 'TR-GR-3': 'Üç dingilli motorlu araç', 'TR-GR-4': 'Dört dingilli motorlu araç', 'TR-GR-ART3': 'Üç dingilli yarı römorklu araç',
  'TR-GR-COMB4': 'Dört dingilli römorklu ya da yarı römorklu araç', 'TR-GR-ART4-38': 'Dört dingilli yarı römorklu araç, yarı römork grubu 20 t olabiliyorsa', 'TR-GR-COMB5': 'Beş ya da daha çok dingilli katar (standart TIR)', 'TR-GR-ISO40': '40’ ISO konteyner taşıyan, 3 dingilli çekici ve 2 ya da 3 dingilli yarı römork',
}
export const axleRows = AXLE_ROWS.TR.filter(r => AXLE_NAMES[r.id]).map(r => ({ id: r.id, name: AXLE_NAMES[r.id], kg: r.kg }))
export const grossRows = GROSS_ROWS.TR.filter(r => GROSS_NAMES[r.id]).map(r => ({ id: r.id, name: GROSS_NAMES[r.id], kg: r.kg }))

/** Fines of 2026 for too much total weight, and what the revaluation rate of 27,83 % makes of
 *  them from 1 January 2027 (kuruş dropped). */
export const FINES = [['%10’a kadar', 10000], ['%15’e kadar', 20000], ['%20’ye kadar', 30000], ['%25’e kadar', 40000], ['%25’ten fazla', 60000]] as const
export const next = (tl: number) => Math.floor((tl * 12783) / 10000)

const t = (kg: number) => num(kg / 1000, 1)

function Body() {
  const h = byHand
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Dingil ağırlığı hesaplama</h1>
          <p>TIR, kamyon ya da konteyner şasisinde yükün yerini girin; hangi dingile ne kadar bindiğini, sınırı ve yükün kaç santim kayması gerektiğini görün. Üyelik yok.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="dingil-agirligi-hesaplama" is={Axles} ask={{ question: FIRST, told, start: FIRST_LOADS }} /></div></section>
      <div class="sheet-in prose">
        <p>
          Hesaptaki boş ağırlıklar ve dingil yerleri örnek bir aracındır; sonuç kantar tartısının yerine geçmez. Her dingilde, araç belgesindeki ya da
          üreticinin verdiği en büyük ağırlık ile Türkiye ve AB yasalarındaki değerlerden küçük olanı uygulanır.
        </p>

        <h2>Toplam ağırlık uygunken dingil nasıl aşılır?</h2>
        <p>
          Yukarıdaki örnekte {num(one.weight / 1000)} t’luk parça ön duvara dayalı, {num(two.weight / 1000)} t’luk parça kapıya yakın. Araç toplamı {t(of(full, 'gross'))} t ve
          40 t sınırının altında. Ancak ağırlık merkezi öne yakın. Yükten king pin’e {num(Math.ceil(h.pin))} kg biner, boş dorseyle birlikte {num(Math.ceil(h.pin) + h.empty)} kg;
          çeker dingil {t(of(full, 'drive'))} t olur ve 11,5 t’luk sınırı aşar. Aynı yükün merkezi daha geride olsaydı hiçbir sınır aşılmazdı. Toplamı tartmak
          yetmez; dingil aşımı ayrı bir ihlaldir.
        </p>

        <h2>Örnek: moment dengesiyle elle hesap</h2>
        <p>
          Tenteli TIR: king pin ön duvardan {num(KINGPIN / 10, 1)} cm, dorse dingil grubunun ortası {num(GROUP / 10, 1)} cm; çekicide dingil arası {num(WHEELBASE / 10)} cm,
          king pin arka dingilin {num(FIFTH / 10)} cm önünde. Boş ağırlıklar, boş dorse takılıyken: ön {num(TARE.steer)}, çeker {num(TARE.drive)}, dorse
          {' '}{num(TARE.trailer)} kg. Boş dorsenin king pin’e bindirdiği {num(h.empty)} kg, ön ve çeker dingil sayılarının içindedir.
        </p>
        <ol>
          <li>Toplam yük: {num(one.weight)} + {num(two.weight)} = {num(h.W)} kg.</li>
          <li>Ağırlık merkezi: ({num(one.weight)} × {num((one.at + one.length / 2) / 10)} + {num(two.weight)} × {num((two.at + two.length / 2) / 10)}) ÷ {num(h.W)} = {num(h.x / 10, 2)} cm.</li>
          <li>
            Yükten king pin’e düşen: {num(h.W)} × ({num(GROUP / 10, 1)} − {num(h.x / 10, 2)}) ÷ ({num(GROUP / 10, 1)} − {num(KINGPIN / 10, 1)}) = {num(h.pin)} kg
            {' '}(boş dorseyle birlikte {num(Math.round(h.pin) + h.empty)} kg).
          </li>
          <li>Çeker dingil: {num(TARE.drive)} + {num(h.pin)} × ({num(WHEELBASE / 10)} − {num(FIFTH / 10)}) ÷ {num(WHEELBASE / 10)} = <b>{num(h.drive)} kg</b>.</li>
          <li>Ön dingil: {num(TARE.steer)} + {num(h.pin)} × {num(FIFTH / 10)} ÷ {num(WHEELBASE / 10)} = <b>{num(h.steer)} kg</b>.</li>
          <li>Dorse dingilleri: {num(TARE.trailer)} + {num(h.W)} − {num(h.pin)} = <b>{num(h.trailer)} kg</b>.</li>
          <li>
            Ne kadar geriye? Çekici, dorseden binen ağırlıkla birlikte iki dingilli motorlu araç sayılır ve 18 t ile sınırlanır; bu örnekte en sıkı sınır budur.
            Yükten king pin’e en çok {num(h.most)} kg binebilir (boş dorseyle birlikte {num(h.most + h.empty)} kg); merkez en az {num(GROUP / 10, 1)} − {num(h.most)} × {num((GROUP - KINGPIN) / 10)} ÷ {num(h.W)} = {num(h.least / 10, 1)} cm’de, yukarı yuvarlayınca {num(Math.ceil(h.least / 10))} cm’de olmalı.
          </li>
        </ol>
        <p>Hesap makinesinin tablosu kiloları yukarı yuvarlar; orada ön dingil {num(Math.ceil(h.steer))}, dorse dingilleri {num(Math.ceil(h.trailer))} kg görünür.</p>

        <h2>İlk duraktan sonra ne olur?</h2>
        <p>
          Kapıdaki {num(two.weight / 1000)} t inince araçta {num(one.weight / 1000)} t kalır, hepsi önde. Toplam {t(of(later, 'gross'))} t’a düşer, ama çeker dingil {t(of(later, 'drive'))} t’a
          {of(later, 'drive') > of(full, 'drive') ? ' çıkar' : ' iner'}, ön dingil {t(of(later, 'steer'))} t olur. Parsiyel yükte her durak için yeniden hesaplayın: inen yükü listeden
          silin. Programda duraklar ayrı ayrı gösterilir.
        </p>

        <h2>Türkiye’de azami dingil ağırlığı</h2>
        <p>Karayolları Trafik Yönetmeliği’nin 128. maddesine göre Aralık 2026’da yürürlükte olan sınırlar.</p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Dingil ya da grup</th><th scope="col" class="n">En çok, t</th></tr></thead>
            <tbody>{axleRows.map(r => <tr key={r.id}><th scope="row">{r.name}</th><td class="n">{num(r.kg / 1000, 1)}</td></tr>)}</tbody>
          </table>
        </div>
        <p>
          Motorlu araçta iki dingilli grup 19 t olabilir: tahrikli dingilde çift lastik ve havalı (ya da eşdeğer) süspansiyon varsa ya da her tahrikli dingil
          çift lastikli olup hiçbir dingil 9,5 t’u aşmıyorsa. Belgede 19 t yazmıyorsa 18 t alın. Aralığı 1,4 m’den büyük üç dingilli grup için yönetmelikte
          sayı yoktur; tescil belgesindeki değer geçerlidir.
        </p>
        <h3>Toplam ağırlık</h3>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Araç</th><th scope="col" class="n">En çok, t</th></tr></thead>
            <tbody>{grossRows.map(r => <tr key={r.id}><th scope="row">{r.name}</th><td class="n">{num(r.kg / 1000, 1)}</td></tr>)}</tbody>
          </table>
        </div>
        <ul>
          <li>Üç dingilli motorlu araçta, 19 t için sayılan süspansiyon ve lastik şartları sağlanıyorsa toplam 26 t’dir.</li>
          <li>Dört dingilli kamyonda ilk ve son dingil arasındaki her metre için 5 t sayılır; 32 t için en az 6,4 m gerekir (araç yapım yönetmeliği).</li>
          <li>Tahrikli dingillere toplam ağırlığın en az %25’i binmelidir; yük arkaya yığılırsa bu şart sağlanmaz.</li>
          <li>AB’nin 96/53/EC direktifi aynı dingil değerlerini verir; gidilen ülke ulusal trafikte kendi sınırını da uygulayabilir.</li>
        </ul>

        <h2>Fazla yükün cezası</h2>
        <p>
          Toplam ağırlık aşımında işleten ve yükü gönderen ayrı ayrı ceza öder (Karayolları Trafik Kanunu m.65). İşleten ile gönderen aynıysa tek ceza yazılır;
          birden çok gönderen varsa iki cezayı işleten öder. Oran, azami ağırlığa tartı toleransı (%3,75 + 500 kg) eklenerek hesaplanır; tolerans ek yük hakkı
          değildir.
        </p>
        <div class="scroll">
          <table class="figures">
            <caption>Toplam ağırlık aşımı, kişi başına ceza (TL). 2027 sütunu yeniden değerleme oranıyla (%27,83) hesaplanmıştır; resmî liste henüz yayımlanmadı.</caption>
            <thead><tr><th scope="col">Aşım</th><th scope="col" class="n">2026</th><th scope="col" class="n">2027 (hesap)</th></tr></thead>
            <tbody>{FINES.map(([over, tl]) => <tr key={over}><th scope="row">{over}</th><td class="n">{num(tl)}</td><td class="n">{num(next(tl))}</td></tr>)}</tbody>
          </table>
        </div>
        <ul>
          <li><b>Dingil aşımı:</b> toplam uygun olsa da işletene 10.000 TL (2027: {num(next(10000))} TL). Dingil için tolerans yazılmamıştır.</li>
          <li><b>Yola devam:</b> azami ağırlık %20’den fazla aşılmışsa fazla yük indirilmeden araç yoluna devam edemez. Yönetmeliğin 125. maddesine göre dingil aşımı olan araç, yük dingil sınırına uydurulana kadar trafikten men edilir; kanunun yeni metni dingil aşımını bu listede saymıyor. Yükü yerinde düzeltmek zorunda kalacağınızı hesaba katın.</li>
          <li><b>Tartıdan kaçmanın</b> ya da denetimi engellemenin cezası 2026’da 60.000 TL’dir.</li>
        </ul>
        <p class="sources">
          Kaynaklar: <a href="https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik/7.5.8182.pdf">Karayolları Trafik Yönetmeliği m.125 ve m.128</a>,
          {' '}<a href="https://www.mevzuat.gov.tr/MevzuatMetin/1.5.2918.pdf">Karayolları Trafik Kanunu m.65</a>,
          {' '}<a href="https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=16744&MevzuatTur=7&MevzuatTertip=5">ağırlık ve boyut kontrol yönetmeliği m.7 (tolerans)</a>,
          {' '}<a href="https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik/7.5.22969-Ek.docx">araç yapım yönetmeliği Ek I</a>,
          {' '}<a href="https://publications.europa.eu/resource/celex/01996L0053-20190814">96/53/EC</a>,
          {' '}<a href="https://www.resmigazete.gov.tr/eskiler/2026/11/20261124-3.htm">2026 yeniden değerleme oranı</a>. Okunma: Aralık 2026.
        </p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'dingil-agirligi-hesaplama', group: 'tool', order: 8, name: 'Dingil ağırlığı hesaplama',
    line: 'Yükün yerine göre dingil yükü, yasal sınır ve yükü kaç santim kaydırmanız gerektiği.',
    title: 'Dingil ağırlığı hesaplama: TIR ve kamyon aks yükü',
    about: 'Yükün ağırlığını ve ön duvardan uzaklığını girin; TIR, kamyon ve konteynerde dingil yükünü yasal sınırla görün, yükü sürükleyip düzeltin.',
    asked: [
      ['TIR’da azami dingil ağırlığı kaç ton?', 'Tahriksiz tek dingilde 10 t, tahrikli tek dingilde 11,5 t. Dorsede üç dingilli grup, dingil aralığı 1,3 m üstü ve en çok 1,4 m ise 24 t, 1,3 m ve altında 21 t.'],
      ['TIR toplam kaç ton olabilir?', 'Beş ya da daha çok dingilli katarda 40 t. 40’ ISO konteyneri 3 dingilli çekiciyle 2 ya da 3 dingilli yarı römorkta taşırken 44 t.'],
      ['Toplam ağırlık uygunsa dingil cezası olur mu?', `Evet. Dingil aşımı ayrı bir ihlaldir: işletene 2026’da 10.000 TL. Örneğin ${t(of(full, 'gross'))} t’luk toplam uygunken çeker dingil ${t(of(full, 'drive'))} t ile sınırı aşabilir.`],
      ['Dingil ağırlığı nasıl hesaplanır?', `Moment dengesiyle: yükün ağırlık merkezinin dingillere uzaklığı, ağırlığın nasıl paylaşılacağını belirler. 13,6 m’lik tenteli TIR’da merkezi ön duvardan ${num(byHand.x / 10)} cm’de olan ${num(byHand.W)} kg yükten king pin’e ${num(Math.ceil(byHand.pin))} kg biner, boş dorseyle birlikte ${num(Math.ceil(byHand.pin) + byHand.empty)} kg.`],
      ['Fazla yük cezasını kim öder?', 'Toplam ağırlık aşımında işleten ve yük gönderen ayrı ayrı öder; aynı kişiyse tek ceza yazılır. Dingil aşımında yalnız işleten öder.'],
    ],
    Body,
  },
} satisfies Sheets

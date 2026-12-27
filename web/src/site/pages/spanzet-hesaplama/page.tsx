// "Spanzet hesaplama": the calculator, the same calculation by hand, straps for common loads,
// what the label says and what the law asks. The example by hand is worked out here on its
// own, so that it can be held against the engine (test/site-spanzet-hesaplama.test.ts).
import { num } from '../../../format'
import type { Vec3 } from '../../../model'
import { now } from '../../calc/now'
import { listed, vehicle } from '../../calc/fleet'
import { Island } from '../../island'
import type { Sheets } from '../../sheet'
import { to } from '../../to'
import { answer, FIRST, secured, straps, type Question } from './load'
import Straps from './island'

const told = await answer(FIRST, now)

// The example by hand: the load the page starts with.
const [, width, height] = FIRST.size, inner = vehicle(FIRST.vehicle).inner[1]
const out = (inner - width) / 2
export const byHand = (() => {
  const alpha = Math.atan(height / out), sin = Math.sin(alpha), mu = 0.45, m = FIRST.weight, g = 9.81
  const way = (c: number, fs: number) => {
    const force = (m * g * (c - mu)) / 10, one = (2 * mu * sin * FIRST.stf) / fs
    return { force, one, straps: Math.ceil(force / one) }
  }
  return { alpha: (alpha * 180) / Math.PI, sin, front: way(0.8, 1.25), side: way(0.5, 1.1), least: Math.ceil(m / 4000) }
})()

/** Loads of the table: one piece 600 × 200 × 150 cm, away from all walls. Long, so that most
 *  numbers find their points beside it. */
export const COMMON = [1000, 2000, 5000, 8000, 10000, 15000]
export const COLUMNS: { head: string; part: Partial<Question> }[] = [
  { head: 'Ahşap palet, STF 250', part: {} },
  { head: 'Ahşap palet, STF 500', part: { stf: 500, lc: 2500 } },
  { head: 'Kaydırmaz mat, STF 250', part: { mats: true } },
  { head: 'Kaydırmaz mat, STF 500', part: { mats: true, stf: 500, lc: 2500 } },
  { head: 'Plastik palet, STF 500', part: { under: 'plastic', stf: 500, lc: 2500 } },
]
export const usual = (weight: number, part: Partial<Question>): Question => ({ ...FIRST, size: [6000, 2000, 1500] as Vec3, weight, ...part })
/** With the rings, and where those are too few, with a side frame. */
export interface Cell { count: number | null; frame: boolean }
const look = async (q: Question): Promise<Cell> => {
  const rings = straps(await secured(q, now))
  if (rings !== null) return { count: rings, frame: false }
  return { count: straps(await secured({ ...q, frame: true }, now)), frame: true }
}
export const table = await Promise.all(COMMON.map(async w => ({ w, cells: await Promise.all(COLUMNS.map(c => look(usual(w, c.part)))) })))
const MARK = '†'
const cell = ({ count, frame }: Cell) => (count === null ? 'yetmez' : `${num(count)}${frame ? MARK : ''}`)
const at = (w: number, col: number) => table[COMMON.indexOf(w)].cells[col]
/** A cell in a sentence. */
const said = (w: number, col: number) => {
  const { count, frame } = at(w, col)
  return count === null ? 'üstten spanzet yetmez' : `${num(count)} spanzet gerekir${frame ? ' (delikli yan çerçeveli dorsede)' : ''}`
}
/** How many straps the points beside the table's piece allow. */
const room = { rings: Math.floor(usual(0, {}).size[0] / (13610 / 16)) + 2, frame: Math.floor((usual(0, {}).size[0] / 1000) * 3) }

function Body() {
  const h = byHand
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Spanzet hesaplama</h1>
          <p>Yükün ağırlığını ve ölçüsünü yazın; EN 12195-1’e göre üstten kaç spanzet gerektiğini ve sayıyı hangi yönün belirlediğini görün. Üyelik istemez, yazdıklarınız hiçbir yere gönderilmez.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="spanzet-hesaplama" is={Straps} ask={{ question: FIRST, told }} /></div></section>
      <div class="sheet-in prose">
        <h2>Hesap nasıl yapılıyor?</h2>
        <p>
          Üstten bağlanan spanzet yükü zemine bastırır ve sürtünmeyi artırır. Karayolunda yük frenlemede ağırlığının 0,8 katı, virajda ve kalkışta
          0,5 katı kadar kuvvetle zorlanır. Sürtünme katsayısı μ bunun μ katını karşılar; kalanı spanzetlere düşer.
        </p>
        <ul>
          <li><b>Spanzetlere düşen kuvvet</b> = ağırlık × 9,81 × (0,8 − μ). Virajda ve kalkışta 0,8 yerine 0,5 yazılır.</li>
          <li><b>Bir spanzetin tuttuğu</b> = 2 × μ × sin α × STF ÷ f<sub>s</sub>. α kayışın zeminle yaptığı açıdır; f<sub>s</sub> frenleme yönünde 1,25, öteki yönlerde 1,1’dir.</li>
          <li><b>Adet</b> = düşen kuvvet ÷ bir spanzetin tuttuğu, yukarı yuvarlanır. En çok adet isteyen yön belirler.</li>
          <li><b>Devrilme</b> ayrıca denetlenir: ağırlık merkezinin yüksekliği devrilme kenarına uzaklığa göre büyükse (boyuna 0,8, enine 0,5 ile) spanzet sayısı buna göre de hesaplanır.</li>
          <li><b>En az sayı:</b> hesap sıfır ya da küçük çıksa da duvarlara dayanmayan yükte her 4 tona en az bir spanzet (AB rehberi), serbest duran yüke en az iki spanzet (EN 12195-2) konur.</li>
          <li><b>Bağlama halkaları:</b> her spanzete yükün yanında bir çift halka gerekir. Halkalar yaklaşık 85 cm aralıklı sayılır (EN 12640), spanzetin halkaya en çok yarım aralık eğik indiği kabul edilir. Kısa ve ağır yükte sayı buna takılır.</li>
          <li><b>Delikli yan çerçeve:</b> birçok perdeli dorsede dış şasi boydan boya deliklidir. Bir delik 2.000 daN taşır (Krone Multi Lock); her yanda metrede en çok 3 spanzet sayılır. Kısa yükte halkalara göre daha çok spanzet takılabilir. Kapalı kasa ve frigorifik dorsede bu seçim yoktur: yükle dış şasi arasında duvar vardır.</li>
        </ul>

        <h2>Örnek: {num(FIRST.weight)} kg sandık, elle hesap</h2>
        <p>
          Yük {num(FIRST.size[0] / 10)} cm boyunda, {num(width / 10)} cm eninde, {num(height / 10)} cm yüksekliğinde; ahşap taban, kontrplak zemin (μ = 0,45),
          spanzet STF {num(FIRST.stf)} daN. Araç {listed(FIRST.vehicle).name}, kasa eni {num(inner / 10)} cm. Yük duvarlardan uzakta.
        </p>
        <ol>
          <li>Açı: kayış yükün iki yanında {num(out / 10)} cm dışarıdaki raya iner. tan α = {num(height / 10)} ÷ {num(out / 10)}, α = {num(h.alpha, 1)}°, sin α = {num(h.sin, 3)}.</li>
          <li>Frenleme: {num(FIRST.weight)} × 9,81 × (0,8 − 0,45) = {num(h.front.force * 10, 0)} N = {num(h.front.force, 0)} daN.</li>
          <li>Bir spanzet frenlemede: 2 × 0,45 × {num(h.sin, 3)} × {num(FIRST.stf)} ÷ 1,25 = {num(h.front.one, 1)} daN.</li>
          <li>{num(h.front.force, 0)} ÷ {num(h.front.one, 1)} = {num(h.front.force / h.front.one, 1)}, yukarı yuvarlayınca <b>{num(h.front.straps)}</b>.</li>
          <li>Viraj ve kalkış: {num(FIRST.weight)} × 9,81 × (0,5 − 0,45) = {num(h.side.force, 0)} daN; bir spanzet {num(h.side.one, 1)} daN; {num(h.side.straps)} adet yeter. 4 ton kuralı {num(h.least)} adet ister. Devrilme riski yok.</li>
          <li>Belirleyen frenlemedir: <b>{num(h.front.straps)} spanzet</b>.</li>
        </ol>
        <p>
          Aynı sandığı kaydırmaz matın üstüne (μ = 0,6) koyun: sayı {num(told.withMats!)} olur. Belgeli ön duvara boşluksuz dayarsanız frenlemeyi duvar karşılar, {num(told.atWall!)} spanzet kalır.
          Spanzet eklemeden önce sürtünmeyi artırın ve yükü dayayın: ikisi de sayıyı düşürür.
        </p>

        <h2>Sık yüklerde spanzet sayısı</h2>
        <p>Tek parça yük: 600 cm boy, 200 cm en, 150 cm yükseklik; duvarlardan uzak, temiz kontrplak zemin, tenteli TIR. Sütunlar yükün altını, spanzetin STF değerini ve kaydırmaz matı gösterir. Ölçü farklıysa açı, dolayısıyla sayı değişir.</p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Ağırlık</th>{COLUMNS.map(c => <th key={c.head} scope="col" class="n">{c.head}</th>)}</tr></thead>
            <tbody>{table.map(r => <tr key={r.w}><th scope="row">{num(r.w)} kg</th>{r.cells.map((n, i) => <td key={i} class="n">{cell(n)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p>
          {MARK} işaretli sayılar delikli yan çerçeveli dorse ister: 600 cm’lik yükün yanında halkalarla en çok {num(room.rings)} çift nokta, delikli çerçeveyle her yanda en çok {num(room.frame)} spanzet sayıldı; daha kısa yükte ikisi de azalır.
          “Yetmez” yazan yerde yükü ön duvara dayayın, çapraz bağlayın ya da kaydırmaz mat serin. STF 500 yalnız etikette yazıyorsa geçerlidir.
        </p>

        <h2>Etikette ne yazar?</h2>
        <ul>
          <li><b>LC</b> (bağlama kapasitesi): kayışın düz çekmede, kullanımda taşıyabileceği en büyük kuvvet. Etikette iki LC varsa hesaba küçüğü girer. Çapraz ve ilmek bağda bu sayı kullanılır.</li>
          <li><b>STF</b> (standart gergi kuvveti): cırcırın kolu 50 daN el kuvvetiyle çekildiğinde kayışta kalan gergi. Üstten bağlamada bu sayı girer; LC yazmak sonucu kat kat şişirir.</li>
          <li><b>SHF</b> (standart el kuvveti): STF’nin ölçüldüğü el kuvveti, 50 daN.</li>
          <li><b>daN</b> (dekanewton): 10 N. Yaklaşık 1 kg’lık ağırlığın uyguladığı kuvvet.</li>
          <li>Etikette ayrıca boy, malzeme, üretici, üretim yılı, “kaldırmada kullanılmaz” uyarısı ve EN 12195-2 yazar.</li>
        </ul>

        <h2>Köşe koruyucu</h2>
        <p>
          Gergin kayış keskin kenarda kolayca kesilir. Sac, profil, beton ve sert plastik kasa kenarına kayışı çıplak değdirmeyin; koruyucu kılıf ya da köşe
          koruyucu koyun. Uzun köşe profili kayışın bastırmasını daha geniş alana yayar. Bükülmüş çelik sac ve kaydırmaz mat köşe koruyucu olarak kullanılmaz.
        </p>

        <h2>Spanzet ne zaman atılır?</h2>
        <p>Her kullanımdan önce ve sonra gözle bakın. Şunlardan biri varsa kayışı kullanımdan çekin:</p>
        <ul>
          <li>Yük taşıyan liflerde ya da dikişlerde yırtık, kesik, çentik ya da kopma. Bazı üreticiler kenar kesiğine genişliğin %10’una kadar izin verir; standart her hasarda ayırmayı ister.</li>
          <li>Isıdan erime ya da biçim bozulması, kimyasal madde teması.</li>
          <li>Kanca ve cırcırda eğilme, çatlak, belirgin aşınma ya da paslanma.</li>
          <li>Etiketin kopması ya da okunmaması.</li>
        </ul>
        <p>Kayışa düğüm atmayın; cırcıra uzatma kolu takmayın.</p>

        <h2>Yolda denetim ve sorumluluk</h2>
        <ul>
          <li>Karayolları Trafik Kanunu, yükün düşecek, kayacak ya da devrilecek biçimde bağlanmadan yüklenmesini yasaklar. 2026’da ceza 3.000 TL, konteyner ya da tehlikeli madde taşıyan araçta 20.000 TL; araç, eksik giderilmeden yola devam edemez. 1 Ocak 2027’den itibaren tutarlar yeniden değerleme oranıyla (%27,83) artar; hesapla 3.834 TL ve 25.566 TL.</li>
          <li>Sözleşme ya da ticari teamül başka demiyorsa yükü araca koymak, istiflemek, bağlamak ve sabitlemek gönderenin borcudur; taşıyıcı yüklemenin işletme güvenliğine uygun olmasını sağlar (Türk Ticaret Kanunu m. 863).</li>
          <li>AB yol denetiminde gereken sabitleme kuvvetine ulaşmamak önemli kusur, üçte ikisinin altında kalmak tehlikeli kusur sayılır (2014/47/EU, Ek III).</li>
        </ul>
        <p>
          Sonuç, EN 12195-1:2010’un açık rehberlerde anlatıldığı biçimiyle hesaplanır; standardın tam metniyle karşılaştırılmadı. Kararı yüklemeden sorumlu kişi
          verir: etiketleri, zemini, kasa belgesini ve bağlama noktalarını araç başında kontrol edin. Birden çok parça, kat kat yük ya da konteyner için yükü
          {' '}<a href={to('program')}>programa</a> girin.
        </p>
        <p class="sources">
          Kaynaklar: <a href="https://publications.europa.eu/resource/cellar/30c7c1dc-f26e-44af-bd4c-2434b43edd7e.0006.02/DOC_1">AB yük sabitleme rehberi (2014)</a>,
          {' '}<a href="https://standards.iteh.ai/catalog/standards/cen/72067d57-b90c-4ca5-8bd0-f876e25e6a6e/en-12195-1-2010">EN 12195-1:2010</a>,
          {' '}EN 12195-2 (kayış, etiket, ayırma ölçütleri),
          {' '}<a href="https://www.wistra.eu/fileadmin/media/downloads/Instruction-manual-for-lashing-straps.pdf">bir üretici kullanım talimatı</a>,
          {' '}<a href="https://www.mevzuat.gov.tr/MevzuatMetin/1.5.2918.pdf">Karayolları Trafik Kanunu m. 65</a>,
          {' '}<a href="https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6102.pdf">Türk Ticaret Kanunu m. 863</a>,
          {' '}<a href="https://www.resmigazete.gov.tr/eskiler/2026/11/20261124-3.htm">2026 yeniden değerleme oranı</a>,
          {' '}<a href="https://publications.europa.eu/resource/celex/32014L0047">Direktif 2014/47/EU</a>,
          {' '}<a href="https://www.krone-trailer.com/produkte/ladungssicherung/krone-multi-safe-system">Krone Multi Lock yan çerçevesi</a>,
          {' '}<a href="https://douanes.public.lu/dam-assets/publications/brochures/arrimage-des-charges/load-securing-edition-2025.pdf">Lüksemburg yük güvenliği rehberi (2025)</a>. Okunma: Aralık 2026.
        </p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'spanzet-hesaplama', group: 'tool', order: 6, name: 'Spanzet hesaplama',
    line: 'Ağırlık ve ölçüden spanzet sayısı, belirleyen yön, çizim ve elle hesap.',
    title: 'Spanzet hesaplama: kaç spanzet gerekir?',
    about: 'Yükün ağırlığını ve ölçüsünü yazın; EN 12195-1’e göre kaç spanzet gerektiğini, frenleme ve devrilme denetimini ve elle hesabını görün.',
    asked: [
      ['Kaç spanzet gerekir?', `Ağırlığa, sürtünmeye, kayış açısına ve etiketteki STF’ye bağlıdır. ${num(FIRST.weight)} kg’lık sandık ahşap tabanla kontrplak zeminde ${num(told.count!)} spanzet ister; kaydırmaz matla ${num(told.withMats!)}, belgeli ön duvara dayalıyken ${num(told.atWall!)}.`],
      ['10 ton yük kaç spanzetle bağlanır?', `600 × 200 × 150 cm tek parça, ahşap taban, kontrplak zemin: STF 250 daN ile ${said(10000, 0)}. STF 500 ile ${said(10000, 1)}. Kaydırmaz mat ve STF 500 ile ${said(10000, 3)}.`],
      ['Spanzet kaç ton çeker?', 'Etikette LC olarak yazan kuvveti taşır; LC 2.500 daN yaklaşık 2,5 tonluk kuvvettir. Bu, spanzetin 2,5 ton yük tuttuğu anlamına gelmez: üstten bağlamada belirleyen STF, sürtünme ve açıdır.'],
      ['Yük bağlama hesabı hangi standarda göre yapılır?', 'Karayolunda EN 12195-1:2010 kullanılır: frenlemede 0,8 g, yana ve arkaya 0,5 g. Konteynerde CTU Kodu, 3,5 t ve altı araçlarda başka kurallar uygulanır.'],
      ['Kaydırmaz mat spanzet sayısını azaltır mı?', `Evet. Sürtünme 0,45’ten 0,6’ya çıkınca örnek yükte ${num(told.count!)} spanzet ${num(told.withMats!)}’e iner. Matın sürtünme değeri belgesinde yazmalıdır.`],
    ],
    Body,
  },
} satisfies Sheets

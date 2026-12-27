// "Çeki listesi örneği": the table first, the template as a download, then what each column
// is for. The example can be opened in the program as a finished plan.
import { kg, num } from '../../../format'
import { Island } from '../../island'
import type { Sheets } from '../../sheet'
import { program, to } from '../../to'
import Template from './island'
import { LINES, numbers, sum, volume } from './list'
import { exampleHash } from './planned'

const hash = exampleHash()
const cartons = () => num(sum(() => 1)), gross = () => kg(sum(l => l.gross)), net = () => kg(sum(l => l.net)), cubic = () => num(sum(volume), 1, true)

const COLUMNS: [name: string, what: string, read: string][] = [
  ['Koli no', 'Kolinin üstündeki numara ya da aralık: 1-120.', 'Koli adedini doğrular.'],
  ['Ürün adı', 'Koliyi açmadan tanıtacak ad.', 'Kalemin adı olur.'],
  ['Ambalaj türü', 'Koli, palet, sandık, varil.', 'Malın türü olur.'],
  ['Koli adedi', 'O satırdaki koli sayısı.', 'Adet olur.'],
  ['Boy, en, yükseklik', 'Dolu kolinin dış ölçüsü, cm.', 'Yerleştirme bu ölçüyle yapılır.'],
  ['Birim net ağırlık', 'Bir kolideki malın ağırlığı.', 'Brüt yazılmışsa brüt kullanılır.'],
  ['Birim brüt ağırlık', 'Ambalajıyla bir kolinin ağırlığı.', 'Araç ve dingil yükü bununla hesaplanır.'],
  ['Teslim yeri', 'Malın ineceği şehir ya da müşteri.', 'Durak olur; önce inecek mal kapıya yakın durur.'],
  ['Dik taşınır', 'Evet ya da Hayır.', 'Evet ise koli yan yatırılmaz.'],
]

function Body() {
  const no = numbers()
  return (
    <>
      <header class="page-head facts-head">
        <div class="sheet-in">
          <h1>Çeki listesi örneği (Excel)</h1>
          <p>Doldurulmuş örnek, silip kendi malınızı yazacağınız Excel şablonu ve sütunların anlamı.</p>
        </div>
      </header>
      <div class="sheet-in facts-table">
        <div class="scroll across" role="region" aria-label="Örnek çeki listesi" tabIndex={0}>
          <table class="figures">
            <thead>
              <tr>
                <th scope="col">Ürün</th><th scope="col" class="n">Koli</th><th scope="col" class="n">Ölçü, cm</th><th scope="col" class="n">Brüt, kg/koli</th>
                <th scope="col" class="n">Net, kg/koli</th><th scope="col">Koli no</th><th scope="col">Teslim yeri</th><th scope="col" class="n">Hacim, m³</th>
              </tr>
            </thead>
            <tbody>
              {LINES.map((l, i) => (
                <tr key={l.name}>
                  <th scope="row">{l.name}</th><td class="n">{num(l.cartons)}</td><td class="n">{l.size.join(' × ')}</td><td class="n">{num(l.gross, 1)}</td>
                  <td class="n">{num(l.net, 1)}</td><td>{no[i]}</td><td>{l.to}</td><td class="n">{num(l.cartons * volume(l), 2, true)}</td>
                </tr>
              ))}
              <tr class="on"><th scope="row">Toplam</th><td class="n">{cartons()}</td><td /><td class="n">{gross()}</td><td class="n">{net()}</td><td /><td /><td class="n">{cubic()}</td></tr>
            </tbody>
          </table>
        </div>
        <Island name="ceki-listesi-ornegi" is={Template} ask={{ open: program(hash) }} />
      </div>
      <div class="sheet-in prose">
        <h2>Çeki listesi nedir?</h2>
        <p>
          Gümrük Yönetmeliği’nin tanımıyla çeki listesi, bir faturadaki mal çeşitli kaplara konduğunda her kapta ne kadar eşya
          bulunduğunu gösteren belgedir. Satıcı ya da gönderici faturayla birlikte hazırlar; beyan sahibi de hazırlayabilir. Nakliyeci
          aynı listeden araç sayısını çıkarır, depo da yükü bu listeyle sayar.
        </p>
        <p>Faturada tutar yazar; çeki listesinde kap sayısı, ölçü ve ağırlık yazar. İngilizcesi “packing list”tir.</p>

        <h2>Hangi sütunlar gerekir?</h2>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Sütun</th><th scope="col">Ne yazılır</th><th scope="col">Programda</th></tr></thead>
            <tbody>{COLUMNS.map(([name, what, read]) => <tr key={name}><th scope="row">{name}</th><td>{what}</td><td>{read}</td></tr>)}</tbody>
          </table>
        </div>
        <p>
          Gümrük ve alıcı ayrıca fatura numarasını, gönderen ve alıcı bilgisini, kap işaretlerini isteyebilir; bunları tablonun üstüne
          yazın.
        </p>

        <h2>Listeyi hazırlarken</h2>
        <ul>
          <li><b>Dolu koliyi ölçün.</b> Boş kolinin ölçüsü dolu koliden küçüktür; o ölçüyle hesaplanan adet araca sığmaz.</li>
          <li><b>Bir satırda tek ölçü olsun.</b> Aynı üründen iki boy koli varsa iki satır yazın.</li>
          <li><b>Ağırlığın neye ait olduğu başlıkta yazsın.</b> “Birim” ya da “toplam” yazmayan ağırlık sütunu yanlış okunabilir.</li>
          <li><b>Koli numaralarını kolilerin üstüne de yazın.</b> Rampada eksik koli, numarasından bulunur.</li>
        </ul>
        <p>
          Şablondaki satırlar örnektir; silip kendi malınızı yazın, başlıkları değiştirmeyin. Doldurduğunuz dosyayı{' '}
          <a href={to('program')}>programda</a> açın: sütunları kendisi tanır.
        </p>
        <p class="sources">
          Kaynak: <a href="https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik/7.5.13472.htm" rel="noopener">Gümrük Yönetmeliği m.117</a>. Aralık 2026’da okundu.
        </p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'ceki-listesi-ornegi', group: 'tool', order: 22, name: 'Çeki listesi örneği',
    line: 'Excel şablonu, doldurulmuş örnek ve sütunların anlamı.',
    title: 'Çeki listesi örneği, Excel şablonu (packing list)',
    about: 'Doldurulmuş çeki listesi örneği, Türkçe ve İngilizce başlıklı Excel şablonu, gereken sütunlar ve listeyi yük planına çevirmenin yolu.',
    get asked(): [string, string][] {
      return [
        ['Çeki listesinde hangi bilgiler olur?', 'Ürün adı, ambalaj türü, koli numarası, koli adedi, kolinin ölçüsü, net ve brüt ağırlık. Birden çok teslim yeri varsa her satıra teslim yeri de yazın.'],
        ['Çeki listesini kim hazırlar?', 'Satıcı ya da gönderici faturayla birlikte hazırlar; Gümrük Yönetmeliği’ne göre beyan sahibi de hazırlayabilir.'],
        ['Net ve brüt ağırlık farkı nedir?', `Net ağırlık malın kendisidir, brüt ağırlık ambalajıyla birliktedir. Örnek listede ${cartons()} kolinin net ağırlığı ${net()}, brüt ağırlığı ${gross()}’dır.`],
        ['Çeki listesinden kaç TIR gerektiği nasıl bulunur?', `Her satırın hacmini ve ağırlığını toplamak bir ön fikir verir: örnek listede ${cubic()} m³ ve ${gross()}. Kesin sayı için kolilerin araca tek tek yerleştirilmesi gerekir; şablonu programa bıraktığınızda bu yapılır.`],
      ]
    },
    Body,
  },
} satisfies Sheets

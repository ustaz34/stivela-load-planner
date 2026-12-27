// "TIR, dorse ve kamyon ölçüleri": trailers side by side, then trucks and vans, drawings to
// scale and the outer sizes the road allows.
import { Fragment } from 'preact'
import { num } from '../../../format'
import { evenMost } from '../../calc/even'
import { listed } from '../../calc/fleet'
import { Across, m, Outline } from '../../calc/outline'
import { unbroken } from '../../calc/tie'
import type { Sheet, Sheets } from '../../sheet'
import { to } from '../../to'
import { CARTON, LAW, road, SOURCES, type Road } from './data'

/** Trucks on which one axle is full before the payload is, when the load lies evenly: t. */
const even = await Promise.all(['rigid-2ax-16t', 'rigid-3ax-26t', 'rigid-3ax-26t-uzun', 'rigid-4ax-32t-daf'].map(async id => num(Math.floor((await evenMost(id)).kg / 100) / 10, 1, true)))
const all = await road()
const [tente, mega, frigo, kutu] = all.trailers
const box = CARTON.size.map(v => v / 10).join(' × ')
const metre = (mm: number) => num(mm / 1000, 2, true)
const NEXT = ['tira-kac-palet-sigar', 'ldm-hesaplama', 'dingil-agirligi-hesaplama']

function Body({ sheets }: { sheets: Sheet[] }) {
  return (
    <>
      <header class="page-head facts-head">
        <div class="sheet-in">
          <h1>TIR, dorse ve kamyon ölçüleri</h1>
          <p>İç ölçü, yükleme açıklığı, palet sayısı ve yük: tenteli, mega, frigo, kamyon, panelvan.</p>
        </div>
      </header>
      <div class="sheet-in facts-table">
        <Across
          label="Dorse ölçüleri tablosu"
          heads={all.trailers.map(t => ({ name: t.short, full: listed(t.id).name }))}
          rows={[
            ['İç boy, m', all.trailers.map(t => m(t.inner[0]))],
            ['İç en, m', all.trailers.map(t => m(t.inner[1]))],
            ['Yük yüksekliği, m', all.trailers.map(t => m(t.inner[2]))],
            ['Yandan yükleme yüksekliği, m', all.trailers.map(t => (t.side ? m(t.side) : 'sabit duvar'))],
            ['Arka kapı eni, m', all.trailers.map(t => m(t.rear[0]))],
            ['Arka kapı yüksekliği, m', all.trailers.map(t => m(t.rear[1]))],
            ['Hacim, m³', all.trailers.map(t => num(t.volume, 1, true))],
            ['Euro palet, 80 × 120', all.trailers.map(t => num(t.euro))],
            ['Sanayi paleti, 100 × 120', all.trailers.map(t => num(t.industrial))],
            [`${box} cm koli, adet`, all.trailers.map(t => num(t.cartons))],
            ['Karayolunda yük, kg', all.trailers.map(t => num(t.load))],
            ['Boş dorse, kg', all.trailers.map(t => num(t.tare))],
          ]}
        />
        <p>
          Paletler tek kat ve aralarında boşluk bırakılmadan sayıldı; 34 euro palette boyda yalnız 1 cm pay kalır, uygulamada 33 planlanır.
          Karayolundaki yük, ağır bir çekiciyle 40 t’luk katar için ihtiyatlı değerdir. Frigorifik dorsenin boş ağırlığında soğutma ünitesi de vardır.
        </p>
        <div class="tool-do">{sheets.filter(s => NEXT.includes(s.path)).toSorted((a, b) => NEXT.indexOf(a.path) - NEXT.indexOf(b.path)).map((s, i) => <a key={s.path} class={i ? 'btn' : 'btn main'} href={to(s.path)}>{s.name}</a>)}</div>
      </div>
      <div class="sheet-in prose">
        <h2>Ölçekli çizim</h2>
        <p>Üstte yandan, altta arkadan bakış. Kesik çizgi arka kapı açıklığıdır. Bütün çizimler aynı ölçektedir.</p>
        <div class="wide outlines">
          {all.trailers.map(t => <Outline key={t.id} name={listed(t.id).name} inner={t.inner} door={t.rear} />)}
          {[all.trucks[3], all.vans[1]].map(t => <Outline key={t.id} name={listed(t.id).name} inner={t.inner} door={t.door} blocked={t.blocked} />)}
        </div>

        <h2>2, 3 ve 4 dingilli kamyon ölçüleri</h2>
        <Rows label="Kamyon ölçüleri tablosu" rows={all.trucks} axles />
        <p>* Kasa ölçüsü örnektir. Kamyonun kasası üstyapıcıya göre değişir; yükü planlamadan önce kendi aracınızı ölçün.</p>
        <p>
          Yük sütunu, izin verilen toplam ağırlıktan boş ağırlık çıkınca kalandır. Yük kasaya boydan boya eşit yayılırsa bazı kamyonlarda bir dingil, taşıma
          sınırına gelmeden dolar. 16 t kamyonda arka dingil {even[0]} t yükte; 26 t on tekerde ön dingil, 7,3 m kasada {even[1]} t, uzun kasada {even[2]} t
          yükte; kırkayakta arka dingiller {even[3]} t yükte sınıra ulaşır. Daha ağır yükü bu dingilden uzağa koymak gerekir.
        </p>

        <h2>Panelvan ve kamyonet ölçüleri</h2>
        <Rows label="Panelvan ölçüleri tablosu" rows={all.vans} />
        <p>Panelvanda boy, zeminden ölçülen boydur; tekerlek yuvaları eni daraltır. Yük, ruhsattaki taşıma sınırını geçemez.</p>

        <h2>Karayolunda en büyük dış ölçüler</h2>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Ölçü</th><th scope="col" class="n">En çok, m</th></tr></thead>
            <tbody>
              {([
                ['Genişlik', LAW.width], ['Genişlik, frigorifik üstyapı', LAW.reefer], ['Yükseklik, yükle birlikte', LAW.height], ['Kamyonun boyu', LAW.truck],
                ['Römorkun boyu', LAW.trailer], ['Çekici ve yarı römork (TIR) boyu', LAW.semi], ['Römorklu kamyonun boyu', LAW.drawbar],
              ] as const).map(([name, mm]) => <tr key={name}><th scope="row">{name}</th><td class="n">{metre(mm)}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p>
          Mega dorsenin iç yüksekliği {m(mega.inner[2])} m’dir. Yükseklik sınırı ({metre(LAW.height)} m) yerden ölçüldüğü için mega dorse,
          beşinci tekerleği alçak bir çekici ister. Yandan yüklemede forklift üst yan kirişin altından girer; bazı mega dorselerde bu
          açıklık modele göre 2,595 ile 2,845 m arasındadır.
        </p>
        <p class="sources">
          Karayolu ölçüleri: <a href="https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik/7.5.8182.pdf" rel="noopener">Karayolları Trafik Yönetmeliği m.128</a>.
          Aşağıdaki belgeler Aralık 2026’da okundu.
        </p>
        <ul class="sources">
          {SOURCES.map(([what, links]) => (
            <li key={what}>
              {what}: {links.map(([name, href], i) => <Fragment key={href}>{i > 0 && ', '}<a href={href} rel="noopener">{name}</a></Fragment>)}.
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

function Rows({ label, rows, axles }: { label: string; rows: (Road['vans'][number] & { axles?: number; example?: boolean })[]; axles?: boolean }) {
  return (
    <div class="scroll across" role="region" aria-label={label} tabIndex={0}>
      <table class="figures">
        <thead>
          <tr>
            <th scope="col">Araç</th>{axles && <th scope="col" class="n">Dingil</th>}<th scope="col" class="n">İç boy, m</th><th scope="col" class="n">İç en, m</th>
            <th scope="col" class="n">Yükseklik, m</th><th scope="col" class="n">Yük, kg</th><th scope="col" class="n">Euro palet</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <th scope="row">{unbroken(listed(r.id).name)}{r.example && ' *'}</th>{axles && <td class="n">{r.axles}</td>}
              {r.inner.map((v, i) => <td key={i} class="n">{m(v)}</td>)}
              <td class="n">{num(r.load)}</td><td class="n">{num(r.euro)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default {
  tr: {
    path: 'tir-dorse-olculeri', group: 'tool', order: 21, name: 'TIR, dorse ve kamyon ölçüleri',
    line: 'Tenteli, mega, frigo dorse, kamyon ve panelvanın iç ölçüsü, kapısı, yükü.',
    title: 'TIR, dorse ve kamyon ölçüleri (iç ölçü, m³)',
    about: 'Tenteli, mega, frigorifik TIR dorsesi, 2, 3 ve 4 dingilli kamyon ve panelvanın iç ölçüsü, yükleme açıklığı, palet sayısı ve yükü.',
    // Numbers are written when the page is drawn: only then is the language of the page set.
    get asked(): [string, string][] {
      return [
      ['TIR dorsesinin iç ölçüsü nedir?', `13,6 m tenteli dorsede iç boy ${m(tente.inner[0])} m, en ${m(tente.inner[1])} m, yandan yükleme yüksekliği ${m(tente.side!)} m. Hacim ${num(tente.volume, 1, true)} m³.`],
      ['TIR kaç euro palet alır?', `Tek kat istifte, aralarında boşluk bırakmadan ${num(tente.euro)} euro palet (80 × 120) sığar; boyda 1 cm pay kaldığı için uygulamada 33 planlanır. Sanayi paletinden (100 × 120) ${num(tente.industrial)} adet sığar.`],
      ['Mega dorse ile normal tenteli dorsenin farkı nedir?', `Mega dorsenin iç yüksekliği ${m(mega.inner[2])} m, normal tentelinin yük yüksekliği ${m(tente.inner[2])} m’dir. Mega alçak çekici ister. ${box} cm koliden mega dorseye ${num(mega.cartons)}, normal tenteli dorseye ${num(tente.cartons)} adet sığar.`],
      ['Frigorifik dorse kaç palet alır?', `İç boy ${m(frigo.inner[0])} m, en ${m(frigo.inner[1])} m. Tek kat istifte ${num(frigo.euro)} euro palet ya da ${num(frigo.industrial)} sanayi paleti sığar.`],
      ['TIR kaç ton yük taşır?', `Türkiye’de katarın toplam ağırlığı en çok 40 t’dur. İhtiyatlı yük değeri tenteli dorsede ${num(tente.load)} kg, kapalı kasada ${num(kutu.load)} kg, frigorifikte ${num(frigo.load)} kg’dır. Kesin değeri çekicinizin ve dorsenizin ruhsattaki ağırlıkları belirler.`],
      ]
    },
    Body,
  },
} satisfies Sheets

// "Palete kaç koli sığar?": the calculator, common cartons on common pallets, and what the
// pattern, an overhang and the vehicle do to a pallet. Every count is worked out while the
// site is built.
import { kg, num, size as sizeText } from '../../../format'
import type { Vec3 } from '../../../model'
import type { PalletType } from '../../../state/pallets'
import { listed, vehicle } from '../../calc/fleet'
import { doorOf, twoHigh, twoHighRule } from '../../calc/pallet-count'
import { now } from '../../calc/now'
import { tie, unbroken } from '../../calc/tie'
import { Island } from '../../island'
import type { Sheets } from '../../sheet'
import { to } from '../../to'
import { answer, stacked, type Question } from './count'
import Pallet from './island'

const types = now<PalletType[]>('palletTypes') as PalletType[]
const type = (name: string) => types.find(t => t.name === name)!
const EURO = type('EPAL 1')
const FIRST: Question = { size: [400, 300, 250], weight: 8, turn: 'upright', pallet: EURO, height: 1800, most: EURO.rated, overhang: 0 }
const told = await answer(FIRST, now)

const WEIGHT = 5
const COMMON: Vec3[] = [[600, 400, 400], [600, 400, 300], [500, 400, 400], [500, 300, 250], [400, 300, 300], [400, 300, 250], [300, 200, 200]]
const ACROSS = ['EPAL 1', 'EPAL 2', 'CHEP 1200x1000', 'EPAL 6'].map(type)
const of = (size: Vec3, pallet: PalletType) => stacked(now, { ...FIRST, size, weight: WEIGHT, pallet, most: pallet.rated })
const table = await Promise.all(COMMON.map(async size => ({ size, counts: await Promise.all(ACROSS.map(async p => (await of(size, p)).per)) })))

/** Highest pallet that goes through the door and under the roof, alone and two high. */
const HIGH = ['cnt-20dc', 'cnt-40dc', 'cnt-40hc', 'semi-tente-136', 'semi-mega-136'].map(id => {
  const v = vehicle(id)
  return { id, one: doorOf(v), two: twoHigh(v) }
})
const [trailer, box] = told.ways
const floor = (h: number) => Math.floor(h / 10)
const euro1 = table[0].counts[0]

function Body() {
  return (
    <>
      <header class="page-head">
        <div class="sheet-in">
          <h1>Palete kaç koli sığar?</h1>
          <p>Koli ve palet ölçüsünü yazın; palete kaç koli sığdığını, kat dizilimini, ağırlığı ve TIR’a kaç palet girdiğini görün.</p>
        </div>
      </header>
      <section class="tool-band"><div class="sheet-in"><Island name="palete-koli-dizme" is={Pallet} ask={{ question: FIRST, told, types }} /></div></section>
      <div class="sheet-in prose">
        <h2>Sık kullanılan koliler: paletlere göre adet</h2>
        <p>Koli {num(WEIGHT)} kg ve dik, taşma yok, paletli yükseklik en çok {num(FIRST.height / 10)} cm (paletin kendisi dahil).</p>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Koli</th>{ACROSS.map(p => <th key={p.name} scope="col" class="n">{tie(p.name.replace(/ \d+x\d+$/, ''))}<small>{num(p.size[0] / 10)} × {num(p.size[1] / 10)}</small></th>)}</tr></thead>
            <tbody>{table.map(r => <tr key={r.size.join()}><th scope="row" class="size">{sizeText(r.size)}</th>{r.counts.map((c, i) => <td key={ACROSS[i].name} class="n">{num(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>

        <h2>Kolon istif mi, çapraz (örme) istif mi?</h2>
        <p>
          Kolon istifte her koli alttakinin tam üstüne oturur, köşeler üst üste gelir. Çapraz istifte katlar ters döner ve sütunlar birbirine
          bağlanır, ama kutuların ezilme dayanımı belirgin biçimde düşer. Amerikan oluklu mukavva birliğinin (Fibre Box Association) Temmuz 2021’de
          yayımladığı sonuçlara göre tek kutuya oranla dayanım kaybı kolon istifte %12-20, çapraz istifte %49-54’tür. Alt sıradaki kolinin
          dayanımı sınırdaysa kolon istif yapın ve paleti streç filmle sarın. Buradaki adetler kolon istife göredir.
        </p>
        <p class="sources">Kaynak: <a href="https://www.fibrebox.org/news/the-tech-box-july-2021" rel="noopener">Fibre Box Association, The Tech Box, Temmuz 2021</a>.</p>

        <h2>Koli paletten taşarsa ne olur?</h2>
        <p>
          Kenardan taşan kolinin o taraftaki duvarı havada kalır ve yük taşımaz. Virginia Tech’in Fibre Box Association için yaptığı testte bir kat koli
          paletin dört kenarından da yaklaşık 2,5 cm taşınca katın basma dayanımı %13,8 ile %28,2 arasında düştü. Taşan paletler yan yana yüklenirken birbirine
          takılır ve araca daha az sığar. Koli ölçüsü henüz değişebiliyorsa palete taşmadan oturan bir ölçü seçin.
        </p>
        <p class="sources">Kaynak: <a href="https://www.fibrebox.org/assets/2025/07/Pallet_Overhang_Phase_1.pdf" rel="noopener">Virginia Tech, Pallet Overhang Phase 1</a>.</p>

        <h2>Palet yüksekliğini araç belirler</h2>
        <div class="scroll">
          <table class="figures">
            <thead><tr><th scope="col">Araç</th><th scope="col" class="n">Tek kat, en çok</th><th scope="col" class="n">Üst üste iki palet, her biri en çok</th></tr></thead>
            <tbody>{HIGH.map(h => <tr key={h.id}><th scope="row">{unbroken(listed(h.id).name)}</th><td class="n">{num(floor(h.one))} cm</td><td class="n">{num(floor(h.two))} cm</td></tr>)}</tbody>
          </table>
        </div>
        <p>
          Tablodaki değerler paletli yüksekliktir; forkliftin kaldırıp koyma payını bunlardan düşün. Konteynerde sınır kapıdır. {twoHighRule()} Üst
          üste koyacaksanız alttaki paletin kolileri üsttekinin ağırlığını taşımalıdır.
        </p>

        <h2>Paletli mi, paletsiz mi?</h2>
        <p>
          {tie(sizeText(FIRST.size))} koliden 13,6 m tenteli TIR’a paletle {num(trailer.pallets)} palet × {num(told.per)} = {num(trailer.pallets * told.per)} adet,
          paletsiz {num(trailer.loose)} adet yüklenir. 40’ konteynere paletle {num(box.pallets * told.per)}, paletsiz {num(box.loose)} adet girer. Palet yer kaplar,
          üstünde kalan boşluk da kullanılmaz; buna karşılık yükleme forkliftle yapılır, koliler tek tek elden geçmez.
        </p>
        <p>
          TIR’a boşluk bırakmadan {num(trailer.pallets)} euro palet sığar, ama boyda yalnız {num((vehicle(trailer.id).inner[0] - 17 * 800) / 10)} cm pay kalır.
          Uygulamada 13,6 m dorseye 33 euro palet planlanır; siparişi 33 palete göre verin.
        </p>
        <p class="sources">33 euro paletin kaynağı: <a href="https://dhl.com/content/dam/dhl/local/no/dhl-freight/documents/pdf/no-freight-payload-calculation-en.pdf" rel="noopener">DHL Freight Norveç, 13,6 m dorse</a>.</p>
        <p>Koliler paletsiz gidecekse <a href={to('konteynere-kac-koli-sigar')}>konteynere kaç koli sığar</a> hesabını, farklı kolileriniz varsa <a href={to('cbm-hesaplama')}>CBM hesabını</a> kullanın.</p>
      </div>
    </>
  )
}

export default {
  tr: {
    path: 'palete-koli-dizme', group: 'tool', order: 5, name: 'Palete kaç koli sığar?',
    line: 'Kat dizilimi, yükseklik, ağırlık ve TIR’a kaç palet, kaç koli girdiği.',
    title: 'Palete kaç koli sığar? Koli palet hesaplama',
    about: 'Koli ve palet ölçüsünü yazın: palete kaç koli sığdığını, kat dizilimini, paletli yüksekliği, ağırlığı ve TIR’a kaç palet girdiğini görün.',
    asked: [
      ['80 × 120 euro palete kaç koli sığar?', `Koli ölçüsüne bağlıdır. 60 × 40 × 40 cm, ${kg(WEIGHT)}’lık koliden, paletli yükseklik ${num(FIRST.height / 10)} cm iken ${num(euro1)} adet sığar. Kendi ölçünüzü yukarıya yazın.`],
      ['40 × 30 × 25 cm koli palete kaç adet sığar?', `Paletli yükseklik ${num(FIRST.height / 10)} cm iken 80 × 120 cm palete ${num(table[5].counts[0])}, 100 × 120 cm palete ${num(table[5].counts[1])} adet sığar.`],
      ['Palet yüksekliği en fazla ne olmalı?', `Araca göre değişir. Tek palet için 40’ konteynerde kapı ${num(floor(HIGH[1].one))} cm, tenteli TIR’da yükleme yüksekliği ${num(floor(HIGH[3].one))} cm’dir. ${twoHighRule()} Forklift için pay bırakın.`],
      ['TIR’a kaç euro palet sığar?', '13,6 m dorseye uygulamada 33 euro palet (80 × 120 cm) planlanır.'],
      ['Koliler paletten taşabilir mi?', 'Taşan koli daha kolay ezilir: Virginia Tech’in testinde dört kenardan 2,5 cm taşma, bir kat kolinin basma dayanımını %13,8 ile %28,2 arasında düşürdü. Mümkünse koli ölçüsünü palete göre seçin.'],
    ],
    Body,
  },
} satisfies Sheets

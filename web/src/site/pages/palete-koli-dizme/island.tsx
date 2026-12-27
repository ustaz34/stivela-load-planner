// A carton and a pallet: how many go on it, how they lie, and what that means for a vehicle.
import { kg, num, pct, size as sizeText } from '../../../format'
import type { Vec3 } from '../../../model'
import type { PalletType } from '../../../state/pallets'
import { Cell, NumberField, Select, Tick } from '../../../ui/primitives'
import { useAnswer } from '../../calc/ask'
import { listed, vehicle } from '../../calc/fleet'
import { refusal } from '../../calc/pallet-count'
import { Share, useQuestion } from '../../calc/share'
import { tie } from '../../calc/tie'
import { Out, Tool } from '../../calc/tool'
import { answer, layers, OWN_PALLET, OWN_SIDES, OWN_WEIGHT, ownPallet, read, uneven, type Answer, type Question, type Way } from './count'
import { Views } from './view'

const OWN = 'own'

export default function Pallet({ question, told, types }: { question: Question; told: Answer; types: PalletType[] }) {
  const [q, setQ] = useQuestion(question, raw => read(raw, types))
  const { answer: found, asked, busy, fault } = useAnswer({ question, told }, q, answer)
  const a = { ...found, q: asked }
  const set = (part: Partial<Question>) => setQ(b => ({ ...b, ...part }))
  const side = (k: number) => (v: number | null) => v !== null && set({ size: q.size.map((s, i) => (i === k ? v * 10 : s)) as Vec3 })
  const own = (k: number) => (v: number | null) => v !== null && set({ pallet: { ...q.pallet, size: q.pallet.size.map((s, i) => (i === k ? v * 10 : s)) as Vec3 } })
  const chosen = types.some(t => t.name === q.pallet.name) ? q.pallet.name : OWN
  const choose = (name: string) => {
    const t = types.find(t => t.name === name)
    set(t ? { pallet: t, most: t.rated } : { pallet: ownPallet(q.pallet.size, q.pallet.weight) })
  }
  return (
    <Tool busy={busy}>
      <div class="tool-in">
        <div class="form c3">
          <NumberField label="Koli boyu" unit="cm" digits={1} min={10} max={300} value={q.size[0] / 10} onChange={side(0)} />
          <NumberField label="Koli eni" unit="cm" digits={1} min={10} max={300} value={q.size[1] / 10} onChange={side(1)} />
          <NumberField label="Koli yüksekliği" unit="cm" digits={1} min={10} max={300} value={q.size[2] / 10} onChange={side(2)} />
        </div>
        <div class="form c3">
          <NumberField label="Koli ağırlığı" unit="kg" digits={1} max={2000} value={q.weight} onChange={v => v !== null && set({ weight: v })} />
          <div class="span2">
            <Select label="Palet" value={chosen} options={[...types.map(t => [t.name, `${t.name}, ${num(t.size[0] / 10)} × ${num(t.size[1] / 10)} cm`] as const), [OWN, 'Başka ölçü'] as const]} onChange={choose} />
          </div>
        </div>
        {chosen === OWN && (
          <div class="form c4 palet-own">
            {['Palet boyu', 'Palet eni', 'Palet yüksekliği'].map((label, k) => (
              <NumberField key={label} label={label} unit="cm" digits={1} min={OWN_SIDES[k][0]} max={OWN_SIDES[k][1]} value={q.pallet.size[k] / 10} onChange={own(k)} />
            ))}
            <NumberField label="Boş ağırlık" unit="kg" digits={1} max={OWN_WEIGHT} value={q.pallet.weight} onChange={v => v !== null && set({ pallet: { ...q.pallet, weight: v } })} />
          </div>
        )}
        <div class="form c3">
          <NumberField label="Paletli yükseklik" unit="cm" min={30} max={300} value={q.height / 10} onChange={v => v !== null && set({ height: v * 10 })} />
          <NumberField label="En çok yük" unit="kg" min={1} max={5000} value={q.most} onChange={v => v !== null && set({ most: v })} />
          <NumberField label="En çok taşma" unit="cm" digits={1} max={3} value={q.overhang / 10} onChange={v => v !== null && set({ overhang: Math.round(v * 10) })} />
        </div>
        <Tick checked={q.turn === 'any'} onChange={on => set({ turn: on ? 'any' : 'upright' })}>Koli yan yatırılabilir</Tick>
        <p class="hint">Dolu kolinin dış ölçüsünü yazın. “Paletli yükseklik” paletin yüksekliğini de içerir. “En çok yük” paletin kendi ağırlığını içermez ve paletin taşıma sınırını aşamaz. Taşma her kenar içindir.</p>
      </div>
      <Out busy={busy} fault={fault}><Result a={a} busy={busy} /></Out>
      {a.better.length > 0 && <Better n={a.per} better={a.better} onPick={size => set({ size })} />}
      {a.per > 0 && <Vehicles a={a} />}
    </Tool>
  )
}

type Told = Answer & { q: Question }
const WHY = {
  tooBig: 'Bu koli bu palete bu yükseklikte sığmıyor. Daha büyük bir palet seçin, “Paletli yükseklik” değerini artırın ya da taşmaya veya kolinin yan yatmasına izin verin.',
  tooHeavy: 'Bir kolinin ağırlığı paletin taşıyabileceği yükü aşıyor. “En çok yük” değerini ya da paleti değiştirin.',
  noRoom: 'Bu ölçülerle palet dizilemedi. Koli ve palet ölçülerini denetleyin.',
}

function Result({ a, busy }: { a: Told; busy: boolean }) {
  const { q, build } = a
  if (!build) return <p class="tool-answer" aria-live="polite">{WHY[a.reason ?? 'noRoom']}</p>
  const all = layers(build), per = [...new Set(all.map(l => l.pieces.length))], mixed = uneven(build)
  const area = all[0].pieces.reduce((s, p) => s + p.w * p.d, 0) / (q.pallet.size[0] * q.pallet.size[1])
  const full = (a.per + 1) * q.weight > Math.min(q.pallet.rated, q.most)
  return (
    <>
      <p class="tool-answer" aria-live="polite"><b>{num(a.per)} koli</b> bir palete sığar. Palet: {q.pallet.name}, {num(q.pallet.size[0] / 10)} × {num(q.pallet.size[1] / 10)} cm.</p>
      <div class="form c3">
        <Cell label={mixed ? 'En alt sırada' : 'Bir katta'}>{mixed || per.length === 1 ? num(all[0].pieces.length) : all.map(l => l.pieces.length).join(' + ')}</Cell>
        <Cell label="Kat sayısı">{mixed ? 'karışık' : num(all.length)}</Cell>
        <Cell label="Paletli yükseklik">{tie(`${num(build.size[2] / 10, 1)} cm`)}</Cell>
        <Cell label="Kolilerin ağırlığı">{tie(kg(a.per * q.weight))}</Cell>
        <Cell label="Paletli ağırlık">{tie(kg(build.gross))}</Cell>
        <Cell label="Taban doluluğu">{pct(area)}</Cell>
      </div>
      <p class="hint">
        {full ? 'Sayıyı ağırlık belirliyor: bir koli daha konursa “En çok yük” aşılır.' : 'Sayıyı yer belirliyor: bu yükseklik ve taban alanıyla bir koli daha sığmıyor.'}
        {(build.size[0] > q.pallet.size[0] || build.size[1] > q.pallet.size[1]) && ` Koliler paletten taşıyor: dış ölçü ${num(build.size[0] / 10, 1)} × ${num(build.size[1] / 10, 1)} cm. Taşan koli daha az yük taşır.`}
      </p>
      {mixed && <p class="hint">Kolilerin bir kısmı dik, bir kısmı yan duruyor; sütunlardaki kat yükseklikleri farklıdır. Yan yatan kutu daha az yük taşır.</p>}
      <Views build={build} pallet={q.pallet} />
      <div class="tool-do">
        <Open a={a} />
        <Share q={q} busy={busy} lines={lines(a)} />
      </div>
    </>
  )
}

const onPallet = (p: Question['pallet']) => `${num(p.size[0] / 10)} × ${num(p.size[1] / 10)} cm`

/** What was asked and what came out, for a message to somebody who has not seen the page. */
function lines({ q, per, build, ways }: Told) {
  // Where the weight ends the count, the limit is part of what was asked.
  const most = Math.min(q.pallet.rated, q.most), heavy = (per + 1) * q.weight > most
  return [
    `${q.pallet.name === OWN_PALLET ? 'Palet' : q.pallet.name}, ${onPallet(q.pallet)}: bir palete ${num(per)} koli sığar.`,
    `Koli ${sizeText(q.size)}, ${kg(q.weight, 1)}${q.turn === 'any' ? ', yan yatabilir' : ''}${q.overhang ? `, taşma en çok ${num(q.overhang / 10, 1)} cm` : ''}${heavy ? `, bir palette en çok ${kg(most)} yük` : ''}.`,
    `Paletli yükseklik ${num(build!.size[2] / 10, 1)} cm (sınır ${num(q.height / 10)} cm), paletli ağırlık ${kg(build!.gross)}.`,
    ...ways.map(w => (w.pallets ? `${listed(w.id).name}: ${num(w.pallets)} palet, ${num(w.pallets * per)} koli.` : `${listed(w.id).name}: bu palet girmiyor.`)),
  ]
}

/** What keeps the finished pallet out of a vehicle. */
function why(a: Told, way: Way) {
  const build = a.build!, name = listed(way.id).name
  const no = refusal({ height: build.size[2], weight: build.gross }, vehicle(way.id))
  return no.why === 'height' ? `${name}: en çok ${tie(`${num(no.limit / 10, 1)} cm`)} yüksek palet girer, bu palet ${tie(`${num(build.size[2] / 10, 1)} cm`)}.`
    : no.why === 'weight' ? `${name}: en çok ${tie(kg(no.limit))} taşır, bir palet ${tie(kg(build.gross))}.`
    : `${name}: ${onPallet(a.q.pallet)} palet tabana ya da kapıya sığmıyor.`
}

function Open({ a }: { a: Told }) {
  const way = a.ways[0]
  // The program's plan from here is the one in the trailer.
  if (!way.pallets) return <p class="hint">{why(a, way)}</p>
  if (a.per > 5000) return <p class="hint">Palette {num(5000)}’den çok koli olunca plan programa aktarılmaz.</p>
  const go = async () => {
    const { openPallets } = await import('./open')
    openPallets(a.q, a, way)
  }
  return <button type="button" class="btn main" onClick={go}>Bu planı programda aç</button>
}

function Better({ n, better, onPick }: { n: number; better: Answer['better']; onPick: (size: Vec3) => void }) {
  const volume = (v: number) => (Math.abs(v) < 0.0005 ? 'koli hacmi aynı kalır' : `koli hacmi ${pct(Math.abs(v), 1)} ${v < 0 ? 'küçülür' : 'büyür'}`)
  return (
    <div class="tool-more">
      <h2>Palete daha çok sığan yakın ölçüler</h2>
      <ul class="palet-better">
        {better.map(b => (
          <li key={b.size.join()}>
            <button type="button" onClick={() => onPick(b.size)}>
              <span class="n">{sizeText(b.size)}</span> <b class="n">{num(b.count)} koli</b>
              <span>{pct(b.count / n - 1)} fazla sığar, {volume(b.volume)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p class="hint">Her kenar en çok 3 cm değiştirilerek arandı. Kutu ölçüsünü değiştirmeden önce ürünün yine sığdığına bakın.</p>
    </div>
  )
}

/** More euro pallets than are planned for a trailer in practice: without any room between them. */
const tight = (a: Told) => a.q.pallet.size[0] === 1200 && a.q.pallet.size[1] === 800 && a.ways[0].pallets > 33

/** Full pallets of this kind in a vehicle, beside the same cartons loaded one by one. */
function Vehicles({ a }: { a: Told }) {
  const fewer = a.ways.filter(w => w.pallets && w.loose > w.pallets * a.per)
  return (
    <div class="tool-wide">
      <h2>TIR’a ve konteynere kaç palet, kaç koli?</h2>
      <div class="scroll">
        <table class="figures">
          <thead><tr><th scope="col">Araç</th><th scope="col" class="n">Palet</th><th scope="col" class="n">Paletli koli</th><th scope="col" class="n">Paletsiz koli</th></tr></thead>
          <tbody>
            {a.ways.map(w => (
              <tr key={w.id}>
                <th scope="row">{listed(w.id).name}</th>
                <td class="n">{num(w.pallets)}{w.heavy && <small>ağırlık sınırında</small>}</td>
                <td class="n">{num(w.pallets * a.per)}</td>
                <td class="n">{num(w.loose)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Where no pallet gets in, the difference is not the price of pallets: something is wrong. */}
      {a.build && a.ways.some(w => !w.pallets) && <p>{a.ways.filter(w => !w.pallets).map(w => why(a, w)).join(' ')} Paletli yüksekliği ya da palet ölçüsünü küçültün.</p>}
      {fewer.length > 0 && (
        <p>Paletle yüklerseniz {fewer.map(w => `${listed(w.id).name} ${num(w.loose - w.pallets * a.per)} koli`).join(', ')} daha az alır.</p>
      )}
      <p class="hint">Paletler araca tek kat ve aralarında boşluk bırakılmadan sayılmıştır. “Paletsiz koli”, aynı kolilerin elle istiflendiğinde sığan sayısıdır.</p>
      {tight(a) && <p class="hint">13,6 m dorseye {num(a.ways[0].pallets)} euro palet ancak boşluksuz dizilirse girer; uygulamada 33 palet planlayın.</p>}
    </div>
  )
}

// How many cartons of one size fit, how they lie, and which size nearby would fit better.
import { kg, num, pct, size as sizeText, tonnes } from '../../../format'
import type { Vec3 } from '../../../model'
import { Cell, NumberField, Tick } from '../../../ui/primitives'
import { useAnswer } from '../../calc/ask'
import { listed, PickVehicle, vehicle } from '../../calc/fleet'
import { Share, useQuestion } from '../../calc/share'
import { Sight } from '../../calc/sight'
import { tie, unbroken } from '../../calc/tie'
import { Out, Tool } from '../../calc/tool'
import { program } from '../../to'
import { answer, filled, HEAVIEST, read, SIDES, typed, VEHICLES, type Answer, type Question } from './count'

export default function Cartons({ question, told }: { question: Question; told: Answer }) {
  const [q, setQ] = useQuestion(question, read, typed)
  const { answer: a, asked, busy, fault } = useAnswer({ question, told }, q, answer)
  const set = (part: Partial<Question>) => setQ(b => ({ ...b, ...part }))
  const side = (k: number) => (v: number | null) => v !== null && set({ size: q.size.map((s, i) => (i === k ? v * 10 : s)) as Vec3 })
  const n = a.here.count, name = listed(asked.vehicle).name
  return (
    <Tool busy={busy}>
      <div class="tool-in">
        <div class="form c3">
          {['Boy', 'En', 'Yükseklik'].map((label, k) => (
            <NumberField key={label} label={label} unit="cm" digits={1} min={SIDES[k][0]} max={SIDES[k][1]} value={q.size[k] / 10} onChange={side(k)} />
          ))}
        </div>
        <div class="form c3">
          <NumberField label="Ağırlık" unit="kg" digits={1} min={0} max={HEAVIEST} value={q.weight} onChange={x => x !== null && set({ weight: x })} />
          <div class="span2"><PickVehicle label="Araç" ids={VEHICLES} value={q.vehicle} onChange={id => set({ vehicle: id })} /></div>
        </div>
        <Tick checked={q.turn === 'any'} onChange={on => set({ turn: on ? 'any' : 'upright' })}>Koli yan yatırılabilir</Tick>
        <p class="hint">Dolu kolinin dış ölçüsünü ve ağırlığını yazın. Birkaç çeşit koliniz varsa <a href={program('#liste')}>listeyi programa yapıştırın</a>.</p>
      </div>
      <Out busy={busy} fault={fault}>
        {n === 0 ? (
          <p class="tool-answer" aria-live="polite">Bu koli bu araca yüklenemez: ya kapıdan geçmiyor ya da tek başına taşıma sınırını aşıyor. Ölçüyü, ağırlığı ya da aracı değiştirin.</p>
        ) : (
          <>
            <p class="tool-answer" aria-live="polite"><b>{num(n)} koli</b> sığar. Araç: {name}.</p>
            <div class="form c3">
              <Cell label="Doluluk">{pct(filled(asked.vehicle, asked.size, n), 1)}</Cell>
              <Cell label="Yükün ağırlığı">{tie(tonnes(n * asked.weight))}</Cell>
              <Cell label="Sınırlayan">{a.here.limitedByWeight ? 'Ağırlık' : 'Hacim'}</Cell>
            </div>
            <Sight inner={vehicle(asked.vehicle).inner} groups={a.here.layout} label={`${num(n)} kolinin araçtaki yeri`} />
            <div class="tool-do">
              <Open q={asked} a={a} />
              <Share q={asked} busy={busy} lines={[
                `${name}: ${num(n)} koli sığar.`,
                `Koli ${sizeText(asked.size)}, ${kg(asked.weight, 1)}${asked.turn === 'any' ? ', yan yatabilir' : ''}. Doluluk ${pct(filled(asked.vehicle, asked.size, n), 1)}, yük ${tonnes(n * asked.weight)}.`,
              ]} />
            </div>
          </>
        )}
      </Out>
      {a.better.length > 0 && <Better n={n} better={a.better} onPick={size => set({ size })} />}
      <Others q={asked} a={a} />
    </Tool>
  )
}

function Better({ n, better, onPick }: { n: number; better: Answer['better']; onPick: (size: Vec3) => void }) {
  const volume = (v: number) => (Math.abs(v) < 0.0005 ? 'koli hacmi aynı kalır' : `koli hacmi ${pct(Math.abs(v), 1)} ${v < 0 ? 'küçülür' : 'büyür'}`)
  return (
    <div class="tool-more">
      <h2>Daha çok sığan yakın ölçüler</h2>
      <ul class="better">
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

function Open({ q, a }: { q: Question; a: Answer }) {
  const go = async () => {
    const { openPlan } = await import('../../calc/open')
    openPlan({
      name: `${num(a.here.count)} koli, ${listed(q.vehicle).name}`, vehicle: q.vehicle, groups: a.here.layout,
      goods: [{ name: `Koli ${sizeText(q.size)}`, size: q.size, weight: q.weight, turn: q.turn }],
    })
  }
  return <button type="button" class="btn main" onClick={go}>Bu planı programda aç</button>
}

/** The same carton in every other vehicle. */
function Others({ q, a }: { q: Question; a: Answer }) {
  return (
    <div class="tool-wide">
      <h2>Aynı koli başka araçlarda</h2>
      <div class="scroll">
        <table class="figures">
          <thead><tr><th scope="col">Araç</th><th scope="col" class="n">Koli</th><th scope="col" class="n">Doluluk</th><th scope="col" class="n">{tie('Ağırlık, kg')}</th></tr></thead>
          <tbody>
            {a.all.map(r => (
              <tr key={r.id} class={r.id === q.vehicle ? 'on' : undefined}>
                <th scope="row">{unbroken(listed(r.id).name)}</th>
                <td class="n">{num(r.count)}</td>
                <td class="n">{pct(filled(r.id, q.size, r.count))}</td>
                <td class="n">{num(r.count * q.weight)}{r.heavy && <small>sınırda</small>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.all.some(r => r.heavy) && <p class="hint">“Sınırda” yazan araçta yer kalır ama taşıma ya da dingil sınırı dolar.</p>}
    </div>
  )
}

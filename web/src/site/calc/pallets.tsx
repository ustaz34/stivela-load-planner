// How many pallets fit, how they stand, and the same pallet in the other vehicles of the page.
import { cm, kg, metres, num, size as sizeText, tonnes } from '../../format'
import { Cell, NumberField, Tick } from '../../ui/primitives'
import { useAnswer } from './ask'
import { listed, PickVehicle, vehicle } from './fleet'
import { Floor, shades } from './floor'
import { answer, doorOf, PALLETS, planOf, read, refusal, sizeOf, twoHigh, type Answer, type PalletKind, type Question } from './pallet-count'
import { Share, useQuestion } from './share'
import { tie, unbroken } from './tie'
import { Out, Tool } from './tool'
import './pallets.css'

export default function Pallets({ question, told }: { question: Question; told: Answer }) {
  const [q, setQ] = useQuestion(question, raw => read(raw, question.ids))
  const { answer: a, asked, busy, fault } = useAnswer({ question, told }, q, answer)
  const set = (part: Partial<Question>) => setQ(b => ({ ...b, ...part }))
  const own = (k: 0 | 1) => (v: number | null) => v !== null && set({ own: q.own.map((s, i) => (i === k ? v * 10 : s)) as [number, number] })
  const v = vehicle(asked.vehicle), name = listed(asked.vehicle).name, here = a.here
  const tooHighForTwo = asked.stack && here.layers === 1 && asked.height * 2 > doorOf(v)
  return (
    <Tool busy={busy}>
      <div class="tool-in">
        <div class="form c3">
          <label class="field wide">
            <span class="label">Palet</span>
            <select value={q.pallet} onChange={e => set({ pallet: e.currentTarget.value as PalletKind })}>
              {PALLETS.map(p => <option key={p.kind} value={p.kind} selected={p.kind === q.pallet}>{p.name}</option>)}
              <option value="ozel" selected={q.pallet === 'ozel'}>Kendi ölçüm</option>
            </select>
          </label>
        </div>
        {q.pallet === 'ozel' && (
          <div class="form">
            <NumberField label="Boy" unit="cm" digits={1} min={30} max={300} value={q.own[0] / 10} onChange={own(0)} />
            <NumberField label="En" unit="cm" digits={1} min={30} max={250} value={q.own[1] / 10} onChange={own(1)} />
          </div>
        )}
        <div class="form c3">
          <NumberField label="Paletli yükseklik" unit="cm" digits={1} min={10} max={300} value={q.height / 10} onChange={x => x !== null && set({ height: x * 10 })} />
          <NumberField label="Ağırlık" unit="kg" digits={0} min={0} max={5000} value={q.weight} onChange={x => x !== null && set({ weight: x })} />
          <NumberField label="Boşluk" unit="cm" digits={1} min={0} max={10} value={q.gap / 10} onChange={x => x !== null && set({ gap: Math.round(x * 10) })} />
          <PickVehicle label="Araç" wide ids={q.ids} value={q.vehicle} onChange={id => set({ vehicle: id })} />
        </div>
        <Tick checked={q.stack} onChange={stack => set({ stack })}>Üst üste konabilir</Tick>
        <p class="hint">Paletli yükseklik ve ağırlık, paletin kendisini de içerir. Boşluk, yan yana iki palet arasında bıraktığınız paydır.</p>
      </div>
      <Out busy={busy} fault={fault}>
        {here.count === 0 ? <None q={asked} /> : (
          <>
            <p class="tool-answer" aria-live="polite"><b>{num(here.count)} palet</b> sığar. Araç: {name}. {asked.gap ? `Paletler arasında ${tie(`${cm(asked.gap)} cm`)} boşluk.` : 'Paletler arasında boşluk yok.'}</p>
            {a.bare && (
              <p class="pallet-none">
                <b>Boşluksuz: {num(a.bare.count)} palet</b>
                {a.bare.heavy ? <span>Ağırlık sınırında.</span> : <span>Boyda {tie(`${cm(v.inner[0] - a.bare.length)} cm`)} pay kalır.</span>}
              </p>
            )}
            <div class="form c3">
              <Cell label="Yüklenen boy">{tie(metres(here.length))}</Cell>
              <Cell label="Yükün ağırlığı">{tie(tonnes(here.count * asked.weight))}</Cell>
              <Cell label="Sınırlayan">{here.heavy ? 'Ağırlık' : 'Yer'}</Cell>
              <Cell label="Bir katta">{num(here.perLayer)}</Cell>
              <Cell label="Kat sayısı">{num(here.layers)}</Cell>
              <Cell label="Boyda kalan">{tie(`${cm(v.inner[0] - here.length)} cm`)}</Cell>
            </div>
            <figure class="pallet-plan">
              <Floor inner={v.inner} groups={here.layout} gap={asked.gap} blocked={v.blocked} label={`${num(here.count)} paletin ${name} tabanındaki yeri`} />
              <figcaption>
                Üstten görünüş: ön duvar solda, kapı sağda.{shades(here.layout) && ' Koyu paletlerin uzun kenarı araç boyunca, açık olanlarınki enine.'}
                {here.layers > 1 && ' Çizim alttaki katı gösterir.'}
              </figcaption>
            </figure>
            {here.heavy && <p class="hint">Ağırlık ya da dingil sınırı dolduğu için tabanda boş yer kalır. Paletleri ön duvara dayamayın, ortaya toplayın.</p>}
            {tooHighForTwo && <p class="hint">İki palet {v.door ? 'birlikte kapıdan geçmiyor' : 'üst üste bu araca sığmıyor'}. Üst üste koymak için paletli yükseklik en çok {tie(`${cm(twoHigh(v))} cm`)} olmalı.</p>}
            <div class="tool-do">
              <Open q={asked} a={a} />
              <Share q={{ ...asked, ids: undefined }} busy={busy} lines={lines(asked, a)} />
            </div>
          </>
        )}
      </Out>
      <Others q={asked} a={a} />
    </Tool>
  )
}

function None({ q }: { q: Question }) {
  const no = refusal(q, vehicle(q.vehicle))
  return (
    <p class="tool-answer" aria-live="polite">
      {no.why === 'height' ? `Paletli yükseklik ${tie(`${cm(q.height)} cm`)}, bu araca en çok ${tie(`${cm(no.limit)} cm`)} girer. Yüksekliği azaltın ya da başka araç seçin.`
        : no.why === 'weight' ? `Bir palet ${tie(kg(q.weight))}, aracın taşıma sınırı ${tie(kg(no.limit))}. Ağırlığı azaltın ya da başka araç seçin.`
        : 'Bu palet bu araca yüklenemez: tabana ya da kapıya sığmıyor veya dingil sınırını aşıyor. Ölçüyü, ağırlığı ya da aracı değiştirin.'}
    </p>
  )
}

/** What was asked and what came out, for a message to somebody who has not seen the page. */
function lines(q: Question, { here, bare }: Answer) {
  return [
    `${listed(q.vehicle).name}: ${num(here.count)} palet sığar.`,
    `Palet ${sizeText(planOf(q))}, paletli yükseklik ${cm(q.height)} cm, ${kg(q.weight)}${q.stack ? ', üst üste konabilir' : ''}. ${q.gap ? `Paletler arasında ${cm(q.gap)} cm boşluk` : 'Paletler arasında boşluk yok'}.`,
    `Yüklenen boy ${metres(here.length)}, yük ${tonnes(here.count * q.weight)}.${bare ? ` Boşluksuz dizilirse ${num(bare.count)} palet.` : ''}`,
  ]
}

function Open({ q, a }: { q: Question; a: Answer }) {
  const go = async () => {
    const { openPlan } = await import('./open')
    openPlan({
      name: `${num(a.here.count)} palet, ${listed(q.vehicle).name}`, vehicle: q.vehicle, groups: a.here.layout, rules: { gap: q.gap },
      goods: [{ name: `Palet ${sizeText(planOf(q))}`, size: sizeOf(q), weight: q.weight, turn: 'upright', floorOnly: !q.stack, kind: 'pallet' }],
    })
  }
  return <button type="button" class="btn main" onClick={go}>Bu planı programda aç</button>
}

function Others({ q, a }: { q: Question; a: Answer }) {
  const spaced = q.gap > 0
  return (
    <div class="tool-wide">
      <h2>Aynı palet bütün araçlarda</h2>
      <div class="scroll">
        <table class="figures">
          <thead>
            <tr>
              <th scope="col">Araç</th><th scope="col" class="n">{spaced ? `${tie(`${cm(q.gap)} cm`)} boşlukla` : 'Palet'}</th>
              {spaced && <th scope="col" class="n">Boşluksuz</th>}<th scope="col" class="n">{tie('Yük, t')}</th>
            </tr>
          </thead>
          <tbody>
            {a.all.map(r => (
              <tr key={r.id} class={r.id === q.vehicle ? 'on' : undefined}>
                <th scope="row">{unbroken(listed(r.id).name)}</th>
                <td class="n">{num(r.count)}{r.heavy && <small>ağırlık sınırı</small>}</td>
                {spaced && <td class="n">{num(r.bare)}</td>}
                <td class="n">{num((r.count * q.weight) / 1000, 1, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

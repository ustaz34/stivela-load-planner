// Rows of goods, their loading metres by the formula, and what they really take up.
import { useEffect, useRef, useState } from 'preact/hooks'
import { Engine } from '../../../engine/client'
import { metres, num } from '../../../format'
import type { Plan } from '../../../model'
import { NumberField } from '../../../ui/primitives'
import { useAnswer } from '../../calc/ask'
import { listed, vehicle } from '../../calc/fleet'
import { Share, useQuestion } from '../../calc/share'
import { Sight } from '../../calc/sight'
import { FAULT, Out, Tool } from '../../calc/tool'
import { massOf, weighed } from '../../calc/weighed'
import { beside, program } from '../../to'
import { alone, handed, loadOf, MOST_PIECES, MOST_ROWS, read, sum, tooBig, TRAILER, WIDE, type Lay, type Question, type Row, type Sum } from './count'
import { cutStacks, lengths, lines, overweight } from './tell'

const fit = (q: Question) => q.rows.every(r => !tooBig(r)) && q.rows.reduce((n, r) => n + r.qty, 0) <= MOST_PIECES

export default function Ldm({ question, told }: { question: Question; told: Lay }) {
  const [q, setQ] = useQuestion(question, read)
  const set = (rows: Row[]) => setQ(b => ({ ...b, rows }))
  const { lay, asked, busy, fault } = useLay(question, told, q)
  const pieces = q.rows.reduce((n, r) => n + r.qty, 0)
  const bad = q.rows.findIndex(r => tooBig(r))
  // While a new length is being looked for, everything beside the fields stays with the rows
  // of the old one. Without one there is nothing to stay with.
  const shown = bad >= 0 || pieces > MOST_PIECES || !lay ? q : { ...q, rows: asked.rows }
  const total = sum(shown), cut = cutStacks(shown.rows)
  return (
    <Tool busy={busy}>
      <div class="tool-in">
        {q.rows.map((r, i) => (
          <RowFields key={i} row={r} no={i + 1} many={q.rows.length > 1}
            onChange={part => set(q.rows.map((x, k) => (k === i ? { ...x, ...part } : x)))}
            onRemove={() => set(q.rows.filter((_, k) => k !== i))} />
        ))}
        <div class="tool-do">
          {q.rows.length < MOST_ROWS && <button type="button" class="btn" onClick={() => set([...q.rows, { ...q.rows.at(-1)! }])}>Yük ekle</button>}
          <button type="button" class="btn" onClick={() => set([WIDE])}>Örnek: 130 cm enli yük</button>
        </div>
        <div class="form">
          <NumberField label="1 ldm kaç kg" digits={0} min={0} max={3000} value={q.perLdm} onChange={x => x !== null && setQ(b => ({ ...b, perLdm: x }))} />
          <NumberField label="1 m³ kaç kg" digits={0} min={0} max={1000} value={q.perM3} onChange={x => x !== null && setQ(b => ({ ...b, perM3: x }))} />
        </div>
        <p class="hint">Katsayıyı nakliyecinizin teklifinden alın. Yükseklik yazmazsanız m³ hesabına o yük girmez.</p>
      </div>
      <Out busy={busy} fault={false}>
        <p class="tool-answer" aria-live="polite"><b>{num(total.ldm, 2, true)} ldm</b> Formülle yükleme metresi.</p>
        {cut && <p class="ldm-cut">{cut}</p>}
        {bad >= 0 ? (
          <p class="tool-fault">{bad + 1}. yük tenteli dorseye sığmaz: {tooBig(q.rows[bad]) === 'height' ? 'yüksekliği dorseninkini aşıyor.' : 'tabana iki yönde de sığmıyor.'} Ölçüyü değiştirin.</p>
        ) : pieces > MOST_PIECES ? (
          <p class="tool-fault">Yerleşim en çok {num(MOST_PIECES)} parça için aranır. Adedi azaltın ya da <a href={program('#liste')} {...beside}>listeyi programa yapıştırın</a>.</p>
        ) : fault ? (
          <p class="tool-fault">{FAULT}</p>
        ) : lay ? <Real lay={lay} q={shown} busy={busy} /> : <p class="ldm-real">Dorsedeki yerleşim hesaplanıyor.</p>}
        <Charge total={total} q={shown} />
      </Out>
    </Tool>
  )
}

function RowFields({ row, no, many, onChange, onRemove }: { row: Row; no: number; many: boolean; onChange: (part: Partial<Row>) => void; onRemove: () => void }) {
  const mm = (key: 'length' | 'width') => (v: number | null) => v !== null && onChange({ [key]: v * 10 })
  return (
    <fieldset class="ldm-row">
      {many && (
        <legend>
          {no}. yük <button type="button" onClick={onRemove} aria-label={`${no}. yükü sil`}>Sil</button>
        </legend>
      )}
      <div class="form c3">
        <NumberField label="Boy" unit="cm" digits={1} min={5} max={1360} value={row.length / 10} onChange={mm('length')} />
        <NumberField label="En" unit="cm" digits={1} min={5} max={300} value={row.width / 10} onChange={mm('width')} />
        <NumberField label="Yükseklik" unit="cm" digits={1} min={1} max={300} optional value={row.height === null ? null : row.height / 10} onChange={v => onChange({ height: v === null ? null : v * 10 })} />
        <NumberField label="Ağırlık" unit="kg" digits={1} min={0} max={25000} value={row.weight} onChange={v => v !== null && onChange({ weight: v })} />
        <NumberField label="Adet" digits={0} min={1} max={MOST_PIECES} value={row.qty} onChange={v => v !== null && onChange({ qty: v })} />
        <NumberField label="Üst üste" digits={0} min={1} max={10} value={row.stack} onChange={v => v !== null && onChange({ stack: v })} />
      </div>
    </fieldset>
  )
}

/** The layout and the question it belongs to: by itself for one kind of goods, by the planner
 *  for several. */
function useLay(first: Question, told: Lay, q: Question) {
  const one = q.rows.length === 1
  const single = useAnswer<Row, Lay | null>({ question: first.rows[0], told }, q.rows[0], (r, call) => (tooBig(r) || r.qty > MOST_PIECES ? Promise.resolve(null) : alone(r, call)))
  const key = JSON.stringify(q.rows)
  const [mixed, setMixed] = useState<{ key: string; asked: Question; lay: Lay | null; fault: boolean }>({ key: '', asked: q, lay: null, fault: false })
  // The planner keeps the listeners it got first, so they go through a box that every
  // question fills anew.
  const on = useRef({ plan: (_: Plan) => {}, fault: () => {} }), engine = useRef<Engine | null>(null)
  useEffect(() => {
    if (one || !fit(q)) return
    const planner = (engine.current ??= new Engine({
      onPlan: p => on.current.plan(p),
      onPulse: () => {},
      onError: () => on.current.fault(),
    }, 2))
    on.current = {
      plan: p => setMixed({ key, asked: q, fault: false, lay: laid(p) }),
      fault: () => setMixed({ key, asked: q, lay: null, fault: true }),
    }
    const t = setTimeout(() => planner.plan(loadOf(q), { most: 2, quiet: 0.6 }), 250)
    // A change stops the search that is running.
    return () => { clearTimeout(t); planner.drop() }
  }, [key])
  if (one) return { lay: single.answer, asked: { ...q, rows: [single.asked] }, busy: single.busy, fault: single.fault }
  // Goods that no search is started for are not being worked on.
  return { lay: mixed.lay, asked: mixed.asked, busy: fit(q) && mixed.key !== key, fault: mixed.key === key && mixed.fault }
}

const laid = (plan: Plan): Lay => ({
  trailers: plan.vehicles.map(v => ({ groups: v.groups, length: v.stats.length })),
  left: plan.left.reduce((n, l) => n + l.qty, 0),
})

function Real({ lay, q, busy }: { lay: Lay; q: Question; busy: boolean }) {
  const v = vehicle(TRAILER), n = lay.trailers.length, total = sum(q), heavy = overweight(total.weight)
  if (!n) return <p class="tool-fault">Bu yük tenteli dorseye yerleştirilemedi.</p>
  const all = lay.trailers.reduce((sum, t) => sum + t.length, 0)
  const short = total.ldm * 1000 - all
  return (
    <>
      <p class="ldm-real">
        <span>Dorsede gerçekte kapladığı boy</span>
        <b>{metres(all)}</b>
        {n > 1 && <span>{lengths(lay)}</span>}
        {!busy && Math.abs(short) >= 50 && <span>Formülün verdiğinden {metres(Math.abs(short))} {short < 0 ? 'uzun' : 'kısa'}.</span>}
      </p>
      {lay.left > 0 && <p class="tool-fault">{num(lay.left)} parça yerleştirilemedi.</p>}
      {heavy && <p class="hint">{heavy}</p>}
      {lay.trailers.slice(0, 2).map((t, i) => <Sight key={i} inner={v.inner} groups={t.groups} colors={q.rows.map((_, k) => k)} label={`${i + 1}. dorsede yükün yeri`} />)}
      <p class="hint">Parçalar arasında boşluk bırakılmadan dizildi; rampada her sıra için birkaç santim pay ekleyin.</p>
      <div class="tool-do">
        <Open q={q} lay={lay} busy={busy} />
        <Share q={q} busy={busy} lines={lines(q, lay)} />
      </div>
    </>
  )
}

function Open({ q, lay, busy }: { q: Question; lay: Lay; busy: boolean }) {
  const go = async () => {
    const { openAll } = await import('../../calc/open-all')
    const { load, plan } = handed(q, lay)
    openAll({ ...load, name: `LDM hesabı, ${listed(TRAILER).name}` }, plan)
  }
  return <button type="button" class="btn main" disabled={busy} onClick={go}>Bu planı programda aç</button>
}

function Charge({ total, q }: { total: Sum; q: Question }) {
  const known = weighed(q.rows)
  const rows = [
    ['weight', 'Gerçek ağırlık', 'tartıdaki toplam'],
    ['ldm', 'Yükleme metresi', `${num(total.ldm, 2, true)} ldm × ${num(q.perLdm)}`],
    ['volume', 'Hacim', `${num(total.volume, 2, true)} m³ × ${num(q.perM3)}`],
  ] as const
  return (
    <div class="ldm-charge">
      <table class="figures">
        <caption>Ücrete esas ağırlık <b>{num(Math.round(total.chargeable))} kg</b>: üçünün en büyüğü.</caption>
        <tbody>
          {rows.map(([key, name, how]) => (
            <tr key={key} class={total.basis === key ? 'on' : undefined}>
              <th scope="row">{name}<small>{how}</small></th>
              <td class="n">{key === 'weight' ? massOf(known, Math.round(total.weight), 'yazılmadı') : `${num(Math.round(total.by[key]))} kg`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {total.partial && <p class="hint">Yüksekliği yazılmayan yük hacme girmedi.</p>}
      {known !== 'all' && <p class="hint">{known === 'none' ? 'Ağırlık yazılmadı' : 'Ağırlığı yazılmayan yük var'}: ücrete esas ağırlık daha yüksek çıkabilir.</p>}
    </div>
  )
}

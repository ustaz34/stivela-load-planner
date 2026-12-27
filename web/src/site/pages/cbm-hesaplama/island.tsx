// Rows of goods, what they add up to, and whether they really go into a vehicle: for that the
// planner of the program loads them, one worker for every vehicle.
import { useEffect, useRef, useState } from 'preact/hooks'
import { Engine } from '../../../engine/client'
import { cubic, kg, num, pct, size as sizeText } from '../../../format'
import type { Plan, Vec3 } from '../../../model'
import { toast } from '../../../state/ui'
import { Icon } from '../../../ui/icons'
import { Button, Cell, NumberField, Tick } from '../../../ui/primitives'
import { listed, vehicle } from '../../calc/fleet'
import { Share, useQuestion } from '../../calc/share'
import { Sight } from '../../calc/sight'
import { unbroken } from '../../calc/tie'
import { FAULT, useLate, usePeek } from '../../calc/tool'
import { massOf, weighed } from '../../calc/weighed'
import { beside, program } from '../../to'
import { charged, HEAVIEST, loadOf, MOST, PIECES, read, ROAD, SIDES, sums, tooMuch, used, VEHICLES, volumeOf, type Question, type Row } from './count'
import { lines } from './tell'

const nameOf = (r: Row) => `Koli ${sizeText(r.size)}`
const EMPTY: Row = { size: [0, 0, 0], qty: 0, weight: 0 }
/** A pasted list may hold what no field takes; a link to it would open the page's own example. */
const noLink = (q: Question) => (read(q) ? undefined : 'Listedeki bazı ölçü ya da adetler bu sayfanın sınırlarını aşıyor.')

type Goods = Pick<Question, 'rows' | 'turn'>
/** The plans of the planner and the rows they were made for. */
interface Fits { key: string; asked: Goods; plans: (Plan | null)[]; done: boolean; fault: boolean }

export default function Volume({ question, told }: { question: Question; told: Plan[] }) {
  const [q, setQ] = useQuestion(question, read)
  // Rows keep their own numbers, so that removing one does not hand its fields to the next.
  // A link may bring more rows than there are numbers.
  const ids = useRef<number[]>([])
  while (ids.current.length < q.rows.length) ids.current.push((ids.current.at(-1) ?? -1) + 1)
  const set = (part: Partial<Question>) => setQ(b => ({ ...b, ...part }))
  const rows = (next: Row[], keys: number[]) => { ids.current = keys; set({ rows: next }) }
  const s = sums(q.rows), fits = useFits(question, q, told)
  const { calc, bar } = usePeek()

  const paste = async (e: ClipboardEvent) => {
    const text = e.clipboardData?.getData('text/plain') ?? '', html = e.clipboardData?.getData('text/html') ?? ''
    // A single number goes into its field as usual.
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    try {
      const { tableOf } = await import('./paste')
      const { rows: found, divided } = tableOf(text, html)
      if (!found.length) return toast('Yapıştırılan tabloda ölçü ve adet bulunamadı. Her satıra boy, en, yükseklik, adet ve ağırlık yazın.', { tone: 'error' })
      const taken = found.slice(0, MOST.rows)
      rows(taken, taken.map((_, i) => (ids.current.at(-1) ?? 0) + 1 + i))
      toast((found.length > taken.length ? `Tablonun ilk ${num(taken.length)} satırı alındı. Uzun listeler için programı kullanın.` : `Tablodan ${num(taken.length)} satır alındı.`)
        + (divided ? ' Ağırlık sütunu satırın toplamı sayılıp adede bölündü; öyle değilse ağırlıkları düzeltin.' : ''))
    } catch (err) {
      console.warn(err)
      toast('Yapıştırılan tablo okunamadı. Satırları elle yazın ya da listeyi programda açın.', { tone: 'error' })
    }
  }

  return (
    <>
    <div class="tool" ref={calc}>
      <div class="tool-in" onPaste={paste}>
        <ol class="cbm-rows">
          {q.rows.map((r, i) => (
            <RowFields key={ids.current[i]} no={i + 1} row={r} alone={q.rows.length === 1}
              onChange={next => set({ rows: q.rows.map((o, k) => (k === i ? next : o)) })}
              onRemove={() => rows(q.rows.filter((_, k) => k !== i), ids.current.filter((_, k) => k !== i))} />
          ))}
        </ol>
        <div class="tool-do">
          <button type="button" class="btn" disabled={q.rows.length >= MOST.rows} onClick={() => rows([...q.rows, EMPTY], [...ids.current, (ids.current.at(-1) ?? 0) + 1])}><Icon name="plus" size={18} />Satır ekle</button>
        </div>
        <Tick checked={q.turn === 'any'} onChange={on => set({ turn: on ? 'any' : 'upright' })}>Koli yan yatırılabilir</Tick>
        <p class="hint">Excel’de boy, en, yükseklik, adet ve kilo sütunlarını seçip kopyalayın, yukarıdaki alanlardan birine yapıştırın. Ağırlık alanına tek parçanın ağırlığını yazın.</p>
      </div>
      <Totals q={q} s={s} onRoad={road => set({ road })} />
      <Room q={q} fits={fits} />
    </div>
    {bar}
    </>
  )
}

function RowFields({ no, row, alone, onChange, onRemove }: { no: number; row: Row; alone: boolean; onChange: (r: Row) => void; onRemove: () => void }) {
  const side = (k: number) => (v: number | null) => onChange({ ...row, size: row.size.map((s, i) => (i === k ? (v ?? 0) * 10 : s)) as Vec3 })
  const part = (k: number) => row.size[k] / 10 || null
  return (
    <li>
      <span class="cbm-no">{no}. satır</span>
      {!alone && <Button small look="bare" icon="close" label={`${no}. satırı sil`} onClick={onRemove} />}
      <div class="form">
        {['Boy', 'En', 'Yükseklik'].map((label, k) => (
          <NumberField key={label} label={label} unit="cm" digits={1} min={SIDES[k][0]} max={SIDES[k][1]} optional value={part(k)} onChange={side(k)} />
        ))}
        <NumberField label="Adet" min={1} max={PIECES} optional value={row.qty || null} onChange={v => onChange({ ...row, qty: v ?? 0 })} />
        <NumberField label="Ağırlık" unit="kg" digits={2} max={HEAVIEST} optional value={row.weight || null} onChange={v => onChange({ ...row, weight: v ?? 0 })} />
      </div>
    </li>
  )
}

function Totals({ q, s, onRoad }: { q: Question; s: ReturnType<typeof sums>; onRoad: (v: number) => void }) {
  const c = charged(q.rows, q.road), known = weighed(used(q.rows))
  const by = (charge: number, real: number) => (charge > real + 0.001 ? 'hacimden' : 'gerçek ağırlıktan')
  return (
    <div class="tool-out">
      {s.pieces === 0 ? (
        <p class="tool-answer" aria-live="polite">Ölçüsünü ve adedini yazdığınız her satır toplama girer.</p>
      ) : (
        <>
          <p class="tool-answer" aria-live="polite"><b>{cubic(s.volume, 2)}</b> toplam hacim.</p>
          <div class="form">
            <Cell label="Parça">{num(s.pieces)}</Cell>
            <Cell label="Gerçek ağırlık">{massOf(known, s.weight, 'girilmedi')}</Cell>
          </div>
          <h2>Ücrete esas ağırlık</h2>
          <table class="figures cbm-charged">
            <tbody>
              <tr><th scope="row">Denizyolu, parsiyel (LCL)</th><td class="n">{num(c.sea, 2)} W/M<small>{s.volume >= s.weight / 1000 ? 'm³ sayılır' : 'ton sayılır'}</small></td></tr>
              <tr><th scope="row">Karayolu, parsiyel</th><td class="n">{kg(c.road)}<small>{by(c.road, s.weight)}</small></td></tr>
              <tr><th scope="row">Havayolu</th><td class="n">{kg(c.air, 1)}<small>{by(c.air, s.weight)}</small></td></tr>
              <tr><th scope="row">Kurye (ekspres)</th><td class="n">{kg(c.courier, 1)}<small>{by(c.courier, s.weight)}</small></td></tr>
            </tbody>
          </table>
          {known !== 'all' && <p class="hint">{known === 'none' ? 'Ağırlık yazılmadı' : 'Ağırlığı yazılmayan satır var'}: ücrete esas ağırlık daha yüksek çıkabilir.</p>}
          <div class="form">
            <NumberField label="Karayolunda 1 m³ kaç kg sayılır?" unit="kg" min={ROAD[0]} max={ROAD[1]} wide value={q.road} onChange={v => v !== null && onRoad(v)} />
          </div>
          <p class="hint">Taşıyıcınızın teklifindeki katsayı farklıysa onu yazın. Taşıyıcılar ayrıca sonucu yukarı yuvarlar ve asgari ücret uygular.</p>
        </>
      )}
    </div>
  )
}

/** Asks the planner once typing rests; a change stops what is running. Two seconds at most.
 *  The figures of the rows before stay, dimmed, until every vehicle has a plan for the new ones:
 *  on a slow line the engine takes seconds, and a column of dots on every key would flicker. */
function useFits(first: Goods, q: Goods, told: Plan[]): Fits {
  const keyOf = (g: Goods) => JSON.stringify([g.rows, g.turn])
  const key = keyOf(q)
  // The page brings the plans of its own rows. A link may bring others: they have none yet.
  const [fits, setFits] = useState<Fits>(() => (key === keyOf(first)
    ? { key, asked: first, plans: told, done: true, fault: false }
    : { key: '', asked: q, plans: [], done: false, fault: false }))
  const run = useRef(fits.key), engines = useRef<Engine[]>([])
  useEffect(() => {
    if (run.current === key) return
    run.current = key
    const asked = { rows: q.rows, turn: q.turn }
    if (!used(q.rows).length || tooMuch(q.rows)) return setFits({ key, asked, plans: [], done: true, fault: false })
    const t = setTimeout(() => {
      const plans: (Plan | null)[] = VEHICLES.map(() => null), over = VEHICLES.map(() => false)
      let failed = false
      const tell = () => {
        if (run.current !== key || !plans.every((p, i) => p || over[i])) return
        setFits({ key, asked, plans: [...plans], done: over.every(Boolean), fault: failed })
      }
      engines.current.forEach(e => e.drop())
      engines.current = VEHICLES.map((id, i) => {
        const e = new Engine({
          onPlan: p => { plans[i] = p; tell() },
          onPulse: p => { if (!p.running) { over[i] = true; tell() } },
          onError: m => { console.warn(m); over[i] = failed = true; tell() },
        }, 1)
        e.plan(loadOf(q, id, nameOf), { most: 2, quiet: 0.7 })
        return e
      })
    }, 500)
    return () => clearTimeout(t)
  }, [key])
  // A change ends the workers of the question before.
  useEffect(() => () => { engines.current.forEach(e => e.drop()) }, [key])
  if (fits.key === key) return fits
  return fits.plans.length ? { ...fits, done: false, fault: false } : { key, asked: q, plans: [], done: false, fault: false }
}

function Room({ q, fits }: { q: Question; fits: Fits }) {
  const [chosen, setChosen] = useState<string | null>(null)
  const late = useLate(!fits.done)
  if (!sums(q.rows).pieces) return null
  if (tooMuch(q.rows)) return (
    <div class="tool-wide">
      <h2>Hangi araca sığar?</h2>
      <p>Burada en çok {num(MOST.pieces)} parçanın yerleşimi hesaplanır; listenizde {num(sums(q.rows).pieces)} parça var. Hacim ve ağırlık yukarıda hesaplandı. Yerleşim için <a href={program('#liste')} {...beside}>listenizi programa yapıştırın</a>.</p>
      <div class="tool-do"><Share q={q} noLink={noLink(q)} busy={false} lines={lines(q, [])} /></div>
    </div>
  )
  // Every figure here belongs to the rows of `asked`, which are those before while busy. Only
  // the rows and the turning are the planner's: what a m³ counts for is always the field's.
  const asked = { ...q, rows: fits.asked.rows, turn: fits.asked.turn }, s = sums(asked.rows)
  // Without a choice: the first vehicle that takes everything, else the largest.
  const whole = (p: Plan | null | undefined) => !!p && p.vehicles.length === 1 && !p.left.length
  const id = chosen ?? VEHICLES[VEHICLES.findIndex((_, i) => whole(fits.plans[i]))] ?? 'cnt-40hc'
  const at = VEHICLES.indexOf(id as never), plan = fits.plans[at], first = plan?.vehicles[0]
  return (
    <div class="tool-wide cbm-room" aria-busy={!fits.done}>
      <h2>Hangi araca sığar?</h2>
      {late && <p class="tool-wait" role="status">Hesaplanıyor…</p>}
      {fits.fault && <p class="tool-fault">{FAULT}</p>}
      <div class="scroll">
        <table class="figures">
          <thead><tr><th scope="col">Araç</th><th scope="col" class="n">Hacim payı</th><th scope="col" class="n">Gereken araç</th><th scope="col" class="n">İlk araçta doluluk</th></tr></thead>
          <tbody>
            {VEHICLES.map((v, i) => {
              const p = fits.plans[i]
              return (
                <tr key={v} class={v === id ? 'on' : undefined}>
                  <th scope="row"><button type="button" class="cbm-pick" aria-pressed={v === id} onClick={() => setChosen(v)}>{unbroken(listed(v).name)}</button></th>
                  <td class="n">{pct(s.volume / volumeOf(v))}</td>
                  <td class="n">{!p ? '…' : <>{num(p.vehicles.length)}{p.left.length > 0 && <small>{num(p.left.reduce((n, l) => n + l.qty, 0))} sığmıyor</small>}</>}</td>
                  <td class="n">{!p ? '…' : p.vehicles[0] ? pct(p.vehicles[0].stats.fill) : '-'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {weighed(used(asked.rows)) !== 'all' && <p>Ağırlığı yazılmayan mal ağırlık sınırlarına hiç sayılmadı: gerçekte daha çok araç gerekebilir.</p>}
      <p class="hint">“Hacim payı” yalnızca yükün hacminin aracın hacmine oranıdır. “Gereken araç”, programın kolileri tek tek yerleştirmesiyle bulunur; ağırlık, dingil sınırı ve kapı da hesaba katılır. Bir aracın adına basınca çizimi aşağıda açılır.</p>
      {plan && !first && <p class="cbm-says"><b>{listed(id).name}:</b> bu mallar bu araca yüklenemiyor: ölçüleri kapıdan ya da içeri sığmıyor veya bir parçası tek başına taşıma sınırını aşıyor.</p>}
      {plan && first && (
        <>
          <p class="cbm-says"><b>{listed(id).name}:</b> {plan.vehicles.length === 1 && !plan.left.length ? 'bütün mallar tek araca sığıyor.' : plan.vehicles.length === 1 ? 'sığmayan parçalar dışındakiler tek araca giriyor.' : `${num(plan.vehicles.length)} araç gerekiyor, çizimde ilki görünüyor.`}</p>
          <Sight inner={vehicle(id).inner} groups={first.groups} label={`${listed(id).name} içinde kolilerin yeri`} />
        </>
      )}
      <div class="tool-do">
        {plan && first && <Open q={asked} id={id} plan={plan} busy={!fits.done} />}
        <Share q={asked} noLink={noLink(asked)} busy={!fits.done} lines={lines(asked, fits.plans)} />
      </div>
    </div>
  )
}

function Open({ q, id, plan, busy }: { q: Question; id: string; plan: Plan; busy: boolean }) {
  const go = async () => {
    const { openAll } = await import('../../calc/open-all')
    openAll({ ...loadOf(q, id, nameOf), name: `CBM hesabı, ${listed(id).name}` }, plan)
  }
  // A plan that is still being looked for does not belong to the rows yet.
  return <button type="button" class="btn main" disabled={busy} onClick={go}>Bu planı programda aç</button>
}

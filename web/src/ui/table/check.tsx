// Second step of the import: what was read, with a meaning for every column. Everything can
// be corrected before it goes into the list.
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { cm, cubic, kg, num } from '../../format'
import { lang } from '../../i18n'
import { Trouble, type TroubleCode } from '../../io/csv'
import { SIZE_UNITS, WEIGHT_UNITS, assign, combine, hasSize, hasWeight, measure, type Good, type Harvest, type NoteCode, type Role, type Row, type Setup, type SizeUnit, type Value, type WeightUnit, type Wishes } from '../../io/detect'
import { pointedAt, recall, remember } from '../../io/habit'
import { MOST, planStops, type Intake } from '../../io/intake'
import type { Raw, SheetInfo, Tables } from '../../io/tables'
import type { Turn } from '../../model'
import type { Doc } from '../../state/doc'
import { turnName } from '../goods'
import { Icon } from '../icons'
import { Button, Cell, Segmented, Select, Sheet, Tick } from '../primitives'
import { explain, letters, words } from './words'

export interface Table { tables: Tables; title: string; sheets: SheetInfo[] }

let plain: Intl.NumberFormat, plainIn = ''
/** A cell as the file has it. Numbers get no points between the thousands: they may be codes. */
function text(v: Value | undefined): string {
  if (typeof v === 'boolean') return v ? words().yes : words().no
  if (typeof v !== 'number') return v ?? ''
  if (plainIn !== lang.value) plain = new Intl.NumberFormat((plainIn = lang.value), { maximumFractionDigits: 4, useGrouping: false })
  return plain.format(v)
}

const unitName = (u: string) => (u === 'in' ? 'inch' : u)
const SERIOUS: NoteCode[] = ['columnGuess', 'baseNamed', 'noQtyColumn', 'noWeightColumn', 'inside', 'over', 'cutRows', 'cutColumns', 'stale']

/** What goes into the shipment, and the list it is from when the sheet has several. */
export type Taken = Pick<Intake, 'goods' | 'replace' | 'turn' | 'stop'> & { label: string }

interface Props {
  table: Table
  /** The shipment the goods will join. */
  doc: Doc
  onBack: (trouble?: TroubleCode) => void
  onTake: (what: Taken) => Promise<void>
  onClose: () => void
}

export function Check({ table: { tables, title, sheets }, doc, onBack, onTake, onClose }: Props) {
  const w = words()
  const [sheet, setSheet] = useState(() => sheets.reduce((best, s, i) => (s.promise > sheets[best].promise ? i : best), 0))
  const [heading, setHeading] = useState<number>()
  const [wish, setWish] = useState<Wishes>({ hidden: false, mend: true })
  const [raw, setRaw] = useState<Raw | null>(null)
  /** How the program reads the list by itself, and how it is read now. */
  const [own, setOwn] = useState<Setup | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [habit, setHabit] = useState(false)
  const [found, setFound] = useState<Harvest | null>(null)
  const [busy, setBusy] = useState(0)
  /** Waits for the worker. An answer that comes too late is dropped. */
  const ask = <T,>(job: Promise<T>, then: (v: T) => void) => {
    let here = true
    setBusy(n => n + 1)
    job.then(v => { if (here) then(v) }, e => { if (here) onBack(e instanceof Trouble ? e.code : 'broken') }).then(() => setBusy(n => n - 1))
    return () => { here = false }
  }
  useEffect(() => ask(tables.raw(sheet), setRaw), [sheet])
  useEffect(() => ask(tables.look(sheet, heading), setOwn), [sheet, heading])
  const first = useRef(-1)
  useEffect(() => {
    if (!raw || !own) return
    if (heading === undefined) first.current = own.heading[0] ?? -1
    const as = recall(raw.rows, own), at = as || heading !== undefined ? undefined : pointedAt(raw.rows)
    if (at !== undefined && at !== first.current) { setHeading(at); return }
    setHabit(!!as)
    setSetup(as ?? own)
  }, [raw, own])
  useEffect(() => (setup ? ask(tables.gather(sheet, setup, wish), setFound) : undefined), [setup, wish])
  const turnTo = (i: number) => { setRaw(null); setOwn(null); setSetup(null); setFound(null); setHeading(undefined); setOff(new Set()); setSheet(i) }

  /** Rows of the sheet that shall not be taken. */
  const [off, setOff] = useState<ReadonlySet<number>>(new Set())
  const [merge, setMerge] = useState(true)
  const [turn, setTurn] = useState<Turn>('upright')
  const [stop, setStop] = useState(0)
  const taken = useMemo(() => found?.rows.filter((r, i) => r.good && !off.has(found.from + i)) ?? [], [found, off])
  const each = useMemo(() => taken.map(r => r.good!), [taken]), fewer = useMemo(() => combine(each), [each]), goods = merge ? fewer : each
  const total = useMemo(() => totals(goods), [goods])
  const stops = useMemo(() => planStops(doc, { goods, replace: false, numbered: w.numbered }), [doc, goods])

  const [taking, setTaking] = useState(false), once = useRef(false)
  const ready = goods.length > 0 && goods.length <= MOST.goods && !busy && !taking, fits = doc.items.length + goods.length <= MOST.goods
  const several = sheets.some(s => s.of > 0), alone = new Set(sheets.map(s => s.name)).size === 1
  const sheetName = (s: SheetInfo, i: number) => {
    const what = s.label || (s.of && !s.whole ? w.lines(...s.lines) : s.of ? w.together(s.of) : ''), name = s.name || String(i + 1)
    return !what ? `${name} (${w.rows(s.rows)})` : alone ? what : `${name}: ${what}`
  }
  const take = (replace: boolean) => {
    if (once.current) return
    once.current = true
    setTaking(true)
    remember(raw!.rows, own!, setup!, heading !== undefined && heading !== first.current)
    void onTake({ goods, replace, turn, stop, label: sheets[sheet].label }).finally(() => { once.current = false; setTaking(false) })
  }

  return (
    <Sheet title={`${w.title}: ${title || w.pasted}`} width={1180} onClose={onClose} footer={
      <>
        <Button icon="back" class="table-back" onClick={() => onBack()}>{w.other}</Button>
        {doc.items.length > 0 && <Button disabled={!ready} onClick={() => take(true)}>{w.replace}</Button>}
        <Button look="main" disabled={!ready || !fits} onClick={() => take(false)}>{doc.items.length ? w.add : w.use}</Button>
      </>
    }>
      <div class="table-check" aria-busy={busy > 0}>
        {found && taken.length > 0 && <Sums found={found} total={total} rows={taken.length} all={!off.size} doc={doc} />}
        {raw?.asked !== undefined && setup?.columns[raw.asked]?.role === 'skip' && <div class="table-notes"><Line look="warning" action={w.makeStops} run={() => setSetup(assign(setup, raw.asked!, 'stop'))}>{w.stopsAsked(places(raw))}</Line></div>}
        {found && <Notes found={found} taken={taken} total={total} doc={doc} stops={stops} fits={fits} wish={wish} change={setWish} lists={sheets.filter(s => s.name === sheets[sheet].name)} here={sheets[sheet]} anew={habit ? () => { setHabit(false); setSetup(own) } : undefined} pasted={!title && !setup?.heading.length} />}
        <div class="form table-setup">
          {sheets.length > 1 && <Select label={several ? w.list : w.sheet} value={String(sheet)} options={sheets.map((s, i) => [String(i), sheetName(s, i)] as const)} onChange={v => turnTo(Number(v))} />}
          {raw && setup && <Reading raw={raw} setup={setup} heading={heading} setHeading={setHeading} change={setSetup} />}
          {goods.some(g => g.turn === null) && <Select label={w.turn} value={turn} options={(['upright', 'any'] as const).map(t => [t, turnName(t)] as const)} onChange={setTurn} />}
          {doc.stops.length > 1 && goods.length > 0 && !goods.some(g => g.stop) && <Select label={w.stop} value={String(stop)} options={doc.stops.map((s, i) => [String(i), `${i + 1}. ${s.name}`] as const)} onChange={v => setStop(Number(v))} />}
        </div>
        {raw && setup && found
          ? <Preview raw={raw} setup={setup} found={found} off={off} setOff={setOff} mend={wish.mend} change={setSetup} tools={fewer.length < each.length && <Tick checked={merge} onChange={setMerge}>{w.merge}</Tick>} />
          : <p class="table-wait" role="status">{w.reading(sheets[sheet].name || w.pasted)}</p>}
      </div>
    </Sheet>
  )
}

interface Total { goods: number; pieces: number; /** m³ */ volume: number; weight: number }
function totals(goods: Good[]): Total {
  let pieces = 0, mm3 = 0, weight = 0
  for (const { qty, size, weight: one } of goods) { pieces += qty; mm3 += qty * size[0] * size[1] * size[2]; weight += qty * one }
  return { goods: goods.length, pieces, volume: mm3 / 1e9, weight }
}

/** What would be taken, next to what the list itself gives as its total. */
function Sums({ found, total: { goods, pieces, volume, weight }, rows, all, doc }: { found: Harvest; total: Total; rows: number; all: boolean; doc: Doc }) {
  const w = words()
  const said = (...roles: Role[]) => (all ? (found.notes.find(n => (n.code === 'fits' || n.code === 'differs') && roles.includes(n.role!))?.a as number | undefined) : undefined)
  const against = (a: number | undefined, b: number, slack: number, show: (v: number) => string) =>
    a === undefined ? {} : Math.abs(a - b) <= slack ? { more: w.asSaid } : { more: w.said(show(a)), tone: 'warn' as const }
  const share = volume / hold(doc)
  return (
    <div class="form table-sums" aria-live="polite" data-notes={JSON.stringify(found.notes)}>
      <Cell label={w.goods} more={goods < rows ? w.merged(rows) : w.fromRows(rows)}>{num(goods)}</Cell>
      <Cell label={w.pieces} {...against(said('qty'), pieces, 0, num)}>{num(pieces)}</Cell>
      <Cell label={w.volume} more={Number.isFinite(share) && share > 0 ? w.fills(share) : undefined}>{num(volume, volume < 10 ? 2 : 1, true)} <small>m³</small></Cell>
      <Cell label={w.weight} {...against(said('gross', 'grossAll'), weight, Math.max(1, weight * 0.005), kg)}>{num(weight)} <small>kg</small></Cell>
    </div>
  )
}

/** The names a message has above its blocks of goods. */
const places = (raw: Raw) => [...new Set(raw.rows.map(r => r[raw.asked!]).filter(v => typeof v === 'string'))] as string[]

/** Volume of the first vehicle, m³. */
const hold = (d: Doc) => { const s = d.fleet[0]?.vehicle.inner; return s ? (s[0] * s[1] * s[2]) / 1e9 : 0 }

interface NotesProps { found: Harvest; taken: Row[]; total: Total; doc: Doc; stops: ReturnType<typeof planStops>; fits: boolean; wish: Wishes; change: (w: Wishes) => void; /** A text without a heading came from the clipboard. */ pasted: boolean; /** The list that is read, among all on its sheet. */ here: SheetInfo; lists: SheetInfo[]; /** Drops the columns that were kept from an earlier list. */ anew?: () => void }

function Notes({ found, taken, total, doc, stops, fits, wish, change, here, lists, anew, pasted }: NotesProps) {
  const w = words(), labels = lists.map(s => s.label).filter(Boolean)
  const bad = taken.filter(r => r.state === 'bad').length, mended = taken.filter(r => r.notes.some(n => n.code === 'asMm' || n.code === 'asCm')).length
  const loads = hold(doc) ? total.volume / hold(doc) : 0
  const hidden = found.notes.find(n => n.code === 'hidden')
  const unsized = found.rows.filter(r => r.why === 'noSize').length
  const lines = [
    !found.rows.some(r => r.good) && <Line key="nothing" look="error">{pasted ? w.nothingSaid : w.nothing}</Line>,
    anew && <Line key="habit" look="note" action={w.anew} run={anew}>{w.habit}</Line>,
    here.of > 0 && here.whole && <Line key="lists" look="warning">{w.severalLists(here.of, labels.slice(0, 4).join(', ') + (labels.length > 4 ? '…' : ''))}</Line>,
    here.of > 0 && !lists.some(s => s.whole) && <Line key="lists" look="warning">{w.oneOfLists(here.of)}</Line>,
    !fits && <Line key="many" look="error">{w.tooMany(num(doc.items.length + total.goods), num(MOST.goods))}</Line>,
    bad > 0 && <Line key="bad" look="warning">{w.incomplete(bad)}</Line>,
    unsized > 0 && <Line key="unsized" look="warning">{w.unsized(unsized)}</Line>,
    loads > 20 && <Line key="loads" look="warning">{w.manyVehicles(cubic(total.volume, 0), num(loads))}</Line>,
    mended > 0 && <Line key="mended" look="warning" action={wish.mend ? w.asWritten : w.mend} run={() => change({ ...wish, mend: !wish.mend })}>{w.mended(mended, wish.mend)}</Line>,
    ...found.notes.map(n => { const s = n.code !== 'hidden' && explain([n], true); return s && <Line key={n.code} look={SERIOUS.includes(n.code) ? 'warning' : 'note'}>{s}</Line> }),
    hidden && <Line key="hidden" look="note" action={wish.hidden ? w.leaveHidden : w.takeHidden} run={() => change({ ...wish, hidden: !wish.hidden })}>{explain([hidden], true)}</Line>,
    stops.tooMany > 0 && <Line key="stops" look="warning">{w.tooManyStops(stops.tooMany)}</Line>,
    stops.fresh.length > 0 && <Line key="fresh" look="note">{w.newStops(stops.fresh)}</Line>,
  ].filter(l => !!l).sort((a, b) => LOOKS.indexOf(a.props.look) - LOOKS.indexOf(b.props.look))
  return lines.length ? <div class="table-notes">{lines}</div> : null
}

/** The most serious ones come first. */
const LOOKS = ['error', 'warning', 'note'] as const
const Line = ({ look, action, run, children }: { look: (typeof LOOKS)[number]; action?: string; run?: () => void; children: ComponentChildren }) => (
  <div class={`findings-line ${look}`}><Icon name={look} /><p>{children}{action && <> <button type="button" class="table-link" onClick={run}>{action}</button></>}</p></div>
)

/** How the sheet as a whole is read: where its heading is, units, the decimal sign. */
function Reading({ raw, setup, heading, setHeading, change }: { raw: Raw; setup: Setup; heading?: number; setHeading: (r: number) => void; change: (s: Setup) => void }) {
  const w = words(), sized = setup.columns.filter(c => hasSize(c.role))
  const first = (r: number) => { const s = raw.rows[r].map(text).filter(Boolean).slice(0, 5).join(', '); return s.length > 70 ? s.slice(0, 68) + '…' : s }
  return (
    <>
      {!raw.made && <Select label={w.heading} value={String(heading ?? setup.heading[0] ?? -1)} options={[['-1', w.noHeading], ...raw.rows.flatMap((_, r) => (r < 40 || r === (heading ?? setup.heading[0]) ? [[String(r), w.headingAt(raw.lines[r], first(r))] as const] : []))]} onChange={v => setHeading(Number(v))} />}
      {sized.length > 0 && <Select label={sized.some(c => c.guessed) ? w.unitGuess : w.unit} value={(sized[0].unit as SizeUnit) ?? 'cm'} options={(Object.keys(SIZE_UNITS) as SizeUnit[]).map(u => [u, unitName(u)] as const)}
        onChange={unit => change({ ...setup, columns: setup.columns.map(c => (hasSize(c.role) ? { ...c, unit, guessed: undefined } : c)) })} />}
      {setup.either && <Select label={w.sign} value={setup.decimal} options={[[',', w.comma], ['.', w.dot]] as const} onChange={decimal => change({ ...setup, decimal })} />}
    </>
  )
}

const STEP = 40, WIDE = 40

interface PreviewProps { raw: Raw; setup: Setup; found: Harvest; off: ReadonlySet<number>; setOff: (s: ReadonlySet<number>) => void; mend: boolean; change: (s: Setup) => void; tools: ComponentChildren }

function Preview({ raw, setup, found, off, setOff, mend, change, tools }: PreviewProps) {
  const w = words()
  const [show, setShow] = useState<'all' | 'look'>('all')
  // Of a very wide sheet only the columns with a meaning are shown beyond the first ones, and
  // hidden columns only when they have one.
  const [wide, setWide] = useState(false)
  const columns = useMemo(() => raw.columns.filter((c, k) => wide || (k < WIDE && !raw.hidden.includes(c)) || setup.columns[c].role !== 'skip'), [raw, setup.columns, wide])
  // Long lists grow while they are read.
  const [most, setMost] = useState(STEP)
  const box = useRef<HTMLDivElement>(null), end = useRef<HTMLTableRowElement>(null)
  const look = found.rows.reduce((n, r) => n + (r.state === 'look' || r.state === 'bad' ? 1 : 0), 0), only = show === 'look' && look > 0
  const rows = useMemo(() => found.rows.flatMap((r, i) => (!only || r.state === 'look' || r.state === 'bad' ? [i] : [])), [found, only])
  useEffect(() => {
    if (!end.current) return
    const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) setMost(n => n + STEP) }, { root: box.current, rootMargin: '500px' })
    o.observe(end.current)
    return () => o.disconnect()
  }, [rows, most])
  const all = useMemo(() => found.rows.flatMap((r, i) => (r.good ? [found.from + i] : [])), [found])
  const flip = (at: number, on: boolean) => { const s = new Set(off); if (on) s.delete(at); else s.add(at); setOff(s) }
  return (
    <>
      {(look > 0 || tools || columns.length < raw.columns.length) && (
        <div class="table-tools">
          {look > 0 && <Segmented label={w.show} value={only ? 'look' : 'all'} options={[['all', w.all(num(found.rows.length))], ['look', w.look(num(look))]] as const} onChange={v => { setShow(v); setMost(STEP); box.current!.scrollTop = 0 }} />}
          {tools}
          {columns.length < raw.columns.length && <button type="button" class="table-link" onClick={() => setWide(true)}>{w.allColumns(num(raw.columns.length))}</button>}
        </div>
      )}
      <p class="hint table-swipe">{w.swipe}</p>
      <div class={rows.length < 6 ? 'table-box few' : 'table-box'} ref={box} role="region" aria-label={w.table} tabIndex={0}>
        <table class="table-grid">
          <thead>
            <tr>
              <th class="pin pick"><Tick checked={!all.some(r => off.has(r))} onChange={on => setOff(new Set(on ? [] : all))}><span class="sr">{w.takeAll}</span></Tick></th>
              <th class="pin line" scope="col">{w.line}</th>
              <th class="read qty" scope="col"><small>{w.read}</small>{w.qty}</th>
              <th class="read size" scope="col"><small>{w.read}</small>{w.size}</th>
              <th class="read mass" scope="col"><small>{w.read}</small>{w.mass}</th>
              {columns.map(c => <Head key={c} raw={raw} setup={setup} c={c} change={change} />)}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, most).map(i => <TableRow key={i} raw={raw} columns={columns} setup={setup} r={found.rows[i]} at={found.from + i} on={!off.has(found.from + i)} mend={mend} flip={flip} />)}
            {rows.length > most && <tr ref={end} aria-hidden="true"><td colSpan={columns.length + 5}>…</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Head({ raw, setup, c, change }: { raw: Raw; setup: Setup; c: number; change: (s: Setup) => void }) {
  const w = words(), { role, unit } = setup.columns[c], name = letters(c)
  const title = [...new Set(setup.heading.map(r => text(raw.rows[r][c])).filter(Boolean))].join(' ')
  const units = hasSize(role) ? Object.keys(SIZE_UNITS) : hasWeight(role) ? Object.keys(WEIGHT_UNITS) : null
  return (
    <th scope="col" class={role === 'skip' ? 'idle' : ''}>
      <span class="table-title" title={title}><b>{name}</b> {raw.hidden.includes(c) && `(${w.hidden}) `}{title}</span>
      <span class="table-mean">
        <select aria-label={`${w.meaning(name)}${title && `, ${title}`}`} value={role} onChange={e => change(assign(setup, c, e.currentTarget.value as Role))}>
          <option value="skip">{w.roles.skip}</option>
          {w.groups.map(([group, roles]) => <optgroup key={group} label={group}>{roles.map(r => <option key={r} value={r}>{w.roles[r]}</option>)}</optgroup>)}
        </select>
        {units && (
          <select class="unit" aria-label={w.unitOf(name)} value={unit} onChange={e => change(measure(setup, c, e.currentTarget.value as SizeUnit | WeightUnit))}>
            {units.map(u => <option key={u} value={u}>{unitName(u)}</option>)}
          </select>
        )}
      </span>
    </th>
  )
}

interface RowProps { raw: Raw; columns: number[]; setup: Setup; r: Row; at: number; on: boolean; mend: boolean; flip: (at: number, on: boolean) => void }

/** A row as it was read and as it stands in the file, with what is odd about it below. Only
 *  drawn again when something about it changes. */
function TableRow({ raw, columns, setup, r, at, on, mend, flip }: RowProps) {
  const latest = useRef(flip)
  latest.current = flip
  return useMemo(() => {
    const w = words(), g = r.good, look = !g ? (r.state === 'look' ? 'look' : 'none') : on ? r.state : 'off', side = (v: number) => (v > 0 ? cm(v) : '?')
    /** What stands in a row that is not taken although it is about goods. */
    const own = (role: Role) => { const c = setup.columns.findIndex(x => x.role === role); return c < 0 ? '' : text(raw.rows[at][c]) }
    const missed = r.why === 'noSize' || r.why === 'gone' ? { 'data-why': r.why, 'data-name': own('name'), 'data-qty': own('qty') } : {}
    return (
      <>
        <tr class={look} {...missed}>
          <td class="pin pick">{g && <Tick checked={on} onChange={v => latest.current(at, v)}><span class="sr">{w.take(raw.lines[at])}</span></Tick>}</td>
          {/* On a phone the columns of the file lie beyond the edge, the name of the goods with them. */}
          <td class="pin line n">{raw.lines[at]}{g?.name && <span class="line-name">{g.name}</span>}</td>
          {g ? <><td class="read qty n">{g.qty ? num(g.qty) : '?'}</td><td class="read size n">{g.size.map(side).join(' × ')}</td><td class="read mass n">{num(g.weight, 2)}</td></> : <td class="read why" colSpan={3}>{w.why[r.why ?? 'text']}</td>}
          {r.why === 'text' || r.why === 'gone' ? <td colSpan={columns.length}>{raw.rows[at].map(text).filter(Boolean).join(' ')}</td>
            : columns.map(c => { const v = raw.rows[at][c], s = text(v); return <td key={c} class={`${setup.columns[c].role === 'skip' ? 'idle' : ''}${typeof v === 'number' ? ' n' : ''}`} title={s.length > 30 ? s : undefined}>{s}</td> })}
        </tr>
        {on && r.notes.length > 0 && <tr class={`${look} remark`} data-notes={JSON.stringify(r.notes)}><td colSpan={columns.length + 5}><p><Icon name={r.state === 'bad' ? 'error' : 'warning'} size={18} />{explain(r.notes, mend)}</p></td></tr>}
      </>
    )
  }, [raw, columns, setup.columns, r, on, mend, lang.value])
}

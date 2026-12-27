// The printed load plan: what goes on it, how its pages will look, and the PDF.
import { computed } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { version } from '../../../package.json'
import { tool } from '../../engine/tools'
import { fileName, save } from '../../io/save'
import { lang, LANGS, strings, type Lang } from '../../i18n'
import { brand, logoPicture, readLogo, setBrand, type LogoFault } from '../../report/brand'
import { Printer, type Seen } from '../../report/client'
import { LOCALE, NO, PARTS, type Job, type Part, type Trip } from '../../report/compose'
import { takeShot } from '../../report/picture'
import { frontWall, readSecured, type Lashing } from '../../report/securing'
import type { Picture } from '../../report/sheet'
import { words as printed } from '../../report/words'
import { layoutOf } from '../../scene/layout'
import { doc, edit, load, type Papers, type Securing } from '../../state/doc'
import { failure, planned, pulse, type Planned } from '../../state/plan'
import { stage } from '../../state/stage'
import { keep, kept } from '../../state/storage'
import { toast } from '../../state/ui'
import type { Stats } from '../../model'
import { grounded, legsOf, type Line } from '../balance/statics'
import type { Securing as Answer } from '../lashing/answer'
import { changes } from '../lashing/ask'
import { read, strange } from '../lashing/choices'
import { goal, steps, together, type Step } from '../lashing/together'
import '../../styles/report.css'
import { Button, Segmented, Sheet, Text, Tick } from '../primitives'

const words = strings({
  tr: {
    title: 'Yükleme planını yazdır', language: 'Belgenin dili', papers: 'Evrak bilgileri', papersHint: 'Sayılar, kâğıttaki kutu numaralarıdır. Boş bırakılan kutu elle doldurulacak çizgiyle basılır.', today: 'Bugün',
    company: 'Firmanız', companyName: 'Firma adı', logo: 'Logo', choose: 'Logo seç', change: 'Değiştir', remove: 'Kaldır', noLogo: 'PNG, JPEG ya da SVG', companyHint: 'Rapora ve videoya yazılır, adı Excel dosyasına da. Yalnızca bu cihazda saklanır, paylaşılan sevkiyata eklenmez.',
    fault: { type: 'Bu dosya PNG, JPEG ya da SVG değil.', size: 'Bu resim çok büyük, daha küçük bir dosya seçin.', broken: 'Bu resim okunamadı, başka bir dosya seçin.' } as Record<LogoFault, string>, notKept: 'Tarayıcı bilgiyi saklamadı; yalnızca bu oturumda kullanılacak.',
    content: 'Belgede bulunsun', parts: { picture: 'Yüklü aracın resmi', goods: 'Yük listesi', pallets: 'Paletlerin dizilişi', drawings: 'Ölçekli çizimler', axles: 'Dingil yükleri', checks: 'Denetim sonuçları', order: 'Yükleme sırası', lashing: 'Yük bağlama', proof: 'Bağlama hesabı, formülleriyle', list: 'Kontrol listesi', signatures: 'İmza yerleri' } as Record<Part, string>, landscape: 'Çizimler yatay sayfada, daha büyük', noLashing: 'Yük bağlama hesabının sonucu alınamadı; belgede yer almayacak.',
    preview: 'Önizleme', page: (i: number, n: number) => `Sayfa ${i} / ${n}`, previous: 'Önceki sayfa', next: 'Sonraki sayfa', larger: 'Büyüt', smaller: 'Küçült', making: 'Önizleme hazırlanıyor', failed: 'Önizleme hazırlanamadı.', again: 'Yeniden dene',
    empty: 'Listeye mal eklediğinizde belge burada görünür.', planning: 'Belge, yükleme planı hazır olunca burada görünür.', noPlan: 'Yükleme planı hesaplanamadığı için belge hazırlanamıyor.',
    searching: 'Daha iyi bir plan aranıyor. Belge, indirdiğiniz andaki planı gösterir.', download: 'PDF indir', busy: 'Hazırlanıyor', saved: (n: string) => `${n} kaydedildi`, notSaved: 'PDF kaydedilemedi. Yeniden deneyin.',
  },
  en: {
    title: 'Print the load plan', language: 'Language of the document', papers: 'Shipping papers', papersHint: 'The numbers are those of the boxes on paper. Empty boxes are printed with lines to fill in by hand.', today: 'Today',
    company: 'Your company', companyName: 'Company name', logo: 'Logo', choose: 'Choose logo', change: 'Change', remove: 'Remove', noLogo: 'PNG, JPEG or SVG', companyHint: 'Printed on the report and the video, and the name in the Excel file. Kept on this device only and never part of a shared shipment.',
    fault: { type: 'This file is not a PNG, JPEG or SVG.', size: 'This picture is too large, choose a smaller file.', broken: 'This picture could not be read, choose another file.' }, notKept: 'The browser did not keep this; it is used for this session only.',
    content: 'What to include', parts: { picture: 'Picture of the loaded vehicle', goods: 'List of goods', pallets: 'How the pallets are built', drawings: 'Drawings to scale', axles: 'Axle loads', checks: 'Results of the checks', order: 'Loading order', lashing: 'Securing', proof: 'Securing calculation with its formulas', list: 'Checklist', signatures: 'Signature fields' }, landscape: 'Drawings on landscape pages, larger', noLashing: 'The result of the securing calculation is not available; the document will not contain it.',
    preview: 'Preview', page: (i, n) => `Page ${i} of ${n}`, previous: 'Previous page', next: 'Next page', larger: 'Enlarge', smaller: 'Reduce', making: 'Preparing the preview', failed: 'The preview could not be prepared.', again: 'Try again',
    empty: 'The document appears here once there are goods in the list.', planning: 'The document appears here as soon as there is a load plan.', noPlan: 'The load plan could not be worked out, so there is nothing to print yet.',
    searching: 'A better plan is still being looked for. The document shows the plan at the moment of the download.', download: 'Download PDF', busy: 'Preparing', saved: n => `${n} saved`, notSaved: 'The PDF could not be saved. Please try again.',
  },
  de: {
    title: 'Ladeplan drucken', language: 'Sprache des Dokuments', papers: 'Frachtpapiere', papersHint: 'Die Zahlen sind die der Felder auf dem Papier. Leere Felder werden mit Schreiblinien gedruckt.', today: 'Heute',
    company: 'Ihre Firma', companyName: 'Firmenname', logo: 'Logo', choose: 'Logo wählen', change: 'Ändern', remove: 'Entfernen', noLogo: 'PNG, JPEG oder SVG', companyHint: 'Steht auf dem Bericht und im Video, der Name auch in der Excel-Datei. Bleibt nur auf diesem Gerät und wird nie mit einer Sendung geteilt.',
    fault: { type: 'Diese Datei ist kein PNG, JPEG oder SVG.', size: 'Dieses Bild ist zu groß, bitte eine kleinere Datei wählen.', broken: 'Dieses Bild konnte nicht gelesen werden, bitte eine andere Datei wählen.' }, notKept: 'Der Browser hat dies nicht gespeichert; es gilt nur für diese Sitzung.',
    content: 'Inhalt des Dokuments', parts: { picture: 'Bild des beladenen Fahrzeugs', goods: 'Ladeliste', pallets: 'Aufbau der Paletten', drawings: 'Maßstäbliche Zeichnungen', axles: 'Achslasten', checks: 'Ergebnis der Prüfung', order: 'Ladereihenfolge', lashing: 'Ladungssicherung', proof: 'Berechnung der Sicherung mit Formeln', list: 'Prüfliste', signatures: 'Unterschriftsfelder' }, landscape: 'Zeichnungen im Querformat, größer', noLashing: 'Das Ergebnis der Ladungssicherung liegt nicht vor und fehlt im Dokument.',
    preview: 'Vorschau', page: (i, n) => `Seite ${i} von ${n}`, previous: 'Vorige Seite', next: 'Nächste Seite', larger: 'Vergrößern', smaller: 'Verkleinern', making: 'Vorschau wird vorbereitet', failed: 'Die Vorschau konnte nicht erstellt werden.', again: 'Erneut versuchen',
    empty: 'Das Dokument erscheint hier, sobald Ware in der Liste steht.', planning: 'Das Dokument erscheint hier, sobald ein Ladeplan vorliegt.', noPlan: 'Der Ladeplan konnte nicht berechnet werden, daher gibt es noch nichts zu drucken.',
    searching: 'Es wird noch nach einem besseren Plan gesucht. Das Dokument zeigt den Plan im Augenblick des Herunterladens.', download: 'PDF herunterladen', busy: 'Wird vorbereitet', saved: n => `${n} gespeichert`, notSaved: 'Das PDF konnte nicht gespeichert werden. Bitte erneut versuchen.',
  },
})

interface Choice {
  /** null follows the program until somebody chooses. */
  lang: Lang | null
  parts: Record<Part, boolean>
  landscape: boolean
}

function choice(): Choice {
  const k = kept<Partial<Choice>>('report')
  return {
    lang: k?.lang && k.lang in LANGS ? k.lang : null, landscape: k?.landscape === true,
    // Pages of formulas are for whoever checks the calculation, not for the ramp.
    parts: Object.fromEntries(PARTS.map(p => [p, p === 'proof' ? k?.parts?.proof === true : k?.parts?.[p] !== false])) as Choice['parts'],
  }
}

/** The securing calculation for every vehicle, as the Securing tab has it: with what the
 *  shipment says about it, or with what the tab starts with. Null without an answer. */
async function secure(p: Planned, said: Securing): Promise<Lashing | null> {
  // What this version does not know is left out, as in the tab, and the page says so: without
  // the calculation the first page would read as if nothing were wrong.
  const odd = strange(said), choices: Securing = Object.fromEntries(Object.entries(said).filter(([k]) => !odd.includes(k))), o = read(choices)
  const ask = (v: Planned['plan']['vehicles'][number], more = {}) => tool<unknown>('securing', p.load, v, { ...o, ...more }).then(readSecured, () => null)
  const answers = await Promise.all(p.plan.vehicles.map(v => ask(v)))
  const open = await Promise.all(answers.map((a, i) => (a && frontWall(a) > 0 ? ask(p.plan.vehicles[i], { walls: 'none' }) : null)))
  return answers.some(Boolean) ? { choices, odd: odd.length > 0, answers, open } : null
}

/** The same with what would hold the goods where straps alone do not. Takes a few seconds, so
 *  the preview has the calculation first. No time limit: what the paper says must not depend on
 *  how fast the computer is. */
async function helped(p: Planned, l: Lashing, on = () => true): Promise<Lashing> {
  const o = read(l.choices)
  const found = await Promise.all(l.answers.map((a, i) => {
    const v = p.plan.vehicles[i], s = a as unknown as Answer, of = a ? steps(s, o, p.load.fleet[v.fleet].vehicle.kind) : []
    if (!of.length || !goal(s)) return null
    const judge = (set: Step[]) => { if (!on()) throw new Error('stale'); return tool<Answer>('securing', p.load, v, { ...o, ...changes(set, o) }) }
    return together(of, s, judge).catch(() => null)
  }))
  return { ...l, found }
}

/** What is left in every vehicle after each stop, and the limits to judge it by, as the engine
 *  sees them. A vehicle without an answer is printed as not checked. */
const trip = (p: Planned): Promise<(Trip | null)[]> => Promise.all(p.plan.vehicles.map(async v => {
  try {
    const stats: Stats[] = []
    for (const l of legsOf(p.load, v.groups).slice(1)) stats.push(await tool<Stats>('figures', p.load, { ...v, groups: l.groups }))
    return { stats, lines: grounded(await tool<Line[]>('bounds', p.load.fleet[v.fleet].vehicle)) }
  } catch (e) {
    console.error(e)
    return null
  }
}))

const searching = computed(() => pulse.value.running)

const today = (l: Lang) => new Intl.DateTimeFormat(LOCALE[l], { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date())

export default function Report({ onClose }: { onClose: () => void }) {
  const w = words(), box = printed()
  const [o, setO] = useState(choice)
  const [shot, setShot] = useState<{ of: Planned; shot: Job['shot'] } | null>(null)
  const [engine, setEngine] = useState('')
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState('')
  const printer = useMemo(() => new Printer(), [])
  useEffect(() => () => printer.close(), [])
  useEffect(() => { tool<string>('version').then(v => setEngine(String(v)), () => {}) }, [])
  const logo = useLogo()

  // After a change of the goods the old plan stays on screen until the engine has answered;
  // on paper it would send the wrong goods into the truck.
  const d = doc.value, p = planned.value?.load === load.value ? planned.value : null, language = o.lang ?? lang.value
  const ready = !!p && d.items.length > 0 && p.plan.vehicles.length + p.plan.left.length > 0
  // The picture borrows the 3D view for a moment. While better plans come in, the first one
  // stays in the preview; the file always gets the picture of its own plan.
  const pictured = shot?.of === p && !!(shot?.shot || !stage.value)
  useEffect(() => {
    if (!p || !ready || !o.parts.picture || pictured || (shot?.shot && searching.value)) return
    const t = setTimeout(() => takeShot(p.load, p.plan).then(s => setShot({ of: p, shot: s })).catch(console.error), shot ? 700 : 50)
    return () => clearTimeout(t)
  }, [p, ready, o.parts.picture, searching.value, stage.value])

  const [held, setHeld] = useState<{ of: Planned; by: Securing; lashing: Lashing | null } | null>(null)
  // One search for the preview and the file: a second one beside it would take both twice as long.
  const search = useRef<{ of: Planned; by: Securing; all: Promise<Lashing | null> } | null>(null), saving = useRef(false)
  useEffect(() => {
    if (!p || !ready) return
    let here = true
    const show = (lashing: Lashing | null) => { if (here) setHeld({ of: p, by: d.securing, lashing }); return lashing }
    const on = () => here || saving.current
    const t = setTimeout(() => {
      search.current = { of: p, by: d.securing, all: secure(p, d.securing).then(show).then(l => (l && on() ? helped(p, l, on).then(show) : l)) }
    }, held ? 300 : 0)
    return () => { here = false; clearTimeout(t); search.current = null }
  }, [p, ready, d.securing])
  // Straps counted for another plan must not stand next to this one.
  const fresh = held?.of === p && held?.by === d.securing
  const [later, setLater] = useState<{ of: Planned; trip: (Trip | null)[] } | null>(null)
  useEffect(() => {
    if (!p || !ready) return
    let here = true
    trip(p).then(t => { if (here) setLater({ of: p, trip: t }) })
    return () => { here = false }
  }, [p, ready])

  const company = brand.value.company.trim()
  const job = useMemo<Job | null>(() => p && ready ? {
    load: p.load, plan: p.plan, papers: d.papers, name: d.name, legal: d.legal, lang: language, parts: o.parts, landscape: o.landscape, company, logo,
    shot: shot?.shot ?? null, outlines: p.load.fleet.map(f => layoutOf(f.vehicle)), securing: fresh ? held!.lashing : null, trip: later?.of === p ? later.trip : undefined, version, engine, at: Date.now(),
  } : null, [p, ready, d.papers, d.name, d.legal, o, language, company, logo, shot, held, fresh, later, engine])

  const set = (part: Partial<Choice>) => { const n = { ...o, ...part }; setO(n); keep('report', n) }
  const write = (k: keyof Papers, v: string, key?: string) => edit(c => ({ ...c, papers: { ...c.papers, [k]: v.slice(0, 2000) } }), key)
  const paper = (k: Exclude<keyof Papers, 'no'>, rows?: number, wide?: boolean) => <Text wide={wide} rows={rows} label={`${NO[k]} ${box[k]}`} value={d.papers[k]} onInput={v => write(k, v, `papers.${k}`)} />

  const download = async () => {
    if (!job || !p) return
    setBusy(true)
    setFault('')
    saving.current = true
    try {
      const s = search.current, securing = s?.of === p && s.by === d.securing ? await s.all : await secure(p, d.securing).then(l => l && helped(p, l))
      const { pdf, title } = await printer.pdf({ ...job, securing, trip: job.trip ?? await trip(p), shot: o.parts.picture && !pictured ? await takeShot(p.load, p.plan) : job.shot, at: Date.now() })
      const name = fileName(title, 'pdf')
      await save(name, pdf, 'application/pdf')
      toast(w.saved(name))
    } catch (e) {
      console.error(e)
      setFault(w.notSaved)
    }
    saving.current = false
    setBusy(false)
  }

  return (
    <Sheet title={w.title} width={1180} onClose={onClose} footer={<>
      {fault ? <p class="rep-say rep-bad" role="alert">{fault}</p> : ready && searching.value ? <p class="rep-say">{w.searching}</p> : null}
      <Button class="rep-jump" onClick={() => document.querySelector('.rep-view')!.scrollIntoView()}>{w.preview}</Button>
      <Button look="main" icon="export" disabled={!job || busy} aria-busy={busy} onClick={download}>{busy ? w.busy : w.download}</Button>
    </>}>
      <div class="rep">
        <div class="rep-form">
          <Section title={w.language}>
            <Segmented label={w.language} value={language} options={(Object.keys(LANGS) as Lang[]).map(l => [l, LANGS[l]] as const)} onChange={l => set({ lang: l })} />
          </Section>
          <Section title={w.papers} hint={w.papersHint}>
            <div class="form">
              <Text label={box.no} value={d.papers.no} onInput={v => write('no', v, 'papers.no')} />
              <div class="rep-date">
                {paper('date')}
                {!d.papers.date.trim() && <button type="button" onClick={() => write('date', today(language))}>{w.today}</button>}
              </div>
              {paper('sender', 3)}{paper('receiver', 3)}{paper('deliveryPlace', 2)}{paper('loadingPlace', 2)}{paper('carrier', 2, true)}
              {paper('driver')}{paper('plate')}{paper('trailerPlate')}{paper('seal')}{paper('order')}{paper('preparedBy')}{paper('note', 3, true)}
            </div>
          </Section>
          <Section title={w.company} hint={w.companyHint}>
            <div class="form">
              <Text wide label={w.companyName} value={brand.value.company} onInput={v => setBrand({ company: v })} />
              <Logo />
            </div>
          </Section>
          <Section title={w.content}>
            <div class="rep-parts">
              {PARTS.filter(k => (k === 'lashing' || k === 'proof' ? held?.lashing : k !== 'pallets' || load.value.items.some(i => i.built))).map(k => <Tick key={k} checked={o.parts[k]} onChange={on => set({ parts: { ...o.parts, [k]: on } })}>{w.parts[k]}</Tick>)}
              {o.parts.drawings && <Tick checked={o.landscape} onChange={on => set({ landscape: on })}>{w.landscape}</Tick>}
            </div>
            {fresh && !held!.lashing && <p class="hint">{w.noLashing}</p>}
          </Section>
        </div>
        <Preview printer={printer} job={job} why={!d.items.length ? w.empty : failure.value ? w.noPlan : w.planning} />
      </div>
    </Sheet>
  )
}

const Section = ({ title, hint, children }: { title: string; hint?: string; children: ComponentChildren }) => <section><h3>{title}</h3>{children}{hint && <p class="hint">{hint}</p>}</section>

/** The kept logo as dots for the report. */
function useLogo() {
  const url = brand.value.logo
  const [logo, setLogo] = useState<Picture | null>(null)
  useEffect(() => {
    let here = true
    if (url) logoPicture(url).then(p => { if (here) setLogo(p) })
    else setLogo(null)
    return () => { here = false }
  }, [url])
  return logo
}

function Logo() {
  const w = words(), url = brand.value.logo
  const input = useRef<HTMLInputElement>(null)
  const [fault, setFault] = useState('')
  const take = async (file: File | undefined) => {
    if (!file) return
    const r = await readLogo(file)
    setFault('fault' in r ? w.fault[r.fault] : setBrand({ logo: r.logo }) ? '' : w.notKept)
  }
  return (
    <div class="rep-logo cell wide">
      <div class="label">{w.logo}</div>
      <div class="rep-logo-row">
        {url ? <img src={url} alt={w.logo} /> : <span class="quiet">{w.noLogo}</span>}
        <Button small onClick={() => input.current!.click()}>{url ? w.change : w.choose}</Button>
        {url && <Button small look="bare" onClick={() => { setBrand({ logo: null }); setFault('') }}>{w.remove}</Button>}
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/svg+xml,.svg" onChange={e => { take(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
      </div>
      {fault && <p class="rep-bad" role="alert">{fault}</p>}
    </div>
  )
}

/** One page as it will be printed, painted by the same commands as the PDF. `why` says what
 *  is missing while there is no job. */
function Preview({ printer, job, why }: { printer: Printer; job: Job | null; why: string }) {
  const w = words()
  const frame = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const [room, setRoom] = useState(0)
  const [page, setPage] = useState(0)
  const [large, setLarge] = useState(false)
  const [seen, setSeen] = useState<Omit<Seen, 'image'> | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    const r = new ResizeObserver(([e]) => setRoom(Math.round(e.contentRect.width)))
    r.observe(frame.current!)
    return () => r.disconnect()
  }, [])
  const wide = large ? Math.max(room, 1000) : room
  // The place that was clicked comes to the middle.
  const aim = useRef([0.5, 0])
  const zoom = (e?: MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    aim.current = e ? [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] : [0.5, 0]
    setLarge(!large)
  }
  useLayoutEffect(() => {
    const f = frame.current!, [x, y] = aim.current
    if (large) f.scrollTo(x * f.scrollWidth - f.clientWidth / 2, y * f.scrollHeight - f.clientHeight / 2)
  }, [large])
  useEffect(() => {
    if (!job || !wide) return
    let here = true
    const t = setTimeout(() => {
      printer.preview(job, page, Math.min(2600, Math.round(wide * Math.min(2, window.devicePixelRatio || 1)))).then(s => {
        if (!s || !here) return
        const c = canvas.current!
        c.width = s.image.width
        c.height = s.image.height
        c.getContext('2d')!.drawImage(s.image, 0, 0)
        if ('close' in s.image) s.image.close()
        setSeen({ page: s.page, pages: s.pages, w: s.w, h: s.h })
        setPage(s.page)
        setFailed(false)
      }, e => { if (here) { console.error(e); setFailed(true) } })
    }, seen ? 140 : 0)
    return () => { here = false; clearTimeout(t) }
  }, [job, page, wide, tries])
  const said = !job ? why : failed ? w.failed : seen ? '' : w.making
  const at = said ? null : seen
  return (
    <section class="rep-view" aria-label={w.preview}>
      <div class={`rep-frame${large ? ' large' : ''}`} ref={frame}>
        <div class="rep-page" style={{ width: large ? `${wide}px` : undefined, aspectRatio: at ? `${at.w} / ${at.h}` : '210 / 297' }} onClick={e => { if (at) zoom(e) }}>
          <canvas ref={canvas} role="img" aria-label={at ? w.page(at.page + 1, at.pages) : w.preview} hidden={!at} />
          {said && <p role="status">{said}{failed && <Button small onClick={() => { setFailed(false); setTries(tries + 1) }}>{w.again}</Button>}</p>}
        </div>
      </div>
      <div class="rep-turn">
        <Button icon="back" label={w.previous} disabled={!at || page === 0} onClick={() => setPage(page - 1)} />
        <span class="n" aria-live="polite">{at && w.page(at.page + 1, at.pages)}</span>
        <Button icon="next" label={w.next} disabled={!at || page + 1 >= at.pages} onClick={() => setPage(page + 1)} />
        <Button class="rep-zoom" aria-pressed={large} disabled={!at} onClick={() => zoom()}>{large ? w.smaller : w.larger}</Button>
      </div>
    </section>
  )
}

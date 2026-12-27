// The loading dock inside the program. The plan on screen is taken over when loading begins;
// from then on the job carries its own copy.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { NAME } from '../../brand'
import { lang, strings } from '../../i18n'
import type { Parcel } from '../../io/link'
import { stopSearch } from '../../state/plan'
import { doc } from '../../state/doc'
import { closeDialog } from '../../state/ui'
import { Dock } from '../dock/dock'
import { hasLoad, here, onScreen } from '../dock/here'
import { jobs, planOf } from '../dock/job'
import { PlanFile } from '../dock/parts'
import { Icon } from '../icons'
import { Button, Sheet } from '../primitives'

const words = strings({
  tr: { title: 'Depo modu', waiting: 'Plan hazırlanıyor. Bitince bu ekran kendiliğinden açılır.', nothing: 'Önce yük listesine kalem ekleyin. Plan hazır olunca bu ekran, araca ne konacağını blok blok gösterir.', sent: (s: string) => `Size ${s} dosyası gönderildiyse içindeki planı burada açabilirsiniz.`, open: 'Plan dosyası aç', none: 'Bu dosyada yükleme planı yok. Programın "Planı paylaş" penceresinden kaydedilen dosyayı seçin.', close: 'Kapat' },
  en: { title: 'Loading dock', waiting: 'The plan is being prepared. This screen opens by itself when it is ready.', nothing: 'Add goods to the list first. Once there is a plan, this screen shows block by block what goes into the vehicle.', sent: s => `If you were sent a ${s} file, you can open the plan in it here.`, open: 'Open a plan file', none: 'There is no loading plan in this file. Choose a file that was saved in the "Share the plan" window of the program.', close: 'Close' },
  de: { title: 'Verladeansicht', waiting: 'Der Plan wird erstellt. Dieser Bildschirm öffnet sich danach von selbst.', nothing: 'Tragen Sie zuerst Ware in die Liste ein. Sobald ein Plan da ist, zeigt dieser Bildschirm Block für Block, was ins Fahrzeug kommt.', sent: s => `Haben Sie eine ${s}-Datei bekommen, können Sie den Plan darin hier öffnen.`, open: 'Plandatei öffnen', none: 'Diese Datei enthält keinen Ladeplan. Wählen Sie eine Datei, die im Fenster „Plan teilen“ gespeichert wurde.', close: 'Schließen' },
})

export default function Dialog({ onClose = closeDialog }: { onClose?: () => void }) {
  const w = words(), { plan: p, busy } = onScreen()
  const [file, setFile] = useState<Parcel | null | undefined>(undefined)
  // Back to the button that opened the dock. Only here is it still known: what takes the focus
  // next, the sheet or the dock itself, is gone with the dialog.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => () => { setTimeout(() => { if (opener?.isConnected) opener.focus() }) }, [])
  const begun = useMemo(() => jobs().some(j => !j.ended && planOf(j)), [])
  // The same object until something changes: the dock works out each vehicle from it, and
  // the search reports five times a second.
  const parcel = useMemo(() => file ?? (p && hasLoad(p) ? here(p) : null), [file, p, doc.value, lang.value])
  if (parcel || begun) return <Dock parcel={parcel} given={!!file} office={lang.value} onClose={onClose} onStart={stopSearch} />
  return (
    <Sheet title={w.title} width={520} onClose={onClose} footer={<><PlanFile class="btn dock-pick" onPlan={setFile}><Icon name="import" />{w.open}</PlanFile><Button onClick={onClose}>{w.close}</Button></>}>
      <p role="status">{busy ? w.waiting : w.nothing}</p>
      {file === null ? <p class="findings-line error" role="alert"><Icon name="error" /><span>{w.none}</span></p> : <p class="hint">{w.sent(NAME)}</p>}
    </Sheet>
  )
}

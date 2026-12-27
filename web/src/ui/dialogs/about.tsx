// The program about itself: version, licence, privacy and the open source parts inside.
import { useEffect, useState } from 'preact/hooks'
import { version } from '../../../package.json'
import { LICENCE, NAME, SOURCE } from '../../brand'
import { strings } from '../../i18n'
import '../../styles/about.css'
import { Icon } from '../icons'
import { Logo } from '../logo'
import { Cell, Sheet } from '../primitives'

const words = strings({
  tr: {
    title: `${NAME} hakkında`, version: 'Sürüm', licence: 'Lisans', source: 'Kaynak kodu',
    terms: 'Kişisel ve ticari olmayan kullanım serbesttir. Bir firmanın işinde kullanmak, programı değiştirmek ya da dağıtmak için hak sahibinden izin gerekir.',
    privacy: 'Gizlilik', privacyText: 'Yükleriniz, planlarınız ve evrakınız bu cihazda kalır; program onları hiçbir yere göndermez ve kullanımınızı izlemez. Bir bağlantı ya da dosya paylaştığınızda içindekileri yalnız onu alan kişiler görür.',
    duty: 'Sorumluluk', dutyText: 'Planlar ve yük güvenliği sonuçları hesap yardımıdır. Yükleme ve bağlamadan sorumlu kişinin kararının yerini tutmaz.',
    parts: 'Açık kaynak parçaları', partsText: 'Program bu parçaları da içerir. Adına basınca lisans metni açılır.', partsFailed: 'Liste açılamadı. Sayfayı yenileyip yeniden deneyin.', loading: 'Açılıyor',
  },
  en: {
    title: `About ${NAME}`, version: 'Version', licence: 'Licence', source: 'Source code',
    terms: 'Personal and other noncommercial use is free. To use the program in a business, to change it or to pass it on you need the permission of its owner.',
    privacy: 'Privacy', privacyText: 'Your goods, plans and papers stay on this device; the program sends them nowhere and does not track how you use it. When you share a link or a file, only those who receive it can see what is inside.',
    duty: 'Responsibility', dutyText: 'Plans and securing results are a calculation aid. They do not replace the judgement of the person who is responsible for loading and securing.',
    parts: 'Open source parts', partsText: 'The program also contains these parts. Press a name to read its licence.', partsFailed: 'The list could not be opened. Reload the page and try again.', loading: 'Opening',
  },
  de: {
    title: `Über ${NAME}`, version: 'Version', licence: 'Lizenz', source: 'Quellcode',
    terms: 'Private und andere nichtkommerzielle Nutzung ist frei. Wer das Programm im Betrieb einsetzen, ändern oder weitergeben möchte, braucht die Erlaubnis des Rechteinhabers.',
    privacy: 'Datenschutz', privacyText: 'Ihre Ladung, Pläne und Papiere bleiben auf diesem Gerät; das Programm sendet sie nirgendwohin und verfolgt Ihre Nutzung nicht. Wenn Sie einen Link oder eine Datei teilen, sehen nur die Empfänger den Inhalt.',
    duty: 'Verantwortung', dutyText: 'Pläne und Ergebnisse zur Ladungssicherung sind eine Rechenhilfe. Sie ersetzen nicht das Urteil der Person, die für Verladung und Sicherung verantwortlich ist.',
    parts: 'Open-Source-Bestandteile', partsText: 'Das Programm enthält auch diese Teile. Ein Druck auf den Namen öffnet den Lizenztext.', partsFailed: 'Die Liste konnte nicht geöffnet werden. Bitte die Seite neu laden.', loading: 'Wird geöffnet',
  },
})

export default function About({ onClose }: { onClose: () => void }) {
  const w = words()
  return (
    <Sheet title={w.title} width={600} onClose={onClose}>
      <Facts />
      <section class="about-part"><h3>{w.duty}</h3><p>{w.dutyText}</p></section>
      <section class="about-part"><h3>{w.privacy}</h3><p>{w.privacyText}</p></section>
      <Parts />
    </Sheet>
  )
}

function Facts() {
  const w = words()
  return (
    <>
      <div class="form about-facts">
        <Cell label={w.version}><span class="about-version">{version}<span class="about-logo"><Logo size={28} /></span></span></Cell>
        <Cell label={w.licence}><a class="about-state" href={LICENCE.text} target="_blank" rel="noopener">{LICENCE.name}</a></Cell>
      </div>
      <p class="about-terms">{w.terms}</p>
      <p class="about-contact">{w.source}: <a href={SOURCE} target="_blank" rel="noopener">{SOURCE.replace('https://', '')}</a></p>
    </>
  )
}

interface Notices { parts: { name: string; version: string; licence: string; text: number }[]; texts: string[] }

function Parts() {
  const w = words()
  const [all, setAll] = useState<Notices | 'failed' | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (open && !all) import('../../data/notices.json').then(m => setAll(m.default), () => setAll('failed'))
  }, [open])
  return (
    <details class="about-parts" onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open) }}>
      <summary><Icon name="next" size={18} />{w.parts}</summary>
      {!all && <p class="hint" role="status">{w.loading}</p>}
      {all === 'failed' && <p class="findings-line error" role="alert"><Icon name="error" /><span>{w.partsFailed}</span></p>}
      {all && all !== 'failed' && <>
        <p class="hint">{w.partsText}</p>
        <ul>
          {all.parts.map(p => (
            <li key={p.name + p.version}>
              <details>
                <summary><Icon name="next" size={16} /><span class="about-name">{p.name} <span class="n">{p.version}</span></span><span class="about-kind">{p.licence}</span></summary>
                <pre>{all.texts[p.text]}</pre>
              </details>
            </li>
          ))}
        </ul>
      </>}
    </details>
  )
}

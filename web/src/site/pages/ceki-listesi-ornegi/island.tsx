// The buttons below the example: the template as an Excel file, and the example in the program.
// The writer is fetched when somebody asks for a file.
import { toast } from '../../../state/ui'
import { beside } from '../../to'
import { HEADINGS, template, type Headings } from './list'

async function download(lang: Headings) {
  try {
    const [{ writeXlsx }, { save }] = await Promise.all([import('../../../io/xlsx'), import('../../../io/save')])
    const w = HEADINGS[lang]
    await save(`${w.file}.xlsx`, writeXlsx([template(lang)], w.sheet), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  } catch (e) {
    console.error(e)
    toast('Dosya hazırlanamadı. Sayfayı yenileyip yeniden deneyin.', { tone: 'error' })
  }
}

export default function Template({ open }: { /** Address of the program with the example. */ open: string }) {
  return (
    <div class="tool-do">
      <button type="button" class="btn main" onClick={() => void download('tr')}>Excel şablonunu indir</button>
      <button type="button" class="btn" onClick={() => void download('en')}>İngilizce başlıklı şablonu indir</button>
      <a class="btn" href={open} {...beside}>Bu planı programda aç</a>
    </div>
  )
}

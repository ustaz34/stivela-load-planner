// Short messages at the foot of the window: in the program and on the pages of the site.
import { dismiss, toasts } from '../state/ui'

export function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.value.map(t => (
        <div key={t.id} class={`toast ${t.tone}`}>{t.text}{t.action && <button type="button" onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>}</div>
      ))}
    </div>
  )
}

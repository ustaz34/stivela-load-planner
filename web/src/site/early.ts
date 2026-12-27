// On a slow line a visitor types into the written page before its script has come. The script
// draws the fields anew, so what was typed goes along and is answered like any other typing.
// first.js marks those fields: what a browser fills in by itself after a reload is not meant.

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
const fields = (el: HTMLElement) => [...el.querySelectorAll<Field>('input, select, textarea')]

/** To be asked before the fields go; what it returns fills in the new ones. */
export function early(el: HTMLElement) {
  const old = fields(el), at = old.indexOf(document.activeElement as Field)
  /** As by hand: a number field keeps what was typed while it has the focus. */
  const enter = (f: Field, was: Field) => {
    f.focus({ preventScroll: true })
    if (!('early' in was.dataset)) return
    if (was instanceof HTMLInputElement && was.type === 'checkbox') { if (was.checked !== (f as typeof was).checked) f.click() }
    else {
      f.value = was.value
      for (const kind of ['input', 'change']) f.dispatchEvent(new Event(kind, { bubbles: true }))
    }
    // The next field is answered with what this one has changed.
    return Promise.resolve()
  }
  return async () => {
    const now = fields(el)
    if (now.length !== old.length) return
    for (const [i, was] of old.entries()) {
      if (i === at || !('early' in was.dataset)) continue
      await enter(now[i], was)
      now[i].blur()
    }
    if (at >= 0) await enter(now[at], old[at])
  }
}

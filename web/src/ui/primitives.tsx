// The few building blocks every panel uses.
import type { ComponentChildren, JSX, RefObject } from 'preact'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { groupMark, num, read } from '../format'
import { strings } from '../i18n'
import { closeDialog, toast } from '../state/ui'
import { Icon, type IconName } from './icons'

const words = strings({
  tr: { close: 'Kapat', number: 'Bir sayı yazın.', least: (a: string) => `En az ${a} olmalı.`, between: (a: string, b: string) => `${a} ile ${b} arasında olmalı.`, kept: (l: string, why: string) => `${l}: ${why} Eski değer kaldı.` },
  en: { close: 'Close', number: 'Type a number.', least: a => `At least ${a}.`, between: (a, b) => `Between ${a} and ${b}.`, kept: (l, why) => `${l}: ${why} The old value stays.` },
  de: { close: 'Schließen', number: 'Geben Sie eine Zahl ein.', least: a => `Mindestens ${a}.`, between: (a, b) => `Zwischen ${a} und ${b}.`, kept: (l, why) => `${l}: ${why} Der alte Wert bleibt.` },
})

type ButtonProps = {
  icon?: IconName
  children?: ComponentChildren
  /** Name for screen readers and the tooltip; needed when there is no text. */
  label?: string
  look?: 'main' | 'bare' | 'danger'
  small?: boolean
  class?: string
} & Omit<JSX.IntrinsicElements['button'], 'icon' | 'label' | 'class'>

export function Button({ icon, children, label, look, small, class: more, ...rest }: ButtonProps) {
  const c = ['btn', look, small && 'small', !children && 'icon', more].filter(Boolean).join(' ')
  return (
    <button type="button" class={c} aria-label={label} title={label} {...rest}>
      {icon && <Icon name={icon} size={small && children ? 18 : 20} />}
      {children}
    </button>
  )
}

/** One box of a form: small label in the corner, large value below. */
export function Cell({ label, children, more, wide, tone }: { label: ComponentChildren; children: ComponentChildren; more?: ComponentChildren; wide?: boolean; tone?: 'bad' | 'warn' }) {
  return (
    <div class={`cell${wide ? ' wide' : ''}${tone ? ' ' + tone : ''}`}>
      <div class="label">{label}</div>
      <div class="value">{children}</div>
      {more !== undefined && <div class="more">{more}</div>}
    </div>
  )
}

interface TextProps { label: string; value: string; onInput: (v: string) => void; wide?: boolean; placeholder?: string; wrong?: boolean; autoFocus?: boolean; rows?: number; /** Longest text; what is pasted is cut there. */ max?: number }

export function Text({ label, value, onInput, wide, placeholder, wrong, autoFocus, rows, max }: TextProps) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [])
  return (
    <label class={`field${wide ? ' wide' : ''}${wrong ? ' wrong' : ''}`}>
      <span class="label">{label}</span>
      {rows
        ? <textarea ref={ref} rows={rows} maxLength={max} value={value} placeholder={placeholder} onInput={e => onInput(e.currentTarget.value)} />
        : <input ref={ref} type="text" maxLength={max} value={value} placeholder={placeholder} onInput={e => onInput(e.currentTarget.value)} />}
    </label>
  )
}

interface NumberProps {
  label: string
  /** null shows an empty field. */
  value: number | null
  onChange: (v: number | null) => void
  unit?: string
  digits?: number
  min?: number
  max?: number
  /** Empty is allowed and reported as null. */
  optional?: boolean
  placeholder?: string
  wide?: boolean
}

/** Number field that accepts both "12,5" and "12.5" and reports while typing. What it shows after
 *  it is left is what it has reported: a number has no more decimals than `digits`, and text that
 *  is none, or one out of range, brings back the value from before. */
export function NumberField({ label, value, onChange, unit, digits = 0, min = 0, max = 1e9, optional, placeholder, wide }: NumberProps) {
  const w = words()
  const show = (v: number | null) => (v === null || (v === 0 && min > 0) ? '' : num(v, digits))
  const [draft, setDraft] = useState<string | null>(null)
  const before = useRef(value), typed = useRef(false)
  const id = useId()
  const shown = draft ?? show(value)
  const parse = (s: string) => { const v = read(s, digits === 0, unit), p = 10 ** digits; return Math.round(v * p) / p }
  const fault = (s: string) => {
    if (s.trim() === '') return optional ? '' : w.number
    const v = parse(s)
    if (Number.isNaN(v)) return w.number
    return v >= min && v <= max ? '' : max < 1e9 ? w.between(num(min, digits), num(max, digits)) : w.least(num(min, digits))
  }
  const why = draft === null ? '' : fault(draft)
  return (
    <label class={`field${wide ? ' wide' : ''}${unit ? ' has-unit' : ''}${why ? ' wrong' : ''}`}>
      <span class="label">{label}</span>
      <input
        class="n" type="text" inputMode={digits ? 'decimal' : 'numeric'} value={shown} placeholder={placeholder} aria-invalid={!!why} aria-describedby={why ? id : undefined}
        onFocus={e => {
          const t = e.currentTarget, plain = show(value).split(groupMark()).join('')
          before.current = value
          typed.current = false
          // Selected at once, so that a digit typed right away replaces the old number; and once
          // more after a click has set its cursor.
          t.value = plain
          t.select()
          setDraft(plain)
          requestAnimationFrame(() => { if (!typed.current && document.activeElement === t) t.select() })
        }}
        onInput={e => {
          const s = e.currentTarget.value
          typed.current = true
          setDraft(s)
          if (s.trim() === '') { if (optional) onChange(null) } else if (!fault(s)) onChange(parse(s))
        }}
        onBlur={e => {
          // Half of what was typed may have been reported on the way: "600" of "600 x".
          const wrong = typed.current && fault(e.currentTarget.value)
          if (wrong) { onChange(before.current); toast(w.kept(label, wrong), { tone: 'error' }) }
          setDraft(null)
        }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
      {unit && <span class="unit">{unit}</span>}
      {/* Hidden from the label's name, read as the field's description. */}
      {why && <span class="field-error" id={id} aria-hidden="true" ref={el => keepIn(el)}>{why}</span>}
    </label>
  )
}

/** Turns a message that would stick out of its form to grow the other way. */
function keepIn(el: HTMLElement | null) {
  const form = el?.closest('.form')
  if (!el || !form) return
  el.classList.remove('end')
  el.classList.toggle('end', el.getBoundingClientRect().right > form.getBoundingClientRect().right + 1)
}

export function Select<T extends string>({ label, value, options, onChange, wide }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; wide?: boolean }) {
  return (
    <label class={`field${wide ? ' wide' : ''}`}>
      <span class="label">{label}</span>
      <select value={value} onChange={e => onChange(e.currentTarget.value as T)}>
        {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </label>
  )
}

export function Tick({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ComponentChildren }) {
  return (
    <label class="tick">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.currentTarget.checked)} />
      <span>{children}</span>
    </label>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, ComponentChildren])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([v, name]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}
    </div>
  )
}

/** While `ref` is there it has the keyboard: the focus goes in, stays in and goes back to where it
 *  was, and Escape closes it. */
export function useModal(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  // From the moment it is seen: a key pressed before the next frame counts too.
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const box = ref.current!
    // A field takes the focus only where that does not bring up a keyboard on the screen.
    const field = matchMedia('(pointer: fine)').matches ? box.querySelector<HTMLElement>('.body input:not([type=file]), .body select, .body textarea') : null
    if (!box.contains(document.activeElement)) (field ?? box).focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
      if (e.key !== 'Tab') return
      const all = [...box.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], [tabindex="0"]')]
        .filter(n => !n.hasAttribute('disabled') && n.offsetParent && n.checkVisibility?.() !== false)
      if (!all.length) return
      const first = all[0], last = all[all.length - 1], on = document.activeElement
      // What had the focus may be gone by now.
      const lost = !box.contains(on)
      if (e.shiftKey && (lost || on === box || on === first)) { last.focus(); e.preventDefault() }
      else if (!e.shiftKey && (lost || on === last)) { first.focus(); e.preventDefault() }
    }
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('keydown', key, true); before?.focus?.() }
  }, [])
}

/** A form that covers the page until it is dealt with. Escape and the veil close it. */
export function Sheet({ title, children, footer, width, onClose = closeDialog }: { title: string; children: ComponentChildren; footer?: ComponentChildren; width?: number; onClose?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  useModal(ref, onClose)
  return (
    <div class="veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref} tabIndex={-1} style={width ? { '--w': width + 'px' } : undefined}>
        <header><h2 id={id}>{title}</h2><Button icon="close" look="bare" label={words().close} onClick={onClose} /></header>
        <div class="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  )
}

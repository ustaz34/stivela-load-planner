// What is open, chosen and highlighted. Nothing in here changes the document.
import { signal } from '@preact/signals'
import type { ViewName } from '../scene/stage'
import { keep, kept } from './storage'

export type Tab = 'goods' | 'summary' | 'balance' | 'lashing' | 'carton' | 'brake' | 'edit'
export const tab = signal<Tab>('summary')

/** Goods row that is open or highlighted on the stage. */
export const chosen = signal<string | null>(null)
/** Group of the current plan under inspection. */
export const chosenGroup = signal<number | null>(null)

export const view = signal<ViewName | null>('iso')

export type Dialog = null | { name: string; props?: unknown }
export const dialog = signal<Dialog>(null)
export const openDialog = (name: string, props?: unknown) => { dialog.value = { name, props } }
export const closeDialog = () => { dialog.value = null }

export type ThemeChoice = 'auto' | 'light' | 'dark'
export const themeChoice = signal<ThemeChoice>(kept<ThemeChoice>('theme') ?? 'auto')
export const dark = signal(false)

// Asked for when it is needed: tests load this file without a window around it.
let query: MediaQueryList | undefined
const media = () => (query ??= matchMedia('(prefers-color-scheme: dark)'))

function resolve() {
  // A surrounding page may have set the theme on the root element already.
  const c = themeChoice.value
  const outer = document.documentElement.dataset.outer
  dark.value = c === 'dark' || (c === 'auto' && (outer ? outer === 'dark' : media().matches))
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
}

export function setTheme(c: ThemeChoice) {
  themeChoice.value = c
  keep('theme', c)
  resolve()
}

export function startTheme() {
  const root = document.documentElement
  if (root.dataset.theme) root.dataset.outer = root.dataset.theme
  media().addEventListener('change', resolve)
  resolve()
}

export interface Toast { id: number; text: string; tone: 'plain' | 'error'; action?: { label: string; run: () => void } }
export const toasts = signal<Toast[]>([])
let toastId = 0
export function toast(text: string, o: { tone?: Toast['tone']; action?: Toast['action']; time?: number } = {}) {
  const id = ++toastId
  toasts.value = [...toasts.value.slice(-2), { id, text, tone: o.tone ?? 'plain', action: o.action }]
  setTimeout(() => dismiss(id), o.time ?? (o.action ? 8000 : 4500))
}
export const dismiss = (id: number) => { toasts.value = toasts.value.filter(t => t.id !== id) }

// First thing on every page of the site: where it stands, and the choices of the visitor.
import { standAt } from './to'

export function settle() {
  const root = document.documentElement
  standAt(root.dataset.up ?? './', root.dataset.file ?? '')
  // The theme follows the system until the visitor chooses one in the program (first.js).
  const dark = matchMedia('(prefers-color-scheme: dark)')
  if (root.dataset.first === 'auto') dark.addEventListener('change', () => { root.dataset.theme = dark.matches ? 'dark' : 'light' })
  // An open menu closes with the next click elsewhere, and with Escape.
  const menu = document.querySelector<HTMLDetailsElement>('.top-menu')
  document.addEventListener('click', e => { if (menu?.open && (!menu.contains(e.target as Node) || (e.target as Element).closest('a'))) menu.open = false })
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary')?.focus() } })
}

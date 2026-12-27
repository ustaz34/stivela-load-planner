// Before the first picture: light or dark. A file of its own because the site's security
// policy allows no script inside a page.
(() => {
  const d = document.documentElement
  // What is typed before the script of the page has come (early.ts).
  addEventListener('input', e => { if (!d.dataset.ready) e.target.dataset.early = '' })
  if (d.dataset.theme) return
  let kept = null
  try { kept = JSON.parse(localStorage.getItem('loadplan.theme')) } catch {}
  const chosen = kept === 'dark' || kept === 'light'
  d.dataset.first = chosen ? 'chosen' : 'auto'
  d.dataset.theme = chosen ? kept : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
})()

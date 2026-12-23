import { highlightCode, highlightDual, onFetch } from './engine.ts'

const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

// Languages: picking a name fetches its grammar chunk and a sample, then highlights it in the panel beside.
const tryRoot = document.querySelector<HTMLElement>('[data-try]')
if (tryRoot) {
  const panel = tryRoot.querySelector<HTMLElement>('.try-out')!
  const code = panel.querySelector<HTMLElement>('.try-code')!
  const name = panel.querySelector<HTMLElement>('.try-name')!
  const stat = panel.querySelector<HTMLElement>('.try-stat')!
  const buttons = [...tryRoot.querySelectorAll<HTMLButtonElement>('button[data-lang]')]
  const list = tryRoot.querySelector<HTMLElement>('.specimen')!
  const more = tryRoot.querySelector<HTMLButtonElement>('.specimen-more')!
  const label = more.textContent!.trim()
  let run = 0

  more.addEventListener('click', () => {
    const open = more.getAttribute('aria-expanded') !== 'true'
    more.setAttribute('aria-expanded', String(open))
    list.toggleAttribute('data-open', open)
    more.textContent = open ? 'Show fewer' : label
    if (!open) list.scrollIntoView({ block: 'nearest', behavior: smooth })
  })
  tryRoot.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest<HTMLButtonElement>('button[data-lang]')
    if (!button) return
    const lang = button.dataset.lang!
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
    const mine = ++run
    const started = performance.now()
    const sample = await (await fetch(`samples/${lang}.txt`)).text()
    const html = await highlightCode(sample, lang, 'github-dark')
    if (mine !== run) return
    code.innerHTML = html
    name.textContent = button.textContent!.trim()
    stat.textContent = `${button.dataset.kb} KB, ready in ${(performance.now() - started).toFixed(0)} ms`
    panel.scrollIntoView({ block: 'nearest', behavior: smooth })
  })
}

// Themes: the range input moves the divider, the selects re-render both halves with a new pair.
const split = document.querySelector<HTMLElement>('[data-split]')
if (split) {
  const code = split.querySelector<HTMLElement>('.split-code')!
  const range = split.querySelector<HTMLInputElement>('.split-range')!
  const halves = [...split.querySelectorAll<HTMLElement>('.half')]
  const [light, dark] = [...split.querySelectorAll<HTMLSelectElement>('select[data-side]')]
  const sample = halves[0]!.querySelector('pre')!.textContent!
  let run = 0

  range.addEventListener('input', () => {
    // Dragging should follow the pointer, not ease after it like the reveal does.
    code.dataset.live = ''
    code.style.setProperty('--split', `${range.value}%`)
  })
  split.addEventListener('change', async () => {
    const mine = ++run
    const html = await highlightDual(sample, 'typescript', light!.value, dark!.value)
    if (mine !== run) return
    for (const half of halves) half.innerHTML = html
  })
}

// Loading: a meter of every chunk this page fetched, against shipping every language and theme.
const log = document.querySelector<HTMLElement>('[data-fetch-log]')
if (log) {
  const total = log.querySelector<HTMLElement>('.log-total')!
  const bar = log.querySelector<HTMLElement>('.log-bar span')!
  const all = Number(log.dataset.all)
  // Same unit as the sizes printed elsewhere on the site.
  const kb = (bytes: number) => (bytes / 1024).toFixed(1)
  const bytesOf = (kind: string, name: string) =>
    Number(
      document.querySelector<HTMLElement>(
        kind === 'theme' ? `option[value="${name}"][data-bytes]` : `button[data-lang="${name}"][data-bytes]`,
      )?.dataset.bytes ?? 0,
    )
  let files = 1
  let sum = Number(log.dataset.engine)
  const update = () => {
    total.textContent = `Fetched ${files} files, ${kb(sum)} KB`
    bar.style.width = `${Math.max(0.5, (sum / all) * 100)}%`
  }
  onFetch(({ kind, name }) => {
    files++
    sum += bytesOf(kind, name)
    update()
  })
  update()

  // On first scroll-in the bar grows from nothing to this page's share.
  log.closest('.fig')!.addEventListener(
    'reveal',
    () => {
      bar.style.width = '0'
      setTimeout(update, 350)
    },
    { once: true },
  )
}

import { highlightDual } from './engine.ts'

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

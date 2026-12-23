const table = document.querySelector<HTMLTableElement>('table.compare')!
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-with]')]

const compareWith = (lib: string) => {
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.with === lib))
  for (const cell of table.querySelectorAll<HTMLElement>('[data-lib]:not(.us)')) {
    cell.classList.toggle('picked', cell.dataset.lib === lib)
  }
  for (const row of table.querySelectorAll('tr')) {
    const pair = [...row.querySelectorAll<HTMLElement>('.us[data-rank], .picked[data-rank]')]
    const best = pair.toSorted((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank))[0]?.textContent
    for (const cell of pair) cell.classList.toggle('lead', cell.textContent === best)
  }
}

for (const button of buttons) button.addEventListener('click', () => compareWith(button.dataset.with!))
compareWith(buttons.find((button) => button.getAttribute('aria-pressed') === 'true')!.dataset.with!)

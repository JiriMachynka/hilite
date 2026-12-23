const input = document.querySelector<HTMLInputElement>('#find')!
const count = document.querySelector<HTMLElement>('#find-count')!
const heavy = document.querySelector<HTMLElement>('#heavy')!
const all = document.querySelector<HTMLElement>('#all')!
const items = [...all.querySelectorAll<HTMLElement>('[data-find]')]
const groups = [...all.querySelectorAll<HTMLElement>('.langs section')]

const filter = () => {
  const query = input.value.trim().toLowerCase()
  for (const item of items) item.hidden = !item.dataset.find!.includes(query)
  for (const group of groups) group.hidden = !group.querySelector('[data-find]:not([hidden])')
  const found = items.filter((item) => !item.hidden).length
  heavy.hidden = query !== ''
  all.hidden = found === 0
  if (query === '') count.textContent = ''
  else if (found > 0) count.textContent = `${found} of ${items.length} languages`
  else
    count.textContent = `No language or alias matches "${input.value.trim()}". Try a shorter name, or a file extension such as rs.`
}

input.addEventListener('input', filter)
input.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  input.value = ''
  filter()
})
filter()

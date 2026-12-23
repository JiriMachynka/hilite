// Landing sections below the fold play a short intro once as they scroll in. Ones already on screen at load are left alone.
// Each fires a `reveal` event so its own script can play an intro.
const targets = document.querySelectorAll<HTMLElement>('.headline, .fig, .compare-block')

// Index children so the CSS can stagger them. Long lists stop growing the delay at `cap`.
const stagger = (items: Iterable<HTMLElement>, cap: number) => {
  let i = 0
  for (const item of items) item.style.setProperty('--i', String(Math.min(i++, cap)))
}

// Count the numbers in a stat up from zero, keeping decimals and thousands separators. In "X of Y" only X counts.
const countUp = (list: HTMLElement) => {
  for (const stat of list.querySelectorAll<HTMLElement>('strong')) {
    const text = stat.textContent ?? ''
    const parts = text.split(/(\d[\d,]*(?:\.\d+)?)/)
    const counted = (i: number) => i % 2 === 1 && (i === 1 || !text.includes(' of '))
    const format = (part: string, t: number) => {
      const decimals = part.split('.')[1]?.length ?? 0
      const value = Number(part.replaceAll(',', '')) * t
      return value.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        useGrouping: part.includes(','),
      })
    }
    stat.setAttribute('aria-label', text)
    const started = performance.now()
    const frame = (now: number) => {
      const t = Math.min(1, (now - started) / 700)
      const eased = 1 - (1 - t) ** 3
      stat.textContent = parts.map((part, i) => (counted(i) ? format(part, eased) : part)).join('')
      if (t < 1) requestAnimationFrame(frame)
      else {
        stat.textContent = text
        stat.removeAttribute('aria-label')
      }
    }
    requestAnimationFrame(frame)
  }
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.setAttribute('data-reveal', 'in')
        observer.unobserve(entry.target)
        entry.target.dispatchEvent(new Event('reveal'))
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  )
  for (const target of targets) {
    const stats = target.matches('.headline')
    if (target.getBoundingClientRect().top < innerHeight) {
      // The stat row under the hero counts up as the last step of the hero intro.
      if (stats) setTimeout(() => countUp(target), 350)
      continue
    }
    stagger(target.querySelectorAll<HTMLElement>('.body > .panel > pre .line'), 40)
    stagger(target.querySelectorAll<HTMLElement>('.specimen li'), 120)
    stagger(target.querySelectorAll<HTMLElement>('tbody tr'), 20)
    if (stats) target.addEventListener('reveal', () => countUp(target), { once: true })
    target.setAttribute('data-reveal', '')
    observer.observe(target)
  }
}

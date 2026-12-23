import { chunksOf } from '../lib/chunks.ts'
import { esc, kb, plainCode } from '../lib/html.ts'
import type { lineRows } from '../lib/rows.ts'
import { inspect, preload } from './engine.ts'
import { samples } from './samples.ts'

const editor = document.querySelector<HTMLElement>('#play-ed')!
const marker = editor.querySelector<HTMLElement>('.play-row')!
const nums = document.querySelector<HTMLElement>('#play-nums')!
const input = document.querySelector<HTMLTextAreaElement>('#play-input')!
const out = document.querySelector<HTMLElement>('#play-out')!
const stat = document.querySelector<HTMLElement>('#play-stat')!
const at = document.querySelector<HTMLElement>('#play-at')!

let lang = 'typescript'
let theme = 'github-dark'
let langName = 'TypeScript'
let themeName = 'GitHub Dark'
let lines: ReturnType<typeof lineRows> = []

const bytesOf = (kind: string, name: string) =>
  Number(document.getElementById(`${kind}-${name}`)?.getAttribute('data-bytes') ?? 0)
const fetchedText = () => {
  const chunks = chunksOf(lang)
  const total = chunks.reduce((sum, name) => sum + bytesOf('lang', name), 0)
  const inside =
    chunks.length > 1 ? ` and the ${chunks.length - 1} language${chunks.length > 2 ? 's' : ''} it embeds` : ''
  return `Fetched <b>${kb(total)} KB</b> for ${esc(langName)}${inside}, <b>${kb(bytesOf('theme', theme))} KB</b> for ${esc(themeName)}`
}

/** The token the cursor touches, preferring the one after it and skipping whitespace. */
const tokenAt = (line: number, column: number) => {
  const touching = (lines[line] ?? []).filter((token) => token.start <= column && column <= token.end)
  return touching.findLast((token) => token.text.trim())
}

/** A range over the rendered text, which merges neighbouring tokens of one color into one element. */
const rangeOf = (line: Element, start: number, end: number) => {
  const range = new Range()
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
  let offset = 0
  while (walker.nextNode()) {
    const node = walker.currentNode
    const length = node.textContent?.length ?? 0
    if (start >= offset && start < offset + length) range.setStart(node, start - offset)
    if (end > offset && end <= offset + length) range.setEnd(node, end - offset)
    offset += length
  }
  return range
}

const showCursor = () => {
  const before = input.value.slice(0, input.selectionStart)
  const line = before.split('\n').length - 1
  const token = tokenAt(line, before.length - before.lastIndexOf('\n') - 1)
  marker.style.setProperty('--row', String(line))
  CSS.highlights?.delete('cursor-token')
  if (!token) {
    const note = lines.length
      ? 'There is no token here. Move the cursor onto some code to see its scopes.'
      : 'Scopes appear here once the language and theme have loaded.'
    at.innerHTML = `<p class="play-note">${note}</p>`
    return
  }
  const start = token.end - token.text.trimStart().length
  const end = token.start + token.text.trimEnd().length
  const row = out.querySelectorAll('.line')[line]
  if (row) CSS.highlights?.set('cursor-token', new Highlight(rangeOf(row, start, end)))
  const color = esc(token.color)
  at.innerHTML = `<div class="play-token"><span class="play-swatch" style="background:${color}"></span><div><code>${esc(token.text.trim())}</code><span>${color}</span></div></div>
<h3>Scopes, outermost first</h3>
<ol>${token.scopes.map((scope) => `<li>${esc(scope)}</li>`).join('')}</ol>
<p class="play-note">The theme picks its color from these. Move the cursor to inspect another token.</p>`
}

let sampleLang = 'typescript'
let sample = ''
/** Shows a program and puts the cursor on its first call, so the panel has something to show. */
const showSample = (code: string) => {
  sample = code
  input.value = code
  const call = code.search(/\w+\(/)
  const start = call < 0 ? Math.max(0, code.search(/\S/)) : call
  input.setSelectionRange(start, start)
}
const sampleFor = async (name: string) => {
  const short = samples[name]
  if (short) return short
  const response = await fetch(`samples/${name}.txt`)
  if (!response.ok) throw new Error(`no sample for ${name}`)
  return response.text()
}

const numberLines = () => {
  nums.textContent = input.value
    .split('\n')
    .map((_, index) => index + 1)
    .join('\n')
  input.scrollTo(0, 0)
}

let run = 0
const render = async () => {
  const mine = ++run
  try {
    if (lang !== sampleLang && input.value === sample) {
      const [next] = await Promise.all([sampleFor(lang), preload(lang, theme)])
      if (mine !== run) return
      showSample(next)
      sampleLang = lang
    }
    const result = await inspect(input.value, lang, theme)
    if (mine !== run) return
    lines = result.lines
    out.innerHTML = result.html
    const pre = out.querySelector('pre')
    editor.style.setProperty('--ed-bg', pre?.style.backgroundColor ?? '')
    editor.style.setProperty('--ed-fg', pre?.style.color ?? '')
    numberLines()
    stat.removeAttribute('data-error')
    stat.innerHTML = fetchedText()
    showCursor()
  } catch {
    if (mine !== run) return
    lines = []
    out.innerHTML = plainCode(input.value)
    numberLines()
    showCursor()
    stat.setAttribute('data-error', '')
    stat.textContent = `Could not load ${langName} with ${themeName}. Check your connection, then reload the page.`
  }
}
const load = () => {
  stat.textContent = `Fetching ${langName} and ${themeName}`
  render()
}

// A dropdown with search: a button that opens a listbox of options, filtered as you type.
const dropdown = (root: HTMLElement, onPick: (value: string, label: string) => void) => {
  const button = root.querySelector<HTMLButtonElement>('.dropdown-btn')!
  const current = root.querySelector<HTMLElement>('.dropdown-current')!
  const panel = root.querySelector<HTMLElement>('.dropdown-panel')!
  const search = root.querySelector<HTMLInputElement>('.dropdown-search')!
  const options = [...root.querySelectorAll<HTMLLIElement>('[role=option]')]
  const empty = root.querySelector<HTMLElement>('.dropdown-empty')!
  const noun = root.querySelector<HTMLElement>('.dropdown-label')!.textContent.toLowerCase()
  let active = 0

  const visible = () => options.filter((option) => !option.hidden)
  const mark = (index: number) => {
    const shown = visible()
    active = Math.max(0, Math.min(shown.length - 1, index))
    for (const option of options) option.classList.remove('active')
    const option = shown[active]
    empty.textContent = option ? '' : `No ${noun} matches "${search.value.trim()}". Try a shorter name.`
    if (!option) search.removeAttribute('aria-activedescendant')
    else {
      option.classList.add('active')
      option.scrollIntoView({ block: 'nearest' })
      search.setAttribute('aria-activedescendant', option.id)
    }
  }
  const close = (refocus = true) => {
    panel.hidden = true
    button.setAttribute('aria-expanded', 'false')
    if (refocus) button.focus()
  }
  const open = () => {
    search.value = ''
    for (const option of options) option.hidden = false
    panel.hidden = false
    button.setAttribute('aria-expanded', 'true')
    mark(options.findIndex((option) => option.getAttribute('aria-selected') === 'true'))
    search.focus()
  }
  const pick = (option: HTMLLIElement, refocus = true) => {
    for (const other of options) other.setAttribute('aria-selected', String(other === option))
    current.innerHTML = option.innerHTML
    close(refocus)
    onPick(option.dataset.value!, option.querySelector('.option-name')!.textContent!)
  }

  button.addEventListener('click', () => (panel.hidden ? open() : close()))
  search.addEventListener('input', () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
    for (const option of options) option.hidden = !words.every((word) => option.dataset.search!.includes(word))
    mark(0)
  })
  search.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      mark(active + (event.key === 'ArrowDown' ? 1 : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const option = visible()[active]
      if (option) pick(option)
    } else if (event.key === 'Escape') {
      close()
    } else if (event.key === 'Tab') {
      close(false)
    }
  })
  panel.addEventListener('click', (event) => {
    const option = event.target instanceof Element ? event.target.closest<HTMLLIElement>('[role=option]') : null
    if (option) pick(option)
  })
  document.addEventListener('click', (event) => {
    if (!panel.hidden && !(event.target instanceof Node && root.contains(event.target))) close(false)
  })

  /** Picks the option with this value, if there is one, without moving focus. */
  return (value: string) => {
    const option = options.find((o) => o.dataset.value === value)
    if (option) pick(option, false)
  }
}

const pickLang = dropdown(document.querySelector<HTMLElement>('[data-dropdown=lang]')!, (value, label) => {
  lang = value
  langName = label
  load()
})
const pickTheme = dropdown(document.querySelector<HTMLElement>('[data-dropdown=theme]')!, (value, label) => {
  theme = value
  themeName = label
  load()
})

input.addEventListener('input', render)
input.addEventListener('scroll', () => input.scrollTo(0, 0))
document.addEventListener('selectionchange', () => {
  if (document.activeElement === input) showCursor()
})
showSample(samples.typescript!)
// Links such as the Themes page open the playground with `?theme=nord` or `?lang=rust` already picked.
const params = new URLSearchParams(location.search)
const [langParam, themeParam] = [params.get('lang'), params.get('theme')]
if (langParam) pickLang(langParam)
if (themeParam) pickTheme(themeParam)
if (run === 0) load()

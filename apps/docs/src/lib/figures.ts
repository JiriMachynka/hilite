import {
  build,
  bun,
  compare,
  html,
  langName,
  mutation,
  node,
  sizes,
  themeDiff,
  themeLabel,
  tokens,
  transformers,
} from './data.ts'
import { langIcon, swatch } from './highlight.ts'
import { esc, int, kb, ms, table } from './html.ts'

const barRow = (what: string, note: string, value: number, max: number, label: string, mine = false) =>
  `<div class="bar-row"><div class="what">${esc(what)}<small>${esc(note)}</small></div><div class="track"><div class="fill${mine ? ' mine' : ''}" style="width:${((value / max) * 100).toFixed(2)}%"></div><span class="val">${esc(label)}</span></div></div>`

export const kbText = (bytes: number) => `${kb(bytes)} KB`

const maxSize = compare.sizes.shikiOnig
export const sizeFigure = [
  barRow('Hilite', '', sizes.fiveLanguages.brotli, maxSize, kbText(sizes.fiveLanguages.brotli), true),
  barRow('Shiki, precompiled', '', compare.sizes.shikiJsRaw, maxSize, kbText(compare.sizes.shikiJsRaw)),
  barRow('Shiki, JS engine', '', compare.sizes.shikiJs, maxSize, kbText(compare.sizes.shikiJs)),
  barRow('Shiki, Oniguruma', 'WebAssembly included', compare.sizes.shikiOnig, maxSize, kbText(compare.sizes.shikiOnig)),
].join('')

const engineCols = [
  ['hilite', 'Hilite'],
  ['jsraw', 'Shiki, precompiled'],
  ['js', 'Shiki, JS engine'],
  ['onig', 'Shiki, Oniguruma'],
  ['starry', 'starry-night'],
  ['hljs', 'highlight.js'],
  ['prism', 'Prism'],
] as const
type Engine = (typeof engineCols)[number][0]

const speedBars = (title: string, pick: (key: Engine) => number) => {
  const rows = engineCols.slice(0, 4).map(([key, name]) => ({ key, name, value: pick(key) }))
  const max = Math.max(...rows.map((r) => r.value))
  return (
    `<p class="group-title">${title}</p>` +
    rows.map((r) => barRow(r.name, '', r.value, max, ms(r.value), r.key === 'hilite')).join('')
  )
}
const speedFigure = (run: typeof node) =>
  speedBars('First run, import included', (key) => run[key].cold) +
  speedBars('Warm run, every line changed', (key) => run[key].warm)
export const nodeFigure = speedFigure(node)
export const bunFigure = speedFigure(bun)

type Cell = string | { text: string; rank: number }
type Row = [string, Cell[]]
const ranked = (text: (key: Engine) => string, rank: (key: Engine) => number): Cell[] =>
  engineCols.map(([key]) => ({ text: text(key), rank: rank(key) }))

const bundles = {
  hilite: sizes.fiveLanguages.brotli,
  jsraw: compare.sizes.shikiJsRaw,
  js: compare.sizes.shikiJs,
  onig: compare.sizes.shikiOnig,
  starry: compare.sizes.starry + compare.sizes.starryWasm,
  hljs: compare.sizes.hljs,
  prism: compare.sizes.prism,
}
const languages = `${build.languages.length}`
const themes = `${build.themes.length}`

const compareGroups: [string, Row[]][] = [
  [
    'What runs',
    [
      ['Grammars', ['TextMate', 'TextMate', 'TextMate', 'TextMate', 'TextMate', 'Regexes by hand', 'Regexes by hand']],
      [
        'Regex engine',
        ['JavaScript', 'JavaScript', 'JavaScript', 'Oniguruma', 'Oniguruma', 'JavaScript', 'JavaScript'],
      ],
      [
        'Grammars converted',
        ['At build time', 'At build time', 'At run time', 'Not needed', 'Not needed', 'Not needed', 'Not needed'],
      ],
      ['Needs WebAssembly', ['No', 'No', 'No', 'Yes', 'Yes', 'No', 'No']],
    ],
  ],
  [
    'Size and speed',
    [
      [
        'Bundle, 5 languages',
        ranked(
          (key) => kbText(bundles[key]),
          (key) => bundles[key],
        ),
      ],
      [
        'First run',
        ranked(
          (key) => ms(node[key].cold),
          (key) => node[key].cold,
        ),
      ],
      [
        'Warm run',
        ranked(
          (key) => ms(node[key].warm),
          (key) => node[key].warm,
        ),
      ],
    ],
  ],
  [
    'What you get',
    [
      [
        'Languages',
        [
          languages,
          languages,
          languages,
          languages,
          int(compare.inventory.starryGrammars),
          `${compare.inventory.hljsLanguages}`,
          `${compare.inventory.prismLanguages}`,
        ],
      ],
      [
        'Themes',
        [
          themes,
          themes,
          themes,
          themes,
          `${compare.inventory.starryThemes} CSS`,
          `${compare.inventory.hljsThemes} CSS`,
          `${compare.inventory.prismThemes} CSS`,
        ],
      ],
      ['VS Code themes', ['Yes', 'Yes', 'Yes', 'Yes', 'No', 'No', 'No']],
      ['Diff and focus lines', ['Built in', 'Add-on', 'Add-on', 'Add-on', 'No', 'No', 'Plugins']],
      ['Terminal output', ['Built in', 'Add-on', 'Add-on', 'Add-on', 'No', 'No', 'No']],
      [
        'Same markup as Shiki',
        [`${int(html.ok)} of ${int(html.all)}`, 'Reference', 'Reference', 'Reference', 'No', 'No', 'No'],
      ],
    ],
  ],
]

const picked = 'onig'
const colClass = (key: Engine) => (key === 'hilite' ? 'us' : key === picked ? 'picked' : '')
const compareCell = (cell: Cell, i: number, best: string | undefined) => {
  const [key] = engineCols[i]!
  const text = typeof cell === 'string' ? cell : cell.text
  const names = [colClass(key), text === best && 'best', text === 'No' && 'none']
  const rank = typeof cell === 'string' ? '' : ` data-rank="${cell.rank}"`
  return `<td data-lib="${key}" class="${names.filter(Boolean).join(' ')}"${rank}><span>${esc(text)}</span></td>`
}
const compareRow = ([label, cells]: Row) => {
  const measured = cells.filter((cell) => typeof cell !== 'string')
  const best = measured.toSorted((a, b) => a.rank - b.rank)[0]?.text
  return `<tr><th scope="row">${esc(label)}</th>${cells.map((cell, i) => compareCell(cell, i, best)).join('')}</tr>`
}
const versusButtons = engineCols
  .slice(1)
  .map(
    ([key, name]) =>
      `<button type="button" class="chip" data-with="${key}" aria-pressed="${key === picked}">${esc(name)}</button>`,
  )
  .join('')
const versusPicker = `<div class="versus" role="group" aria-labelledby="versus-label"><p id="versus-label">Compare with</p>${versusButtons}</div>`
const compareHead = engineCols
  .map(([key, name]) => `<th scope="col" data-lib="${key}" class="${colClass(key)}">${esc(name)}</th>`)
  .join('')
const compareBody = compareGroups
  .map(
    ([title, rows]) =>
      `<tbody><tr class="group"><th scope="rowgroup">${title}</th><td class="us"></td><td colspan="${engineCols.length - 1}"></td></tr>${rows.map(compareRow).join('')}</tbody>`,
  )
  .join('')
export const comparisonTable = `${versusPicker}<div class="compare-scroll"><table class="compare"><thead><tr><td></td>${compareHead}</tr></thead>${compareBody}</table></div>`
export const speedRows = engineCols
  .map(([key, name]) => ({
    name,
    note: key === 'hljs' || key === 'prism' ? 'hand-written regexes' : '',
    mine: key === 'hilite',
    warm: node[key].warm,
    cold: node[key].cold,
  }))
  .sort((a, b) => a.warm - b.warm)
export const timesFaster = Math.floor(Math.min(node.jsraw.warm, node.js.warm, node.onig.warm) / node.hilite.warm)
const v = compare.inventory.versions
export const comparisonNotes = `An orange underline marks the best value in a row. Speed is a 2,000 line JavaScript file on Node ${node.version}, each library's own HTML output (starry-night through hast-util-to-html), median of five fresh processes. The warm run highlights the file again with every line changed. The first run includes importing the library, the grammar and the theme. Sizes are minified and brotli-compressed with TypeScript, Python, Rust, CSS and JSON. Hilite and Shiki include one theme, starry-night includes its WebAssembly, and the CSS themes of starry-night, highlight.js and Prism are left out. Versions: Shiki ${v.shiki}, highlight.js ${v['highlight.js']}, Prism ${v.prismjs}, starry-night ${v['@wooorm/starry-night']}.`

const accuracyRows: [string, string, string][] = [
  [
    'Tokens vs Shiki + Oniguruma',
    `${int(tokens.matched)} of ${int(tokens.tokens)}`,
    `${tokens.languages} languages, sample, truncated, CRLF, empty and edge inputs`,
  ],
  [
    'HTML vs Shiki',
    `${int(html.ok)} of ${int(html.all)}`,
    'byte for byte apart from class and variable names: single theme, light and dark pair, CSS variables',
  ],
  [
    'Themes',
    `${int(themeDiff.ok)} of ${int(themeDiff.all)}`,
    `${themeDiff.themes} bundled themes, alone and paired, six languages`,
  ],
  [
    'Line transformers',
    `${int(transformers.lines.ok)} of ${int(transformers.lines.all)}`,
    'lineHighlight, lineDiff and lineFocus against @shikijs/transformers',
  ],
  [
    'Comment transformers',
    `${int(transformers.notation.ok)} of ${int(transformers.notation.all)}`,
    `[!code ++], --, highlight and focus: ${transformers.notation.cases} cases, ${transformers.notation.themes} themes`,
  ],
]
if (mutation)
  accuracyRows.push([
    'Mutation check',
    `${mutation.killed} of ${mutation.total}`,
    'deliberate bugs in the tokenizer and renderer, each caught by a test',
  ])
export const accuracyTable = `<table><thead><tr><th>Check</th><th class="r">Identical</th><th>Covers</th></tr></thead><tbody>${accuracyRows
  .map(([a, b, c]) => `<tr><td>${esc(a)}</td><td class="r">${b}</td><td>${esc(c)}</td></tr>`)
  .join('')}</tbody></table>`

export const compatTable = table(
  ['Check', 'Result', 'Covers'],
  accuracyRows.map(([a, b, c]) => [esc(a), `<span class="num">${esc(b)}</span>`, esc(c)]),
)

export const byName = build.languages.toSorted((a, b) => a.displayName.localeCompare(b.displayName))
export const smallUnder = 5 * 1024
export const heavyFrom = 20 * 1024
const letterOf = (label: string) => (/^\d/.test(label) ? '0-9' : label[0]!.toUpperCase())
const langItem = (l: (typeof byName)[number]) =>
  `<li data-find="${esc([l.displayName, l.name, ...l.aliases].join(' ').toLowerCase())}"><a href="playground.html?lang=${l.name}">${langIcon(l.name)}<span>${esc(l.displayName)}</span></a><span class="kb${l.brotli >= heavyFrom ? ' heavy' : ''}">${kb(l.brotli)}</span></li>`
export const langGroups = [...new Set(byName.map((l) => letterOf(l.displayName)))]
  .map(
    (letter) =>
      `<section><h3>${letter}</h3><ul>${byName
        .filter((l) => letterOf(l.displayName) === letter)
        .map(langItem)
        .join('')}</ul></section>`,
  )
  .join('')
export const smallLanguages = build.languages.filter((l) => l.brotli < smallUnder).length

const typescript = byName.find((l) => l.name === 'typescript')!
const heaviest = byName.toSorted((a, b) => b.brotli - a.brotli).slice(0, 6)
export const heavyFigure = [...heaviest, typescript]
  .map((l) => barRow(l.displayName, '', l.brotli, heaviest[0]!.brotli, kbText(l.brotli)))
  .join('')

const swatches = new Map(await Promise.all(build.themes.map(async (t) => [t.name, await swatch(t.name)] as const)))

// Each theme opens the playground with that theme picked.
const arrow = `<svg class="go" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h10m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
export const themeItems = build.themes
  .map(
    (t) =>
      `<li><a href="playground.html?theme=${esc(t.name)}" title="Open ${esc(t.displayName)} in the playground">${swatches.get(t.name)}<span>${esc(t.displayName)}</span>${arrow}</a></li>`,
  )
  .join('')

const option = (
  kind: string,
  id: string,
  name: string,
  lead: string,
  search: string,
  bytes: number,
  selected: boolean,
) =>
  `<li role="option" id="${kind}-${esc(id)}" data-value="${esc(id)}" data-bytes="${bytes}" data-search="${esc(search.toLowerCase())}" aria-selected="${selected}">${lead}<span class="option-name">${esc(name)}</span></li>`

const langOptions = (selected: string) =>
  byName
    .map((l) =>
      option(
        'lang',
        l.name,
        l.displayName,
        langIcon(l.name),
        `${l.displayName} ${l.name} ${l.aliases.join(' ')}`,
        l.brotli,
        l.name === selected,
      ),
    )
    .join('')

const themeOptions = (selected: string) =>
  build.themes
    .slice()
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((t) =>
      option(
        'theme',
        t.name,
        t.displayName,
        swatches.get(t.name) ?? '',
        `${t.displayName} ${t.name} ${t.type}`,
        t.brotli,
        t.name === selected,
      ),
    )
    .join('')

/** Playground picker: a button that opens a searchable listbox. */
export const dropdownHtml = (kind: 'lang' | 'theme', label: string, placeholder: string, selected: string) => {
  const lead = kind === 'lang' ? langIcon(selected) : (swatches.get(selected) ?? '')
  const name = kind === 'lang' ? langName(selected) : themeLabel(selected)
  const options = kind === 'lang' ? langOptions : themeOptions
  return `<div class="dropdown" data-dropdown="${kind}">
  <button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${kind}-label ${kind}-current"><span class="dropdown-label" id="${kind}-label">${label}</span><span class="dropdown-current" id="${kind}-current">${lead}<span class="option-name">${esc(name)}</span></span><svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <div class="dropdown-panel" hidden>
    <input type="search" class="dropdown-search" role="combobox" aria-expanded="true" aria-controls="${kind}-list" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false">
    <ul id="${kind}-list" role="listbox" aria-label="${label}">${options(selected)}</ul>
    <p class="dropdown-empty" role="status"></p>
  </div>
</div>`
}

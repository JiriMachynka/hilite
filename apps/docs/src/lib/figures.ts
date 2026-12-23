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

const speedBars = (title: string, pick: (key: (typeof engineCols)[number][0]) => number) => {
  const rows = engineCols.slice(0, 4).map(([key, name]) => ({ key, name, value: pick(key) }))
  const max = Math.max(...rows.map((r) => r.value))
  return (
    `<p class="group-title">${title}</p>` +
    rows.map((r) => barRow(r.name, '', r.value, max, ms(r.value), r.key === 'hilite')).join('')
  )
}
const speedFigure = (run: typeof node) =>
  speedBars('First run, import included', (key) => run[key].cold) +
  speedBars('Warm run, same input again', (key) => run[key].warm)
export const nodeFigure = speedFigure(node)
export const bunFigure = speedFigure(bun)

type Cell = string | { text: string; rank: number }
const rankRow = (label: string, cells: { text: string; rank: number }[]): [string, Cell[]] => [label, cells]
const best = (cells: Cell[]) => Math.min(...cells.map((c) => (typeof c === 'string' ? Infinity : c.rank)))

const compareRows: [string, Cell[]][] = [
  [
    'Grammars',
    ['TextMate', 'TextMate', 'TextMate', 'TextMate', 'TextMate', 'Hand-written regexes', 'Hand-written regexes'],
  ],
  [
    'Regex engine',
    [
      'JavaScript, converted at build time',
      'JavaScript, converted at build time',
      'JavaScript, converted at run time',
      'Oniguruma in WebAssembly',
      'Oniguruma in WebAssembly',
      'JavaScript',
      'JavaScript',
    ],
  ],
  ['Needs WebAssembly', ['No', 'No', 'No', 'Yes', 'Yes', 'No', 'No']],
  rankRow('Bundle, 5 languages', [
    { text: kbText(sizes.fiveLanguages.brotli), rank: sizes.fiveLanguages.brotli },
    { text: kbText(compare.sizes.shikiJsRaw), rank: compare.sizes.shikiJsRaw },
    { text: kbText(compare.sizes.shikiJs), rank: compare.sizes.shikiJs },
    { text: kbText(compare.sizes.shikiOnig), rank: compare.sizes.shikiOnig },
    {
      text: kbText(compare.sizes.starry + compare.sizes.starryWasm),
      rank: compare.sizes.starry + compare.sizes.starryWasm,
    },
    { text: kbText(compare.sizes.hljs), rank: compare.sizes.hljs },
    { text: kbText(compare.sizes.prism), rank: compare.sizes.prism },
  ]),
  rankRow(
    '2,000 lines, first run',
    engineCols.map(([key]) => ({ text: ms(node[key].cold), rank: node[key].cold })),
  ),
  rankRow(
    '2,000 lines, warm',
    engineCols.map(([key]) => ({ text: ms(node[key].warm), rank: node[key].warm })),
  ),
  [
    'Languages',
    [
      `${build.languages.length}`,
      `${build.languages.length}`,
      `${build.languages.length}`,
      `${build.languages.length}`,
      `${int(compare.inventory.starryGrammars)} grammars`,
      `${compare.inventory.hljsLanguages}`,
      `${compare.inventory.prismLanguages}`,
    ],
  ],
  [
    'Themes',
    [
      `${build.themes.length}`,
      `${build.themes.length}`,
      `${build.themes.length}`,
      `${build.themes.length}`,
      `${compare.inventory.starryThemes} CSS`,
      `${compare.inventory.hljsThemes} CSS`,
      `${compare.inventory.prismThemes} CSS`,
    ],
  ],
  ['Uses VS Code themes', ['Yes', 'Yes', 'Yes', 'Yes', 'No', 'No', 'No']],
  ['Diff, highlight and focus lines', ['Built in', 'Add-on', 'Add-on', 'Add-on', 'No', 'No', 'Plugins']],
  ['Terminal (ANSI) output', ['Built in', 'Add-on', 'Add-on', 'Add-on', 'No', 'No', 'No']],
  [
    'HTML identical to Shiki',
    [`${int(html.ok)} of ${int(html.all)}`, 'Reference', 'Reference', 'Reference', 'No', 'No', 'No'],
  ],
]

const compareTable = (rows: [string, Cell[]][]) =>
  `<div class="table-scroll"><table class="compare"><thead><tr><th></th>${engineCols
    .map(([key, name]) => `<th${key === 'hilite' ? ' class="us"' : ''}>${esc(name)}</th>`)
    .join('')}</tr></thead><tbody>${rows
    .map(([label, cells]) => {
      const top = best(cells)
      return `<tr><th scope="row">${esc(label)}</th>${cells
        .map((cell, i) => {
          const text = typeof cell === 'string' ? cell : cell.text.replace(' ', '\u00a0')
          const win = typeof cell !== 'string' && cell.rank === top
          return `<td class="${engineCols[i]?.[0] === 'hilite' ? 'us ' : ''}${win ? 'best' : ''}">${esc(text)}</td>`
        })
        .join('')}</tr>`
    })
    .join('')}</tbody></table></div>`
export const comparisonTable = compareTable(compareRows)
// The landing keeps the rows a first-time reader decides on.
const summaryRows = [
  'Needs WebAssembly',
  'Bundle, 5 languages',
  '2,000 lines, first run',
  '2,000 lines, warm',
  'Uses VS Code themes',
]
export const comparisonSummary = compareTable(compareRows.filter(([label]) => summaryRows.includes(label)))
const v = compare.inventory.versions
export const comparisonNotes = `Orange marks the best value in a row. Speed is a 2,000 line JavaScript file on Node ${node.version}, each library's own HTML output (starry-night through hast-util-to-html), median of five fresh processes. The first run includes importing the library, the grammar and the theme. Sizes are minified and brotli-compressed with TypeScript, Python, Rust, CSS and JSON. Hilite and Shiki include one theme, starry-night includes its WebAssembly, and the CSS themes of starry-night, highlight.js and Prism are left out. Versions: Shiki ${v.shiki}, highlight.js ${v['highlight.js']}, Prism ${v.prismjs}, starry-night ${v['@wooorm/starry-night']}.`

const accuracyRows: [string, string, string][] = [
  [
    'Tokens vs Shiki + Oniguruma',
    `${int(tokens.matched)} of ${int(tokens.tokens)}`,
    `${tokens.languages} languages, sample, truncated, CRLF, empty and edge inputs`,
  ],
  [
    'HTML vs Shiki',
    `${int(html.ok)} of ${int(html.all)}`,
    'byte for byte: single theme, light and dark pair, CSS variables',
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

export const langList = build.languages
  .slice()
  .sort((a, b) => langName(a.name).localeCompare(langName(b.name)))
  .map(
    (l) =>
      `<li><span class="lang">${langIcon(l.name)}<span>${esc(langName(l.name))}</span></span><span class="kb">${kb(l.brotli)}</span></li>`,
  )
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

const option = (kind: string, id: string, name: string, lead: string, search: string, selected: boolean) =>
  `<li role="option" id="${kind}-${esc(id)}" data-value="${esc(id)}" data-search="${esc(search.toLowerCase())}" aria-selected="${selected}">${lead}<span class="option-name">${esc(name)}</span></li>`

const langOptions = (selected: string) =>
  build.languages
    .slice()
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((l) =>
      option(
        'lang',
        l.name,
        l.displayName,
        langIcon(l.name),
        `${l.displayName} ${l.name} ${l.aliases.join(' ')}`,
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
  <span class="dropdown-label" id="${kind}-label">${label}</span>
  <button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${kind}-label ${kind}-current"><span class="dropdown-current" id="${kind}-current">${lead}<span class="option-name">${esc(name)}</span></span><svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <div class="dropdown-panel" hidden>
    <input type="search" class="dropdown-search" role="combobox" aria-expanded="true" aria-controls="${kind}-list" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false">
    <ul id="${kind}-list" role="listbox" aria-label="${label}">${options(selected)}</ul>
  </div>
</div>`
}

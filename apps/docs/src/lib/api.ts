import { slug } from './html.ts'

type Row = [name: string, description: string]

export const rowId = (name: string) => `api-${slug(name.replace(/\(.*$/, ''))}`

export const mainRows: Row[] = [
  ['codeToHtml(code, { lang, theme | themes, ...options })', 'HTML string.'],
  ['codeToRendered(code, options)', 'Returns `{ html, css? }`, for `classMode`.'],
  ['codeToAnsi(code, { lang, theme })', 'Truecolor terminal output.'],
  ['codeToTokens(code, lang, options?)', 'Raw tokens for every line. `options` takes `timeLimit` and `maxLineLength`.'],
  [
    'preload(lang)',
    'Compiles the regular expressions of a language before its first highlight, a few milliseconds at a time. The promise resolves when they are all ready.',
  ],
  ['createHighlighter()', 'A separate highlighter with the same five methods. The functions above share one.'],
  ['bundledLanguages, bundledThemes', 'The names that are bundled.'],
  [
    'bundledLanguagesInfo, bundledThemesInfo',
    'The same, with display names (`TypeScript`, `GitHub Dark`), language aliases and the theme type, `light` or `dark`.',
  ],
  ['BundledLanguage, BundledTheme', 'Types: every accepted language name or alias, and every theme name.'],
  ['notationDiff, notationHighlight, notationFocus', 'Comment-marker transformers.'],
  ['lineHighlight, lineDiff, lineFocus', 'Line-number transformers.'],
  ['Transformer', 'The shape of a transformer: `{ tokens?, line?, pre? }`.'],
]

export const coreRows: Row[] = [
  [
    'createHighlighterCore({ langs, deps?, aliases?, themes })',
    'Same methods as `createHighlighter()`, over the maps you pass.',
  ],
  ['createLoader({ langs, deps?, aliases? })', 'Loads languages on demand and resolves grammars.'],
  ['tokenize(grammar, code, options?)', 'Tokens for every line. Same `options` as `codeToTokens`.'],
  [
    'scopeName(id)',
    'Turns a scope id from a token back into its name, such as `keyword.control.ts`. Call it while you still hold the token: ids of names built from matched text are reused later.',
  ],
  ['createTheme(data)', 'Prepares a theme module.'],
  ['renderHtml(code, tokens, options)', 'Returns `{ html, css? }`.'],
  ['renderAnsi(code, tokens, theme)', 'Terminal output.'],
]

export const subpathRows: Row[] = [
  ['hilite-js/langs/<name>', 'A compiled language.'],
  ['hilite-js/themes/<name>', 'A compiled theme.'],
  ['hilite-js/deps', 'Which languages include which.'],
  ['hilite-js/aliases', 'Alternate language names.'],
]

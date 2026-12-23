<p align="center">
  <img src="./packages/hilite/banner.svg" alt="Hilite: VS Code highlighting. No WebAssembly." width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/hilite"><img alt="npm" src="https://img.shields.io/npm/v/hilite?color=f5683d&labelColor=0e1218"></a>
  <a href="https://www.npmjs.com/package/hilite"><img alt="downloads" src="https://img.shields.io/npm/dm/hilite?color=f5683d&labelColor=0e1218"></a>
  <img alt="tokenizer size" src="https://img.shields.io/badge/tokenizer-5.6%20KB%20brotli-f5683d?labelColor=0e1218">
  <img alt="no WebAssembly" src="https://img.shields.io/badge/WebAssembly-none-f5683d?labelColor=0e1218">
  <a href="./LICENSE"><img alt="license" src="https://img.shields.io/npm/l/hilite?color=f5683d&labelColor=0e1218"></a>
</p>

Syntax highlighting with the grammars VS Code uses, with no WebAssembly.

Hilite runs TextMate grammars on the JavaScript regex engine. Languages are compiled ahead of time. The browser loads a 5.6 KB tokenizer and only the languages on the page.

## Numbers

Everything below comes from scripts in `apps/bench`, run on one machine.

|                    | Grammars             | WebAssembly | 5 languages | Node, first run | Node, warm | Bun, first run | Bun, warm |
| ------------------ | -------------------- | ----------- | ----------: | --------------: | ---------: | -------------: | --------: |
| Hilite             | TextMate             | no          |     39.9 KB |           94 ms |      11 ms |          44 ms |     12 ms |
| Shiki, precompiled | TextMate             | no          |     65.8 KB |          224 ms |      92 ms |         921 ms |     89 ms |
| Shiki, JS engine   | TextMate             | no          |     79.6 KB |          260 ms |      90 ms |         958 ms |     86 ms |
| Shiki, Oniguruma   | TextMate             | yes         |    210.9 KB |          280 ms |      89 ms |         279 ms |     82 ms |
| starry-night       | TextMate             | yes         |    168.9 KB |          311 ms |      67 ms |         239 ms |     62 ms |
| highlight.js       | hand-written regexes | no          |     15.7 KB |           32 ms |      16 ms |          28 ms |     15 ms |
| Prism              | hand-written regexes | no          |      8.4 KB |           20 ms |      11 ms |          14 ms |      8 ms |

- **Size** is minified and brotli-compressed, with TypeScript, Python, Rust, CSS and JSON. Hilite and Shiki include one theme. starry-night includes its WebAssembly. CSS themes for the last three are left out.
- **Speed** is a 67 KB, 2,000-line JavaScript file, median of five fresh processes on Node 26.4.0 and Bun 1.4.5. The first run includes importing the library, the grammar and the theme.
- **Versions:** Shiki 4.5.0, highlight.js 11.12.0, Prism 1.30.0, starry-night 3.11.0.

Of the highlighters that use TextMate grammars, Hilite is the smallest and the fastest. Prism and highlight.js are smaller and quicker on the first run, with simpler grammars. Once warm, Hilite is about as fast as they are: ahead on some languages, behind on others.

The Hilite tokenizer alone is 5.6 KB, and 10.0 KB with the renderer. The average language file is the same size as Shiki's grammar JSON (1.01 times): regular expressions are most of each file, and converting them to JavaScript does not shrink them. The whole bundle is smaller because the engine is.

Reproduce with `bun apps/bench/src/size.ts`, `compare.ts` and `speed-all.ts`.

### Same output as Shiki

The reference is Shiki with Oniguruma, fed the same grammars.

| Check                       |          Identical | Covers                                                               |
| --------------------------- | -----------------: | -------------------------------------------------------------------- |
| Tokens vs Shiki + Oniguruma | 140,249 of 140,249 | 260 languages; sample, truncated, CRLF, empty, and edge inputs       |
| HTML vs Shiki               |     3,987 of 3,987 | byte for byte: single theme, light and dark pair, CSS variables      |
| Themes                      |         780 of 780 | 65 bundled themes, alone and paired, six languages                   |
| Mutation check              |           34 of 34 | deliberate bugs in the tokenizer and renderer, each caught by a test |

Every language in the token corpus matched 100%.

## Use

```sh
bun add hilite-js   # or: npm install hilite-js, pnpm add hilite-js
```

```ts
import { codeToHtml } from 'hilite-js'

const html = await codeToHtml('const answer: number = 42', { lang: 'ts', theme: 'github-dark' })
```

Nothing to build or configure: 260 languages and 65 themes are included and load the first time they are used, each as its own file. Names are typed. Pass `themes: { light: 'github-light', dark: 'github-dark' }` for CSS-variable dual themes. Output is byte-identical to Shiki's `codeToHtml`.

Comment markers work as in Shiki's notation transformers:

```ts
import { codeToHtml, notationDiff, notationFocus, notationHighlight } from 'hilite-js'

await codeToHtml(code, {
  lang: 'ts',
  theme: 'github-dark',
  transformers: [notationDiff(), notationHighlight(), notationFocus()],
})
// let a = 1 // [!code ++]   marks the line as added and removes the comment
```

To pick your own languages, use `hilite-js/core`; see `packages/hilite/README.md`. The pieces under it (`@hilite/core`, `@hilite/render`, `@hilite/highlight`, `@hilite/compiler`) are workspace packages, not published to npm. They are documented below for working on Hilite itself.

## Internal packages

### `@hilite/highlight`

|                                                           |                                                                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `createHighlighter({ langs, deps, aliases, themes })`     | Returns the methods below. `langs` and `themes` map a name to an `import()`; `deps` and `aliases` are the generated maps. |
| `codeToHtml(code, { lang, theme or themes, ...options })` | HTML string. Options are those of `renderHtml`, including `transformers`.                                                 |
| `codeToRendered(code, options)`                           | `{ html, css? }`, for `classMode`.                                                                                        |
| `codeToAnsi(code, { lang, theme })`                       | Truecolor terminal output.                                                                                                |
| `codeToTokens(code, lang)`                                | Raw tokens per line.                                                                                                      |

### `@hilite/core`

Tokenizer only. It never imports a theme.

|                                                        |                                                                                                      |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `createLoader({ langs, deps, aliases })`               | Returns a loader. `langs` maps a name to an `import()`, `deps` is the generated dependency map.      |
| `loader.grammar(name)`                                 | Loads the language and what it includes, then resolves to a grammar. Rejects for unknown names.      |
| `tokenize(grammar, code)`                              | Tokens for every line: `{ start, end, scopeIds }`. `scopeIds` are shared arrays; do not mutate them. |
| `tokenizeLine(grammar, line, state)`                   | One line at a time with the previous state, for editors that re-tokenize on change.                  |
| `scopeName(id)`                                        | Turns a scope id back into its name, for example `keyword.control.ts`.                               |
| `decode`, `createRegistry`, `addLang`, `createGrammar` | The pieces `createLoader` is built from, if you manage your own modules.                             |

### `@hilite/render`

Themes, HTML, and ANSI.

|                                                      |                                                                                                                                                                               |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createTheme(data)`                                  | Prepares a compiled theme module for use.                                                                                                                                     |
| `renderHtml(code, tokens, options)`                  | Returns `{ html, css? }`. Options: `theme`, or `themes` for several at once; `defaultColor`, `cssVariablePrefix`, `colorsRendering`, `classMode`, `tabindex`, `transformers`. |
| `renderAnsi(code, tokens, theme)`                    | Truecolor escape sequences, one line per source line.                                                                                                                         |
| `lineHighlight`, `lineDiff`, `lineFocus`             | Transformers that add `highlighted`, `diff add`/`diff remove`, and `focused` to chosen lines.                                                                                 |
| `notationDiff`, `notationHighlight`, `notationFocus` | Same classes, driven by `// [!code ++]`, `--`, `highlight` (or `hl`) and `focus` comments. Not ported: word highlight, error levels, `{1,3}` meta strings.                    |
| `Transformer`                                        | `{ tokens?, line?, pre? }` hooks on the token lists, each line, and the outer `pre`.                                                                                          |

### `packages/compiler`

Build time. Reads `tm-grammars` and the Shiki theme files and writes one module per language and per theme, a dependency map, aliases, and a size and conversion report.

## How it works

1. **Resolve.** Includes and repository references become numeric rule ids. Rules another grammar can reach are exported by name; everything else is dropped.
2. **Convert.** Every Oniguruma pattern goes through oniguruma-to-es once, at build time. 21,367 of 22,508 convert cleanly, 587 need a capture map (atomic groups, repeated names), 553 use `\G` somewhere other than the start. None fail in the build. One pattern in ahk2 is rewritten first, because oniguruma-to-es reads its `\xff` as a multibyte sequence; the token checks cover it.
3. **Intern.** Scope names and regex sources go into one string table per language. Identical regexes, capture tables, and child lists are stored once.
4. **Encode.** Columns of small integers, written as base-64 digits, so a language is a single ES module and a bundler can give it its own chunk. Each regex also carries the characters its match can start with, the ones that can come before it, and a few that must still appear on the line.
5. **Scan.** At run time the scanner moves through the line one position at a time. The character there and the one before it rule out most patterns without running them. The rest are tried in the order the grammar lists them, and the first match wins. A regex is compiled on first use and shared by every rule that lists it; lines with only ASCII get a version without the Unicode tables, which V8 compiles much faster. The eight most recently used grammars keep their compiled regexes.
6. **Walk.** A port of the TextMate loop: begin and end rules, captures that re-tokenize, while rules, injections, and end patterns that refer back to what began them.

## Languages and themes

260 languages, 65 themes. Size of each language file after brotli is listed on the docs page. A language that includes others (Markdown, Vue, HTML) loads them as well.

Grammars come from the `tm-grammars` package, themes from `@shikijs/themes`. Each keeps its own license.

## Checks

```sh
bun apps/bench/src/budgets.ts            # size budgets, exits 1 when one is exceeded
bun apps/bench/src/diff-tokens.ts        # token match against Shiki + Oniguruma
bun apps/bench/src/diff-html.ts          # HTML byte comparison
bun apps/bench/src/diff-themes.ts        # 65 themes, six languages
bun apps/bench/src/diff-transformers.ts  # line and comment transformers vs @shikijs/transformers
bun apps/bench/src/compare.ts            # sizes next to Shiki, starry-night, highlight.js, Prism
bun apps/bench/src/speed-all.ts          # first run and warm run, on Node and Bun
bun apps/bench/src/mutate.ts             # 34 deliberate bugs
bun run docs                             # Astro build: writes apps/docs/dist from the reports
```

## Requirements

Node 20 or newer, or a current browser (Chrome 112, Safari 17, Firefox 116): some grammars use the regular expression `v` flag. CI loads every language on Node 20, 22 and 24, and Chrome was tested; Safari and Firefox were not.

The default entry references every bundled language, so bundlers emit a file for each (about 330 files and 6 MB in esbuild and Vite). On size-limited platforms use `hilite-js/core` and name your languages: one language and one theme came to 3 files and about 160 KB.

## Untrusted input

Each line is limited to 500 ms of tokenizing (`tokenizeTimeLimit`, the same default as Shiki); after that the rest of the line is left unstyled. Lines of 20,000 characters or more are skipped (`tokenizeMaxLineLength`, `0` turns it off), and cap the size of code you do not control. The time limit is only checked between regex matches, so a single catastrophically backtracking match is not interrupted: a crafted grammar or input can still block the thread. If you highlight untrusted code, run it in a worker you can terminate on a deadline. Scopes can nest 2,500 deep; past that, the rest of the line keeps the scopes it had reached, so a line of open braces cannot exhaust memory.

## License

Hilite is MIT licensed, copyright Jiří Machynka (see `LICENSE`).

The bundled grammars and themes keep the licenses of the projects they came from. Most are MIT or Apache-2.0. A few are not: five grammars (ada, gnuplot, nginx, org, racket) are GPL-3.0, ahk2 is LGPL-3.0, and three (bird2, hcl, terraform) are MPL-2.0. A dozen more have licenses that automated scanners do not recognise; read by eye they are MIT, BSD or Apache-2.0. The full list, with texts, ships in the package as `dist/THIRD_PARTY_NOTICES.md`. If you embed Hilite in a closed-source product, check the languages you actually use.

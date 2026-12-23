<p align="center">
  <img src="./packages/hilite/banner.svg" alt="Hilite: VS Code highlighting. No WebAssembly." width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/hilite-js"><img alt="npm" src="https://img.shields.io/npm/v/hilite-js?color=f5683d&labelColor=0e1218"></a>
  <a href="https://www.npmjs.com/package/hilite-js"><img alt="downloads" src="https://img.shields.io/npm/dm/hilite-js?color=f5683d&labelColor=0e1218"></a>
  <img alt="tokenizer size" src="https://img.shields.io/badge/tokenizer-6.0%20KB%20brotli-f5683d?labelColor=0e1218">
  <img alt="no WebAssembly" src="https://img.shields.io/badge/WebAssembly-none-f5683d?labelColor=0e1218">
  <a href="./LICENSE"><img alt="license" src="https://img.shields.io/npm/l/hilite-js?color=f5683d&labelColor=0e1218"></a>
</p>

<p align="center">
  <a href="https://hilite.jirimachynka.com"><b>Docs</b></a> ·
  <a href="https://hilite.jirimachynka.com/playground.html">Playground</a> ·
  <a href="https://hilite.jirimachynka.com/api/hilite.html">API</a> ·
  <a href="https://hilite.jirimachynka.com/benchmarks.html">Benchmarks</a> ·
  <a href="https://hilite.jirimachynka.com/guide/migrate.html">Migrate from Shiki</a> ·
  <a href="https://hilite.jirimachynka.com/changelog.html">Changelog</a>
</p>

Syntax highlighting with the grammars VS Code uses, with no WebAssembly.

Hilite runs TextMate grammars on the JavaScript regex engine. Languages are compiled ahead of time. The browser loads a 6.0 KB tokenizer and only the languages on the page.

## Install

```sh
npm install hilite-js   # or: bun add, pnpm add, yarn add
```

```ts
import { codeToHtml } from 'hilite-js'

const html = await codeToHtml('const answer: number = 42', { lang: 'ts', theme: 'github-dark' })
```

260 [languages](https://hilite.jirimachynka.com/languages.html) and 65 [themes](https://hilite.jirimachynka.com/themes.html) are included. Each is its own file and loads the first time you use it, and the names are typed.

For light and dark mode, pass two themes. Colors come out as CSS variables:

```ts
await codeToHtml(code, { lang: 'ts', themes: { light: 'github-light', dark: 'github-dark' } })
```

Comments can mark lines, as in Shiki's notation transformers:

```ts
import { codeToHtml, notationDiff } from 'hilite-js'

await codeToHtml(code, { lang: 'ts', theme: 'github-dark', transformers: [notationDiff()] })
// let a = 1 // [!code ++]   marks the line as added and removes the comment
```

## Docs

- [Installation](https://hilite.jirimachynka.com/guide/install.html) and [usage](https://hilite.jirimachynka.com/guide/usage.html), including terminal output and raw tokens
- [Dual themes](https://hilite.jirimachynka.com/guide/dual-themes.html) and [transformers](https://hilite.jirimachynka.com/guide/transformers.html), with the CSS they need
- [Bundling languages](https://hilite.jirimachynka.com/guide/bundles.html), to ship only the ones you name
- [Performance and untrusted input](https://hilite.jirimachynka.com/guide/performance.html)
- [Migrate from Shiki](https://hilite.jirimachynka.com/guide/migrate.html), with what Hilite does not have
- [API reference](https://hilite.jirimachynka.com/api/hilite.html)

## Numbers

Everything below comes from scripts in `apps/bench`, run on one machine. The [benchmarks page](https://hilite.jirimachynka.com/benchmarks.html) has the charts.

|                    | Grammars             | WebAssembly | 5 languages | Node, first run | Node, warm | Bun, first run | Bun, warm |
| ------------------ | -------------------- | ----------- | ----------: | --------------: | ---------: | -------------: | --------: |
| Hilite             | TextMate             | no          |     40.5 KB |           88 ms |      12 ms |          38 ms |     13 ms |
| Shiki, precompiled | TextMate             | no          |     65.8 KB |          228 ms |      95 ms |         927 ms |     87 ms |
| Shiki, JS engine   | TextMate             | no          |     79.6 KB |          257 ms |      94 ms |         959 ms |     90 ms |
| Shiki, Oniguruma   | TextMate             | yes         |    210.9 KB |          283 ms |      87 ms |         257 ms |     82 ms |
| starry-night       | TextMate             | yes         |    168.9 KB |          299 ms |      69 ms |         242 ms |     69 ms |
| highlight.js       | hand-written regexes | no          |     15.7 KB |           31 ms |      16 ms |          25 ms |     14 ms |
| Prism              | hand-written regexes | no          |      8.4 KB |           20 ms |      11 ms |          14 ms |      8 ms |

- **Size** is minified and brotli-compressed, with TypeScript, Python, Rust, CSS and JSON. Hilite and Shiki include one theme. starry-night includes its WebAssembly. CSS themes for the last three are left out.
- **Speed** is a 67 KB, 2,000-line JavaScript file, median of five fresh processes on Node 26.4.0 and Bun 1.4.5. The first run includes importing the library, the grammar and the theme. The warm run highlights the file again with every line changed.
- **Versions:** Shiki 4.5.0, highlight.js 11.12.0, Prism 1.30.0, starry-night 3.11.0.

Of the highlighters that use TextMate grammars, Hilite is the smallest and the fastest. Prism and highlight.js are smaller and quicker on the first run, with simpler grammars. Once warm, Hilite is about as fast as they are: ahead on some languages, behind on others.

The Hilite tokenizer alone is 6.0 KB, and 10.5 KB with the renderer. The average language file is the same size as Shiki's grammar JSON (1.01 times): regular expressions are most of each file, and converting them to JavaScript does not shrink them. The whole bundle is smaller because the engine is.

Reproduce with `bun apps/bench/src/size.ts`, `compare.ts` and `speed-all.ts`.

### Same output as Shiki

The reference is Shiki with Oniguruma, fed the same grammars.

| Check                       |          Identical | Covers                                                                                              |
| --------------------------- | -----------------: | --------------------------------------------------------------------------------------------------- |
| Tokens vs Shiki + Oniguruma | 140,249 of 140,249 | 260 languages; sample, truncated, CRLF, empty, and edge inputs                                      |
| HTML vs Shiki               |     3,987 of 3,987 | byte for byte apart from class and variable names: single theme, light and dark pair, CSS variables |
| Themes                      |         780 of 780 | 65 bundled themes, alone and paired, six languages                                                  |
| Mutation check              |           34 of 34 | deliberate bugs in the tokenizer and renderer, each caught by a test                                |

[Compatibility](https://hilite.jirimachynka.com/guide/compat.html) lists the known differences.

## Requirements

Node 20 or newer, or Chrome 112, Safari 17 or Firefox 116: some grammars use the regular expression `v` flag. CI loads every language on Node 20, 22 and 24. In Chromium 159, Firefox 159 and WebKit 27.2 (Safari's engine), all 260 languages gave the same tokens as Node.

If you highlight code you do not control, read [Performance and untrusted input](https://hilite.jirimachynka.com/guide/performance.html) first. Hilite limits the time and length of each line, but one slow regex can still block the thread, so run it in a worker you can stop.

## How it works

1. **Resolve.** Includes and repository references become numeric rule ids. Rules another grammar can reach are exported by name; everything else is dropped.
2. **Convert.** Every Oniguruma pattern goes through oniguruma-to-es once, at build time. 21,367 of 22,508 convert cleanly, 587 need a capture map (atomic groups, repeated names), 553 use `\G` somewhere other than the start. None fail in the build. One pattern in ahk2 is rewritten first, because oniguruma-to-es reads its `\xff` as a multibyte sequence; the token checks cover it.
3. **Intern.** Scope names and regex sources go into one string table per language. Identical regexes, capture tables, and child lists are stored once.
4. **Encode.** Columns of small integers, written as base-64 digits, so a language is a single ES module and a bundler can give it its own chunk. Each regex also carries the characters its match can start with, the ones that can come before it, and a few that must still appear on the line.
5. **Scan.** At run time the scanner moves through the line one position at a time. The character there and the one before it rule out most patterns without running them. The rest are tried in the order the grammar lists them, and the first match wins. A regex is compiled on first use and shared by every rule that lists it; lines with only ASCII get a version without the Unicode tables, which V8 compiles much faster. The eight most recently used grammars keep their compiled regexes.
6. **Walk.** A port of the TextMate loop: begin and end rules, captures that re-tokenize, while rules, injections, and end patterns that refer back to what began them.

## Working on Hilite

You need [Bun](https://bun.sh).

```sh
bun install
bun run build           # compiles the grammars and themes
bun run build:package   # builds packages/hilite, the npm package
bun run test
bun run typecheck
bun run lint
```

| Folder               | What it holds                                                     |
| -------------------- | ----------------------------------------------------------------- |
| `packages/hilite`    | The npm package, `hilite-js`                                      |
| `packages/core`      | The tokenizer                                                     |
| `packages/render`    | Themes, HTML, terminal output and the transformers                |
| `packages/highlight` | Loads languages and themes, and calls the two above               |
| `packages/compiler`  | Turns TextMate grammars and themes into ES modules, at build time |
| `apps/bench`         | Size, speed and comparison scripts, plus most of the tests        |
| `apps/docs`          | The docs site                                                     |

Only `hilite-js` is on npm. [Internal packages](https://hilite.jirimachynka.com/api/packages.html) documents the exports of the other four.

These scripts produce the numbers in this README:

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

Changes to the npm package go in [`packages/hilite/CHANGELOG.md`](./packages/hilite/CHANGELOG.md) under Unreleased. Report bugs in [GitHub issues](https://github.com/JiriMachynka/hilite/issues).

## License

Hilite is MIT licensed, copyright Jiří Machynka (see `LICENSE`).

The bundled grammars and themes keep the licenses of the projects they came from. Most are MIT or Apache-2.0. A few are not: five grammars (ada, gnuplot, nginx, org, racket) are GPL-3.0, ahk2 is LGPL-3.0, and three (bird2, hcl, terraform) are MPL-2.0. A dozen more have licenses that automated scanners do not recognise; read by eye they are MIT, BSD or Apache-2.0. The full list, with texts, ships in the package as `dist/THIRD_PARTY_NOTICES.md`. If you embed Hilite in a closed-source product, check the languages you actually use.

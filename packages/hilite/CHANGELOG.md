# Changelog

What changed in each version of [`hilite-js`](https://www.npmjs.com/package/hilite-js). While the version starts with `0.`, any release can include a breaking change. Those entries start with "Breaking" and say how to update.

## 0.1.3 (2026-12-28)

### Added

- `preload(lang)` compiles the regular expressions of a language before its first highlight, a few milliseconds at a time. On Node, the first highlight of a 77-line TypeScript file then takes 6 ms instead of 41 ms.

### Changed

- The first highlight in JavaScript, TypeScript, JSX and TSX is about a third faster on Node. A 2,000-line file takes 62 ms instead of 91 ms, import included.
- The tokenizer is 6.6 KB instead of 6.0 KB.

### Fixed

- Two calls for a language that had not loaded yet each set it up on their own, so its regular expressions could be compiled twice.

## 0.1.2 (2026-12-24)

### Changed

- Highlighting text again after an edit, or while it streams in, only costs the lines that changed. Hilite remembers up to about 20 MB of lines it has already highlighted.
- The first highlight in Vue, Markdown and other languages that embed many languages is up to 2.5 times as fast, because an embedded language is only unpacked when the code uses it.
- The first highlight in CSS on Bun is about ten times faster.
- Rendering with a light and a dark theme is more than twice as fast.

## 0.1.1 (2026-12-23)

### Added

- This changelog, in the package and on the [docs site](https://hilite.jirimachynka.com/changelog.html).

### Changed

- Breaking: the HTML uses Hilite's own names. The classes `shiki` and `shiki-themes` are now `hilite` and `hilite-themes`, and CSS variables start with `--hilite-` instead of `--shiki-`. Rename them in your CSS. To keep the old variables, pass `cssVariablePrefix: '--shiki-'`.
- The homepage link on npm opens the docs instead of the GitHub README.
- The README links to the docs and lists the browsers Hilite was tested in: Chromium 159, Firefox 159 and WebKit 27.2.

### Fixed

- The version, download and license badges in the README pointed at a package name that does not exist.

## 0.1.0 (2026-12-23)

The first release.

### Added

- `codeToHtml`, with the same HTML as Shiki 4.5.0 for one theme, for a light and dark pair, and for CSS variables.
- `codeToAnsi` for terminals, `codeToTokens` for raw tokens, and `codeToRendered` for HTML with CSS classes.
- 260 languages and 65 themes. Each is its own file and loads the first time you use it. Their names are typed.
- `notationDiff`, `notationHighlight` and `notationFocus`, which read comments such as `// [!code ++]`. `lineDiff`, `lineHighlight` and `lineFocus` take line numbers.
- `bundledLanguagesInfo` and `bundledThemesInfo`, with display names for language and theme pickers.
- `hilite-js/core`, the engine without the bundled languages and themes, for when you list your own.
- `tokenizeTimeLimit` and `tokenizeMaxLineLength`, which limit the work done on each line.

### Not included

- `codeToHast`, decorations, meta strings and word highlighting. [Migrate from Shiki](https://hilite.jirimachynka.com/guide/migrate.html) has the full list.
- Loading a grammar or theme from JSON at run time.

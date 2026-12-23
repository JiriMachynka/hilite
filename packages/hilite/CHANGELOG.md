# Changelog

What changed in each version of [`hilite-js`](https://www.npmjs.com/package/hilite-js). While the version starts with `0.`, a minor release (0.1 to 0.2) can change the API, and this file says how to update.

## Unreleased

### Added

- This changelog, in the package and on the [docs site](https://hilite.jirimachynka.com/changelog.html).

### Changed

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

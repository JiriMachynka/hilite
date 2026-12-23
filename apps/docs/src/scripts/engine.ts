import { createLoader, tokenize } from '@hilite/core'
import { createTheme, renderHtml } from '@hilite/render'
import type { Theme, Transformer } from '@hilite/render'
import aliases from '../../../../dist/aliases.js'
import deps from '../../../../dist/deps.js'
import langs from '../../../../dist/langs/index.js'
import themes from '../../../../dist/themes/index.js'
import { lineRows } from '../lib/rows.ts'

// Every language and theme is its own chunk, so the browser only fetches the ones in use.
const loader = createLoader({ langs, deps, aliases })
const loaded = new Map<string, Promise<Theme>>()

const themeFor = (name: string) => {
  let value = loaded.get(name)
  if (!value) {
    const load = themes[name]
    if (!load) throw new Error(`unknown theme "${name}"`)
    loaded.set(name, (value = load().then((module) => createTheme(module.default))))
  }
  return value
}

/** Highlights `code` in the browser with the same tokenizer and renderer the docs describe. */
export const highlightCode = async (
  code: string,
  lang: string,
  theme: string,
  focusable = true,
  transformers: Transformer[] = [],
) => {
  const [grammar, colors] = await Promise.all([loader.grammar(lang), themeFor(theme)])
  return renderHtml(code, tokenize(grammar, code), { theme: colors, tabindex: focusable ? '0' : false, transformers })
    .html
}

export const preload = (lang: string, theme: string) => Promise.all([loader.grammar(lang), themeFor(theme)])

/** The highlighted markup plus, for every line, its tokens with the color and scope stack behind them. */
export const inspect = async (code: string, lang: string, theme: string) => {
  const [grammar, colors] = await preload(lang, theme)
  const tokens = tokenize(grammar, code)
  return {
    html: renderHtml(code, tokens, { theme: colors, tabindex: false }).html,
    lines: lineRows(code, tokens, colors),
  }
}

/** One render with both themes as CSS variables, the dual-themes output. */
export const highlightDual = async (code: string, lang: string, light: string, dark: string) => {
  const [grammar, lightTheme, darkTheme] = await Promise.all([loader.grammar(lang), themeFor(light), themeFor(dark)])
  return renderHtml(code, tokenize(grammar, code), { themes: { light: lightTheme, dark: darkTheme }, tabindex: false })
    .html
}

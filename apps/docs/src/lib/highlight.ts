import { createLoader, tokenize } from '@hilite/core'
import { createTheme, renderHtml } from '@hilite/render'
import type { Theme, Transformer } from '@hilite/render'
import deps from '../../../../dist/deps.js'
import langs from '../../../../dist/langs/index.js'
import themes from '../../../../dist/themes/index.js'
import { chunksOf } from './chunks.ts'
import { langInfo } from './data.ts'
import { esc } from './html.ts'
import { iconFor } from './icons.ts'
import { lineRows } from './rows.ts'

// The site highlights itself with the engine it documents.
const loader = createLoader({ langs, deps })

const themeData = async (name: string) => {
  const load = themes[name]
  if (!load) throw new Error(`unknown theme "${name}"`)
  return (await load()).default
}
export const themeColor = (data: Theme['data'], value: string) => data.replace?.[value.toLowerCase()] ?? value

export const codeTheme = createTheme(await themeData('github-dark'))
export const sampleTheme = createTheme(await themeData('github-dark-default'))
export const lightTheme = createTheme(await themeData('github-light'))

export const tokensOf = async (lang: string, code: string) => tokenize(await loader.grammar(lang), code)

export const langIcon = (id: string) => iconFor(id, langInfo.get(id)?.aliases)

export const highlight = async (lang: string, code: string, theme: Theme = sampleTheme) => {
  const grammar = await loader.grammar(lang)
  return renderHtml(code, tokenize(grammar, code), { theme }).html
}

export const highlightWith = async (lang: string, code: string, transformers: Transformer[]) => {
  const grammar = await loader.grammar(lang)
  return renderHtml(code, tokenize(grammar, code), { theme: sampleTheme, transformers }).html
}

/** A code block with its file name and a Copy button. */
export const panel = async (lang: string, code: string, name: string) =>
  `<div class="panel"><span class="name">${langInfo.has(lang) ? langIcon(lang) : ''}${esc(name)}</span><button type="button" class="copy" aria-label="Copy code">Copy</button>${await highlight(lang, code.replace(/\n$/, ''))}</div>`

/** The output of transformers, so no Copy button. */
export const demo = async (code: string, transformers: Transformer[], name: string) =>
  `<div class="panel"><span class="name">${langIcon('typescript')}${esc(name)}</span>${await highlightWith('typescript', code, transformers)}</div>`

/** One render with light and dark as CSS variables, the dual-themes output itself. */
export const dualHighlight = async (lang: string, code: string) => {
  const grammar = await loader.grammar(lang)
  return renderHtml(code, tokenize(grammar, code), {
    themes: { light: lightTheme, dark: codeTheme },
    tabindex: false,
  }).html
}

/** A theme's own background and foreground behind "Aa". */
export const swatch = async (name: string) => {
  const data = await themeData(name)
  return `<span class="sw" style="background:${esc(themeColor(data, data.bg))};color:${esc(themeColor(data, data.fg))}">Aa</span>`
}

const stripeSample = "import { a } from 'b'\nexport const lap = (n: number) => `${n * 2}` // c"
export const themeStripe = async (name: string) => {
  const data = await themeData(name)
  const rows = lineRows(stripeSample, await tokensOf('typescript', stripeSample), createTheme(data)).flat()
  const colors = new Set(rows.filter((row) => row.text.trim()).map((row) => row.color))
  return { bg: themeColor(data, data.bg), colors: [...colors].slice(0, 4) }
}

export const bytesWithEmbeds = (lang: string) =>
  chunksOf(lang).reduce((sum, name) => sum + (langInfo.get(name)?.brotli ?? 0), 0)

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Runs one library once, in this process: `bun speed.ts hilite` or `node speed.ts hilite`.
// `init` covers importing the library, its JavaScript grammar and a theme, so no library hides its loading time.
const engine = process.argv[2] ?? 'hilite'
const src = readFileSync(join(import.meta.dirname, '../corpus/perf/web-tree-sitter-2000.js'), 'utf8')
const edited = Array.from({ length: 5 }, (_, n) => src.replace(/$/gm, ' '.repeat(n + 1)))

const shiki = async (langs: 'json' | 'precompiled', regex: 'onig' | 'js' | 'raw') => {
  const { createHighlighterCore } = await import('shiki/core')
  const javascript =
    langs === 'json' ? import('shiki/langs/javascript.mjs') : import('@shikijs/langs-precompiled/javascript')
  const engineFor = async () => {
    if (regex === 'onig') return (await import('shiki/engine/oniguruma')).createOnigurumaEngine(import('shiki/wasm'))
    const { createJavaScriptRawEngine, createJavaScriptRegexEngine } = await import('shiki/engine/javascript')
    return regex === 'raw' ? createJavaScriptRawEngine() : createJavaScriptRegexEngine()
  }
  const highlighter = await createHighlighterCore({
    themes: [import('shiki/themes/github-dark.mjs')],
    langs: [javascript],
    engine: engineFor(),
  })
  return (code: string) => highlighter.codeToHtml(code, { lang: 'javascript', theme: 'github-dark' })
}

const load = async () => {
  if (engine === 'hilite') {
    const { createHighlighter } = await import('hilite-js')
    const highlighter = createHighlighter()
    await highlighter.codeToHtml('', { lang: 'javascript', theme: 'github-dark' })
    return (code: string) => highlighter.codeToHtml(code, { lang: 'javascript', theme: 'github-dark' })
  }
  if (engine === 'hljs') {
    const { default: hljs } = await import('highlight.js/lib/core')
    const { default: javascript } = await import('highlight.js/lib/languages/javascript')
    hljs.registerLanguage('javascript', javascript)
    return (code: string) => hljs.highlight(code, { language: 'javascript' }).value
  }
  if (engine === 'prism') {
    const { default: Prism } = await import('prismjs')
    const grammar = Prism.languages.javascript!
    return (code: string) => Prism.highlight(code, grammar, 'javascript')
  }
  if (engine === 'starry') {
    const { createStarryNight } = await import('@wooorm/starry-night')
    const { default: javascript } = await import('@wooorm/starry-night/source.js')
    const { toHtml } = await import('hast-util-to-html')
    const starry = await createStarryNight([javascript])
    return (code: string) => toHtml(starry.highlight(code, 'source.js'))
  }
  if (engine === 'onig') return shiki('json', 'onig')
  if (engine === 'js') return shiki('json', 'js')
  if (engine === 'jsraw') return shiki('precompiled', 'raw')
  throw new Error(`unknown engine "${engine}"`)
}

const t0 = performance.now()
const run = await load()
const t1 = performance.now()
const html = await run(src)
const t2 = performance.now()
for (const code of edited) await run(code)
const t3 = performance.now()
if (!html.includes('<span')) throw new Error(`${engine} produced no markup`)

console.log(JSON.stringify({ engine, init: t1 - t0, first: t2 - t1, warm: (t3 - t2) / edited.length }))

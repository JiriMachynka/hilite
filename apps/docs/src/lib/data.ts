import buildReport from '../../../../dist/report.json'
import compareReport from '../../../../reports/compare.json'
import conversion from '../../../../reports/conversion.txt?raw'
import htmlReport from '../../../../reports/html.json'
import sizesReport from '../../../../reports/sizes.json'
import speedReport from '../../../../reports/speed.json'
import themesReport from '../../../../reports/themes.json'
import tokensReport from '../../../../reports/tokens.json'
import transformersReport from '../../../../reports/transformers.json'

interface Pair {
  brotli: number
  bytes: number
}
export const sizes: { core: Pair; render: Pair; coreAndRender: Pair; fiveLanguages: Pair & { theme: number } } =
  sizesReport
export const tokens: { tokens: number; matched: number; lines: number; linesMatched: number; languages: number } =
  tokensReport
export const html: { ok: number; all: number; languages: number } = htmlReport
export const themeDiff: { themes: number; ok: number; all: number } = themesReport
export const transformers: {
  lines: { ok: number; all: number }
  notation: { ok: number; all: number; cases: number; themes: number }
} = transformersReport
interface Speed {
  engine: string
  /** Import to first HTML, in ms. */
  cold: number
  /** The same file with every line changed, in ms. */
  warm: number
}
const speed: { runtime: string; version: string; engines: Speed[] }[] = speedReport
export const build: {
  languages: {
    name: string
    displayName: string
    aliases: string[]
    brotli: number
    shikiBrotli: number
    patterns: number
    failures: { source: string }[]
  }[]
  themes: { name: string; displayName: string; type: string; brotli: number }[]
  dictionary?: { heldOut: { mean: number }; inSample: { mean: number }; dictionaryBytes: number }
} = buildReport
export const compare: {
  sizes: {
    shikiJs: number
    shikiJsRaw: number
    shikiOnig: number
    hljs: number
    prism: number
    starry: number
    starryWasm: number
  }
  inventory: {
    hljsLanguages: number
    hljsThemes: number
    prismLanguages: number
    prismThemes: number
    starryGrammars: number
    starryThemes: number
    versions: Record<string, string>
  }
} = compareReport

// The mutation report is optional: the page drops its row when the check has not been run.
const mutationReports = import.meta.glob<{ killed: number; total: number }>('../../../../reports/mutation.json', {
  eager: true,
  import: 'default',
})
export const mutation = Object.values(mutationReports)[0] ?? null

export const langInfo = new Map(build.languages.map((l) => [l.name, l]))
export const themeInfo = new Map(build.themes.map((t) => [t.name, t]))
/** `TypeScript` rather than `typescript`. */
export const langName = (id: string) => langInfo.get(id)?.displayName ?? id
/** `GitHub Dark` rather than `github-dark`. */
export const themeLabel = (id: string) => themeInfo.get(id)?.displayName ?? id

export const meanRatio = build.languages.reduce((s, l) => s + l.brotli / l.shikiBrotli, 0) / build.languages.length
export const totalPatterns = Number(conversion.match(/unique patterns: (\d+)/)?.[1])
export const cleanPatterns = Number(conversion.match(/clean: (\d+)/)?.[1])
export const capMapPatterns = Number(conversion.match(/capture-map: (\d+)/)?.[1])
export const clipPatterns = Number(conversion.match(/clip-search: (\d+)/)?.[1])
// Counted from the build itself: the standalone converter report also trips on one ahk2 pattern the build rewrites first.
export const failedPatterns = build.languages.reduce((sum, l) => sum + l.failures.length, 0)

const speedOn = (runtime: string) => {
  const found = speed.find((s) => s.runtime === runtime)
  if (!found) throw new Error(`reports/speed.json has no "${runtime}" run`)
  const engine = (name: string) => {
    const row = found.engines.find((e) => e.engine === name)
    if (!row) throw new Error(`reports/speed.json has no "${name}" engine on ${runtime}`)
    return row
  }
  return {
    version: found.version,
    hilite: engine('hilite'),
    jsraw: engine('jsraw'),
    js: engine('js'),
    onig: engine('onig'),
    starry: engine('starry'),
    hljs: engine('hljs'),
    prism: engine('prism'),
  }
}
/** Node runs V8, as Chrome and Edge do, so its numbers are the ones quoted outside the benchmarks page. */
export const node = speedOn('node')
export const bun = speedOn('bun')

// Claims on the landing and comparison pages are written as prose, so fail the build if the numbers stop backing them.
const textMate = [node.jsraw, node.js, node.onig, node.starry]
if (textMate.some((e) => node.hilite.warm >= e.warm))
  throw new Error('Hilite is no longer the fastest warm TextMate engine: rewrite comparison.mdx')
if (textMate.some((e) => node.hilite.cold >= e.cold))
  throw new Error('Hilite no longer has the fastest TextMate first run: rewrite comparison.mdx')
if (
  [compare.sizes.shikiJs, compare.sizes.shikiJsRaw, compare.sizes.shikiOnig, compare.sizes.starry].some(
    (size) => size <= sizes.fiveLanguages.brotli,
  )
)
  throw new Error('Hilite is no longer the smallest TextMate bundle: rewrite comparison.mdx and index.astro')
if ([node.prism, node.hljs].some((e) => e.cold >= node.hilite.cold))
  throw new Error('Prism and highlight.js no longer have a shorter first run: rewrite comparison.mdx and index.astro')
if ([node.prism, node.hljs].some((e) => node.hilite.warm > e.warm * 1.25))
  throw new Error('Hilite is no longer about as fast as Prism and highlight.js once warm: rewrite comparison.mdx')

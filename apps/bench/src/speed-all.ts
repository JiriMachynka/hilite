import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Every measurement gets a fresh process so the first run really is cold. Rounds go through all libraries in turn, so
// a busy moment on the machine hits each of them instead of skewing one.
const engines = ['hilite', 'jsraw', 'js', 'onig', 'starry', 'hljs', 'prism']
const runtimes = ['node', 'bun']
const rounds = 5
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!

interface Run {
  engine: string
  init: number
  first: number
  warm: number
}
const runOne = (runtime: string, engine: string) => {
  const out = Bun.spawnSync([runtime, join(import.meta.dir, 'speed.ts'), engine], { stdout: 'pipe', stderr: 'pipe' })
  if (!out.success) throw new Error(`${runtime} ${engine}: ${out.stderr.toString()}`)
  const run: Run = JSON.parse(out.stdout.toString().trim().split('\n').pop()!)
  return run
}

const report = runtimes.map((runtime) => {
  const runs = Array.from({ length: rounds }, () => engines.map((engine) => runOne(runtime, engine))).flat()
  const version = Bun.spawnSync([runtime, '--version']).stdout.toString().trim().replace(/^v/, '')
  return {
    runtime,
    version,
    engines: engines.map((engine) => {
      const mine = runs.filter((run) => run.engine === engine)
      return {
        engine,
        init: median(mine.map((r) => r.init)),
        first: median(mine.map((r) => r.first)),
        warm: median(mine.map((r) => r.warm)),
        // Import to first HTML, the wait a cold process or page has.
        cold: median(mine.map((r) => r.init + r.first)),
        coldRuns: mine.map((r) => Math.round(r.init + r.first)),
      }
    }),
  }
})
for (const { runtime, version, engines } of report) {
  console.log(`${runtime} ${version}, median of ${rounds}`)
  for (const r of engines) {
    const [cold, init, first, warm] = [r.cold, r.init, r.first, r.warm].map((n) => n.toFixed(0).padStart(5))
    console.log(
      `  ${r.engine.padEnd(7)} cold ${cold} ms (init ${init}, first ${first}) | warm ${warm} ms | ${r.coldRuns}`,
    )
  }
}
mkdirSync(join(import.meta.dir, '../../../reports'), { recursive: true })
writeFileSync(join(import.meta.dir, '../../../reports/speed.json'), JSON.stringify(report, null, 2) + '\n')

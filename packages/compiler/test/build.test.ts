import { expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotli, buildLanguages, compileLanguage, toModule } from '../src/build.ts'
import { loadRegistry } from '../src/registry.ts'

const registry = await loadRegistry()

test('a module gives back exactly the text it wraps', async () => {
  const ascii = ['a`b', '``', '${x}', '$${x}', '\\${2}', '\\\\${2}', '\\`', '\\\\`', 'end\\', 'end\\\\']
  // Bun rewrites raw non-ASCII inside a tagged template as `\uXXXX` text, so a module has to stay ASCII.
  const beyond = ['\uE001', '(\uE001)\uE002', 'a\\\uE001', 'a\\\\\uE001', 'é`ü', '\u{1F600}', '\uFFFF', 'end\uE001\\']
  for (const text of [...ascii, ...beyond]) {
    // A fresh directory each time: Bun caches directory listings between imports.
    const file = join(mkdtempSync(join(tmpdir(), 'hilite-module-')), 'blob.js')
    writeFileSync(file, toModule(text))
    const module: { default: string } = await import(file)
    expect(module.default).toBe(text)
    expect(toModule(text)).not.toMatch(/[\u0080-\uffff]/)
  }
})

// Inline modifiers such as `(?i:…)`, and one group name used by two combined alternatives, need Node 23 or
// Chrome 125, newer than what the package supports.
const tooNew = /\(\?(?:[imsx]+(?:-[imsx]*)?|-[imsx]+):|\(\?<[A-Za-z_$]/

test('no language compiles to regex syntax newer than Node 20', () => {
  const found: string[] = []
  for (const name of registry.sources.keys()) {
    for (const conv of compileLanguage(registry, name).lang.convs) {
      if (tooNew.test(conv.src.replace(/\\[^]/g, ''))) found.push(`${name}: ${conv.src.slice(0, 80)}`)
    }
  }
  expect(found).toEqual([])
}, 120_000)

test('the report lists the size of each module next to its own name', async () => {
  const out = mkdtempSync(join(tmpdir(), 'hilite-build-'))
  const { reports } = await buildLanguages({ out, languages: ['json', 'css', 'ini'] })
  expect(reports.map((r) => r.name)).toEqual(['json', 'css', 'ini'])
  for (const { name, brotli: size, shikiBrotli } of reports) {
    expect(size).toBe(await brotli(readFileSync(join(out, `langs/${name}.js`))))
    expect(shikiBrotli).toBe(await brotli(JSON.stringify(registry.sources.get(name)!.grammar)))
  }
})

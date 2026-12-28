import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildLanguages, compileLanguage, createRegistry } from '@hilite/compiler'
import { createLoader, scopeName, tokenize } from '@hilite/core'
import { grammar } from './helpers.ts'

const out = mkdtempSync(join(tmpdir(), 'hilite-loader-'))
afterAll(() => rmSync(out, { recursive: true, force: true }))

test('the generated language modules load through import() with their dependencies', async () => {
  await buildLanguages({ out, languages: ['html', 'css', 'javascript'] })
  const { default: langs } = await import(join(out, 'langs/index.js'))
  const { default: deps } = await import(join(out, 'deps.js'))
  const loader = createLoader({ langs, deps, aliases: { js: 'javascript' } })

  const grammar = await loader.grammar('html')
  const code = '<style>a { color: red }</style>\n<script>let a = 1</script>'
  const scopes = tokenize(grammar, code).flatMap((line) => line.flatMap((t) => t.scopeIds.map(scopeName)))
  // Embedded CSS and JavaScript only highlight when the html bundle pulled them in.
  expect(scopes).toContain('support.type.property-name.css')
  expect(scopes).toContain('storage.type.js')
  expect(await loader.grammar('js')).toBe(await loader.grammar('javascript'))
  await expect(loader.grammar('nope')).rejects.toThrow('unknown language')
}, 30_000)

test('calls for one language that overlap get the same grammar', async () => {
  const { default: langs } = await import(join(out, 'langs/index.js'))
  const loader = createLoader({ langs })
  const [first, second] = await Promise.all([loader.grammar('css'), loader.grammar('css')])
  expect(first).toBe(second)
})

test('a language whose import failed is fetched again on the next call', async () => {
  const flaky = grammar('flaky', [{ match: 'a', name: 'keyword.flaky' }])
  const { text } = compileLanguage(createRegistry([{ name: 'flaky', grammar: flaky, injectTo: [] }]), 'flaky')
  let calls = 0
  const loader = createLoader({
    langs: { flaky: () => (calls++ ? Promise.resolve({ default: text }) : Promise.reject(new Error('offline'))) },
  })
  await expect(loader.grammar('flaky')).rejects.toThrow('offline')
  expect(tokenize(await loader.grammar('flaky'), 'a')[0]).toHaveLength(1)
})

test('an embedded language is decoded when its rules are first needed', async () => {
  const host = grammar('host', [
    { match: 'x', name: 'x' },
    { begin: '\\{', end: '\\}', patterns: [{ include: 'source.guest' }] },
  ])
  const guest = grammar('guest', [{ match: 'y', name: 'y' }])
  const sources = createRegistry([host, guest].map((g) => ({ name: g.name, grammar: g, injectTo: [] })))
  const blob = (name: string) => compileLanguage(sources, name).text
  const [head] = blob('guest').split('\n')
  const load = (guestBlob: string) =>
    createLoader({
      langs: { host: async () => ({ default: blob('host') }), guest: async () => ({ default: guestBlob }) },
      deps: { host: ['guest'] },
    }).grammar('host')

  const broken = await load(`${head}\n`)
  expect(tokenize(broken, 'x')[0]).toHaveLength(1)
  expect(() => tokenize(broken, '{y}')).toThrow()
  const scopes = tokenize(await load(blob('guest')), '{y}').flatMap((line) => line.flatMap((t) => t.scopeIds))
  expect(scopes.map(scopeName)).toContain('y')
})

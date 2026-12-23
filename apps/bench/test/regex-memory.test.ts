import { expect, test } from 'bun:test'
import { compileLanguage, createRegistry as createSources } from '@hilite/compiler'
import { addLang, createGrammar, createRegistry, decode, tokenize } from '@hilite/core'
import { grammar } from './helpers.ts'

// V8 keeps compiled regexes in a code space a larger heap does not enlarge; Node died after about 220 languages.
test('only the grammars tokenized last keep their compiled regexes and remembered lines', () => {
  const registry = createRegistry()
  const grammars = Array.from({ length: 10 }, (_, n) => {
    const name = `lang${n}`
    const g = grammar(name, [
      { match: '\\w+', name: 'word' },
      { match: '\\d+', name: 'number' },
    ])
    addLang(registry, decode(compileLanguage(createSources([{ name, grammar: g, injectTo: [] }]), name).text))
    return createGrammar(registry, `source.${name}`)!
  })
  const [first, ...rest] = grammars
  const before = tokenize(first!, 'abc 12')
  expect(first!.bulks.size).toBeGreaterThan(0)
  expect(first!.memo.size).toBeGreaterThan(0)
  for (const other of rest) tokenize(other, 'abc 12')
  expect(first!.bulks.size).toBe(0)
  expect(first!.memo.size).toBe(0)
  expect(rest.at(-1)!.bulks.size).toBeGreaterThan(0)
  expect(tokenize(first!, 'abc 12')).toEqual(before)
})

test('end patterns built from the matched text are not kept for every text', () => {
  const registry = createRegistry()
  const heredoc = grammar('heredoc', [{ begin: '<<(\\w+)', end: '^\\1$', name: 'heredoc' }])
  const sources = createSources([{ name: 'heredoc', grammar: heredoc, injectTo: [] }])
  addLang(registry, decode(compileLanguage(sources, 'heredoc').text))
  const g = createGrammar(registry, 'source.heredoc')!
  for (let i = 0; i < 200; i++) tokenize(g, `<<END${i}\ntext\nEND${i}`)
  expect(g.regexes.size).toBeLessThan(10)
  expect(g.memo.size).toBeLessThan(150)
})

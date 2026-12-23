import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chars, KINDS, Mode } from '@hilite/core/format'
import type { Conv } from '@hilite/core/format'
import { compileLanguage } from '../src/build.ts'
import { entryOf } from '../src/entry.ts'
import { loadRegistry } from '../src/registry.ts'

const kindOf = (text: string, at: number) =>
  at < 0 || at >= text.length ? Chars.Edge : (KINDS[text.charCodeAt(at)] ?? Chars.Other)

type Pattern = Pick<Conv, 'src' | 'set' | 'fold'>

/** Matches that start where the entry says none can. */
const missed = (pattern: Pattern, texts: string[]) => {
  const { before, first, later } = entryOf(pattern)
  const re = new RegExp(pattern.src, `g${pattern.fold ? 'i' : ''}${pattern.set ? 'v' : 'u'}`)
  let matches = 0
  const wrong: string[] = []
  for (const text of texts) {
    for (const { index } of text.matchAll(re)) {
      matches++
      const ahead = Array.from({ length: text.length - index }, (_, n) => kindOf(text, index + n))
      const fits =
        before[kindOf(text, index - 1)] &&
        first[kindOf(text, index)] &&
        (later.length === 0 || later.some((kind) => ahead.includes(kind)))
      if (!fits) wrong.push(`${pattern.src} at ${index} of ${JSON.stringify(text)}`)
    }
  }
  return { matches, wrong }
}

const texts = [
  '',
  'a',
  'abc aab',
  'a-b,c',
  ' foo(bar)',
  'K\u212a kſs',
  'é1é a😀b',
  'x\n',
  'aaaa',
  '(b)',
  '\uffffa',
  '"q" 12',
]

test.each([
  ['(?!é)', false],
  ['(?!a|bc)', false],
  ['(?![^a])', false],
  ['(?<!é|a)', false],
  ['(?<=^|,)[a-c]', false],
  ['(?<!^)a', false],
  ['(?<=a|b(?=c))[^]', false],
  ['(?=a|$)', false],
  ['(?:(?=^a)|c?)b?', false],
  ['(?!^)a', false],
  ['a{0}b|a{2}b', false],
  ['(?:a|b*)c?', false],
  ['a*?b', false],
  ['(a)\\1b?', false],
  ['(a)|\\1b', false],
  ['\\bk', true],
  ['\\Bs|s\\b', true],
  ['[^a-z]', true],
  ['\\b', false],
  ['(?:(?=a)|(?=b))(?:a|b)', false],
  ['\\p{L}+(?=\\()', false],
  ['.\\n?$', false],
])('a match is never ruled out: %s', (src, fold) => {
  const { matches, wrong } = missed({ src, set: false, fold }, texts)
  expect(matches).toBeGreaterThan(0)
  expect(wrong).toEqual([])
})

test('real patterns never lose a match on real code', async () => {
  const registry = await loadRegistry()
  const wrong: string[] = []
  let matches = 0
  for (const name of ['javascript', 'css', 'markdown', 'python', 'ruby', 'csharp']) {
    const sample = readFileSync(join(import.meta.dir, `../../../apps/bench/corpus/samples/${name}.sample`), 'utf8')
    const lines = [...texts, ...sample.split('\n').slice(0, 25)].map((line) => `${line}\n`)
    for (const conv of compileLanguage(registry, name).lang.convs) {
      if (conv.mode === Mode.Clip || /[\uE000-\uE0FF]/.test(conv.src)) continue
      const result = missed(conv, lines)
      matches += result.matches
      wrong.push(...result.wrong)
    }
  }
  expect(matches).toBeGreaterThan(10_000)
  expect(wrong).toEqual([])
}, 60_000)

test('a keyword only runs where it can start', () => {
  const { before, first } = entryOf({ src: '(?<![$\\w])const\\b', set: false, fold: false })
  const allowed = (set: Uint8Array) => [...'aCc$ 1('].filter((ch) => set[KINDS[ch.charCodeAt(0)]!]).join('')
  // Kinds do not tell letter case apart.
  expect(allowed(first)).toBe('Cc')
  expect(allowed(before)).toBe(' (')
})

test('a pattern names the character it needs further on', () => {
  const later = (src: string) => entryOf({ src, set: false, fold: false }).later
  const kinds = (text: string) => [...text].map((ch) => KINDS[ch.charCodeAt(0)]!)
  expect(later('\\w+(?=\\s*\\()')).toEqual(kinds('('))
  expect(later('\\w+(?:<|\\[)')).toEqual(kinds('<[').sort((a, b) => a - b))
  // Neither an optional part, a negative lookahead nor one branch of a choice proves anything.
  expect(later('\\w+\\(?')).toEqual([])
  expect(later('\\w+(?!\\()')).toEqual([])
  expect(later('\\w+(?:\\(|$)')).toEqual([])
})

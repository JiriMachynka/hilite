import { expect, test } from 'bun:test'
import { createRegistry } from '@hilite/compiler'
import { tokenize, tokenizeLine } from '@hilite/core'
import { hiliteFrom } from '../src/lib/hilite.ts'
import { grammar } from './helpers.ts'

const demo = grammar('demo', [
  { begin: '/\\*', end: '\\*/', name: 'comment' },
  { begin: '<<(\\w+)', end: '^\\1$', name: 'heredoc' },
  { begin: '#(\\w+)(\\n?)', end: '\\G!|;', name: 'tag.$1', patterns: [{ match: '\\w', name: 'letter' }] },
  { begin: '\\{', end: '\\}', patterns: [{ include: '$self' }] },
  { begin: '\\[', end: '\\]' },
  { begin: '@(\\w+)', end: ';', contentName: 'content.$1' },
  { match: '\\Astart', name: 'first' },
  { match: '\\w+', name: 'word' },
])
const sources = createRegistry([{ name: 'demo', grammar: demo, injectTo: [] }])
const fresh = () => hiliteFrom(sources, 'demo').grammar

test('a line seen before gets the tokens its surroundings give it now', () => {
  const g = fresh()
  const docs = [
    'start a\nb\nstart a',
    '/* start a\nb\nstart a */\nb',
    'b\nstart a\nb',
    '<<A\nb\nA\nb',
    '<<b\nb\nA\nb',
    '/*\nb\n<<A\n*/\nA\nb',
    '#a\n!b\n;b',
    '#a \n!b\n;b',
    '#b\n!b\n;b',
    '#b \n!b\n;b',
    '{\nb\n}\nb',
    '{{\nb\n}\nb',
    '[\nb\n]\nb',
    '@a\nb\n;b',
    '@b\nb\n;b',
  ]
  for (const code of [...docs, ...docs]) expect(tokenize(g, code)).toEqual(tokenize(fresh(), code))
})

test('editing a line leaves the lines around it remembered', () => {
  const g = fresh()
  const known = () => [...g.memo.values()].reduce((sum, { lines }) => sum + lines.size, 0)
  const lines = ['a', 'b {', 'c {', '/* d', 'e */', '}', 'f <<A', 'g', 'A', '}', 'h']
  tokenize(g, lines.join('\n'))
  for (const n of lines.keys()) {
    if (lines[n] === 'A') continue
    const before = known()
    tokenize(g, lines.with(n, ` ${lines[n]}`).join('\n'))
    expect(known() - before).toBe(1)
  }
})

test('states named after the text do not pile up in one list', () => {
  const g = fresh()
  for (let i = 0; i < 300; i++) tokenize(g, `#a${i}\nb`)
  for (const { kids } of g.memo.values()) expect(kids.length).toBeLessThan(65)
})

test('blocks nested deeper than the call stack are still read', () => {
  const g = fresh()
  let state = null
  for (let i = 0; i < 4; i++) state = tokenizeLine(g, '{'.repeat(15_000), state, 0).state
  expect(tokenizeLine(g, 'a', state).tokens).toHaveLength(1)
})

test('changing returned tokens does not change later results', () => {
  const g = fresh()
  const want = tokenize(fresh(), 'a b')
  for (let i = 0; i < 3; i++) {
    const got = tokenize(g, 'a b')
    expect(got).toEqual(want)
    got[0]![0]!.start = 99
    got[0]!.pop()
  }
})

test('a line that ran out of time is tokenized again', () => {
  const g = fresh()
  const line = 'a '.repeat(200)
  const want = tokenizeLine(fresh(), line, null, 0).tokens.length
  expect(tokenizeLine(g, line, null, 1e-6).tokens.length).toBeLessThan(want)
  expect(tokenizeLine(g, line, null, 0).tokens).toHaveLength(want)
})

test('remembered lines start over instead of growing forever', () => {
  const g = fresh()
  let most = 0
  for (let i = 0; i < 300; i++) {
    tokenize(g, `${i}${'-'.repeat(19_000)}`)
    most = Math.max(most, g.memo.get(null)?.lines.size ?? 0)
  }
  expect(most).toBeGreaterThan(50)
  expect(most).toBeLessThan(110)
})

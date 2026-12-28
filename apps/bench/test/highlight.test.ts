import { expect, test } from 'bun:test'
import { createHighlighter } from '@hilite/highlight'
import { notationDiff } from '@hilite/render'
import { createHighlighter as createShiki } from 'shiki'
import aliases from '../../../dist/aliases.js'
import deps from '../../../dist/deps.js'
import langs from '../../../dist/langs/index.js'
import themes from '../../../dist/themes/index.js'
import { shikiHtml } from '../src/lib/reference.ts'

const hilite = createHighlighter({ langs, deps, aliases, themes })
const code = 'const answer: number = 42 // [!code ++]\nlet s = `a${1}`'
const shiki = await createShiki({ langs: ['typescript', 'python'], themes: ['github-dark', 'github-light'] })

test('codeToHtml matches Shiki for one theme', async () => {
  expect(await hilite.codeToHtml(code, { lang: 'typescript', theme: 'github-dark' })).toBe(
    shikiHtml(shiki, code, { lang: 'typescript', theme: 'github-dark' }),
  )
})

test('codeToHtml matches Shiki for light and dark', async () => {
  const themes = { light: 'github-light', dark: 'github-dark' } as const
  expect(await hilite.codeToHtml(code, { lang: 'ts', themes })).toBe(shikiHtml(shiki, code, { lang: 'ts', themes }))
})

test('preload leaves the output alone', async () => {
  const fresh = createHighlighter({ langs, deps, aliases, themes })
  await fresh.preload('typescript')
  const options = { lang: 'typescript', theme: 'github-dark' } as const
  expect(await fresh.codeToHtml(code, options)).toBe(await hilite.codeToHtml(code, options))
})

test('preloads run one after another, and a failed one does not stop the next', async () => {
  const fresh = createHighlighter({ langs, deps, aliases, themes })
  const order: string[] = []
  const failed = expect(fresh.preload('nope')).rejects.toThrow('unknown language')
  await Promise.all(['csharp', 'json'].map((lang) => fresh.preload(lang).then(() => order.push(lang))))
  await failed
  expect(order).toEqual(['csharp', 'json'])
})

test('transformers pass through', async () => {
  const html = await hilite.codeToHtml(code, {
    lang: 'typescript',
    theme: 'github-dark',
    transformers: [notationDiff()],
  })
  expect(html).toContain('diff add')
  expect(html).not.toContain('[!code')
})

test('codeToAnsi and unknown names', async () => {
  expect(await hilite.codeToAnsi('x = 1', { lang: 'python', theme: 'github-dark' })).toContain('\x1b[38;2;')
  await expect(hilite.codeToHtml('x', { lang: 'nope', theme: 'github-dark' })).rejects.toThrow('unknown language')
  await expect(hilite.codeToHtml('x', { lang: 'python', theme: 'nope' })).rejects.toThrow('unknown theme')
})

test('an unknown language and theme together leave no unhandled rejection', async () => {
  const stray: unknown[] = []
  const note = (reason: unknown) => void stray.push(reason)
  process.on('unhandledRejection', note)
  await expect(hilite.codeToHtml('x', { lang: 'nope', theme: 'nope' })).rejects.toThrow('unknown')
  await new Promise((done) => setTimeout(done, 20))
  process.off('unhandledRejection', note)
  expect(stray).toEqual([])
})

test('a theme whose import failed is fetched again on the next call', async () => {
  let calls = 0
  const flaky = createHighlighter({
    langs,
    deps,
    aliases,
    themes: { dark: () => (calls++ ? themes['github-dark']!() : Promise.reject(new Error('offline'))) },
  })
  await expect(flaky.codeToHtml('x', { lang: 'python', theme: 'dark' })).rejects.toThrow('offline')
  expect(await flaky.codeToHtml('x', { lang: 'python', theme: 'dark' })).toContain('github-dark')
})

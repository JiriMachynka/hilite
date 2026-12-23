import { expect, test } from 'bun:test'
import { emptyScope, pushScope, scopeName } from '../src/scopes.ts'

const tableSize = () => {
  let n = 0
  while (scopeName(n) !== undefined) n++
  return n
}

let unique = 0
// Kept out of the test bodies so no stack slot still points at the nodes when the collector runs.
const pushUnique = (count: number) => {
  for (let i = 0; i < count; i++) pushScope(emptyScope, `entity.name.tag.t${unique++}.html meta.attribute`, true)
}

// Finalizers run asynchronously after a collection, so poll until a fresh name lands in a freed slot.
const reuses = async (below: number) => {
  const deadline = performance.now() + 5000
  while (performance.now() < deadline) {
    Bun.gc(true)
    await Bun.sleep(5)
    if (pushScope(emptyScope, `probe.t${unique++}`, true).ids[0]! < below) return true
  }
  return false
}

test('names interpolated from matched text are freed once nothing holds them', async () => {
  pushUnique(2000)
  expect(await reuses(tableSize())).toBe(true)
  const before = tableSize()
  for (let round = 0; round < 5; round++) {
    pushUnique(2000)
    await reuses(tableSize())
  }
  expect(tableSize() - before).toBeLessThan(5000)
})

test('ids held by a token stay valid while freed ids are reused', async () => {
  const held = pushScope(
    pushScope(emptyScope, 'text.html'),
    `entity.name.tag.kept${unique++}.html meta.attribute`,
    true,
  ).ids
  const names = held.map(scopeName)
  pushUnique(2000)
  expect(await reuses(tableSize())).toBe(true)
  pushUnique(2000)
  expect(held.map(scopeName)).toEqual(names)
})

// Returns weak references only, so nothing in the test keeps the nodes alive.
const nest = (names: string[]) => {
  let scope = emptyScope
  for (const name of names) scope = pushScope(scope, name)
  return new WeakRef(scope)
}

test('deep nestings are freed once many others were seen', async () => {
  const first = nest(Array.from({ length: 1000 }, () => 'meta.a'))
  for (let i = 0; i < 4; i++) nest([`meta.b${i}`, ...Array.from({ length: 1000 }, () => 'meta.a')])
  const deadline = performance.now() + 5000
  while (first.deref() && performance.now() < deadline) {
    await Bun.sleep(5)
    Bun.gc(true)
  }
  expect(first.deref()).toBeUndefined()
})

test('a live dynamic child is shared, and grammar names stay permanent', () => {
  const parent = pushScope(emptyScope, 'text.html')
  const a = pushScope(parent, 'entity.name.tag.div.html', true)
  expect(pushScope(parent, 'entity.name.tag.div.html', true)).toBe(a)
  const fixed = pushScope(parent, 'entity.name.tag.html')
  expect(pushScope(parent, 'entity.name.tag.html', true)).toBe(fixed)
})

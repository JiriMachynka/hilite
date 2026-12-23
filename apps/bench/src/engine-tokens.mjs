// Prints one hash per language of the tokens the built package produces for the corpus samples.
// Plain JavaScript so Bun (JavaScriptCore) and Node (V8) both run it; CI diffs the two outputs.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundledLanguages, codeToTokens, scopeName } from '../../../packages/hilite/dist/index.js'

const corpus = join(dirname(fileURLToPath(import.meta.url)), '../corpus')

// All languages in one process, so V8 has to fit their compiled regexes in its code space.
for (const lang of bundledLanguages) {
  const file = ['samples', 'extra'].map((dir) => join(corpus, dir, `${lang}.sample`)).find((path) => existsSync(path))
  if (!file) continue
  const lines = await codeToTokens(readFileSync(file, 'utf8'), lang, { timeLimit: 0 })
  const named = lines.map((line) => line.map((token) => [token.start, token.end, token.scopeIds.map(scopeName)]))
  console.log(lang, createHash('sha256').update(JSON.stringify(named)).digest('hex').slice(0, 16))
}

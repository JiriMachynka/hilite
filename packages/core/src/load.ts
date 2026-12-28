import { decode, headOf } from './decode.ts'
import { createGrammar, createRegistry } from './tokenizer.ts'
import type { Lang } from './format.ts'
import type { Grammar } from './tokenizer.ts'

interface LangModule {
  default: string
}

export interface LoaderOptions {
  /** One `import()` per language, as written by the compiler's `langs/index.js`. */
  langs: Record<string, () => Promise<LangModule>>
  /** Language name -> everything it needs (`deps.js`). */
  deps?: Record<string, string[]>
  /** Alternate names (`aliases.js`). */
  aliases?: Record<string, string>
}

/** Loads languages on demand, each as its own chunk, and hands out grammars ready to tokenize. */
export const createLoader = ({ langs, deps = {}, aliases = {} }: LoaderOptions) => {
  const registry = createRegistry()
  const scopes = new Map<string, string>()
  const grammars = new Map<string, Grammar>()
  const modules = new Map<string, Promise<string>>()
  const text = (name: string) => {
    let promise = modules.get(name)
    if (!promise) {
      const load = langs[name]
      if (!load) return Promise.reject(new Error(`unknown language "${name}"`))
      const loading = load().then((module) => module.default)
      modules.set(name, (promise = loading))
      // A failed fetch is forgotten so the next call tries again.
      loading.catch(() => modules.delete(name))
    }
    return promise
  }

  return {
    registry,
    /** Grammar for a language name or alias; loads the language and what it includes first. */
    grammar: async (input: string) => {
      const name = aliases[input] ?? input
      let grammar = grammars.get(name)
      if (grammar) return grammar
      const needed = [...(deps[name] ?? []), name]
      // Fetch in parallel, link in dependency order so injections keep a stable order.
      const blobs = await Promise.all(needed.map(text))
      grammar = grammars.get(name)
      if (grammar) return grammar
      needed.forEach((member, index) => {
        if (scopes.has(member)) return
        const blob = blobs[index]!
        const head = headOf(blob)
        let lang: Lang | undefined
        scopes.set(member, head.scope)
        registry.langs.set(head.scope, { head, body: () => (lang ??= decode(blob)) })
      })
      grammar = createGrammar(registry, scopes.get(name)!)!
      grammars.set(name, grammar)
      return grammar
    },
  }
}

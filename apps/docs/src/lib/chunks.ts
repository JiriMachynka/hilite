import deps from '../../../../dist/deps.js'

/** Every chunk a language pulls in: its own first, then the languages it embeds. */
export const chunksOf = (lang: string) => [lang, ...(deps[lang] ?? [])]

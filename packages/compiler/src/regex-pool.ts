import { Mode, SPACE, refersBack } from '@hilite/core/format'
import type { Conv, Regex, Tail } from '@hilite/core/format'
import { toRegExpDetails } from 'oniguruma-to-es'
import { hasAnchor, resolveAnchors, rewriteEndOfString } from './anchors.ts'
import { convertOptions } from './convert.ts'
import { charsOf, entryOf, placeholder, toSet } from './entry.ts'

const refMarker = 0xe000
const backReference = /\\(\d+)/g
export const hasBackReference = /\\(\d+)/

export interface Failure {
  source: string
  error: string
}

const reserved = '&!#%,:;<=>@`~'
const plainInClass = '$*+?.(){}|/['

/**
 * Rewrites `v` style escapes into the shortest `u` spelling: reserved punctuation is never special in `u`,
 * and most syntax characters lose their meaning inside a class.
 */
const narrowEscapes = (pattern: string) => {
  let out = ''
  let inClass = false
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!
    if (ch === '\\') {
      const next = pattern[++i]!
      const opensClass = out.endsWith('[') || out.endsWith('[^')
      const closesClass = pattern[i + 1] === ']'
      const bare =
        reserved.includes(next) ||
        (next === '-' && (!inClass || opensClass || closesClass)) ||
        (inClass && (plainInClass.includes(next) || (next === '^' && !opensClass)))
      out += bare ? next : `\\${next}`
    } else {
      if (ch === '[' && !inClass) inClass = true
      else if (ch === ']') inClass = false
      out += ch
    }
  }
  return out
}

// `v` costs far more to compile in some engines, so patterns only use it when `u` cannot say the same thing.
const needsSet = (pattern: string, fold: boolean) => {
  try {
    new RegExp(pattern, 'u')
  } catch {
    return true
  }
  // Under case folding `u` complements before folding and `v` after, which changes negated property classes.
  return fold && /\\P\{|\[\^(?:[^\]\\]|\\.)*\\p\{/.test(pattern)
}

const countGroups = (src: string, flags = 'v') => new RegExp(`(?:${src})|`, flags).exec('')!.length - 1

// Oniguruma reads `\xHH` above 0x7f inside a class as the code point, the converter wants a full UTF-8 sequence.
const highByte = /(?<!\\)((?:\\\\)*)\\x([89a-f][0-9a-f])/gi

// ES2025 would emit inline modifiers like `(?i:…)`, which only Node 23+ and Chrome 125+ parse.
const target = 'ES2024'

const detailsOf = (source: string) => {
  try {
    return toRegExpDetails(source, convertOptions(target))
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith('Multibyte code')) throw error
    return toRegExpDetails(source.replace(highByte, '$1\\u00$2'), convertOptions(target))
  }
}

// Captures are read by number, and the same name in two combined alternatives only parses in Node 23+ and Chrome 125+.
// The converter writes every backreference by number, so names can go.
const groupName = /(?<!\\)((?:\\\\)*)\(\?<[A-Za-z_$][\w$]*>/g

/** A pattern before the characters it can start with are worked out, which only its final spelling needs. */
type Draft = Omit<Conv, 'before' | 'first' | 'later'>

const toDraft = (source: string): Draft => {
  const details = detailsOf(source)
  const pattern = details.pattern.replace(groupName, '$1(')
  const sticky = details.flags.includes('y')
  const clip = details.options?.strategy === 'clip_search'
  const hidden = details.options?.hiddenCaptures ?? []
  const transfers = details.options?.transfers ?? []
  // The ES2024 target hoists a whole-pattern `(?i)` into the `i` flag instead of spelling it out.
  const fold = details.flags.includes('i')
  const conv: Draft = {
    src: pattern,
    mode: clip ? Mode.Clip : sticky ? Mode.Sticky : Mode.Search,
    set: needsSet(pattern, fold),
    fold,
  }
  // `u` is much cheaper to compile than `v`, so keep the `u` spelling whenever it is equivalent.
  const narrow = narrowEscapes(conv.src)
  if (narrow !== conv.src && !needsSet(narrow, fold)) {
    conv.src = narrow
    conv.set = false
  }
  if (hidden.length || transfers.length) {
    const out: number[][] = []
    const slot = new Map<number, number>()
    const groups = countGroups(pattern)
    for (let raw = 1; raw <= groups; raw++) {
      if (hidden.includes(raw)) continue
      slot.set(raw, out.length)
      out.push([raw])
    }
    for (const [to, from] of transfers) {
      const target = slot.get(to)
      if (target === undefined) throw new Error(`capture transfer to hidden group ${to}`)
      for (const raw of from) out[target]!.push(raw)
    }
    conv.map = out
  }
  return conv
}

const layout = (src: string) => {
  const close = new Map<number, number>()
  const bars: number[] = []
  const open: number[] = []
  let inClass = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (ch === '\\') i++
    else if (inClass) inClass = ch !== ']'
    else if (ch === '[') inClass = true
    else if (ch === '(') open.push(i)
    else if (ch === ')') close.set(open.pop()!, i)
    else if (ch === '|' && open.length === 0) bars.push(i)
  }
  return { close, bars }
}

const unwrap = (src: string): string => {
  const skip = src.startsWith('(?:') ? 3 : src[0] === '(' && src[1] !== '?' ? 1 : 0
  return skip && layout(src).close.get(0) === src.length - 1 ? unwrap(src.slice(skip, -1)) : src
}

const alternatives = (src: string, led: boolean): { src: string; led: boolean }[] => {
  const inner = unwrap(src)
  const { bars } = layout(inner)
  if (bars.length === 0)
    return inner.startsWith(SPACE) && inner[SPACE.length] !== '?'
      ? alternatives(inner.slice(SPACE.length), true)
      : [{ src: inner, led }]
  const cuts = [-1, ...bars, inner.length]
  return cuts.slice(1).flatMap((end, i) => alternatives(inner.slice(cuts[i]! + 1, end), led))
}

const SPLIT_FROM = 3000
const TAIL_FROM = 250

const neverStartsTail = toSet(charsOf('\\p{space}', 'u'))

const splitOf = (conv: Conv, reads: number) => {
  const { src } = conv
  if (src.length < SPLIT_FROM || conv.set || conv.fold || conv.map || conv.mode === Mode.Clip) return undefined
  if (placeholder.test(src) || refersBack.test(src)) return undefined
  const { close, bars } = layout(src)
  const at = [...close].find(([open, end]) => end === src.length - 1 && src.startsWith('(?=', open))?.[0]
  if (at === undefined || bars.length > 0 || src.length - at < TAIL_FROM) return undefined
  const head = src.slice(0, at)
  if (countGroups(head, 'u') < reads) return undefined
  const tails = alternatives(src.slice(at + 3, -1), false)
  const { eats } = entryOf({ src: head, set: false, fold: false })
  const starts = tails.map((tail) => entryOf({ src: tail.src, set: false, fold: false }).first)
  if (eats.some((on, kind) => (on || neverStartsTail[kind]) && starts.some((first) => first[kind]))) return undefined
  return { head, tails, eats }
}

const toConv = (draft: Draft): Conv => {
  const { eats: _, ...entry } = entryOf(draft)
  return { ...draft, ...entry }
}

/** Interns every distinct regex source of a grammar and its converted variants. */
export const createRegexPool = () => {
  // Id 0 stays reserved so rule records can use 0 for "no regex".
  const regexes: Regex[] = [{ conv: [0], refs: false }]
  const convs: Conv[] = []
  const regexByKey = new Map<string, number>()
  const convByKey = new Map<string, number>()
  const tailBySrc = new Map<string, Conv>()
  const reads: number[] = []
  const failures: Failure[] = []
  const dead = (): Draft => ({ src: '(?!)', mode: Mode.Search, set: false, fold: false })

  const internConv = (draft: Draft) => {
    const key = JSON.stringify(draft)
    let id = convByKey.get(key)
    if (id === undefined) {
      const conv = toConv(draft)
      // It runs against the text from the search start on, where a lookbehind sees nothing before.
      if (draft.mode === Mode.Clip) conv.before.fill(1)
      id = convs.push(conv) - 1
      convByKey.set(key, id)
    }
    return id
  }

  const read = (id: number, groups: number) => {
    for (const conv of regexes[id]!.conv) reads[conv] = Math.max(reads[conv] ?? 0, groups)
    return id
  }

  /**
   * `refs` marks end/while patterns, where `\N` is replaced with begin-capture text at tokenize time. `groups` is the
   * highest group the rule reads from a match.
   */
  const add = (raw: string, refs: boolean, groups = Infinity) => {
    const rewritten = rewriteEndOfString(raw)
    const withRefs = refs && hasBackReference.test(rewritten)
    const key = `${withRefs ? 1 : 0}${rewritten}`
    const known = regexByKey.get(key)
    if (known !== undefined) return read(known, groups)

    const source = withRefs
      ? rewritten.replace(backReference, (_, n: string) => String.fromCharCode(refMarker + Number(n)))
      : rewritten
    const variants = hasAnchor(source)
      ? [false, true].flatMap((g) => [false, true].map((a) => resolveAnchors(source, a, g)))
      : [source]
    const ids = variants.map((variant) => {
      try {
        return internConv(toDraft(variant))
      } catch (error) {
        failures.push({ source: raw, error: error instanceof Error ? error.message : String(error) })
        return internConv(dead())
      }
    })
    const regex: Regex = { conv: ids.every((id) => id === ids[0]) ? [ids[0]!] : ids, refs: withRefs }
    const id = regexes.push(regex) - 1
    regexByKey.set(key, id)
    return read(id, groups)
  }

  const tailOf = ({ src, led }: { src: string; led: boolean }): Tail => {
    let conv = tailBySrc.get(src)
    if (!conv) {
      tailBySrc.set(src, (conv = toConv({ src, mode: Mode.Search, set: false, fold: false })))
      convs.push(conv)
    }
    return { conv, led }
  }

  const split = () => {
    convs.slice().forEach((conv, id) => {
      const parts = splitOf(conv, reads[id] ?? 0)
      if (!parts) return
      conv.src = parts.head
      conv.eats = parts.eats
      conv.tails = parts.tails.map(tailOf)
    })
    return convs
  }

  return { add, split, regexes, convs, failures }
}

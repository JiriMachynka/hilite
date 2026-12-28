import { Chars, KINDS } from '@hilite/core/format'
import type { CharSet, Conv } from '@hilite/core/format'

/** One bit per ASCII code, then one for every other character, then one for the edge of the text. */
type Bits = bigint

/** What the text around the start of a match looks like: the character before it and its first one. */
interface Entry {
  before: Bits
  first: Bits
}

/** Narrows what may follow into what may come before it, so a sequence is a chain applied from its end. */
type Step = (next: Entry) => Entry

const OTHER = 1n << 128n
const EDGE = 1n << 129n
const ANY = (1n << 130n) - 1n
const OPEN: Entry = { before: ANY, first: ANY }
const DEAD: Entry = { before: 0n, first: 0n }

const settle = (entry: Entry) => (entry.before && entry.first ? entry : DEAD)
const either = (a: Entry, b: Entry): Entry => ({ before: a.before | b.before, first: a.first | b.first })
const both = (a: Entry, b: Entry) => settle({ before: a.before & b.before, first: a.first & b.first })
const same = (a: Entry, b: Entry) => a.before === b.before && a.first === b.first

const ascii = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code))
// Low surrogates come before high ones, so no two of them join into a pair.
const others = (() => {
  const parts: string[] = []
  const add = (from: number, to: number) => {
    for (let code = from; code <= to; code++) parts.push(String.fromCodePoint(code))
  }
  add(0x80, 0xd7ff)
  add(0xdc00, 0xdfff)
  add(0xd800, 0xdbff)
  add(0xe000, 0x10ffff)
  return parts.join('')
})()

/** What is left once some characters are ruled out. `OTHER` stands for many, so ruling out a few keeps it. */
const without = (chars: Bits) => ANY & ~(chars & ~OTHER)

const known = new Map<string, Bits>()

/** The characters one atom such as `a`, `\s` or `[^"]` matches, by asking the regex engine. */
export const charsOf = (atom: string, flags: string) => {
  const literal = /^\\?([^\w\s\\.]|(?<!\\)\w)$/.exec(atom)?.[1]
  if (literal && literal < '\x80' && !flags.includes('i')) return 1n << BigInt(literal.charCodeAt(0))
  const key = `${flags}/${atom}`
  let chars = known.get(key)
  if (chars === undefined) {
    const re = new RegExp(atom, flags)
    chars = re.test(others) ? OTHER : 0n
    ascii.forEach((ch, code) => {
      if (re.test(ch)) chars! |= 1n << BigInt(code)
    })
    known.set(key, chars)
  }
  return chars
}

const wordChars = ascii.reduce((set, ch, code) => (/\w/.test(ch) ? set | (1n << BigInt(code)) : set), 0n)

const take =
  (chars: Bits): Step =>
  (next) =>
    settle({ before: ANY, first: chars & next.before })

const boundary =
  (inside: boolean, fold: boolean): Step =>
  (next) => {
    // Case folding makes the long s and the Kelvin sign word characters.
    const word = fold ? wordChars | OTHER : wordChars
    const from = (before: Bits, first: Bits) => both({ before, first }, next)
    const out = without(word)
    return inside ? either(from(word, word), from(out, out)) : either(from(out, word), from(word, out))
  }

const chain =
  (steps: Step[]): Step =>
  (next) =>
    steps.reduceRight((entry, step) => step(entry), next)

const repeat = (step: Step, min: number, max: number): Step => {
  const optional: Step = (next) => {
    let entry = next
    for (;;) {
      const wider = either(entry, step(entry))
      if (same(wider, entry)) return entry
      entry = wider
    }
  }
  // Only the character before and the first one are tracked, so two passes say all there is to say.
  const required = chain(Array.from({ length: Math.min(min, 2) }, () => step))
  return max > min || min > 2 ? chain([required, optional]) : required
}

interface Parsed {
  step: Step
  /** What a match ends with, read from behind. The edge counts when `^` is what it ends on. */
  last: Bits
  empty: boolean
  /** The alternatives that are one character and nothing else: all a negative lookaround can rule out. */
  ahead: Bits
  behind: Bits
  /** Characters of which every match has at least one from its start on. All of them when nothing is certain. */
  needs: Bits
  eats: Bits
}

// Roughly how often a character turns up in source code. The rarer the needed characters, the more lines rule it out.
const frequency = Array.from({ length: 130 }, (_, code) => {
  const ch = String.fromCharCode(code)
  return code > 127 || ch === ' ' || ch === '\n' ? 20 : /[a-z]/.test(ch) ? 4 : /[\w.,;()=]/.test(ch) ? 2 : 1
})
const weights = new Map<Bits, number>()
const weightOf = (bits: Bits) => {
  let weight = weights.get(bits)
  if (weight === undefined) {
    weight = frequency.reduce((sum, value, code) => ((bits >> BigInt(code)) & 1n ? sum + value : sum), 0)
    weights.set(bits, weight)
  }
  return weight
}
const rarest = (parts: Parsed[]) =>
  parts.reduce((best, { needs }) => (weightOf(needs) < weightOf(best) ? needs : best), ANY)

/** Longer lists rarely rule anything out. */
const LATER_LIMIT = 3

export const toSet = (bits: Bits) => {
  const set = new Uint8Array(Chars.Count)
  KINDS.forEach((kind, code) => {
    if ((bits >> BigInt(code)) & 1n) set[kind] = 1
  })
  if (bits & OTHER) set[Chars.Other] = 1
  if (bits & EDGE) set[Chars.Edge] = 1
  return set
}

// Begin-capture text goes here at run time.
export const placeholder = /[\uE000-\uE0FF]/

/** Where a match can start. It may allow too much, never too little. */
export const entryOf = ({
  src,
  set,
  fold,
}: Pick<Conv, 'src' | 'set' | 'fold'>): Pick<Conv, 'before' | 'first' | 'later'> & { eats: CharSet } => {
  const flags = `${fold ? 'i' : ''}${set ? 'v' : 'u'}`
  let at = 0

  const classEnd = () => {
    let depth = 0
    for (let i = at; ; i++) {
      if (src[i] === '\\') i++
      else if (src[i] === '[') depth = set ? depth + 1 : 1
      else if (src[i] === ']' && --depth === 0) return i + 1
    }
  }
  const one = (atom: string): Parsed => {
    const chars = charsOf(atom, flags)
    return { step: take(chars), last: chars, empty: false, ahead: chars, behind: chars, needs: chars, eats: chars }
  }
  const zero = (step: Step): Parsed => ({ step, last: 0n, empty: true, ahead: 0n, behind: 0n, needs: ANY, eats: 0n })
  const unknown: Parsed = { step: () => OPEN, last: ANY, empty: true, ahead: 0n, behind: 0n, needs: ANY, eats: ANY }

  const atom = (): Parsed => {
    const ch = src[at]!
    // An empty negative lookahead is how a pattern that can never match is written.
    if (src.startsWith('(?!)', at)) {
      at += 4
      return zero(() => DEAD)
    }
    if (ch === '(') {
      const [open] = /^\((?:\?(?:<?[=!]|:|<[^>]*>))?/.exec(src.slice(at))!
      if (open === '(' && src[at + 1] === '?') throw new Error(`unexpected group in ${src}`)
      at += open.length
      const inner = choice()
      at++
      if (open === '(?=') return { ...zero((next) => both(inner.step(OPEN), next)), needs: inner.needs }
      if (open === '(?!') return zero((next) => both({ ...OPEN, first: without(inner.ahead) }, next))
      if (open === '(?<=') return zero((next) => (inner.empty ? next : both({ ...OPEN, before: inner.last }, next)))
      if (open === '(?<!') return zero((next) => both({ ...OPEN, before: without(inner.behind) }, next))
      return inner
    }
    if (ch === '[') {
      const end = classEnd()
      const text = src.slice(at, end)
      at = end
      return placeholder.test(text) ? unknown : one(text)
    }
    if (ch === '^') {
      at++
      return { ...zero((next) => both({ ...OPEN, before: EDGE }, next)), last: EDGE, empty: false, behind: EDGE }
    }
    if (ch === '$') {
      at++
      return { ...zero((next) => both({ ...OPEN, first: EDGE }, next)), ahead: EDGE }
    }
    if (ch === '\\') {
      const [text] =
        /^\\(?:[pP]\{[^}]*\}|u\{[^}]*\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|c[A-Za-z]|[1-9]\d*|k<[^>]*>|[^])/.exec(
          src.slice(at),
        )!
      at += text.length
      if (/^\\(?:[1-9]|k<)/.test(text)) return unknown
      if (text === '\\b' || text === '\\B') return zero(boundary(text === '\\B', fold))
      return one(text)
    }
    const text = String.fromCodePoint(src.codePointAt(at)!)
    at += text.length
    return placeholder.test(text) ? unknown : one(text)
  }

  const sequence = (): Parsed => {
    const parts: Parsed[] = []
    while (at < src.length && src[at] !== '|' && src[at] !== ')') {
      let part = atom()
      const count = /^(?:([*+?])|\{(\d+)(?:(,)(\d*))?\})\??/.exec(src.slice(at))
      if (count) {
        at += count[0].length
        const min = count[1] ? (count[1] === '+' ? 1 : 0) : Number(count[2])
        const max = count[1]
          ? count[1] === '?'
            ? 1
            : Infinity
          : count[4]
            ? Number(count[4])
            : count[3]
              ? Infinity
              : min
        part = {
          ...part,
          step: repeat(part.step, min, max),
          empty: part.empty || min === 0,
          ahead: 0n,
          behind: 0n,
          needs: min === 0 ? ANY : part.needs,
        }
      }
      parts.push(part)
    }
    if (parts.length === 1) return parts[0]!
    let last = 0n
    let empty = true
    for (const part of parts.toReversed()) {
      last |= part.last
      if (!part.empty) {
        empty = false
        break
      }
    }
    return {
      step: chain(parts.map((part) => part.step)),
      last,
      empty,
      ahead: 0n,
      behind: 0n,
      needs: rarest(parts),
      eats: parts.reduce((chars, part) => chars | part.eats, 0n),
    }
  }

  const choice = (): Parsed => {
    const options = [sequence()]
    while (src[at] === '|') {
      at++
      options.push(sequence())
    }
    if (options.length === 1) return options[0]!
    return {
      step: (next) => options.reduce((entry, option) => either(entry, option.step(next)), DEAD),
      last: options.reduce((chars, option) => chars | option.last, 0n),
      empty: options.some((option) => option.empty),
      ahead: options.reduce((chars, option) => chars | option.ahead, 0n),
      behind: options.reduce((chars, option) => chars | option.behind, 0n),
      needs: options.reduce((chars, option) => chars | option.needs, 0n),
      eats: options.reduce((chars, option) => chars | option.eats, 0n),
    }
  }

  const whole = choice()
  if (at !== src.length) throw new Error(`could not read ${src}`)
  const { before, first } = whole.step(OPEN)
  const later = [...toSet(whole.needs).entries()].flatMap(([kind, on]) => (on ? [kind] : []))
  return {
    before: toSet(before),
    first: toSet(first),
    // Characters the start already has to have add nothing.
    later: later.length > LATER_LIMIT || whole.needs === first ? [] : later,
    eats: toSet(whole.eats),
  }
}

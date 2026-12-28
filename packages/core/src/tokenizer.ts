import { Chars, Kind, KINDS, Mode, RULE_STRIDE, SPACE, Slot, refersBack } from './format.ts'
import type { Conv, Lang, LangHead, Regex } from './format.ts'
import { parseSelector } from './selector.ts'
import { emptyScope, pushScope, scopeName } from './scopes.ts'
import type { Scope } from './scopes.ts'

export interface Token {
  start: number
  end: number
  /** Scope string ids, outermost first. Shared between tokens, do not mutate. */
  scopeIds: number[]
}

export interface Registry {
  langs: Map<string, Source>
}

export interface Source {
  head: LangHead
  body: () => Lang
}

/** A language as seen from one root grammar: `$base` and rule caches belong to that root. */
export interface Linked {
  lang: Lang
  grammar: Grammar
  rules: (Rule | undefined)[]
}

export interface Rule {
  linked: Linked
  id: number
  kind: Kind
  name: string | null
  contentName: string | null
  nameDynamic: boolean
  contentDynamic: boolean
  regex: Regex | null
  regex2: Regex | null
  applyEndPatternLast: boolean
  caps?: (CapRule | null)[]
  caps2?: (CapRule | null)[]
  /** Child patterns and the end or while pattern, by which of `\A` and `\G` may match. */
  bulks: Bulk[]
  edges: Alt[]
  /** Edges with begin-capture text filled in, by that text. */
  filled?: Map<string, Alt[]>
}

/** What one capture group does: scope names and, optionally, a rule to run over the captured text. */
export interface CapRule {
  linked: Linked
  name: string | null
  contentName: string | null
  nameDynamic: boolean
  contentDynamic: boolean
  retokenize: number
  rule?: Rule | null
}

export interface Frame {
  parent: Frame | null
  rule: Rule
  enterPos: number
  anchorPos: number
  capturedEOL: boolean
  /** End or while patterns, by the same anchors as `Rule.edges`; the frame's own when begin-capture text goes into them. */
  edges: Alt[]
  endValues: string[] | null
  nameScopes: Scope
  contentScopes: Scope
}

export interface Injection {
  matches: (scopes: string[]) => boolean
  rule: Rule
  priority: number
}

export interface Grammar {
  registry: Registry
  /** Set once the root language is linked; `$base` rules read it lazily. */
  root: Rule | null
  injections: Injection[]
  /** The injections that apply in a scope. */
  active: WeakMap<Scope, Injection[]>
  linked: Map<string, Linked>
  bulks: Map<string, Bulk>
  regexes: Map<Conv, Compiled>
  memo: Map<Frame | null, Memo>
  warmed: number
}

// Capture indices are flat [start0, end0, start1, end1, ...] with -1 for groups that did not take part.
type Indices = number[]

/**
 * A pattern's regexes, compiled when first needed and shared by every rule that uses it. Bit 0 asks for the position of
 * each group, which costs more, and bit 1 is for lines that are all ASCII.
 */
type Compiled = (RegExp | undefined)[]

interface Alt {
  /** Null for an end or while pattern. */
  rule: Rule | null
  conv: Conv
  captures: boolean
  regexes: Compiled
  led?: boolean
  tails?: Alt[]
  whole?: Alt
}

/** The child patterns of a rule. Rules with the same children share one. */
interface Bulk {
  alts: Alt[]
  /** The patterns that can start with a kind of character, then those that can also follow another, filled in as they turn up. */
  starting: (Start | undefined)[]
}

interface Start {
  alts: Alt[]
  after: (Alt[] | undefined)[]
}

interface Hit {
  alt: Alt
  indices: Indices
}

export const createRegistry = (): Registry => ({ langs: new Map() })

export const addLang = (registry: Registry, lang: Lang) => {
  registry.langs.set(lang.scope, { head: lang, body: () => lang })
}

const linkOf = (grammar: Grammar, scope: string) => {
  let linked = grammar.linked.get(scope)
  if (!linked) {
    const source = grammar.registry.langs.get(scope)
    if (!source) return undefined
    grammar.linked.set(scope, (linked = { lang: source.body(), grammar, rules: [] }))
  }
  return linked
}

const dynamicName = /\$(\d+)|\$\{(\d+):\/(downcase|upcase)\}/g

const isDynamic = (text: string | null) => text !== null && /\$\d|\$\{\d/.test(text)

const ruleAt = (linked: Linked, id: number): Rule | undefined => {
  if (id < 0) {
    const [scope, name] = linked.lang.externals[-id - 1]!
    if (scope === '$base') return linked.grammar.root ?? undefined
    const target = linkOf(linked.grammar, scope)
    const targetId = target?.lang.exports[name]
    return targetId ? ruleAt(target!, targetId) : undefined
  }
  const known = linked.rules[id]
  if (known) return known
  const { lang } = linked
  const slot = (s: Slot) => lang.rules[id * RULE_STRIDE + s]!
  const kind: Kind = slot(Slot.Kind)
  const name = slot(Slot.Name) ? lang.names[slot(Slot.Name) - 1]! : null
  const contentName = slot(Slot.ContentName) ? lang.names[slot(Slot.ContentName) - 1]! : null
  return (linked.rules[id] = {
    linked,
    id,
    kind,
    name,
    contentName,
    nameDynamic: isDynamic(name),
    contentDynamic: isDynamic(contentName),
    regex: slot(Slot.Regex) ? lang.regexes[slot(Slot.Regex)]! : null,
    regex2: slot(Slot.Regex2) ? lang.regexes[slot(Slot.Regex2)]! : null,
    applyEndPatternLast: Boolean(slot(Slot.Patterns) & 1),
    bulks: [],
    edges: [],
  })
}

const slotOf = (rule: Rule, slot: Slot) => rule.linked.lang.rules[rule.id * RULE_STRIDE + slot]!

const captureTable = (rule: Rule, slot: Slot.Caps | Slot.Caps2): (CapRule | null)[] =>
  rule.linked.lang.caps[slotOf(rule, slot)]!.map((cap) => {
    if (!cap) return null
    const name = cap[0] ? rule.linked.lang.names[cap[0] - 1]! : null
    const contentName = cap[1] ? rule.linked.lang.names[cap[1] - 1]! : null
    return {
      linked: rule.linked,
      name,
      contentName,
      nameDynamic: isDynamic(name),
      contentDynamic: isDynamic(contentName),
      retokenize: cap[2],
    }
  })

const retokenizeOf = (capture: CapRule) => {
  if (capture.rule === undefined)
    capture.rule = capture.retokenize ? (ruleAt(capture.linked, capture.retokenize) ?? null) : null
  return capture.rule
}

const collect = (rule: Rule, out: Rule[], seen: Set<Rule>) => {
  if (seen.has(rule)) return
  seen.add(rule)
  if (rule.kind === Kind.Include) {
    for (const id of rule.linked.lang.lists[slotOf(rule, Slot.Patterns) >> 1]!) {
      const child = ruleAt(rule.linked, id)
      if (child) collect(child, out, seen)
    }
  } else out.push(rule)
}

const leavesOf = (owner: Rule) => {
  if (owner.kind === Kind.Match) return [owner]
  const out: Rule[] = []
  const seen = new Set<Rule>()
  for (const id of owner.linked.lang.lists[slotOf(owner, Slot.Patterns) >> 1]!) {
    const child = ruleAt(owner.linked, id)
    if (child) collect(child, out, seen)
  }
  return out
}

const hasEntries = (table: (CapRule | null)[]) => table.some(Boolean)

/** `anchors` is `allowA | allowG << 1`: whether `\A` and `\G` can match at this position. */
const convOf = (regex: Regex, linked: Linked, anchors: number) =>
  linked.lang.convs[regex.conv.length === 1 ? regex.conv[0]! : regex.conv[anchors]!]!

const escapeText = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/-/g, '\\x2d')

const fill = (conv: Conv, values: string[]): Conv => ({
  ...conv,
  src: conv.src.replace(/[\uE000-\uE0FF]/g, (ch) => escapeText(values[ch.charCodeAt(0) - 0xe000] ?? '')),
})

const toIndices = (found: RegExpIndicesArray, conv: Conv, shift: number): Indices => {
  const out: Indices = []
  const group = (raw: number) => {
    const span = found[raw]
    out.push(span ? span[0] + shift : -1, span ? span[1] + shift : -1)
  }
  if (!conv.map) for (let i = 0; i < found.length; i++) group(i)
  else {
    group(0)
    for (const raws of conv.map) {
      let chosen = raws[0]!
      for (const raw of raws) if (found[raw]) chosen = raw
      group(chosen)
    }
  }
  return out
}

const wholeOf = (conv: Conv): Conv => ({
  ...conv,
  src: `${conv.src}(?=${conv.tails!.map((tail) => (tail.led ? SPACE : '') + tail.conv.src).join('|')})`,
  tails: undefined,
})

const altOf = (grammar: Grammar, rule: Rule | null, conv: Conv, captures: boolean): Alt => {
  let regexes = grammar.regexes.get(conv)
  if (!regexes) grammar.regexes.set(conv, (regexes = []))
  const alt: Alt = { rule, conv, captures, regexes }
  if (conv.tails) {
    alt.tails = conv.tails.map((tail) => ({ ...altOf(grammar, null, tail.conv, false), led: tail.led }))
    alt.whole = altOf(grammar, rule, (conv.whole ??= wholeOf(conv)), captures)
  }
  return alt
}

const asciiText = String.fromCharCode(...Array(128).keys())
const asciiParts = new Map<string, string>()

/** The ASCII characters of a property such as `\p{Alpha}`, written as ranges for use inside a class. */
const asciiPart = (property: string, flags: string) => {
  const key = flags + property
  let ranges = asciiParts.get(key)
  if (ranges === undefined) {
    const code = (ch: string) => `\\x${ch.charCodeAt(0).toString(16).padStart(2, '0')}`
    const runs = asciiText.match(new RegExp(`${property}+`, `g${flags}`))
    // With none, a character the line cannot contain keeps the class from becoming empty.
    ranges = runs ? runs.map((run) => `${code(run[0]!)}-${code(run[run.length - 1]!)}`).join('') : '\\x80'
    asciiParts.set(key, ranges)
  }
  return ranges
}

// These mean something else without the `u` flag, or can match ASCII letters only through its case folding.
const needsUnicode = /\\u\{|[\ud800-\udfff]/
const foldsUnicode = /[^\0-\x7f]|\\u|\\x[89a-f]/i

/** Unicode classes take most of the time to compile a pattern, and on an ASCII line their ASCII part says the same. */
const compile = ({ src, fold, set }: Conv, captures: boolean, ascii: boolean) => {
  const flags = captures ? 'dy' : 'y'
  if (!captures && !refersBack.test(src))
    src = src.replace(/\\[^]|\[(?:\\[^]|[^\]])*\]|\((?!\?)/g, (part) => (part === '(' ? '(?:' : part))
  const unicode = `${fold ? 'i' : ''}${set ? 'v' : 'u'}`
  if (!ascii || (!set && (fold ? foldsUnicode : needsUnicode).test(src))) return new RegExp(src, flags + unicode)
  let inClass = false
  const plain = set ? src.replace(/\[\^\\x00-\\x7F\]/gi, '[\\x80]') : src
  const short = plain.replace(/\\[pP]\{[^}]*\}|\\[^]|[[\]]/g, (part) => {
    if (part.length > 2) return inClass && !set ? asciiPart(part, unicode) : `[${asciiPart(part, unicode)}]`
    if (part.length === 1) inClass = part === '[' || (inClass && part !== ']')
    return part
  })
  return new RegExp(short, set ? flags + unicode : fold ? `${flags}i` : flags)
}

const regexOf = ({ conv, regexes, captures }: Alt, ascii: boolean) => {
  const kind = captures ? 1 : 0
  // The full version works on any line, so an ASCII line uses it when it is there already.
  return (regexes[ascii ? kind + 2 : kind] ??= (ascii && regexes[kind]) || compile(conv, captures, ascii))
}

const space = new RegExp(SPACE, 'uy')

const follows = (tails: Alt[], line: Line, at: number) => {
  space.lastIndex = at
  space.test(line.text)
  const spaced = space.lastIndex
  for (const tail of tails) {
    const from = tail.led ? spaced : at
    if (!tail.conv.first[line.kinds[from + 1]!]) continue
    const re = regexOf(tail, line.ascii)
    re.lastIndex = from
    if (re.test(line.text)) return true
  }
  return false
}

/** Runs a pattern at exactly `at`. `from` is where the search began, which is what `\G` refers to. */
const runAt = (alt: Alt, line: Line, at: number, from: number): Indices | null => {
  const { conv, captures, tails, whole } = alt
  if (whole?.regexes.length) return runAt(whole, line, at, from)
  let { text } = line
  let shift = 0
  if (conv.mode !== Mode.Search) {
    if (conv.mode === Mode.Clip) {
      text = text.slice(from)
      at -= from
      shift = from
    } else if (at !== from) return null
  }
  const re = regexOf(alt, line.ascii)
  re.lastIndex = at
  const found = captures ? re.exec(text) : re.test(text)
  if (!found) return null
  const end = re.lastIndex
  if (tails && !follows(tails, line, end))
    return conv.eats![line.kinds[end + 1]!] ? runAt(whole!, line, at, from) : null
  return found === true ? [at + shift, end + shift] : toIndices(found.indices!, conv, shift)
}

const none: Alt[] = []

interface Line {
  text: string
  /** The kind of every character, shifted by one so both edges of the text have a place. */
  kinds: Uint8Array
  /** Where each kind comes last, to rule out patterns that need one further on. */
  last: Int32Array
  ascii: boolean
}

const lineOf = (text: string): Line => {
  const kinds = new Uint8Array(text.length + 2)
  const last = new Int32Array(Chars.Count).fill(-1)
  kinds[0] = kinds[text.length + 1] = Chars.Edge
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at)
    const kind = code < 128 ? KINDS[code]! : Chars.Other
    kinds[at + 1] = kind
    last[kind] = at
  }
  return { text, kinds, last, ascii: last[Chars.Other] === -1 }
}

const isStillAhead = ({ later }: Conv, { last }: Line, at: number) => {
  for (let i = 0; i < later.length; i++) if (last[later[i]!]! >= at) return true
  return later.length === 0
}

const startsAt = (bulk: Bulk, previous: number, kind: number) => {
  const start = (bulk.starting[kind] ??= { alts: bulk.alts.filter((alt) => alt.conv.first[kind]), after: [] })
  return (start.after[previous] ??= start.alts.filter((alt) => alt.conv.before[previous]))
}

/**
 * The earliest match from `from` up to `limit`, and the first listed pattern among equals. Nearly every pattern can be
 * ruled out by the characters around a position, so few regexes run at all.
 */
const scan = (
  bulk: Bulk | null,
  edge: Alt | null,
  edgeLast: boolean,
  line: Line,
  from: number,
  limit: number,
): Hit | null => {
  const { kinds } = line
  let previous = kinds[from]!
  for (let at = from; at <= limit; at++) {
    const kind = kinds[at + 1]!
    const alts = bulk ? startsAt(bulk, previous, kind) : none
    const count = alts.length
    const edgeFits =
      edge !== null &&
      edge.conv.first[kind] === 1 &&
      edge.conv.before[previous] === 1 &&
      isStillAhead(edge.conv, line, at)
    if (count > 0 || edgeFits) {
      const edgeAt = edgeFits ? (edgeLast ? count : 0) : -1
      for (let i = 0; i <= count; i++) {
        if (i === edgeAt) {
          const indices = runAt(edge!, line, at, from)
          if (indices) return { alt: edge!, indices }
        }
        if (i === count) break
        const alt = alts[i]!
        if (!isStillAhead(alt.conv, line, at)) continue
        const indices = runAt(alt, line, at, from)
        if (indices) return { alt, indices }
      }
    }
    previous = kind
  }
  return null
}

const beginOf = (grammar: Grammar, leaf: Rule, anchors: number) => {
  leaf.caps ??= captureTable(leaf, Slot.Caps)
  const captures = hasEntries(leaf.caps) || leaf.nameDynamic || leaf.contentDynamic || Boolean(leaf.regex2?.refs)
  return altOf(grammar, leaf, convOf(leaf.regex!, leaf.linked, anchors), captures)
}

const bulkFor = (grammar: Grammar, owner: Rule, anchors: number) => {
  const leaves = leavesOf(owner)
  const key = `${anchors}${leaves.map((leaf) => `${leaf.linked.lang.scope}:${leaf.id}`).join()}`
  let bulk = grammar.bulks.get(key)
  if (!bulk) {
    const alts = leaves.filter((leaf) => leaf.regex).map((leaf) => beginOf(grammar, leaf, anchors))
    grammar.bulks.set(key, (bulk = { alts, starting: [] }))
  }
  return bulk
}

const edgeFor = (grammar: Grammar, rule: Rule, edges: Alt[], values: string[] | null, anchors: number) => {
  const known = edges[anchors]
  if (known) return known
  rule.caps2 ??= captureTable(rule, Slot.Caps2)
  const conv = convOf(rule.regex2!, rule.linked, anchors)
  const captures = hasEntries(rule.caps2)
  // A filled pattern keeps its regexes to itself: in the grammar's map they would outlive `filledEdges` clearing them.
  return (edges[anchors] = values
    ? { rule: null, conv: fill(conv, values), captures, regexes: [] }
    : altOf(grammar, null, conv, captures))
}

const filledEdges = (rule: Rule, values: string[]) => {
  const filled = (rule.filled ??= new Map())
  const key = values.join('\0')
  let edges = filled.get(key)
  if (!edges) {
    // The captured text is unbounded, so start over rather than grow forever.
    if (filled.size >= 64) {
      filled.clear()
      rule.linked.grammar.memo.clear()
    }
    filled.set(key, (edges = []))
  }
  return edges
}

const interpolate = (template: string, text: string, indices: Indices) =>
  template.replace(
    dynamicName,
    (all, plain: string | undefined, braced: string | undefined, command: string | undefined) => {
      const n = Number(plain ?? braced)
      const start = indices[2 * n]
      if (start === undefined) return all
      // A group that did not take part counts as empty, like a zero-width capture.
      let value = start < 0 ? '' : text.slice(start, indices[2 * n + 1])
      while (value[0] === '.') value = value.slice(1)
      return command === 'downcase' ? value.toLowerCase() : command === 'upcase' ? value.toUpperCase() : value
    },
  )

const nameOf = (name: string | null, dynamic: boolean, text: string | null, indices: Indices | null) =>
  dynamic && name && text !== null && indices ? interpolate(name, text, indices) : name

const frame = (
  parent: Frame | null,
  rule: Rule,
  enterPos: number,
  anchorPos: number,
  capturedEOL: boolean,
  nameScopes: Scope,
  contentScopes: Scope,
): Frame => ({
  parent,
  rule,
  enterPos,
  anchorPos,
  capturedEOL,
  edges: rule.edges,
  endValues: null,
  nameScopes,
  contentScopes,
})

const withContent = (f: Frame, contentScopes: Scope): Frame =>
  f.contentScopes === contentScopes ? f : { ...f, contentScopes }

const hasSameRuleAs = (f: Frame, other: Frame) => {
  for (let el: Frame | null = f; el && el.enterPos === other.enterPos; el = el.parent)
    if (el.rule === other.rule) return true
  return false
}

// Every scope stack lists all of its scopes, so memory grows with the square of this. Code does not nest anywhere near
// this deep; a line of 20,000 opening braces does, and would use up the heap before the time limit. It counts scopes
// rather than open rules, since a few grammars leave rules open for the rest of the file.
const MAX_SCOPES = 2500

interface LineTokens {
  list: Token[]
  last: number
}

const produce = (out: LineTokens, scope: Scope, end: number) => {
  if (out.last >= end) return
  out.list.push({ start: out.last, end, scopeIds: scope.ids })
  out.last = end
}

const handleCaptures = (
  grammar: Grammar,
  text: string,
  isFirstLine: boolean,
  stack: Frame,
  out: LineTokens,
  captures: (CapRule | null)[],
  indices: Indices,
) => {
  if (captures.length === 0) return
  const len = Math.min(captures.length, indices.length >> 1)
  const local: { scopes: Scope; end: number }[] = []
  const maxEnd = indices[1]!
  for (let i = 0; i < len; i++) {
    const capture = captures[i]
    if (!capture) continue
    const start = indices[2 * i]!
    const end = indices[2 * i + 1]!
    if (end - start <= 0) continue
    if (start > maxEnd) break
    while (local.length > 0 && local[local.length - 1]!.end <= start) {
      const top = local.pop()!
      produce(out, top.scopes, top.end)
    }
    if (local.length > 0) produce(out, local[local.length - 1]!.scopes, start)
    else produce(out, stack.contentScopes, start)

    const retokenize = retokenizeOf(capture)
    if (retokenize) {
      const nameScopes = pushScope(
        stack.contentScopes,
        nameOf(capture.name, capture.nameDynamic, text, indices),
        capture.nameDynamic,
      )
      const contentScopes = pushScope(
        nameScopes,
        nameOf(capture.contentName, capture.contentDynamic, text, indices),
        capture.contentDynamic,
      )
      const clone = frame(stack, retokenize, start, -1, false, nameScopes, contentScopes)
      tokenizeString(grammar, text.slice(0, end), isFirstLine && start === 0, start, clone, out, false, 0)
      continue
    }
    const name = nameOf(capture.name, capture.nameDynamic, text, indices)
    if (name !== null) {
      const base = local.length > 0 ? local[local.length - 1]!.scopes : stack.contentScopes
      local.push({ scopes: pushScope(base, name, capture.nameDynamic), end })
    }
  }
  while (local.length > 0) {
    const top = local.pop()!
    produce(out, top.scopes, top.end)
  }
}

/** The next match among the children of the current rule, its end pattern, and the injections that apply here. */
const matchNext = (grammar: Grammar, line: Line, isFirstLine: boolean, pos: number, stack: Frame, anchor: number) => {
  const { rule } = stack
  const anchors = (isFirstLine ? 1 : 0) + (pos === anchor ? 2 : 0)
  const find = (owner: Rule, edges: Alt[], values: string[] | null, until: number): Hit | null =>
    scan(
      (owner.bulks[anchors] ??= bulkFor(grammar, owner, anchors)),
      owner.kind === Kind.BeginEnd ? edgeFor(grammar, owner, edges, values, anchors) : null,
      owner.applyEndPatternLast,
      line,
      pos,
      until,
    )
  let best = find(rule, stack.edges, stack.endValues, line.text.length)
  if (grammar.injections.length === 0) return best
  let active = grammar.active.get(stack.contentScopes)
  if (!active) {
    const scopes = stack.contentScopes.ids.map(scopeName)
    grammar.active.set(
      stack.contentScopes,
      (active = grammar.injections.filter((injection) => injection.matches(scopes))),
    )
  }
  // An injection has to start before what was found so far; `L:` ones also win a tie with the rule itself.
  const own = best ? best.indices[0]! : Infinity
  let limit = own
  for (const { rule: injected, priority } of active) {
    const hit = find(injected, injected.edges, null, Math.min(limit, priority === -1 ? own : own - 1, line.text.length))
    if (!hit) continue
    best = hit
    limit = hit.indices[0]! - 1
  }
  return best
}

const checkWhileConditions = (
  grammar: Grammar,
  line: Line,
  isFirstLine: boolean,
  pos: number,
  stack: Frame,
  out: LineTokens,
) => {
  const { text } = line
  let anchor = stack.capturedEOL ? 0 : -1
  const whiles: Frame[] = []
  for (let node: Frame | null = stack; node; node = node.parent)
    if (node.rule.kind === Kind.BeginWhile) whiles.push(node)
  for (let node = whiles.pop(); node; node = whiles.pop()) {
    const edge = edgeFor(
      grammar,
      node.rule,
      node.edges,
      node.endValues,
      (isFirstLine ? 1 : 0) + (pos === anchor ? 2 : 0),
    )
    const hit = scan(null, edge, false, line, pos, line.text.length)
    if (!hit) {
      stack = node.parent!
      break
    }
    const { indices } = hit
    produce(out, node.contentScopes, indices[0]!)
    if (edge.captures) handleCaptures(grammar, text, isFirstLine, node, out, node.rule.caps2!, indices)
    produce(out, node.contentScopes, indices[1]!)
    anchor = indices[1]!
    if (indices[1]! > pos) {
      pos = indices[1]!
      isFirstLine = false
    }
  }
  return { stack, pos, anchor, isFirstLine }
}

const tokenizeString = (
  grammar: Grammar,
  text: string,
  isFirstLine: boolean,
  pos: number,
  stack: Frame,
  out: LineTokens,
  checkWhile: boolean,
  deadline: number,
) => {
  const lineLength = text.length
  const line = lineOf(text)
  let anchor = -1
  if (checkWhile) {
    const checked = checkWhileConditions(grammar, line, isFirstLine, pos, stack, out)
    stack = checked.stack
    pos = checked.pos
    isFirstLine = checked.isFirstLine
    anchor = checked.anchor
  }

  for (let steps = 1; ; steps++) {
    // A hostile line can make every step slower than the last, so give up on the rest of it once the time is spent.
    if (deadline && (steps & 31) === 0 && performance.now() > deadline) {
      produce(out, stack.contentScopes, lineLength)
      return stack
    }
    const hit = matchNext(grammar, line, isFirstLine, pos, stack, anchor)
    if (!hit) {
      produce(out, stack.contentScopes, lineLength)
      return stack
    }
    const { alt, indices } = hit
    const matchStart = indices[0]!
    const matchEnd = indices[1]!
    const advanced = matchEnd > pos

    if (!alt.rule) {
      const popped = stack.rule
      produce(out, stack.contentScopes, matchStart)
      stack = withContent(stack, stack.nameScopes)
      popped.caps2 ??= captureTable(popped, Slot.Caps2)
      if (alt.captures) handleCaptures(grammar, text, isFirstLine, stack, out, popped.caps2, indices)
      produce(out, stack.contentScopes, matchEnd)
      const old = stack
      stack = stack.parent!
      anchor = old.anchorPos
      if (!advanced && old.enterPos === pos) {
        // The grammar pushed and popped a rule without moving; stop instead of looping forever.
        stack = old
        produce(out, stack.contentScopes, lineLength)
        return stack
      }
    } else {
      const { rule } = alt
      if (stack.contentScopes.ids.length >= MAX_SCOPES && rule.kind !== Kind.Match) {
        produce(out, stack.contentScopes, lineLength)
        return stack
      }
      produce(out, stack.contentScopes, matchStart)
      const before = stack
      const nameScopes = pushScope(
        stack.contentScopes,
        nameOf(rule.name, rule.nameDynamic, text, indices),
        rule.nameDynamic,
      )
      stack = frame(stack, rule, pos, anchor, matchEnd === lineLength, nameScopes, nameScopes)
      if (rule.kind === Kind.Match) {
        if (alt.captures) handleCaptures(grammar, text, isFirstLine, stack, out, rule.caps!, indices)
        produce(out, stack.contentScopes, matchEnd)
        stack = stack.parent!
        if (!advanced) {
          stack = stack.parent ?? stack
          produce(out, stack.contentScopes, lineLength)
          return stack
        }
      } else {
        if (alt.captures) handleCaptures(grammar, text, isFirstLine, stack, out, rule.caps!, indices)
        produce(out, stack.contentScopes, matchEnd)
        anchor = matchEnd
        const contentScopes = pushScope(
          nameScopes,
          nameOf(rule.contentName, rule.contentDynamic, text, indices),
          rule.contentDynamic,
        )
        stack = withContent(stack, contentScopes)
        if (rule.regex2?.refs) {
          const count = indices.length >> 1
          const values = Array.from({ length: count }, (_, n) =>
            indices[2 * n]! < 0 ? '' : text.slice(indices[2 * n], indices[2 * n + 1]),
          )
          stack.endValues = values
          stack.edges = filledEdges(rule, values)
        }
        if (!advanced && hasSameRuleAs(before, stack)) {
          stack = stack.parent!
          produce(out, stack.contentScopes, lineLength)
          return stack
        }
      }
    }
    if (matchEnd > pos) {
      pos = matchEnd
      isFirstLine = false
    }
  }
}

const reset = (stack: Frame) => {
  for (let el: Frame | null = stack; el; el = el.parent) {
    el.enterPos = -1
    el.anchorPos = -1
  }
}

// V8 compiles regexes to machine code in a code space of a few hundred MB that a larger heap does not enlarge, and one
// grammar can take 40 MB of it. So only the grammars tokenized most recently keep their regexes; the rest rebuild them.
const WARM_GRAMMARS = 8
const warm: Grammar[] = []

const touch = (grammar: Grammar) => {
  if (warm[warm.length - 1] === grammar) return
  const at = warm.indexOf(grammar)
  if (at !== -1) warm.splice(at, 1)
  else if (warm.length === WARM_GRAMMARS) {
    const cold = warm.shift()!
    cold.bulks.clear()
    cold.regexes.clear()
    cold.memo.clear()
    cold.warmed = 1
    for (const linked of cold.linked.values())
      for (const rule of linked.rules) {
        if (!rule) continue
        rule.bulks = []
        rule.edges = []
        rule.filled = undefined
      }
  }
  warm.push(grammar)
}

const REMEMBERED = 2_000_000
let remembered = 0

interface Memo {
  lines: Map<string, LineResult>
  kids: Frame[]
}

const memoOf = (grammar: Grammar, state: Frame | null) => {
  let memo = grammar.memo.get(state)
  if (!memo) grammar.memo.set(state, (memo = { lines: new Map(), kids: [] }))
  return memo
}

const share = (grammar: Grammar, state: Frame) => {
  const fresh: Frame[] = []
  let shared: Frame | null = state
  for (; shared && !grammar.memo.has(shared); shared = shared.parent) fresh.push(shared)
  for (let next = fresh.pop(); next; next = fresh.pop()) {
    const { rule, capturedEOL, nameScopes, contentScopes } = next
    const values = next.endValues?.join('\0')
    const { kids } = memoOf(grammar, shared)
    let kid = kids.find(
      (k) =>
        k.rule === rule &&
        k.capturedEOL === capturedEOL &&
        k.nameScopes === nameScopes &&
        k.contentScopes === contentScopes &&
        k.endValues?.join('\0') === values,
    )
    if (!kid) {
      if (kids.length >= 64) kids.length = 0
      kids.push((kid = next))
      kid.parent = shared
    }
    shared = kid
  }
  return shared!
}

const copyOf = ({ tokens, state }: LineResult): LineResult => ({
  tokens: tokens.map(({ start, end, scopeIds }) => ({ start, end, scopeIds })),
  state,
})

export const createGrammar = (registry: Registry, scope: string): Grammar | undefined => {
  const grammar: Grammar = {
    registry,
    root: null,
    linked: new Map(),
    bulks: new Map(),
    regexes: new Map(),
    injections: [],
    active: new WeakMap(),
    memo: new Map(),
    warmed: 1,
  }
  const linked = linkOf(grammar, scope)
  const root = linked && ruleAt(linked, linked.lang.exports['']!)
  if (!linked || !root) return undefined
  grammar.root = root
  const add = (selector: string, rule: Rule) => {
    for (const { matches, priority } of parseSelector(selector)) grammar.injections.push({ matches, rule, priority })
  }
  for (const [selector, id] of linked.lang.injections) {
    const rule = ruleAt(linked, id)
    if (rule) add(selector, rule)
  }
  for (const { head: other } of registry.langs.values()) {
    if (!other.injectTo?.some((t) => scope === t || scope.startsWith(`${t}.`)) || !other.injectionSelector) continue
    const otherLinked = linkOf(grammar, other.scope)!
    const rule = ruleAt(otherLinked, other.exports['']!)
    if (rule) add(other.injectionSelector, rule)
  }
  grammar.injections.sort((a, b) => a.priority - b.priority)
  return grammar
}

const heat = (alt: Alt) => {
  if (!alt.regexes[alt.captures ? 3 : 2]) {
    const re = regexOf(alt, true)
    re.test('\n')
    re.lastIndex = 0
    re.test('\n')
  }
  alt.tails?.forEach(heat)
}

export const warmUp = (grammar: Grammar, budget: number) => {
  touch(grammar)
  const { linked } = grammar.root!
  const until = performance.now() + budget
  for (const rules = linked.lang.rules.length / RULE_STRIDE; grammar.warmed < rules; grammar.warmed++) {
    if (performance.now() > until) return false
    const rule = ruleAt(linked, grammar.warmed)!
    for (let anchors = 0; anchors < 4; anchors++) {
      if (rule.regex && anchors < rule.regex.conv.length) heat(beginOf(grammar, rule, anchors))
      if (rule.regex2 && !rule.regex2.refs) heat(edgeFor(grammar, rule, rule.edges, null, anchors))
    }
  }
  return true
}

export interface LineResult {
  tokens: Token[]
  state: Frame
}

/** `timeLimit` is in milliseconds for this one line; once it passes, the rest of the line is left with the scopes reached so far. 0 turns it off. It is only checked between regex matches, so one catastrophically backtracking match is not interrupted: run untrusted input in a worker. */
export const tokenizeLine = (grammar: Grammar, line: string, previous: Frame | null, timeLimit = 500): LineResult => {
  touch(grammar)
  const { lines } = memoOf(grammar, previous)
  const known = lines.get(line)
  if (known) return copyOf(known)
  let stack = previous
  const isFirstLine = !previous
  if (stack) reset(stack)
  else {
    const scope = pushScope(emptyScope, grammar.root!.name)
    stack = frame(null, grammar.root!, -1, -1, false, scope, scope)
  }
  const text = `${line}\n`
  const out: LineTokens = { list: [], last: 0 }
  const deadline = timeLimit > 0 ? performance.now() + timeLimit : 0
  stack = tokenizeString(grammar, text, isFirstLine, 0, stack, out, true, deadline)

  // Drop the token that only covers the appended newline and clip the rest to the real line.
  const { list } = out
  if (list.length > 0 && list[list.length - 1]!.start === line.length) list.pop()
  for (const token of list) if (token.end > line.length) token.end = line.length
  if (deadline && performance.now() > deadline) return { tokens: list, state: stack }
  const result = { tokens: list, state: share(grammar, stack) }
  lines.set(text.slice(0, -1), copyOf(result))
  remembered += line.length + 30
  for (const { scopeIds } of list) remembered += scopeIds.length + 5
  if (remembered > REMEMBERED) {
    remembered = 0
    for (const each of warm) each.memo.clear()
  }
  return result
}

export interface TokenizeOptions {
  /** Milliseconds one line may take before the rest of it is left unstyled. Default 500, 0 for no limit. */
  timeLimit?: number
  /** Lines at least this long are not tokenized and come back as one token. Default 20000, 0 for no limit. */
  maxLineLength?: number
}

/** Whole-text convenience: lines split like Shiki does, empty lines left without tokens. */
export const tokenize = (
  grammar: Grammar,
  code: string,
  { timeLimit, maxLineLength = 20_000 }: TokenizeOptions = {},
) => {
  let state: Frame | null = null
  return code.split(/\r?\n/).map((line) => {
    if (line === '') return []
    if (maxLineLength > 0 && line.length >= maxLineLength) {
      return [{ start: 0, end: line.length, scopeIds: pushScope(emptyScope, grammar.root!.name).ids }]
    }
    const result = tokenizeLine(grammar, line, state, timeLimit)
    state = result.state
    return result.tokens
  })
}

import type { Token } from '@hilite/core'
import { colorOf, fontStyles, splitLines, styleLine } from './style.ts'
import type { Styled } from './style.ts'
import { Font } from './theme.ts'
import type { Attrs, Theme } from './theme.ts'

export interface RenderToken {
  content: string
  offset: number
  /** Inline style declarations, in output order. */
  style: [string, string][]
  classes: string[]
  font: number
}

export interface RenderLine {
  classes: string[]
  tokens: RenderToken[]
}

export interface Transformer {
  /** Edit the token lists before they are turned into markup. */
  tokens?: (lines: RenderToken[][]) => void
  line?: (line: RenderLine, lineNumber: number) => void
  /** Attributes of the outer `<pre>`. */
  pre?: (attrs: Record<string, string>) => void
}

export interface HtmlOptions {
  theme?: Theme
  /** Several themes at once, e.g. `{ light, dark }`, shown through CSS variables. */
  themes?: Record<string, Theme>
  defaultColor?: string | false
  cssVariablePrefix?: string
  colorsRendering?: 'css-vars' | 'none'
  /** Emit `class="tN"` plus a stylesheet instead of inline styles. Single theme only. */
  classMode?: boolean
  tabindex?: string | false
  transformers?: Transformer[]
}

const escapeText = (text: string) => (/[&<]/.test(text) ? text.replace(/&/g, '&#x26;').replace(/</g, '&#x3C;') : text)
const escapeAttr = (text: string) => text.replace(/&/g, '&#x26;').replace(/"/g, '&#x22;')

const decorated = Font.Underline | Font.Strikethrough
const whitespace = /^\s+$/

/** Whitespace-only tokens are folded into the token after them, as Shiki does by default. */
const mergeWhitespace = (line: RenderToken[]) => {
  const out: RenderToken[] = []
  let carry = ''
  let first = 0
  line.forEach((token, index) => {
    const mergeable = !(token.font & decorated)
    if (mergeable && whitespace.test(token.content) && line[index + 1]) {
      if (carry === '') first = token.offset
      carry += token.content
    } else if (carry) {
      if (mergeable) out.push({ ...token, offset: first, content: carry + token.content })
      else out.push({ content: carry, offset: first, style: [], classes: [], font: 0 }, token)
      carry = ''
    } else out.push(token)
  })
  return out
}

const fromStyled = (token: Styled): RenderToken => {
  const style: [string, string][] = []
  if (token.color) style.push(['color', token.color])
  style.push(...fontStyles(token.font))
  return { content: token.content, offset: token.offset, style, classes: [], font: token.font }
}

const styleText = (style: [string, string][]) => style.map(([key, value]) => `${key}:${value}`).join(';')

const spanTag = (style: string) => (style ? `<span style="${escapeAttr(style)}">` : '<span>')

const openTag = (theme: Theme, attrs: Attrs) => {
  const color = colorOf(theme, attrs.fg)
  return spanTag(
    styleText([...(color ? [['color', color] satisfies [string, string]] : []), ...fontStyles(attrs.font)]),
  )
}

/** A line in one theme that nothing else wants to edit goes straight to markup: the same steps as below, in one pass. */
const plainLine = (theme: Theme, line: string, tokens: Token[]) => {
  const styled = styleLine(theme, line, tokens)
  let html = ''
  let carry = ''
  for (let i = 0; i < styled.length; i++) {
    const { content, font, attrs } = styled[i]!
    const mergeable = !(font & decorated)
    if (mergeable && i < styled.length - 1 && whitespace.test(content)) {
      carry += content
      continue
    }
    if (carry && !mergeable) {
      html += `<span>${carry}</span>`
      carry = ''
    }
    html += `${(attrs.open ??= openTag(theme, attrs))}${escapeText(carry + content)}</span>`
    carry = ''
  }
  return html
}

const COLOR_KEYS = ['color', 'background-color']

/** Several themes share one tokenization: each piece ends wherever any theme starts a new token. */
const eachPiece = (lines: Styled[][], visit: (content: string, offset: number, parts: Styled[]) => void) => {
  const index = lines.map(() => 0)
  const used = lines.map(() => 0)
  const parts = lines.map((line) => line[0]!)
  while (parts.every(Boolean)) {
    const size = Math.min(...parts.map((part, n) => part.content.length - used[n]!))
    const start = used[0]!
    visit(parts[0]!.content.slice(start, start + size), parts[0]!.offset + start, parts)
    parts.forEach((part, n) => {
      used[n]! += size
      if (used[n]! < part.content.length) return
      used[n] = 0
      parts[n] = lines[n]![++index[n]!]!
    })
  }
}

interface Tags {
  next: Map<Attrs, Tags>
  open?: string
}

const plainLines = (lines: Styled[][], tags: Tags, styleOf: (parts: Styled[]) => [string, string][]) => {
  let html = ''
  let carry = ''
  let open = ''
  eachPiece(lines, (content, _, parts) => {
    let tag = tags
    for (const { attrs } of parts) {
      let next = tag.next.get(attrs)
      if (!next) tag.next.set(attrs, (next = { next: new Map() }))
      tag = next
    }
    open = tag.open ??= spanTag(styleText(styleOf(parts)))
    carry += content
    if (whitespace.test(content)) return
    html += `${open}${escapeText(carry)}</span>`
    carry = ''
  })
  return carry ? `${html}${open}${carry}</span>` : html
}

const styleObject = (token: Styled) => {
  const style: Record<string, string> = {}
  if (token.color) style.color = token.color
  for (const [key, value] of fontStyles(token.font)) style[key] = value
  return style
}

const themeColor = (theme: Theme, which: 'fg' | 'bg') => {
  const color = which === 'fg' ? theme.data.fg : theme.data.bg
  return theme.data.replace?.[color.toLowerCase()] ?? color
}

export interface Rendered {
  html: string
  /** Present in class mode. */
  css?: string
}

export const renderHtml = (code: string, tokens: Token[][], options: HtmlOptions): Rendered => {
  const lines = splitLines(code)
  const prefix = options.cssVariablePrefix ?? '--hilite-'
  const rendering = options.colorsRendering ?? 'css-vars'
  let preClass: string
  let preStyle: string
  let renderLines: RenderToken[][] = []
  let body: string | undefined
  const transformers = options.transformers ?? []
  const direct = transformers.length === 0 && !options.classMode

  if (options.themes) {
    const defaultColor = options.defaultColor === undefined ? 'light' : options.defaultColor
    const entries = Object.entries(options.themes).filter(([, theme]) => theme)
    const has = (name: string) => entries.some(([key]) => key === name)
    if (defaultColor === 'light-dark()') {
      if (entries.length > 1 && !(has('light') && has('dark')))
        throw new Error('defaultColor "light-dark()" needs `light` and `dark` entries in `themes`')
    } else if (defaultColor && !has(defaultColor))
      throw new Error(
        `\`themes\` has no "${defaultColor}" entry for the default color; add one or set \`defaultColor\``,
      )
    entries.sort(([a], [b]) => (a === defaultColor ? -1 : b === defaultColor ? 1 : 0))
    const order = entries.map(([name]) => name)
    const keyName = (idx: number, key: string) =>
      prefix + order[idx] + (key === 'color' ? '' : key === 'background-color' ? '-bg' : `-${key}`)
    const styleOf = (parts: Styled[]) => {
      const variants = parts.map(styleObject)
      const keys = new Set(variants.flatMap((v) => Object.keys(v)))
      const merged: [string, string][] = []
      variants.forEach((variant, idx) => {
        for (const key of keys) {
          const value = variant[key] || 'inherit'
          if (idx === 0 && defaultColor && COLOR_KEYS.includes(key)) {
            if (defaultColor === 'light-dark()' && variants.length > 1) {
              const light = variants[order.indexOf('light')]![key] || 'inherit'
              const dark = variants[order.indexOf('dark')]![key] || 'inherit'
              merged.push([key, `light-dark(${light}, ${dark})`])
              if (rendering === 'css-vars') merged.push([keyName(idx, key), value])
            } else merged.push([key, value])
          } else if (rendering === 'css-vars') merged.push([keyName(idx, key), value])
        }
      })
      return merged
    }
    const styled = lines.map((line, i) =>
      entries.map(([, theme]) => (line === '' ? [] : styleLine(theme, line, tokens[i] ?? []))),
    )
    if (direct) {
      const tags: Tags = { next: new Map() }
      body = styled.map((line) => `<span class="line">${plainLines(line, tags, styleOf)}</span>`).join('\n')
    } else
      renderLines = styled.map((line) => {
        const out: RenderToken[] = []
        eachPiece(line, (content, offset, parts) => {
          out.push({ content, offset, style: styleOf(parts), classes: [], font: 0 })
        })
        return out
      })
    const rootColors = (which: 'fg' | 'bg') =>
      entries
        .map(([name, theme], idx) => {
          const value = themeColor(theme, which) || 'inherit'
          const variable = `${prefix + name}${which === 'bg' ? '-bg' : ''}:${value}`
          if (idx === 0 && defaultColor) {
            if (defaultColor === 'light-dark()' && entries.length > 1) {
              const pick = (n: string) => themeColor(options.themes![n]!, which) || 'inherit'
              return `light-dark(${pick('light')}, ${pick('dark')});${variable}`
            }
            return value
          }
          return rendering === 'css-vars' ? variable : null
        })
        .filter((part) => !!part)
        .join(';')
    const fg = rootColors('fg')
    const bg = rootColors('bg')
    preClass = `hilite hilite-themes ${entries.map(([, t]) => t.data.name).join(' ')}`
    preStyle = defaultColor ? `background-color:${bg};color:${fg}` : [fg, bg].join(';')
  } else {
    const theme = options.theme!
    if (direct)
      body = lines
        .map((line, i) => `<span class="line">${line === '' ? '' : plainLine(theme, line, tokens[i] ?? [])}</span>`)
        .join('\n')
    else
      renderLines = lines.map((line, i) => (line === '' ? [] : styleLine(theme, line, tokens[i] ?? []).map(fromStyled)))
    preClass = `hilite ${theme.data.name || ''}`
    preStyle = `background-color:${themeColor(theme, 'bg')};color:${themeColor(theme, 'fg')}`
  }

  let classes: Map<string, number> | undefined
  if (options.classMode) {
    classes = new Map()
    renderLines = renderLines.map((line) =>
      line.map((token) => {
        const key = styleText(token.style)
        if (!key) return token
        if (!classes!.has(key)) classes!.set(key, classes!.size)
        return { ...token, style: [], classes: [`t${classes!.get(key)}`] }
      }),
    )
  }

  renderLines = renderLines.map(mergeWhitespace)
  for (const transformer of transformers) transformer.tokens?.(renderLines)

  body ??= renderLines
    .map((tokens, index) => {
      const line: RenderLine = { classes: ['line'], tokens }
      for (const transformer of transformers) transformer.line?.(line, index + 1)
      const spans = line.tokens
        .map((token) => {
          const style = styleText(token.style)
          const attrs =
            (token.classes.length ? ` class="${escapeAttr(token.classes.join(' '))}"` : '') +
            (style ? ` style="${escapeAttr(style)}"` : '')
          return `<span${attrs}>${escapeText(token.content)}</span>`
        })
        .join('')
      return `<span class="${escapeAttr(line.classes.join(' '))}">${spans}</span>`
    })
    .join('\n')

  const pre: Record<string, string> = { class: preClass, style: preStyle }
  const tabindex = options.tabindex === undefined ? '0' : options.tabindex
  if (tabindex !== false) pre.tabindex = tabindex
  for (const transformer of transformers) transformer.pre?.(pre)
  const attrs = Object.entries(pre)
    .map(([key, value]) => ` ${key.replace(/[^\w:.-]/g, '')}="${escapeAttr(value)}"`)
    .join('')
  const html = `<pre${attrs}><code>${body}</code></pre>`
  if (!classes) return { html }
  const css = [...classes].map(([style, index]) => `.t${index}{${style.replace(/[<>{}]/g, '')}}`).join('\n')
  return { html, css }
}

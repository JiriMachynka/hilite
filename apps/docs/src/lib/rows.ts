import { scopeName } from '@hilite/core'
import type { Token } from '@hilite/core'
import type { Theme } from '@hilite/render'
import { colorOf } from '../../../../packages/render/src/style.ts'
import { resolve } from '../../../../packages/render/src/theme.ts'

/** For every line, its tokens with the color and scope stack behind them. */
export const lineRows = (code: string, tokens: Token[][], theme: Theme) =>
  code.split('\n').map((line, index) =>
    (tokens[index] ?? []).map(({ start, end, scopeIds }) => ({
      start,
      end,
      text: line.slice(start, end),
      color: colorOf(theme, resolve(theme, scopeIds).fg) || theme.data.fg,
      scopes: scopeIds.map(scopeName),
    })),
  )

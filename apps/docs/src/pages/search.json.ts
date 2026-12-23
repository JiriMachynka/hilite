import type { MarkdownHeading } from 'astro'
import { coreRows, mainRows, rowId, subpathRows } from '../lib/api.ts'
import { build } from '../lib/data.ts'
import { optionRows } from '../lib/options.ts'
import { pages, sectionOf } from '../nav.ts'

// Every page, its section headings, every API name, option, language and theme. The dialog matches against this, so it needs no search service.
const mdx = import.meta.glob<{ getHeadings: () => MarkdownHeading[] }>('./**/*.mdx', { eager: true })
const headingsOf = (path: string) => mdx[`./${path.replace(/\.html$/, '.mdx')}`]?.getHeadings() ?? []

const starters = ['guide/install.html', 'guide/usage.html', 'languages.html', 'themes.html', 'playground.html']

const apiEntries = (rows: [string, string][], group: string) =>
  rows.map(([name, description]) => ({
    title: name.replace(/\(.*$/, '()'),
    path: `api/hilite.html#${rowId(name)}`,
    group,
    text: description.replaceAll('`', ''),
  }))

export const GET = () =>
  Response.json([
    ...Object.entries(pages)
      .filter(([path, page]) => page.layout !== 'plain' || path === 'playground.html')
      .flatMap(([path, page]) => [
        {
          title: page.title,
          path,
          group: sectionOf(path),
          text: page.description,
          starter: starters.includes(path) || undefined,
        },
        ...headingsOf(path)
          .filter((heading) => heading.depth === 2)
          .map((heading) => ({
            title: heading.text,
            path: `${path}#${heading.slug}`,
            group: page.title,
            text: '',
          })),
      ]),
    ...apiEntries(mainRows, 'API'),
    ...apiEntries(optionRows, 'Option'),
    ...apiEntries(coreRows, 'hilite-js/core'),
    ...apiEntries(subpathRows, 'Subpath'),
    ...build.languages.map((lang) => ({
      title: lang.displayName,
      path: `playground.html?lang=${lang.name}`,
      group: 'Language',
      text: '',
      names: [lang.name, ...lang.aliases],
    })),
    ...build.themes.map((theme) => ({
      title: theme.displayName,
      path: `playground.html?theme=${theme.name}`,
      group: 'Theme',
      text: '',
      names: [theme.name],
    })),
  ])

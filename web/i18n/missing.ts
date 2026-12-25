// `npm run i18n` : les textes de l'interface sans version anglaise, et les traductions qui ne servent plus.
import { globSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { isPunctuation, isTranslated, translate } from './messages.ts'

const root = join(import.meta.dirname, '..')
const read = (f: string): unknown => JSON.parse(readFileSync(f, 'utf8'))

/** Tous les textes de l'interface, avec le premier endroit où on les trouve. */
export function allMessages(): Map<string, string> {
  const found = new Map<string, string>()
  for (const name of globSync('src/**/*.{ts,tsx}', { cwd: root }).sort()) {
    const file = join(root, name).replaceAll('\\', '/')
    if (!isTranslated(file)) continue
    for (const m of translate(readFileSync(file, 'utf8'), file)?.messages ?? []) {
      if (!found.has(m.text)) found.set(m.text, `${relative(root, file)}:${m.line}`)
    }
  }
  return found
}

export function catalogue(): Map<string, string> {
  const all = new Map<string, string>()
  for (const name of globSync('src/i18n/en/*.json', { cwd: root })) {
    for (const [fr, en] of Object.entries(read(join(root, name)) as Record<string, string>)) all.set(fr, en)
  }
  return all
}

/** Noms propres et textes identiques dans les deux langues. */
export const same = () => new Set(read(join(root, 'src/i18n/same.json')) as string[])

export function report() {
  const [messages, en, kept] = [allMessages(), catalogue(), same()]
  return {
    missing: [...messages].filter(([text]) => !isPunctuation(text) && !en.has(text) && !kept.has(text)),
    unused: [...en.keys(), ...kept].filter((text) => !messages.has(text)),
  }
}

if (process.argv[1] === import.meta.filename) {
  const { missing, unused } = report()
  for (const [text, at] of missing) console.log(`${at}\t${JSON.stringify(text)}`)
  if (unused.length) console.log(`\nNe servent plus :\n${unused.map((t) => JSON.stringify(t)).join('\n')}`)
  console.log(`\n${missing.length} à traduire, ${unused.length} en trop`)
}

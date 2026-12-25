// Repère les textes français de l'interface, et les remplace au moment du build par un appel à
// src/i18n (langue choisie). Le code des pages reste donc écrit en français, sans rien autour :
// `<p>Ton PC rame</p>` marche tout seul. Mode d'emploi : « Langues » dans CLAUDE.md.
//
// Un « message » est un texte entier, avec {0}, {1}… à la place de ce qui change :
//   `Fermer ${n} applis`                    → « Fermer {0} applis »
//   <p>Va dans <b>Réglages</b> pour ça.</p>  → « Va dans {0} pour ça. »  et  « Réglages »
import MagicString from 'magic-string'
import { parseSync } from 'rolldown/utils'

interface Node { type: string; start: number; end: number; [key: string]: unknown }
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string'

/** Fichiers sans texte à traduire, ou qui parlent français exprès (mots cherchés dans une phrase, arnaques d'essai…). */
const skipped = [/\.test\.tsx?$/, /\/src\/i18n\//, /\/scam(Sites|Samples)\.ts$/, /[aA]rt\.ts$/, /\/search\/(match|english)\.ts$/, /\.d\.ts$/]
export const isTranslated = (file: string) => /\/src\/.*\.tsx?$/.test(file) && !skipped.some((re) => re.test(file))

/** Attributs JSX qui ne s'affichent jamais. */
const silentAttributes = new Set(['className', 'id', 'key', 'href', 'src', 'type', 'role', 'rel', 'target', 'htmlFor', 'style', 'd', 'viewBox', 'transform', 'anchor', 'route', 'icon', 'accept', 'allow', 'lang', 'art', 'path', 'points'])
/** Fonctions dont les textes servent à chercher ou à ranger, pas à être lus. */
const silentCalls = new Set(['getItem', 'setItem', 'removeItem', 'addEventListener', 'removeEventListener', 'querySelector', 'querySelectorAll', 'getElementById', 'closest', 'matches', 'matchMedia', 'includes', 'indexOf', 'startsWith', 'endsWith', 'split', 'words', 'any', 'tokenize', 'getPropertyValue', 'setProperty', 'getContext', 'goTo', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'log', 'warn', 'fetch', 'asWritten'])
/** Champs d'objet qui ne s'affichent jamais. */
const silentKeys = new Set(['id', 'kind', 'className', 'icon', 'route', 'anchors', 'family', 'css', 'font', 'path', 'url', 'headers', 'style', 'transition', 'gridArea'])

/** Mots français seuls, en minuscules et sans accent : rien ne les distingue d'un identifiant, alors on les nomme ici. */
const frenchWords = new Set(('actif actives alertes appli applis arnaques atteints compromis ia conversion dim et fait faible faite hier jeu lecture lenteur lun maintenant manuscrit mar mer '
  + 'modo moi montage nettoyage onglet onglets personnalisable perso processeur propre rapport remis rien sam sauvegardes spectateurs ven').split(' '))

const letter = /\p{L}/u
/** « {0} : {1} », « {0} % » : pas de mot, mais l'anglais écrit la ponctuation autrement. src/i18n s'en charge seul. */
const frenchSpacing = /[«»]|[ \u00a0\u202f][:;!?%]/
export const isPunctuation = (s: string) => !letter.test(s)
/** Unités : trop courtes pour ressembler à un mot. */
const units = /^(\d+ j|[KMGT]o(\/s)?|o\/s)$/
/** Une phrase, un mot accentué ou un mot qui commence par une majuscule ; pas un identifiant ni une classe CSS. */
function looksLikeText(s: string): boolean {
  if (!letter.test(s) || /^(<\w|https?:|Bearer |\/|#|\.\/|\.\w|data:|image\/|video\/|audio\/|application\/)/.test(s)) return false
  if (/[À-ÿœŒ’«»…]/.test(s)) return true
  if (/\p{L}{2,} +\S|\S +\p{L}{2,}/u.test(s)) return true
  return /^[A-Z][a-z]+(-[a-z]+)?( |$|[.:!?])/.test(s)
}
/** Même chose pour un modèle : « {0} Go » et « {0} % » changent d'une langue à l'autre. */
const templateIsText = (s: string) => {
  if (/^(<\w|Bearer )/.test(s)) return false // dessin SVG, jeton
  if (!letter.test(s)) return frenchSpacing.test(s)
  const bare = s.replace(/\{\d+\}/g, '\ue000')
  if (/^(\ue000|https?:|\/|#|\.)*[\w./?=&:#-]*(\ue000[\w./?=&:#,;()%-]*)*$/.test(bare) && !/[À-ÿ’]/.test(bare)) return false
  return /[À-ÿœŒ’«»]|\ue000[ \u00a0\u202f](%|\p{L}+)|\p{L}{2,}[ \u00a0]\S|\S[ \u00a0]\(?\p{L}{2,}/u.test(bare)
}

const entities: Record<string, string> = { nbsp: '\u00a0', apos: '\'', quot: '"', amp: '&', lt: '<', gt: '>', laquo: '«', raquo: '»' }
const decode = (s: string) => s.replace(/&(\w+);/g, (m, name: string) => entities[name] ?? m)

/** Les espaces d'un texte JSX, comme React les garde : les retours à la ligne disparaissent. */
function cleanJsx(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/)
  return decode(lines
    .map((line, i) => (i > 0 ? line.replace(/^[ \t]+/, '') : line))
    .map((line, i) => (i < lines.length - 1 ? line.replace(/[ \t]+$/, '') : line))
    .filter(Boolean).join(' '))
}

export interface Message { text: string; line: number }
export interface Result { messages: Message[]; code: string; map: ReturnType<MagicString['generateMap']> }

/** Lit un fichier : la liste de ses messages, et son code avec les appels de traduction. */
export function translate(source: string, file: string): Result | null {
  const { program, errors } = parseSync(file, source)
  if (errors.length) return null // l'erreur de syntaxe sera montrée par le build
  const out = new MagicString(source)
  const messages: Message[] = []
  let locale = false
  const add = (text: string, at: number) => messages.push({ text: normalize(text), line: source.slice(0, at).split('\n').length })
  const str = (s: string) => JSON.stringify(s)

  function jsxChildren(children: Node[]) {
    const textAt = children.flatMap((c, i) => (c.type === 'JSXText' && (letter.test(cleanJsx(c.value as string)) || frenchSpacing.test(cleanJsx(c.value as string))) ? [i] : []))
    if (!textAt.length) return
    // « onglet{s} évité{s} » : la marque du pluriel, collée au dernier mot, fait partie du texte
    let end = textAt[textAt.length - 1] + 1
    if (/\p{L}$/u.test(children[end - 1].value as string) && children[end]?.type === 'JSXExpressionContainer') end++
    const span = children.slice(textAt[0], end)
    // {/* commentaire */} : rien à garder
    const parts = span.filter((c) => !(c.type === 'JSXExpressionContainer' && (c.expression as Node).type === 'JSXEmptyExpression'))
    if (parts.some((c) => c.type === 'JSXSpreadChild')) return
    let n = 0
    const whole = parts.map((c) => (c.type === 'JSXText' ? cleanJsx(c.value as string) : `{${n++}}`)).join('')
    const text = whole.trim()
    // « {0} : suite » : l'espace reste dans le texte, l'anglais ne le garde pas
    const glued = /^\s[:;!?%»]/.test(whole)
    const [before, after] = [whole.startsWith(' ') && !glued, whole.endsWith(' ')]
    add(text, span[0].start + ((span[0].value as string).search(/\S/)))
    const open = `${before ? '{" "}' : ''}{${n ? '__x' : '__t'}(${str(glued ? ` ${text}` : text)}`
    const close = `)}${after ? '{" "}' : ''}`
    span.forEach((c, i) => {
      const [head, tail] = [i === 0 ? open : '', i === span.length - 1 ? close : '']
      if (c.type === 'JSXText') out.overwrite(c.start, c.end, head + tail || ' ')
      else if (!parts.includes(c)) out.overwrite(c.start, c.end, ' ')
      else if (c.type === 'JSXExpressionContainer') {
        out.overwrite(c.start, c.start + 1, ', (')
        out.overwrite(c.end - 1, c.end, ')' + tail)
      } else out.appendLeft(c.start, ', ')
    })
  }

  function visit(node: Node, silent: boolean) {
    const children = (quiet: boolean, except: string[] = []) => {
      for (const key of Object.keys(node)) {
        if (except.includes(key)) continue
        const v = node[key]
        for (const child of Array.isArray(v) ? v : [v]) if (isNode(child)) visit(child, quiet)
      }
    }
    if (node.type.startsWith('TS') && !['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'].includes(node.type)) return
    switch (node.type) {
      case 'ImportDeclaration': case 'ExportAllDeclaration': case 'ImportExpression': case 'TaggedTemplateExpression': return
      case 'TSAsExpression': case 'TSSatisfiesExpression': return visit(node.expression as Node, silent)
      case 'JSXElement': case 'JSXFragment':
        if (!silent) jsxChildren(node.children as Node[])
        return children(silent)
      case 'JSXAttribute': {
        const name = String((node.name as Node).name)
        const value = node.value as Node | null
        if (!value) return
        if (silentAttributes.has(name) || name.startsWith('data-')) return // rien à lire dedans
        if (value.type !== 'Literal') return visit(value, silent)
        const text = decode(value.value as string)
        if (!silent && (looksLikeText(text) || frenchWords.has(text))) {
          add(text, value.start)
          out.overwrite(value.start, value.end, `{__t(${str(text)})}`)
        }
        return
      }
      case 'BinaryExpression': return children(silent || /^[!=]==?$/.test(node.operator as string) || node.operator === 'in')
      case 'SwitchCase':
        for (const c of node.consequent as Node[]) visit(c, silent)
        return
      case 'MemberExpression':
        return children(silent, node.computed ? ['property'] : [])
      case 'Property': {
        const key = node.key as Node
        const name = String(key.name ?? key.value ?? '')
        if (node.computed) visit(key, true)
        return visit(node.value as Node, silent || silentKeys.has(name))
      }
      case 'CallExpression': case 'NewExpression': {
        const callee = node.callee as Node
        const name = String(callee.type === 'MemberExpression' ? (callee.property as Node).name : callee.name)
        visit(callee, silent)
        for (const a of node.arguments as Node[]) visit(a, silent || silentCalls.has(name))
        return
      }
      case 'Literal':
        // Dates et nombres : la langue choisie, partout où le code écrit 'fr-FR'.
        if (node.value === 'fr-FR') { out.overwrite(node.start, node.end, '__locale'); locale = true }
        if (!silent && typeof node.value === 'string' && (looksLikeText(node.value) || units.test(node.value) || (frenchWords.has(node.value) && !file.endsWith('/asks.ts')))) {
          add(node.value, node.start)
          out.overwrite(node.start, node.end, `__t(${str(node.value)})`)
        }
        return
      case 'TemplateLiteral': {
        const quasis = node.quasis as (Node & { value: { cooked: string } })[]
        const expressions = node.expressions as Node[]
        const text = quasis.map((q, i) => q.value.cooked + (i < expressions.length ? `{${i}}` : '')).join('')
        if (!silent && (expressions.length ? templateIsText(text) : looksLikeText(text))) {
          add(text, node.start)
          if (!expressions.length) out.overwrite(node.start, node.end, `__t(${str(text)})`)
          else {
            out.overwrite(node.start, expressions[0].start, `__t(${str(text)}, (`)
            expressions.slice(1).forEach((e, i) => out.overwrite(expressions[i].end, e.start, '), ('))
            out.overwrite(expressions[expressions.length - 1].end, node.end, '))')
          }
        }
        for (const e of expressions) visit(e, silent)
        return
      }
      default: return children(silent)
    }
  }
  visit(program as unknown as Node, false)
  if (messages.length || locale) out.prepend(`import { t as __t, x as __x, locale as __locale } from ${str('/src/i18n/index.ts')};`)
  return { messages, code: out.toString(), map: out.generateMap({ hires: 'boundary', source: file }) }
}

/** Les espaces insécables du français ne comptent pas dans le catalogue. */
export const normalize = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').trim()

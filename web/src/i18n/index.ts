// Langue de Hune. Les pages sont écrites en français ; au build, i18n/messages.ts entoure chaque
// texte d'un appel à t() ou x(), qui cherche sa version anglaise dans en/*.json.
// Changer de langue recharge la page : les textes rangés en haut des fichiers ne sont lus qu'une fois.
import { createElement, Fragment, type ReactNode } from 'react'

export type Language = 'fr' | 'en'
export const languages: { id: Language; label: string }[] = [{ id: 'fr', label: 'Français' }, { id: 'en', label: 'English' }]

const KEY = 'hune-lang'

/** Dans l'appli, c'est Hune qui sait (réglage gardé sur le PC). Sur le site : le dernier choix, sinon la langue du navigateur. */
function detect(): Language {
  if (typeof window === 'undefined') return 'fr' // tests
  const known = (v: unknown) => languages.find((l) => l.id === v)?.id
  let saved: string | null = null
  try {
    saved = localStorage.getItem(KEY)
  } catch {
    /* stockage bloqué */
  }
  // Les robots des moteurs se disent souvent anglophones : ils lisent la page dans sa langue d'origine,
  // la même que voit un visiteur français, sinon Google garderait la version anglaise à cette adresse.
  if (/bot|crawl|spider/i.test(navigator.userAgent)) return 'fr'
  return known(window.__HUNE__?.lang) ?? known(saved) ?? (navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en')
}

export const language: Language = detect()
/** Pour les dates et les nombres. Au build, chaque 'fr-FR' du code devient cette valeur. */
export const locale = language === 'fr' ? 'fr-FR' : 'en-GB'

export function rememberLanguage(l: Language) {
  try {
    localStorage.setItem(KEY, l)
  } catch {
    /* navigation privée */
  }
}

let words: Map<string, string> | null = null

/** À attendre avant de charger la moindre page (main.tsx). */
export async function loadLanguage() {
  document.documentElement.lang = language
  if (language === 'en') words = (await import('./en')).default
}

/** « {0} : {1} » → “{0}: {1}” : l'anglais ne met pas d'espace avant ces signes. */
const punctuation = (s: string) => s.replace(/«[ \u00a0\u202f]?/g, '“').replace(/[ \u00a0\u202f]?»/g, '”').replace(/[ \u00a0\u202f]([:;!?%])/g, '$1')

function find(text: string): string {
  if (!words) return text
  const [, before, key, after] = /^(\s*)([^]*?)(\s*)$/.exec(text)!
  const en = words.get(key.replace(/[\u00a0\u202f]/g, ' '))
  return (/^[:;!?%»]/.test(key) ? '' : before) + (en ?? punctuation(key)) + after
}

type Value = string | number | bigint | boolean | null | undefined

/** Un texte, avec ses {0}, {1}… remplis. */
export function t(text: string, ...values: unknown[]): string {
  const found = find(text)
  return values.length ? found.replace(/\{(\d+)\}/g, (_, n: string) => String(values[Number(n)])) : found
}

/** Pareil dans une page : {0} peut être un bouton, un lien, un mot en gras… */
export function x(text: string, ...values: ReactNode[]): ReactNode {
  const parts = find(text).split(/\{(\d+)\}/).map((part, i) => (i % 2 ? values[Number(part)] : part))
  if (parts.every((p) => p === null || typeof p !== 'object')) {
    return parts.map((p) => (p === null || p === undefined || typeof p === 'boolean' ? '' : String(p as Value))).join('')
  }
  return createElement(Fragment, null, ...parts)
}

/** Un texte à laisser tel qu'il est écrit : le build ne le traduit pas. */
export const asWritten = (text: string) => text

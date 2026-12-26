// Les nouveautés de chaque version, de la plus récente à la plus ancienne. Pour une nouvelle version :
// l'ajouter en haut de news.json, en français et en anglais. La même liste sert au texte de la
// release sur GitHub (scripts/release-notes.mjs), d'où un .json que les deux savent lire.
import { useSyncExternalStore } from 'react'
import { language } from '../../i18n'
import list from './news.json'

export interface VersionNews { version: string; date: string; fr: string[]; en: string[] }
export const news: VersionNews[] = list

/** Dans la langue de Hune, sinon en français (release écrite à la main). */
export const inLanguage = (n: { fr: string[]; en: string[] }) => (language === 'en' && n.en.length ? n.en : n.fr)

const EVENT = 'hune:news'
const SEEN = 'hune-news-seen'

/** Ouvre le panneau « Nouveautés » de la barre du haut, depuis n'importe où. */
export const openNews = () => window.dispatchEvent(new Event(EVENT))
export function onOpenNews(cb: () => void) {
  window.addEventListener(EVENT, cb)
  return () => window.removeEventListener(EVENT, cb)
}

// ── Déjà lues ? Le petit point s'efface une fois le panneau ouvert, jusqu'à la version suivante. ──
let seen: string | null = null
try { seen = localStorage.getItem(SEEN) } catch { /* stockage bloqué */ }
const listeners = new Set<() => void>()

/** @param version la plus récente montrée dans le panneau */
export function markNewsSeen(version: string) {
  seen = version
  try { localStorage.setItem(SEEN, version) } catch { /* navigation privée */ }
  listeners.forEach((l) => l())
}

export const useNewsSeen = () =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => seen)

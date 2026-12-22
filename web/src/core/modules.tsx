// La liste des modules, rangés par familles : source unique du menu, du guide « Par où
// commencer », de la fenêtre de bienvenue et du choix des modules (page Réglages).
import type { ReactNode } from 'react'
import { IconBolt, IconBroom, IconGamepad, IconGrid, IconScissors, IconServer, IconShield, IconTwitch } from '../components/icons'
import type { ModuleId } from './prefs'

export interface ModuleInfo {
  id: ModuleId
  /** Nom court, dans le menu */
  label: string
  /** Nom complet, dans les listes */
  name: string
  /** Quelques mots pour comprendre le module sans l'ouvrir */
  sub: string
  icon: ReactNode
  /** Ce qu'on peut y faire, en mots simples */
  can: [string, string]
}

export interface ModuleGroup { title: string; modules: ModuleInfo[] }

/** Toujours en tête du menu, jamais masquée */
export const overviewItem = { id: 'overview', label: 'Vue d’ensemble', sub: 'Ton résumé du jour', icon: <IconGrid /> } as const

export const moduleGroups: ModuleGroup[] = [
  {
    title: 'Ton ordinateur',
    modules: [
      { id: 'care', label: 'Mon PC', name: 'Mon PC', sub: 'Nettoyer, accélérer', icon: <IconBroom />, can: ['Trouver pourquoi ton PC rame', 'Faire de la place en quelques clics'] },
      { id: 'security', label: 'Security', name: 'HUNE Security', sub: 'Protection, arnaques', icon: <IconShield />, can: ['Vérifier que ton PC est protégé', 'Savoir si un message est une arnaque'] },
      { id: 'home', label: 'Network', name: 'HUNE Network', sub: 'Mesures, sauvegardes', icon: <IconServer />, can: ['Voir la santé de ton PC en direct', 'Sauvegarder tes dossiers tout seul'] },
      { id: 'modes', label: 'Modes', name: 'Modes', sub: 'Jeu, travail, soirée', icon: <IconBolt />, can: ['Ouvrir tes applis en un clic', 'Fermer celles qui te gênent'] },
    ],
  },
  {
    title: 'Jeux et vidéos',
    modules: [
      { id: 'gaming', label: 'Gaming', name: 'HUNE Gaming', sub: 'Tes jeux, tes tutos', icon: <IconGamepad />, can: ['Choisir à quoi jouer ce soir', 'Trouver un tuto quand tu bloques'] },
      { id: 'stream', label: 'Studio', name: 'HUNE Studio', sub: 'Tes lives Twitch', icon: <IconTwitch />, can: ['Planifier tes lives et tes idées', 'Lancer un live en un clic'] },
      { id: 'editor', label: 'Editor', name: 'HUNE Editor', sub: 'Monter tes vidéos', icon: <IconScissors />, can: ['Garder les bons moments d’un live', 'Ajouter textes et sous-titres'] },
    ],
  },
]

/** Les familles sans les modules masqués ; une famille vide disparaît. */
export const visibleGroups = (hidden: ModuleId[]): ModuleGroup[] =>
  moduleGroups
    .map((g) => ({ ...g, modules: g.modules.filter((m) => !hidden.includes(m.id)) }))
    .filter((g) => g.modules.length > 0)

// La liste des modules, rangés par familles : source unique du menu, du guide « Par où
// commencer », de la fenêtre de bienvenue et du choix des modules (page Réglages).
import type { ReactNode } from 'react'
import { IconArchive, IconBolt, IconBroom, IconGamepad, IconGrid, IconScissors, IconServer, IconShield, IconTwitch, IconWrench } from '../components/icons'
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
      { id: 'tidy', label: 'Tout ranger', name: 'Tout ranger', sub: 'Applis et onglets', icon: <IconArchive />, can: ['Fermer d’un clic ce qui traîne', 'Retrouver tes onglets quand tu veux'] },
      { id: 'care', label: 'Mon PC', name: 'Mon PC', sub: 'Nettoyer, accélérer', icon: <IconBroom />, can: ['Découvrir ce qui ralentit ton PC', 'Récupérer de la place en quelques clics'] },
      { id: 'security', label: 'Security', name: 'HUNE Security', sub: 'Protection, arnaques', icon: <IconShield />, can: ['Repérer les arnaques avant de cliquer', 'Voir si ton PC est bien protégé'] },
      { id: 'home', label: 'Network', name: 'HUNE Network', sub: 'Mesures, sauvegardes', icon: <IconServer />, can: ['Mettre tes dossiers à l’abri, sans y penser', 'Voir la santé de ton PC en direct'] },
      { id: 'modes', label: 'Modes', name: 'Modes', sub: 'Jeu, travail, soirée', icon: <IconBolt />, can: ['Préparer ton PC en un clic', 'Fermer d’un coup ce qui te gêne'] },
      { id: 'tools', label: 'Outils', name: 'Outils', sub: 'Compresser, convertir', icon: <IconWrench />, can: ['Faire tenir une vidéo dans Discord', 'Convertir sans site plein de pubs'] },
    ],
  },
  {
    title: 'Jeux et vidéos',
    modules: [
      { id: 'gaming', label: 'Gaming', name: 'HUNE Gaming', sub: 'Tes jeux, tes tutos', icon: <IconGamepad />, can: ['Trouver le bon jeu pour ce soir', 'Te débloquer avec un tuto'] },
      { id: 'stream', label: 'Studio', name: 'HUNE Studio', sub: 'Tes lives Twitch', icon: <IconTwitch />, can: ['Lancer ton live en un clic', 'Piloter tes scènes OBS à la souris'] },
      { id: 'editor', label: 'Editor', name: 'HUNE Editor', sub: 'Monter tes vidéos', icon: <IconScissors />, can: ['Transformer tes lives en vidéos', 'Ajouter des sous-titres automatiques'] },
    ],
  },
]

/** Les familles sans les modules masqués ; une famille vide disparaît. */
export const visibleGroups = (hidden: ModuleId[]): ModuleGroup[] =>
  moduleGroups
    .map((g) => ({ ...g, modules: g.modules.filter((m) => !hidden.includes(m.id)) }))
    .filter((g) => g.modules.length > 0)

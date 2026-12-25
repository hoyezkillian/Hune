// La liste des modules, rangés par familles : source unique du menu, du guide « Par où
// commencer », de la fenêtre de bienvenue et du choix des modules (page Réglages).
import type { ReactNode } from 'react'
import {
  IconArchive, IconBolt, IconBriefcase, IconBroom, IconCamera, IconChat, IconCup, IconDisk, IconFolder, IconGamepad, IconGrid, IconHeart,
  IconHome, IconLock, IconLookout, IconMoon, IconMusic, IconPencil, IconRocket, IconScissors, IconServer, IconShield, IconStar, IconTwitch, IconWrench,
} from '../components/icons'
import { defaultFamilies, type MenuIconId, type ModuleId } from './menu'
import type { Prefs } from './prefs'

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

export interface ModuleGroup { id: string; title: string; modules: ModuleInfo[] }

/** Toujours en tête du menu, jamais masquée */
export const overviewItem = { id: 'overview', label: 'Vue d’ensemble', sub: 'Ton résumé du jour', icon: <IconGrid /> } as const

/** Juste en dessous, lui aussi toujours là */
export const assistantItem = { id: 'assistant', label: 'Assistant', sub: 'Demande, il s’en occupe', icon: <IconLookout /> } as const

/** Les dessins qu'on peut choisir pour un module */
export const menuIcons: Record<MenuIconId, { name: string; icon: ReactNode }> = {
  archive: { name: 'Boîte', icon: <IconArchive /> },
  broom: { name: 'Balai', icon: <IconBroom /> },
  shield: { name: 'Bouclier', icon: <IconShield /> },
  server: { name: 'Serveur', icon: <IconServer /> },
  bolt: { name: 'Éclair', icon: <IconBolt /> },
  wrench: { name: 'Clé', icon: <IconWrench /> },
  gamepad: { name: 'Manette', icon: <IconGamepad /> },
  twitch: { name: 'Twitch', icon: <IconTwitch /> },
  scissors: { name: 'Ciseaux', icon: <IconScissors /> },
  star: { name: 'Étoile', icon: <IconStar /> },
  heart: { name: 'Cœur', icon: <IconHeart /> },
  folder: { name: 'Dossier', icon: <IconFolder /> },
  music: { name: 'Musique', icon: <IconMusic /> },
  camera: { name: 'Caméra', icon: <IconCamera /> },
  chat: { name: 'Bulle', icon: <IconChat /> },
  rocket: { name: 'Fusée', icon: <IconRocket /> },
  cup: { name: 'Tasse', icon: <IconCup /> },
  briefcase: { name: 'Mallette', icon: <IconBriefcase /> },
  lock: { name: 'Cadenas', icon: <IconLock /> },
  disk: { name: 'Disque', icon: <IconDisk /> },
  home: { name: 'Maison', icon: <IconHome /> },
  moon: { name: 'Lune', icon: <IconMoon /> },
  pencil: { name: 'Crayon', icon: <IconPencil /> },
  grid: { name: 'Carrés', icon: <IconGrid /> },
}

/** Les modules tels que Hune les livre */
export const modules: Record<ModuleId, ModuleInfo> = {
  tidy: { id: 'tidy', label: 'Tout ranger', name: 'Tout ranger', sub: 'Applis et onglets', icon: <IconArchive />, can: ['Fermer d’un clic ce qui traîne', 'Retrouver tes onglets quand tu veux'] },
  care: { id: 'care', label: 'Mon PC', name: 'Mon PC', sub: 'Nettoyer, accélérer', icon: <IconBroom />, can: ['Découvrir ce qui ralentit ton PC', 'Récupérer de la place en quelques clics'] },
  security: { id: 'security', label: 'Security', name: 'HUNE Security', sub: 'Protection, arnaques', icon: <IconShield />, can: ['Repérer les arnaques avant de cliquer', 'Voir si ton PC est bien protégé'] },
  home: { id: 'home', label: 'Network', name: 'HUNE Network', sub: 'Mesures, sauvegardes', icon: <IconServer />, can: ['Mettre tes dossiers à l’abri, sans y penser', 'Voir la santé de ton PC en direct'] },
  modes: { id: 'modes', label: 'Modes', name: 'Modes', sub: 'Jeu, travail, soirée', icon: <IconBolt />, can: ['Préparer ton PC en un clic', 'Fermer d’un coup ce qui te gêne'] },
  tools: { id: 'tools', label: 'Outils', name: 'Outils', sub: 'Compresser, convertir', icon: <IconWrench />, can: ['Faire tenir une vidéo dans Discord', 'Convertir sans site plein de pubs'] },
  gaming: { id: 'gaming', label: 'Gaming', name: 'HUNE Gaming', sub: 'Tes jeux, tes tutos', icon: <IconGamepad />, can: ['Trouver le bon jeu pour ce soir', 'Te débloquer avec un tuto'] },
  stream: { id: 'stream', label: 'Studio', name: 'HUNE Studio', sub: 'Tes lives Twitch', icon: <IconTwitch />, can: ['Lancer ton live en un clic', 'Piloter tes scènes OBS à la souris'] },
  editor: { id: 'editor', label: 'Editor', name: 'HUNE Editor', sub: 'Monter tes vidéos', icon: <IconScissors />, can: ['Transformer tes lives en vidéos', 'Ajouter des sous-titres automatiques'] },
}

/** Le rangement d'origine */
export const moduleGroups: ModuleGroup[] = defaultFamilies.map((f) => ({ ...f, modules: f.modules.map((id) => modules[id]) }))

type MenuChoices = Pick<Prefs, 'families' | 'names' | 'moduleIcons' | 'hidden'>

/** Un module avec le nom et l'icône choisis par la personne. */
export function ownModule(id: ModuleId, p: Pick<MenuChoices, 'names' | 'moduleIcons'>): ModuleInfo {
  const m = modules[id]
  const icon = p.moduleIcons[id]
  return { ...m, label: p.names[id]?.trim() || m.label, name: p.names[id]?.trim() || m.name, icon: icon ? menuIcons[icon].icon : m.icon }
}

/** Le menu de la personne, sans les modules masqués ; un groupe vide disparaît. */
export const visibleGroups = (p: MenuChoices): ModuleGroup[] =>
  p.families
    .map((f) => ({ id: f.id, title: f.title.trim() || 'Groupe', modules: f.modules.filter((id) => !p.hidden.includes(id)).map((id) => ownModule(id, p)) }))
    .filter((g) => g.modules.length > 0)

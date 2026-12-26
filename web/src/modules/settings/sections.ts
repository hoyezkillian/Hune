// Les sections de la page Réglages, dans l'ordre du menu. `opens` : les repères des cartes de la
// section, pour que la recherche (core/goto.ts) sache laquelle ouvrir. Un test vérifie qu'aucune
// recherche vers Réglages ne reste sans section.
export const sections = [
  { id: 'general', label: 'Général', opens: ['general'] },
  { id: 'look', label: 'Apparence', opens: ['colors', 'comfort'] },
  { id: 'menu', label: 'Menu et accueil', opens: ['menu-modules', 'home-page'] },
  { id: 'alerts', label: 'Notifications', opens: ['reminders', 'popups', 'phone', 'alerts', 'brief-setup'] },
  { id: 'ai', label: 'Intelligence artificielle', opens: ['ai', 'voice', 'voice-test'] },
  { id: 'accounts', label: 'Comptes et services', opens: ['accounts', 'server'] },
  { id: 'keys', label: 'Raccourcis et jeu', opens: ['shortcuts', 'stream-deck', 'panel'] },
  { id: 'data', label: 'Sauvegarde et dossiers', opens: ['transfer', 'editor-folders'] },
  { id: 'help', label: 'Aide', opens: ['tour', 'report'] },
] as const

export type SectionId = (typeof sections)[number]['id']

// La section ouverte est retenue tant que la fenêtre reste ouverte : la page se recharge quand on
// change de langue ou qu'on retrouve ses réglages, et doit revenir au même endroit.
const KEY = 'hune-settings-section'

export function lastSection(session: Pick<Storage, 'getItem'> = sessionStorage): SectionId {
  try {
    const id = session.getItem(KEY)
    return sections.find((s) => s.id === id)?.id ?? 'general'
  } catch {
    return 'general'
  }
}

export function keepSection(id: SectionId, session: Pick<Storage, 'setItem'> = sessionStorage) {
  try {
    session.setItem(KEY, id)
  } catch {
    /* stockage bloqué : rien à retenir */
  }
}

// Ce que contient une sauvegarde, en clair. Les identifiants viennent de l'agent
// (internal/transfer/files.go et tables.go) ; un test vérifie qu'aucun n'est oublié.
const names: Record<string, string> = {
  'language.json': 'Langue',
  'config.json': 'Alertes et téléphone',
  'twitch.json': 'Chaîne Twitch',
  'live.json': 'Mode Live et OBS',
  'gaming.json': 'Steam et IA',
  'brief.json': 'Brief du matin',
  'modes.json': 'Modes Jeu, Travail et Soirée',
  'shortcuts.json': 'Raccourcis',
  'panel.json': 'Panneau en jeu',
  'challenge.json': 'Défi affiché en live',
  'challenge-image.json': 'Image de fond du défi',
  'voice.json': 'Micro de l’Assistant',
  'tidy.json': 'Choix de « Tout ranger »',
  'editor.json': 'Dossiers de HUNE Editor',
  'publish.json': 'Comptes YouTube et TikTok',
  'notices.json': 'Notifications Windows',
  'reminders.json': 'Rappels',
  'backups.json': 'Sauvegardes de dossiers',
  'twitch.db/plans': 'Planning des lives',
  'twitch.db/ideas': 'Idées de live',
  'twitch.db/sessions': 'Historique des lives',
  'gaming.db/goals': 'Objectifs de jeu',
  'gaming.db/notes': 'Notes de jeu',
  'gaming.db/tutorials': 'Tutos de jeu',
  'gaming.db/sessions': 'Parties jouées',
}

export const itemName = (id: string): string => names[id] ?? id

export function skippedText({ item, name }: { item: string; name: string }): string {
  if (!item) return 'Le fichier était illisible : rien n’a changé.'
  if (item === 'backups.json' && name) return `Sauvegarde du dossier « ${name} » : ce dossier n’existe pas sur ce PC.`
  return `${itemName(item)} : Hune n’a pas pu reprendre cette partie.`
}

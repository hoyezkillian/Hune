// Quand les règles d'asks.ts ne trouvent rien, l'IA réglée dans HUNE Gaming choisit dans une
// liste fermée. Cette liste est la même pour tout le monde : ni jeux, ni applis, ni scènes,
// car elle peut partir vers une IA en ligne.
import { staticCommands } from './commands'

// Actions à proposer telles quelles, avec la phrase que comprend asks.ts.
const doable: { title: string; phrase: string }[] = [
  { title: 'Chercher pourquoi le PC rame, chauffe ou fait du bruit', phrase: 'mon pc rame' },
  { title: 'Chercher ce qui prend de la place sur le PC', phrase: 'nettoie mon pc' },
  { title: 'Ranger : fermer les applis et les onglets qui traînent', phrase: 'range tout' },
  { title: 'Rouvrir les applis et les onglets mis de côté', phrase: 'rouvre mes onglets' },
  { title: 'Alléger une vidéo ou une image trop lourde pour Discord', phrase: 'compresse une video pour discord' },
  { title: 'Convertir une vidéo, une image ou un son dans un autre format', phrase: 'convertis une video' },
  { title: 'Ranger le dossier Téléchargements', phrase: 'range mes telechargements' },
  { title: 'Vider la corbeille', phrase: 'vide la corbeille' },
  { title: 'Redémarrer le PC', phrase: 'redemarre mon pc' },
  { title: 'Éteindre le PC', phrase: 'eteins mon pc' },
  { title: 'Vérifier si Hune est à jour', phrase: 'mise a jour de hune' },
  { title: 'Ouvrir les mises à jour de Windows', phrase: 'mise a jour de windows' },
  { title: 'Ouvrir les imprimantes dans Windows', phrase: 'ouvre mon imprimante' },
  { title: 'Voir la température de la carte graphique', phrase: 'temperature de mon pc' },
  { title: 'Préparer le live : ouvrir OBS, fermer ce qui ralentit', phrase: 'prepare mon live' },
  { title: 'Lancer le live maintenant', phrase: 'lance mon live' },
  { title: 'Arrêter le live', phrase: 'arrete mon live' },
  { title: 'Couper le micro dans OBS', phrase: 'coupe mon micro' },
  { title: 'Remettre le micro dans OBS', phrase: 'remets mon micro' },
  { title: 'Baisser le son du PC', phrase: 'baisse le son' },
  { title: 'Monter le son du PC', phrase: 'monte le son' },
  { title: 'Ouvrir le panneau Hune par-dessus le jeu', phrase: 'ouvre le panneau' },
  { title: 'Passer en mode Jeu : ouvrir et fermer les applis pour jouer', phrase: 'mode jeu' },
  { title: 'Passer en mode Travail : ouvrir et fermer les applis pour travailler', phrase: 'mode travail' },
  { title: 'Passer en mode Soirée : ouvrir et fermer les applis pour se détendre', phrase: 'mode soiree' },
]

export const choices = [...doable.map((d) => d.title), ...staticCommands.map((c) => `${c.title} (page ${c.sub})`)]

/** Une proposition de l'IA : une phrase à relire par asks.ts, ou un endroit de Hune. */
export type Pick = { phrase: string } | { command: string }

export const toPicks = (places: number[]): Pick[] => places.flatMap((n): Pick[] =>
  n < doable.length ? (doable[n] ? [{ phrase: doable[n].phrase }] : []) : staticCommands[n - doable.length] ? [{ command: staticCommands[n - doable.length].id }] : [])

export const doablePhrases = doable.map((d) => d.phrase)

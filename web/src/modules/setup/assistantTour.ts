// La visite de l'Assistant : une chose qu'on peut lui demander par étape, avec sa phrase et ce qui se passe
// ensuite (`assistantScenes.tsx`). Tout se montre sur sa page ; « L'essayer » écrit la phrase dans le champ,
// sans l'envoyer. Ouverte depuis sa page, les Réglages, Ctrl+K, ou en lui disant « que sais-tu faire ? ».
//
// Règles à garder : 9 étapes au plus ; chaque phrase est comprise sans IA, dans les deux langues
// (tour.test.ts) ; une étape qui a besoin d'une IA le dit ; une nouvelle capacité = une ligne ici et sa scène.
import type { TourStep } from './tourSteps'

const page = { route: 'assistant', area: '#contenu .assistant-ask', button: '.assistant-field' } as const

const list = [
  {
    ...page, id: 'ask-apps', title: 'Ouvre et ferme tes applis',
    text: 'Parle-lui avec tes mots. Il ouvre tout de suite, et demande ton ok avant de fermer ou supprimer.',
    say: 'Ouvre Spotify et ferme Discord',
  },
  {
    ...page, id: 'ask-web', title: 'Cherche sur Internet',
    text: 'Dis quoi, et où : Brave, Google, YouTube… La recherche s’ouvre toute seule.',
    say: 'Cherche une recette de crêpes sur Brave',
  },
  {
    ...page, id: 'ask-tuto', title: 'Bloqué dans un jeu ?',
    text: 'Il trouve les meilleures vidéos et les meilleurs guides pour tes jeux Steam. Avec une IA, gratuite à brancher, il t’écrit aussi le tuto.',
    say: 'Fais-moi un tuto pour battre Malenia sur Elden Ring',
  },
  {
    ...page, id: 'ask-evening', title: 'Organise ta soirée',
    text: 'Il part de tes jeux, de tes objectifs et du live prévu. Tu corriges les heures, puis tu gardes le planning.',
    say: 'Fais mon planning de la soirée',
  },
  {
    ...page, id: 'ask-remind', title: 'N’oublie plus rien',
    text: 'Dis quoi et quand. Hune te prévient à l’heure, même en plein jeu. Laisse-le juste ouvert près de l’horloge.',
    say: 'Rappelle-moi de lancer le live à 20 h',
  },
  {
    ...page, id: 'ask-live', title: 'Prépare ton live',
    text: 'Titre, jeu, scène, applis à fermer : tout est sur une carte. Tu passes en direct quand tu veux.',
    say: 'Prépare mon live sur Elden Ring avec le titre On finit Malenia',
  },
  {
    ...page, id: 'ask-look', title: 'Change ton décor',
    text: 'Couleurs, taille du texte, menu, blocs de l’accueil. Ça ne te plaît pas ? Un bouton remet comme avant.',
    say: 'Mets un fond bleu et violet',
  },
  {
    ...page, id: 'ask-voice', button: '.assistant-mic', title: 'Parle au lieu d’écrire',
    text: 'Clique sur le micro et parle. Il est coupé au départ : le premier clic te propose de l’activer. En jeu, un raccourci à choisir fait pareil. Ta voix reste sur ton PC.',
    setup: { area: page.area, button: page.button, text: 'Sur ton PC Windows, un petit micro s’affiche ici. Il est coupé au départ : tu l’actives en un clic. Ta voix reste sur ton PC.' },
  },
  {
    ...page, id: 'ask-more', title: 'Et bien plus encore',
    text: 'Plusieurs demandes dans une phrase, ça marche aussi. Choisis un exemple :',
    says: ['Range tout', 'Baisse Spotify', 'Note d’appeler Léa', 'Mon PC rame'],
  },
] as const

export type AssistantStopId = (typeof list)[number]['id']
export const assistantSteps: readonly TourStep[] = list

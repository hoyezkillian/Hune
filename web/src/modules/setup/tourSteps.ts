// La visite guidée : ce qu'elle montre, dans l'ordre, selon la réponse à « Tu fais quoi avec ton PC ? ».
// `area` : la partie de la page qui reste éclairée. `button` : le vrai bouton encadré dedans ; s'il
// n'y est pas (déjà réglé, rien à montrer), la zone reste éclairée, sans cadre.
// Un test vérifie que les repères des pages existent encore.
import type { Route } from '../../App'
import type { ProfileId } from './profiles'
import * as art from './tourArt'

export interface TourStep {
  id: string
  title: string
  text: string
  /** Page à ouvrir ; sans elle, on reste où l'on est */
  route?: Exclude<Route, 'landing'>
  area: string
  button?: string
  /** Ce qu'on montre à la place tant que Steam, Twitch ou OBS n'est pas branché : jamais un bouton absent */
  setup?: { area: string; button: string; text: string }
  /** Petite animation en caractères : une image après l'autre, la dernière sert sans animation */
  frames: readonly string[]
}

const anchor = (id: string) => '#contenu [data-anchor="' + id + '"]'

const stops = {
  menu: {
    id: 'menu', route: 'overview', area: '.sidebar', button: '.sidebar nav',
    title: 'Ton menu', text: 'Chaque ligne ouvre une page. Tu n’y vois que ce qui te sert, et tu peux tout changer quand tu veux.',
    frames: art.menu,
  },
  ask: {
    id: 'ask', area: '.side-search', button: '.side-search',
    title: 'Demande, Hune s’en occupe', text: 'Écris ce que tu veux avec tes mots. Hune t’emmène au bon endroit, ou te propose de le faire pour toi.',
    frames: art.ask,
  },
  tonight: {
    id: 'tonight', route: 'gaming', area: anchor('tonight'), button: '.button-primary',
    title: 'À quoi tu joues ce soir ?', text: 'Dis combien de temps tu as. Hune choisit dans tes jeux, et ce bouton lance la partie.',
    setup: { area: '#contenu .page-head', button: '[data-opens="gaming-setup"]', text: 'Relie d’abord Steam avec ce bouton. Hune choisira ensuite dans tes jeux, selon le temps que tu as.' },
    frames: art.tonight,
  },
  gameMode: {
    id: 'gameMode', route: 'modes', area: anchor('mode-game'), button: '.button-primary',
    title: 'Un clic avant de jouer', text: 'Un clic ferme les applis qui te gênent et ouvre celles que tu as choisies.',
    frames: art.mode,
  },
  panel: {
    id: 'panel', route: 'gaming', area: anchor('panel'), button: '[data-tour="panel"]',
    title: 'Hune par-dessus ton jeu', text: 'Règle le son de chaque appli et surveille ton PC, sans quitter ta partie.',
    frames: art.panel,
  },
  live: {
    id: 'live', route: 'stream', area: anchor('live'), button: '.live-go',
    title: 'Lance ton live d’ici', text: 'Titre, jeu, annonce : tout se règle au-dessus. Puis ce bouton te fait passer en direct.',
    setup: { area: anchor('twitch-needed'), button: '.button-primary', text: 'Branche ta chaîne ici, une seule fois. Ensuite, un bouton te fait passer en direct.' },
    frames: art.live,
  },
  scenes: {
    id: 'scenes', route: 'stream', area: anchor('obs-scenes'), button: '.scene-shot',
    title: 'Change de scène à la souris', text: 'Clique sur une image pour la montrer à tes viewers. OBS suit tout seul.',
    setup: { area: anchor('obs-scenes'), button: '.button-primary', text: 'Lance OBS d’ici. Tes scènes s’affichent ensuite, et un clic suffit pour en changer.' },
    frames: art.scenes,
  },
  clips: {
    id: 'clips', route: 'editor', area: anchor('clips'), button: '.button-primary',
    title: 'Tes meilleurs moments, déjà repérés', text: 'Après un live, Hune te propose ici des clips là où ton chat s’est emballé.',
    frames: art.clips,
  },
  tidy: {
    id: 'tidy', route: 'tidy', area: anchor('tidy-now'), button: '.button-primary',
    title: 'Trop de fenêtres ouvertes ?', text: 'Hune ferme ce que tu coches et garde la liste. Tu rouvres tout quand tu en as besoin.',
    frames: art.tidy,
  },
  slow: {
    id: 'slow', route: 'care', area: anchor('slow'), button: '[data-press="slow"]',
    title: 'Ton PC rame ?', text: 'Ce bouton cherche ce qui le ralentit et te dit quoi faire, en mots simples.',
    frames: art.slow,
  },
  files: {
    id: 'files', route: 'tools', area: anchor('drop'), button: '.button-primary',
    title: 'Dépose un fichier ici', text: 'Vidéo trop lourde, photo d’iPhone, PDF à assembler : Hune te propose quoi en faire.',
    frames: art.files,
  },
  scam: {
    id: 'scam', route: 'security', area: anchor('scam'), button: 'textarea',
    title: 'Un message louche ?', text: 'Colle-le ici avant de cliquer. Hune te montre ce qui cloche.',
    frames: art.scam,
  },
  yours: {
    id: 'yours', route: 'overview', area: '#contenu .page-head', button: '[data-opens="customize"]',
    title: 'Cette page est à toi', text: 'Ce bouton te laisse déplacer, ajouter ou retirer chaque bloc.',
    frames: art.yours,
  },
  settings: {
    id: 'settings', route: 'overview', area: '.sidebar a[href="#/settings"]', button: '.sidebar a[href="#/settings"]',
    title: 'À toi de jouer !', text: 'Couleurs, menu, téléphone : tout se règle ici. Tu peux aussi y refaire cette visite.',
    frames: art.ready,
  },
} as const satisfies Record<string, TourStep>

type StopId = keyof typeof stops

const middle: Record<ProfileId, readonly StopId[]> = {
  games: ['tonight', 'gameMode', 'panel'],
  stream: ['live', 'scenes', 'clips'],
  work: ['tidy', 'files', 'scam'],
  all: ['slow', 'files', 'scam'],
}

/** Une page que la personne vient de retirer de son menu n'est pas visitée. */
export const stepsFor = (id: ProfileId, hidden: readonly string[] = []): TourStep[] =>
  (['menu', 'ask', ...middle[id], 'yours', 'settings'] as const)
    .map((s): TourStep => stops[s])
    .filter((s) => !s.route || !hidden.includes(s.route))

export const allSteps: TourStep[] = Object.values(stops)

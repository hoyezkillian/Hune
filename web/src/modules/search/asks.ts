// Comprendre une demande tapée dans Ctrl+K (« prépare mon live », « ferme Chrome ») et dire
// ce que Hune peut faire. Rien n'est fait ici : ce fichier ne renvoie que des propositions,
// que runAsk.ts exécute une fois choisies. Tout se passe dans la page, sans IA.
//
// Règles à garder :
//  - ce qui ferme, supprime, redémarre ou passe en direct porte un `confirm` ;
//  - dans le doute (négation, « sauf », question « comment… »), on ne propose pas d'agir.
import type { BackupJob, Game, LiveOverview, Mode, ModeChoices, ModeItem, ModeProgram, ModesOverview, ObsState, PanelNow, TidyOverview, TidyRequest } from '../../core/types'
import { isBrowser, modeInfo, parseSite } from '../modes/modes'
import { buildRequest, count, requestSize, stashTabs } from '../tidy/tidy'
import { videoLinkIn } from '../tools/link'
import type { IconName } from './commands'
import type { Route } from '../../App'
import { readLive, type LiveDetails } from './liveDetails'
import { filler, tokenize, typos } from './match'

export type Job =
  | { kind: 'show'; route: Exclude<Route, 'landing'>; anchors: string[]; press?: string; link?: string }
  | { kind: 'mode'; mode: Mode }
  | { kind: 'apps'; open: ModeItem[]; close: ModeProgram[] }
  | LiveJob
  | { kind: 'chain'; asks: Ask[]; /** Morceaux de la phrase laissés de côté */ missed: string[] }
  | { kind: 'favorite'; name: string; on: boolean }
  | { kind: 'obs-launch' } | { kind: 'obs-quit' }
  | { kind: 'live-start' } | { kind: 'live-stop' }
  | { kind: 'scene'; name: string }
  | { kind: 'sound'; name: string; muted: boolean }
  | { kind: 'volume'; id: string; name: string; volume?: number; muted: boolean }
  | { kind: 'panel'; open: boolean }
  | { kind: 'idea'; title: string }
  | { kind: 'tidy'; request: TidyRequest } | { kind: 'tidy-back'; id: string }
  | { kind: 'empty-bin' } | { kind: 'open-bin' } | { kind: 'restart' } | { kind: 'shutdown' }
  | { kind: 'windows-settings'; page: 'update' | 'printers' } | { kind: 'check-update' } | { kind: 'temperature' }
  | { kind: 'backup'; id: string; name: string }
  | { kind: 'game'; appId: number; name: string }

/** Un live à préparer. La carte (stream/LivePlan.tsx) montre `details`, à corriger, et rend `plan`. */
export interface LiveJob {
  kind: 'prepare-live'
  /** Seulement le titre, la catégorie ou la description : ni OBS à ouvrir, ni programmes à fermer */
  only: boolean
  launchObs: boolean
  close: ModeProgram[]
  details: LiveDetails
  plan?: LivePlan
}

/** Ce que la personne a accepté. Vide : inchangé. */
export interface LivePlan {
  title: string
  category: { id: string; name: string } | null
  description: string
  /** Scène montrée en premier */
  scene: string
  /** Scènes toutes faites à ajouter (identifiants de `templates`) */
  create: string[]
}

export interface Confirm {
  /** Ce qui va se passer, une ligne par étape */
  steps: string[]
  /** Programmes à fermer, que l'on peut décocher */
  close: { program: ModeProgram; checked: boolean }[]
  warning?: string
  button: string
  /** Ne se rattrape pas : le bouton « Annuler » est choisi d'avance */
  danger?: boolean
}

export interface Ask {
  id: string
  title: string
  sub: string
  icon: IconName
  job: Job
  confirm?: Confirm
  /** Résultats de la recherche que cette action remplace */
  replaces?: string[]
}

/** Ce que Hune sait du PC en ce moment. null : pas encore lu, ou pas disponible ici. */
export interface AskContext {
  modes: ModesOverview | null
  choices: ModeChoices | null
  obs: ObsState | null
  live: LiveOverview | null
  backups: BackupJob[]
  games: Game[]
  /** Son de chaque appli et jeu en cours */
  now: PanelNow | null
  /** Le panneau par-dessus le jeu existe ici (Windows) */
  panel: boolean
  tidy: TidyOverview | null
}

/** note : pourquoi rien n'est proposé, quand Hune a compris la demande */
export interface Understood { asks: Ask[]; note?: string }

const words = (s: string) => new Set(tokenize(s))
const OPEN = words('ouvre ouvrir ouvres lance lancer lances demarre demarrer allume allumer')
const CLOSE = words('ferme fermer fermes quitte quitter vire virer')
const STOP = words('arrete arreter stoppe stopper stop coupe couper termine terminer finis finir')
const MUTE = words('coupe couper mute muter desactive desactiver')
const UNMUTE = words('remets remettre remet reactive reactiver rallume rallumer active activer unmute demute')
const DOWN = words('baisse baisser baisses diminue diminuer reduis reduire')
const UP = words('monte monter montes augmente augmenter hausse hausser')
const SHOW = words('passe passer mets mettre affiche afficher montre montrer bascule basculer va aller change changer')
const CHANGE = words('change changer mets mettre modifie modifier renomme renommer passe')
const PC = words('pc ordi ordinateur windows machine')
const SLOW = words('rame ramer lent lente lenteur lentement ralentit ralenti lag lague laguer freeze freezer saccade')

/** Le mot tapé, à une faute près s'il est assez long. La première lettre est la bonne : « blague » n'est pas « lague ». */
const same = (typed: string, word: string) => typed === word || (typed.length >= 5 && word.length >= 5 && typed[0] === word[0] && typos(typed, word) <= 1)
const has = (tokens: string[], set: Set<string>) => tokens.some((t) => set.has(t) || [...set].some((w) => same(t, w)))
const any = (tokens: string[], ...list: string[]) => has(tokens, new Set(list))

/** Celui dont le nom contient tous les mots tapés. Le nom exact d'abord, puis le plus court. */
export function named<T>(typed: string[], items: T[], nameOf: (item: T) => string): T | null {
  if (!typed.length) return null
  let best: { item: T; score: number } | null = null
  for (const item of items) {
    const name = tokenize(nameOf(item))
    let score = -name.length / 100
    for (const t of typed) {
      const s = Math.max(...name.map((w) => (w === t ? 3 : w.startsWith(t) && t.length >= 3 ? 2 : same(t, w) ? 1 : 0)), 0)
      if (!s) { score = -1; break }
      score += s
    }
    if (score > 0 && (!best || score > best.score)) best = { item, score }
  }
  return best?.item ?? null
}

const list = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`)

const closeList = (programs: ModeProgram[]) => programs.map((program) => ({ program, checked: true }))
const browserWarning = (programs: ModeProgram[]) => {
  const b = programs.find((p) => isBrowser(p.name.replace(/\.exe$/i, '').toLowerCase()))
  return b && `${b.label} se ferme avec tous ses onglets. Si Hune est ouvert dedans, sa page se ferme aussi.`
}

/** Programme gourmand du Mode Live, avec le nom lisible de Windows quand on l'a. */
function heavyProgram(name: string, choices: ModeChoices | null): ModeProgram {
  const base = name.replace(/\.exe$/i, '')
  return { name, label: choices?.running.find((r) => r.name === base.toLowerCase())?.label ?? base }
}

function modeAsk(m: Mode): Ask {
  const name = modeInfo[m.id].name
  return {
    id: `ask-mode-${m.id}`, title: `Passer en mode ${name}`, sub: m.open.length ? `Ouvre ${list(m.open.map((i) => i.name))}` : 'Ferme ce qui te gêne',
    icon: 'bolt', job: { kind: 'mode', mode: m }, replaces: [`mode-${m.id}`],
    confirm: m.close.length ? {
      steps: [...(m.open.length ? [`Ouvrir ${list(m.open.map((i) => i.name))}`] : []), `Fermer ${list(m.close.map((p) => p.label))}, s’ils sont ouverts`],
      close: [], warning: browserWarning(m.close), button: 'Lancer le mode',
    } : undefined,
  }
}

/** Celle des scènes que la phrase nomme en entier ; la première citée. */
function sceneIn(text: string, { obs }: AskContext): string {
  const t = tokenize(text)
  const names = [...new Set([...(obs?.scenes ?? []).map((s) => s.name), ...(obs?.favorites ?? [])])]
  return names
    .map((name) => ({ name, key: tokenize(name).filter((w) => !filler.has(w)) }))
    .filter((s) => s.key.length > 0 && s.key.every((w) => t.some((x) => same(x, w))))
    .sort((a, b) => t.findIndex((x) => same(x, a.key[0])) - t.findIndex((x) => same(x, b.key[0])) || b.key.length - a.key.length)[0]?.name ?? ''
}

/** Une préparation demandée en une phrase, ou null si la phrase ne parle pas de ça. */
export function livePlan(raw: string, ctx: AskContext): Understood | null {
  const request = readLive(raw)
  if (!request) return null
  const { prepare, change } = request
  const details = asTitle(request.details)
  const { title, description, category, favorites, suggest } = details
  const scene = details.scene && sceneIn(details.scene, ctx)
  // « change le titre en X », « mets la scène Pause » : des demandes plus simples, avec leurs propres règles.
  if (!prepare && (!change || !(request.details.description || category || (title && !/(titre|title).*(\s(en|pour|par|to)\s|[:=«"“])/i.test(raw))))) return null
  if (prepare && ctx.obs?.streaming) return { asks: [], note: 'Tu es déjà en live. Demande-moi plutôt de changer le titre ou la scène.' }
  return { asks: [prepareLive(ctx, {
    title, description, category, favorites, suggest, ...(details.scene && { scene: scene || details.scene }), ...(prepare && !title && !category && { hint: request.rest }),
  }, !prepare)] }
}

/** « La description » de mon live, sans titre : sur Twitch, c'est le titre qui décrit un live. */
const asTitle = ({ description, ...details }: LiveDetails, title = details.title): LiveDetails =>
  title || !description ? { ...details, description } : { ...details, title: description.slice(0, 140) }

/** « titre : X », « commence sur Pause », pendant que la carte attend un oui : complète la même préparation. */
export function moreLive(raw: string, job: LiveJob, ctx: AskContext): Ask | null {
  const request = readLive(raw, true)
  if (!request || !Object.keys(request.details).length) return null
  const { scene, description, ...rest } = asTitle(request.details, request.details.title ?? job.details.title)
  return prepareLive(ctx, { ...job.details, ...rest, ...(description && { description }), ...(scene && { scene: sceneIn(scene, ctx) || scene }) }, job.only)
}

function prepareLive({ live, obs, modes, choices }: AskContext, details: LiveDetails = {}, only = false): Ask {
  // Sans le module Modes (ailleurs que sous Windows), rien ne peut être fermé en douceur.
  const heavy = modes?.available && !only ? (live?.heavy ?? []) : []
  const launchObs = !only && !obs?.connected && !obs?.running
  const close = heavy.map((h) => ({ program: heavyProgram(h.name, choices), checked: h.checked }))
  return {
    id: 'ask-prepare-live', title: only ? 'Changer les infos de ton live' : 'Préparer ton live', sub: only ? 'Titre et catégorie' : launchObs ? 'Ouvre OBS et fait de la place sur ton PC' : 'Fait de la place, puis t’emmène au bouton « Lancer »',
    icon: 'twitch', job: { kind: 'prepare-live', only, launchObs, close: close.filter((c) => c.checked).map((c) => c.program), details },
    confirm: {
      steps: only ? [] : [...(launchObs ? ['OBS s’ouvre, caché près de l’horloge.'] : []), 'Tu ne passes pas en direct : tu lances ton live quand tu veux.'],
      close, warning: close.length ? 'Un programme avec un travail non enregistré te demandera quoi faire.' : undefined, button: only ? 'Enregistrer' : 'Tout préparer',
    },
  }
}

function liveAsks(t: string[], raw: string, ctx: AskContext): Ask[] {
  const { live, obs } = ctx
  const out: Ask[] = []
  const title = /\btitre\b.*?(?:\s(?:en|pour|par)\s+|\s*[:=]\s*|\s*[«"“]\s*)(.+)$/i.exec(raw)?.[1].replace(/^[«"“\s]+|[»"”\s]+$/g, '')
  if (title && has(t, CHANGE)) {
    if (live?.twitch.connected) {
      // La même carte qu'une préparation : la catégorie s'y devine d'après le titre.
      out.push({ ...prepareLive(ctx, { title: title.slice(0, 140) }, true), id: 'ask-title', title: 'Changer le titre de ton live', sub: `« ${title.slice(0, 140)} »`, replaces: ['live-title'] })
    }
    return out
  }

  const idea = /\bid[ée]es?\b(?:\s+(?:de|pour)\s+(?:un\s+|mon\s+)?(?:stream|live))?\s*[:,]?\s+(.+)$/i.exec(raw)?.[1].trim()
  if (idea && any(t, 'note', 'noter', 'ajoute', 'ajouter', 'garde', 'retiens') && !/^(de|pour|un|une) (stream|live)$/i.test(idea)) {
    return [{ id: 'ask-idea', title: 'Noter cette idée de stream', sub: `« ${idea} »`, icon: 'twitch', job: { kind: 'idea', title: idea }, replaces: ['ideas'] }]
  }

  // « ajoute la scène Pause à mes favorites »
  const star = t.some((w) => /^(favori\w*|favou?rites?|etoile)$/.test(w))
  if (star && any(t, 'ajoute', 'ajouter', 'mets', 'garde', 'marque', 'retire', 'retirer', 'enleve', 'enlever', 'supprime', 'add', 'remove')) {
    const name = sceneIn(raw, ctx)
    const on = !any(t, 'retire', 'retirer', 'enleve', 'enlever', 'supprime', 'remove')
    return name ? [{ id: 'ask-favorite', title: on ? `Ajouter « ${name} » à tes scènes favorites` : `Retirer « ${name} » de tes scènes favorites`, sub: 'Proposées en premier quand tu prépares un live', icon: 'twitch', job: { kind: 'favorite', name, on } }] : []
  }

  const onLive = t.some((w) => ['live', 'lives', 'stream', 'streams', 'direct'].includes(w))
  // « prévoir un live », « voir mes anciens lives » : ce n'est pas maintenant.
  const other = any(t, 'idee', 'idees', 'prevoir', 'planifier', 'programmer', 'planning', 'titre', 'categorie', 'ancien', 'anciens', 'revoir', 'annonce', 'annoncer', 'notification', 'telephone', 'clip', 'clips', 'petit', 'chat', 'deck', 'video')
  const mute = t.some((w) => ['micro', 'son', 'sons'].includes(w))
  if ((onLive && !other && !mute) || any(t, 'streamer')) {
    if (any(t, 'prepare', 'preparer', 'pret', 'prete') || any(t, 'streamer')) {
      out.push(prepareLive(ctx))
    } else if (has(t, STOP)) {
      if (obs?.streaming) {
        out.push({
          id: 'ask-live-stop', title: 'Arrêter ton live', sub: 'Dans OBS', icon: 'twitch', job: { kind: 'live-stop' }, replaces: ['live'],
          confirm: { steps: ['Ton live s’arrête tout de suite pour tes spectateurs.'], close: [], button: 'Arrêter le live', danger: true },
        })
      }
    } else if ((has(t, OPEN) || any(t, 'commence', 'commencer', 'go')) && !obs?.streaming) {
      if (obs?.connected) {
        out.push({
          id: 'ask-live-start', title: 'Lancer ton live', sub: 'Tu passes en direct dans OBS', icon: 'twitch', job: { kind: 'live-start' }, replaces: ['live'],
          confirm: {
            steps: [`Tu passes en direct sur Twitch${live?.twitch.title ? `, avec le titre « ${live.twitch.title} »` : ''}.`, `Scène affichée : ${obs.current}`],
            close: [], button: 'Passer en direct', danger: true,
          },
        })
      }
      out.push(prepareLive(ctx))
    }
  }

  if (t.includes('obs') && !onLive && !mute && !t.includes('scene') && obs) {
    if (has(t, OPEN) && !obs.connected && !obs.running) {
      out.push({ id: 'ask-obs', title: 'Ouvrir OBS', sub: 'Caché près de l’horloge', icon: 'twitch', job: { kind: 'obs-launch' }, replaces: ['obs-launch'] })
    } else if (has(t, CLOSE) && (obs.connected || obs.running) && !obs.streaming) {
      out.push({
        id: 'ask-obs-quit', title: 'Fermer OBS', sub: 'Tout de suite', icon: 'twitch', job: { kind: 'obs-quit' }, replaces: ['obs-window'],
        confirm: { steps: ['OBS se ferme. Hune refuse si tu es en live ou si tu enregistres.'], close: [], button: 'Fermer OBS' },
      })
    }
  }

  if (!obs?.connected) return out
  if (mute && (has(t, MUTE) || has(t, UNMUTE))) {
    const kind = t.includes('micro') ? 'mic' : 'desktop'
    const muted = !has(t, UNMUTE)
    for (const s of obs.sounds.filter((x) => x.kind === kind && x.muted !== muted)) {
      out.push({
        id: `ask-sound-${s.name}`, title: `${muted ? 'Couper' : 'Remettre'} « ${s.name} » dans OBS`, sub: muted ? 'Tes spectateurs ne l’entendent plus' : 'Tes spectateurs l’entendent de nouveau',
        icon: 'twitch', job: { kind: 'sound', name: s.name, muted }, replaces: ['obs-mute'],
      })
    }
    return out
  }
  if ((t.includes('scene') || has(t, SHOW)) && !t.includes('mode') && !t.includes('theme')) {
    // Le nom entier d'une scène doit être dans la phrase ; le plus précis gagne. Le verbe n'est
    // pas un nom : « mot de passe » ne montre pas la scène « Pause ».
    const scene = obs.scenes
      .map((s) => ({ name: s.name, key: tokenize(s.name).filter((w) => !filler.has(w)) }))
      .filter((s) => s.key.length > 0 && s.key.every((w) => t.some((x) => x === w || (!SHOW.has(x) && same(x, w)))))
      .sort((a, b) => b.key.length - a.key.length)[0]
    if (scene && scene.name !== obs.current) {
      out.push({ id: 'ask-scene', title: `Afficher la scène « ${scene.name} »`, sub: 'Dans OBS, tout de suite', icon: 'twitch', job: { kind: 'scene', name: scene.name }, replaces: ['obs-scenes'] })
    }
  }
  return out
}

const OFF = words('eteins eteindre eteint etein')
const HEAT = words('temperature temperatures chauffe chauffent chauffer surchauffe surchauffer')
const UPDATE = /\b(?:mises? a jour|mets? a jour|mettre a jour|maj|updates?|nouvelle version)\b/

/** « mise à jour », « température », « imprimante » : on regarde ou on ouvre, rien ne change. Marche aussi en question. */
function checkAsks(t: string[], ctx: AskContext): Ask[] {
  const out: Ask[] = []
  // Un mot de plus (« la température dehors », « mets à jour Chrome ») : ce n'est pas pour Hune.
  const only = (rest: string[], ...known: Set<string>[]) => rest.every((w) => filler.has(w) || PC.has(w) || known.some((s) => s.has(w)))
  const phrase = t.join(' ')
  if (UPDATE.test(phrase) && !any(t, 'jamais', 'pas') && only(phrase.replace(UPDATE, ' ').split(' ').filter(Boolean), OPEN, words('verifie verifier cherche chercher regarde regarder installe installer logiciel version jour'))) {
    const hune: Ask = { id: 'ask-update', title: 'Vérifier si Hune est à jour', sub: 'Hune regarde s’il existe une nouvelle version', icon: 'gear', job: { kind: 'check-update' } }
    const win: Ask = { id: 'ask-windows-update', title: 'Ouvrir les mises à jour de Windows', sub: 'Dans les paramètres de Windows', icon: 'gear', job: { kind: 'windows-settings', page: 'update' } }
    const aboutPc = has(t, PC)
    out.push(...(ctx.panel ? (aboutPc ? [win] : t.includes('hune') ? [hune] : [hune, win]) : aboutPc ? [] : [hune]))
  }
  if (t.some((w) => HEAT.has(w)) && only(t, HEAT, SHOW, words('voir donne trop beaucoup carte graphique gpu processeur cpu combien fort'))) {
    out.push({ id: 'ask-temperature', title: 'Voir la température de ton PC', sub: 'Carte graphique et processeur, si ton PC les donne', icon: 'server', job: { kind: 'temperature' } })
  }
  if (ctx.panel && any(t, 'imprimante', 'imprimantes') && !t.includes('3d')) {
    out.push({ id: 'ask-printers', title: 'Ouvrir tes imprimantes', sub: 'Pour en ajouter une, ou voir ce qui bloque', icon: 'gear', job: { kind: 'windows-settings', page: 'printers' } })
  }
  return out
}

function pcAsks(t: string[], ctx: AskContext, question: boolean): Ask[] {
  const out: Ask[] = []
  const elsewhere = any(t, 'live', 'stream', 'internet', 'wifi', 'connexion', 'apercu') || t.includes('obs')
  if (has(t, SLOW) && !elsewhere) {
    out.push({ id: 'ask-slow', title: 'Chercher pourquoi ton PC rame', sub: 'Hune regarde ce qui le ralentit, et te propose quoi faire', icon: 'broom', job: { kind: 'show', route: 'care', anchors: ['slow'], press: 'slow' }, replaces: ['slow'] })
  }
  const bin = any(t, 'corbeille')
  if (!bin && (any(t, 'nettoie', 'nettoyer', 'nettoyage', 'menage') || (any(t, 'libere', 'liberer', 'fais', 'faire', 'gagner') && any(t, 'place', 'espace')))) {
    out.push({ id: 'ask-clean', title: 'Chercher ce qui prend de la place', sub: 'Rien n’est supprimé : tu choisis après', icon: 'broom', job: { kind: 'show', route: 'care', anchors: ['clean'], press: 'clean' }, replaces: ['clean'] })
  }
  out.push(...checkAsks(t, ctx))
  if (question) return out
  if (bin && any(t, 'vide', 'vider', 'supprime', 'supprimer', 'efface', 'effacer')) {
    out.push({
      id: 'ask-empty-bin', title: 'Vider la corbeille', sub: 'Tout de suite', icon: 'broom', job: { kind: 'empty-bin' },
      confirm: { steps: ['Tout ce qui est dans la corbeille est supprimé pour de bon.'], close: [], button: 'Vider la corbeille', danger: true },
    })
  } else if (bin && (has(t, OPEN) || any(t, 'recupere', 'recuperer', 'montre', 'voir'))) {
    out.push({ id: 'ask-open-bin', title: 'Ouvrir la corbeille', sub: 'Pour y reprendre un fichier', icon: 'broom', job: { kind: 'open-bin' }, replaces: ['bin'] })
  }
  if (any(t, 'redemarre', 'redemarrer', 'reboot', 'rebooter') && has(t, PC)) {
    out.push({
      id: 'ask-restart', title: 'Redémarrer ton PC', sub: 'Enregistre ton travail avant', icon: 'broom', job: { kind: 'restart' },
      confirm: { steps: ['Ton PC redémarre tout de suite et ferme tout ce qui est ouvert.'], close: [], warning: ctx.obs?.streaming ? 'Tu es en live : il sera coupé.' : undefined, button: 'Redémarrer', danger: true },
    })
  }
  // « éteins le PC » et rien d'autre : « dans 1 h », « quand j'ai fini » ou « l'écran du PC » ne l'éteignent pas maintenant.
  if (ctx.panel && t.some((w) => PC.has(w)) && t.every((w) => PC.has(w) || OFF.has(w) || CLOSE.has(w) || STOP.has(w) || ['le', 'mon', 'l', 'ce', 'stp', 'svp', 'maintenant', 'tu', 'peux', 'hune'].includes(w)) && t.some((w) => OFF.has(w) || CLOSE.has(w) || ['arrete', 'arreter'].includes(w))) {
    out.push({
      id: 'ask-shutdown', title: 'Éteindre ton PC', sub: 'Enregistre ton travail avant', icon: 'broom', job: { kind: 'shutdown' },
      confirm: { steps: ['Ton PC s’éteint tout de suite et ferme tout ce qui est ouvert.'], close: [], warning: ctx.obs?.streaming ? 'Tu es en live : il sera coupé.' : undefined, button: 'Éteindre', danger: true },
    })
  }
  if (any(t, 'sauvegarde', 'sauvegarder')) {
    const rest = t.filter((w) => !filler.has(w) && !same(w, 'sauvegarde') && !same(w, 'sauvegarder') && !has([w], OPEN))
    const job = named(rest, ctx.backups, (b) => b.name)
    if (job) out.push({ id: 'ask-backup', title: `Lancer la sauvegarde « ${job.name} »`, sub: 'Tout de suite', icon: 'archive', job: { kind: 'backup', id: job.id, name: job.name }, replaces: [`backup-${job.id}`] })
  }
  return out
}

function modeAsks(t: string[], ctx: AskContext): Ask[] {
  if (!ctx.modes?.available) return []
  const wish = any(t, 'vais', 'veux', 'envie') && !t.includes('quoi') && !t.includes('live')
  const id = t.includes('mode')
    ? (any(t, 'jeu', 'jeux', 'gaming', 'jouer') ? 'game' : any(t, 'travail', 'travailler', 'bosser', 'cours') ? 'work' : any(t, 'soiree', 'soir', 'film', 'detente') ? 'evening' : null)
    : wish && t.at(-1) === 'jouer' ? 'game' : wish && any(t, 'travailler', 'bosser') ? 'work' : null
  const mode = ctx.modes.modes.find((m) => m.id === id && m.configured)
  return mode ? [modeAsk(mode)] : []
}

/** La phrase parle-t-elle du son ? Si oui, il faut lire le volume de chaque appli. */
export const wantsSound = (raw: string) => {
  const t = tokenize(raw)
  return [DOWN, UP, MUTE, UNMUTE].some((set) => has(t, set)) || any(t, 'son', 'volume', 'fort') || level(raw) !== null
}

/** « à 30 », « 30 % » */
function level(raw: string): number | null {
  const m = /(?:^|\s)[àa]\s+(\d{1,3})(?=\s*%|\s|$)|(\d{1,3})\s*%/i.exec(raw)
  const n = m ? Number(m[1] ?? m[2]) : NaN
  return n <= 100 ? n : null
}

const PLAYERS = ['spotify', 'deezer', 'music', 'musique', 'tidal', 'vlc', 'foobar2000']

/** Le volume de Windows : tout le PC (id vide) ou une seule appli. */
function volumeAsks(t: string[], raw: string, ctx: AskContext): Understood & { app: boolean } {
  const none = { asks: [], app: false }
  const sound = ctx.now?.sound
  if (!sound?.master || any(t, 'sauf', 'excepte', 'sans', 'scene', 'obs', 'micro')) return none
  const set = level(raw)
  const louder = has(t, UP) || (t.includes('plus') && t.includes('fort'))
  const lower = has(t, DOWN) || (t.includes('moins') && t.includes('fort'))
  const mute = has(t, MUTE)
  if (!(set !== null && (louder || lower || has(t, CHANGE) || any(t, 'son', 'volume', 'regle', 'regler'))) && !louder && !lower && !mute && !has(t, UNMUTE)) return none

  const about = ['son', 'volume', 'bruit', 'fort', 'moins', 'peu', 'regle', 'regler', 'appli', 'application']
  const typed = t.filter((w) => !filler.has(w) && !about.includes(w) && !/^\d+$/.test(w) && ![DOWN, UP, MUTE, UNMUTE, CHANGE].some((s) => has([w], s)))
  let target: { id: string; name: string; volume: number; muted: boolean } | null = null
  if (!typed.length) {
    if (any(t, 'son', 'volume', 'bruit')) target = { id: '', name: 'tout le PC', ...sound.master }
  } else if (typed.length === 1 && typed[0] === 'musique') {
    target = sound.apps.find((a) => tokenize(a.name).some((w) => PLAYERS.includes(w))) ?? null
  } else if (typed.length === 1 && typed[0] === 'jeu') {
    target = ctx.now?.stats.game ? named(tokenize(ctx.now.stats.game), sound.apps, (a) => a.name) : null
  } else {
    target = named(typed, sound.apps, (a) => a.name)
  }
  if (!target) return none

  const { id, name, volume, muted } = target
  const app = id !== ''
  const of = app ? ` de ${name}` : ' du PC'
  const ask = (title: string, change: { volume?: number; muted: boolean }): Understood & { app: boolean } =>
    ({ app, asks: [{ id: `ask-volume-${id}`, title, sub: app ? 'Sur ton PC, les autres applis ne changent pas' : 'Toutes les applis en même temps', icon: 'gamepad', job: { kind: 'volume', id, name, ...change }, replaces: ['mixer'] }] })
  if (set !== null || louder || lower) {
    // Un pas qui s'entend, sans jamais tout couper.
    const to = set ?? (louder ? Math.min(100, volume + 20) : volume > 40 ? volume - 20 : Math.ceil(volume / 2))
    if (to === volume && !muted) return { app, asks: [], note: `Le son${of} est déjà à ${volume} %.` }
    return ask(`Mettre le son${of} à ${to} %`, { volume: to, muted: false })
  }
  if (mute === muted) return { app, asks: [], note: app ? `Le son${of} est déjà ${muted ? 'coupé' : 'allumé'}.` : undefined }
  return ask(`${mute ? 'Couper' : 'Remettre'} le son${of}`, { muted: mute })
}

function panelAsks(t: string[], ctx: AskContext): Ask[] {
  if (!ctx.panel || !any(t, 'panneau', 'overlay') || any(t, 'configuration', 'config', 'controle')) return []
  const open = has(t, OPEN) || has(t, SHOW)
  if (!open && !has(t, CLOSE)) return []
  return [{
    id: 'ask-panel', title: open ? 'Ouvrir le panneau Hune' : 'Fermer le panneau Hune', sub: open ? 'Par-dessus ton jeu ou tes fenêtres' : 'Tout de suite', icon: 'gamepad',
    job: { kind: 'panel', open }, replaces: ['panel'],
  }]
}

const TIDY = words('range ranger rangez')
const BACK = words('rouvre rouvrir reouvre reouvrir retrouve retrouver remets remettre ramene ramener')
const ALL = words('tout tous toutes')
const TABS = words('onglet onglets')
const THINGS = words('appli applis application applications logiciel logiciels programme programmes fenetre fenetres bureau ecran bazar bordel')
const LEFTOVERS = words('traine trainent ouvert ouverts ouvertes cote range ranges rangees')

/** « range tout », « ferme mes onglets », « rouvre mes onglets ». Un mot de plus (« sauf Chrome », « mes photos ») et on ne propose rien. */
function tidyAsks(t: string[], ctx: AskContext): Understood | null {
  const { tidy } = ctx
  if (!tidy?.available || any(t, 'sauf', 'excepte', 'sans')) return null
  const [wanted, tabs, things] = [t.some((w) => ALL.has(w)), has(t, TABS), has(t, THINGS)]
  const known = [TIDY, BACK, CLOSE, ALL, TABS, THINGS, LEFTOVERS]
  if (!(wanted || tabs || things) || t.some((w) => !filler.has(w) && !known.some((s) => has([w], s)))) return null

  if (has([t[0]], BACK)) {
    const last = tidy.stashes.find((s) => !s.openedAt && (!tabs || stashTabs(s) > 0))
    if (!last) return { asks: [], note: 'Rien n’est mis de côté en ce moment.' }
    return { asks: [{ id: 'ask-tidy-back', title: `Rouvrir ${count(last.apps.length, stashTabs(last))}`, sub: 'Ton dernier rangement', icon: 'archive', job: { kind: 'tidy-back', id: last.id }, replaces: ['tidy-back'] }] }
  }
  const tidying = has(t, TIDY)
  // « ferme les applis » sans « toutes » reste trop vague.
  if (!tidying && !(has(t, CLOSE) && (wanted || tabs))) return null
  if (tidy.live) return { asks: [], note: 'Tu es en live : choisis toi-même quoi fermer dans « Tout ranger ».' }
  const all = buildRequest(tidy, {})
  const request: TidyRequest = { ...all, apps: tabs && !things ? [] : all.apps, tabs: things && !tabs ? [] : all.tabs }
  const size = requestSize(request)
  if (!size.apps && !size.tabs) return { asks: [], note: tabs && !tidy.tabs.length ? 'Pour tes onglets, ajoute d’abord l’extension dans « Tout ranger ».' : 'Rien ne traîne : tout ce qui est ouvert vient de servir.' }
  const names = tidy.apps.filter((a) => request.apps.includes(a.name)).map((a) => a.label)
  return { asks: [{
    id: 'ask-tidy', title: `Ranger ${count(size.apps, size.tabs)}`, sub: 'Tu pourras tout rouvrir', icon: 'archive', job: { kind: 'tidy', request }, replaces: ['tidy', 'tidy-now'],
    confirm: {
      steps: [...(names.length ? [`Fermer ${list(names)}`] : []), ...(size.tabs ? [`Mettre ${count(0, size.tabs)} de côté`] : []), 'Garder la liste dans « Tout ranger », pour tout rouvrir'],
      close: [], warning: 'Si un travail n’est pas enregistré, l’appli te le demande d’abord. Pour choisir, ouvre la page « Tout ranger ».', button: 'Ranger',
    },
  }] }
}

const COMPRESS = words('compresse compresser compression allege alleger reduis reduire')
const CONVERT = words('convertis convertir converti conversion transforme transformer')
const SORT = words('range ranger trie trier classe classer organise organiser')
const FETCH = words('telecharge telecharger recupere recuperer enregistre enregistrer')
const MEDIA = words('video videos clip clips image images photo photos fichier fichiers audio musique gif')
const FORMATS = words('mp4 mp3 gif jpg jpeg png webp heic mkv mov avi webm')

const toolAsk = (id: string, title: string, sub: string, anchor: string, replaces: string[], more: { press?: string; link?: string } = {}): Ask =>
  ({ id: `ask-${id}`, title, sub, icon: 'wrench', job: { kind: 'show', route: 'tools', anchors: [anchor], ...more }, replaces })

/** « compresse une vidéo pour Discord », « range mes téléchargements ». Hune ouvre le bon outil : le fichier se choisit là-bas. */
function toolAsks(t: string[]): Ask[] {
  if (has(t, SORT) && any(t, 'telechargement', 'telechargements')) return [toolAsk('sort-downloads', 'Regarder ce qui traîne dans tes téléchargements', 'Rien ne bouge : tu choisis après', 'sort-downloads', ['sort-downloads'], { press: 'sort-downloads' })]
  if (any(t, 'capture', 'capturer', 'screenshot') && !t.includes('scene')) return [toolAsk('capture', 'Faire une capture d’écran', 'Toute l’image, ou juste une zone', 'capture', ['capture'])]
  const pdf = t.includes('pdf') || t.includes('pdfs')
  if (pdf && (has(t, CONVERT) || any(t, 'fusionne', 'fusionner', 'assemble', 'assembler', 'reunis', 'reunir', 'decoupe', 'decouper', 'separe', 'separer', 'fais', 'faire', 'mets', 'mettre'))) return [toolAsk('pdf', 'Assembler ou découper un PDF', 'Dépose tes fichiers, Hune fait le reste', 'drop', ['pdf'])]
  if (has(t, COMPRESS) && (has(t, MEDIA) || t.includes('discord'))) return [toolAsk('compress', 'Alléger un fichier pour l’envoyer', 'Dépose-le, Hune le fait tenir dans Discord', 'drop', ['compress'])]
  if ((has(t, CONVERT) && (has(t, MEDIA) || t.some((w) => FORMATS.has(w)))) || (any(t, 'mets', 'mettre') && t.some((w) => FORMATS.has(w)))) return [toolAsk('convert', 'Convertir un fichier', 'Dépose-le, puis choisis le format', 'drop', ['convert-video', 'convert-image'])]
  if (has(t, FETCH) && any(t, 'video', 'tiktok', 'youtube') && !any(t, 'vod', 'rediffusion', 'twitch')) return [toolAsk('video-link', 'Récupérer ta vidéo avec son lien', 'Colle le lien YouTube ou TikTok', 'video-link', ['video-link'])]
  return []
}

// Sites que l'on ouvre par leur nom, quand aucune appli ne porte ce nom.
const sites: Record<string, string> = {
  youtube: 'youtube.com', netflix: 'netflix.com', twitch: 'twitch.tv', tiktok: 'tiktok.com', gmail: 'mail.google.com', google: 'google.com', instagram: 'instagram.com',
  facebook: 'facebook.com', twitter: 'x.com', reddit: 'reddit.com', wikipedia: 'fr.wikipedia.org', amazon: 'amazon.fr', github: 'github.com', chatgpt: 'chatgpt.com', deezer: 'deezer.com', whatsapp: 'web.whatsapp.com',
}

/** La phrase parle-t-elle d'ouvrir ou de fermer ? Si oui, il faut la liste des applis de Windows. */
export const wantsApps = (raw: string) => { const t = tokenize(raw); return has(t, OPEN) || has(t, CLOSE) || any(t, 'joue', 'jouer') }

function appAsks(raw: string, ctx: AskContext): Understood {
  const all = tokenize(raw)
  // « ferme tout sauf Chrome » ne doit surtout pas fermer Chrome.
  if (any(all, 'sauf', 'excepte', 'sans', 'tout', 'tous', 'toutes')) return { asks: [] }
  const open: ModeItem[] = []
  const close: ModeProgram[] = []
  const closed: string[] = []
  const asks: Ask[] = []
  let verb: 'open' | 'close' | null = null
  for (const part of raw.split(/\s+(?:et|puis|ensuite)\s+|\s*[,+&;]\s*/i)) {
    const t = tokenize(part)
    if (has(t, CLOSE)) verb = 'close'
    else if (has(t, OPEN) || any(t, 'joue', 'jouer')) verb = 'open'
    if (!verb) return { asks: [] } // la phrase doit commencer par ce qu'on veut faire
    const typed = t.filter((w) => !filler.has(w) && !has([w], OPEN) && !has([w], CLOSE) && !['joue', 'jouer', 'appli', 'application', 'logiciel', 'jeu', 'site'].includes(w))
    if (verb === 'close') {
      const p = named(typed, ctx.choices?.running ?? [], (r) => r.label) ?? named(typed, ctx.choices?.running ?? [], (r) => r.name)
      const known = named(typed, ctx.choices?.apps ?? [], (a) => a.name)
      if (p) { if (!close.some((c) => c.name === p.name)) close.push({ name: p.name, label: p.label }) }
      else if (known) closed.push(known.name)
      continue
    }
    const app = named(typed, ctx.choices?.apps ?? [], (a) => a.name)
    const game = named(typed, ctx.games.filter((g) => g.installed), (g) => g.name)
    const address = part.split(/\s+/).map((w) => (/\.[a-z]{2,}(\/|$)/i.test(w) ? parseSite(w) : null)).find(Boolean)
    const site = address ?? (typed.length === 1 && sites[typed[0]] ? parseSite(sites[typed[0]]) : null)
    if (address && ctx.modes?.available) open.push({ kind: 'site', ...address })
    else if (app) { if (!open.some((o) => o.id === app.id)) open.push({ kind: 'app', id: app.id, name: app.name }) }
    else if (game) asks.push({ id: `ask-game-${game.appId}`, title: `Jouer à ${game.name}`, sub: 'Avec Steam', icon: 'gamepad', job: { kind: 'game', appId: game.appId, name: game.name }, replaces: [`game-${game.appId}`] })
    else if (site && ctx.modes?.available) open.push({ kind: 'site', ...site })
  }
  if (open.length || close.length) {
    const doing = [open.length && `Ouvrir ${list(open.map((o) => o.name))}`, close.length && `Fermer ${list(close.map((c) => c.label))}`].filter(Boolean) as string[]
    asks.unshift({
      id: 'ask-apps', title: doing.length > 1 ? `${doing[0]}, ${doing[1][0].toLowerCase()}${doing[1].slice(1)}` : doing[0], sub: close.length ? 'Comme si tu cliquais sur la croix' : 'Tout de suite', icon: 'bolt', job: { kind: 'apps', open, close },
      confirm: close.length ? {
        steps: open.length ? [doing[0]] : [], close: closeList(close),
        warning: browserWarning(close) ?? 'Si un travail n’est pas enregistré, l’appli te le demande d’abord.', button: open.length ? 'C’est parti' : 'Fermer',
      } : undefined,
    })
  }
  return { asks, note: !asks.length && closed.length ? `${list(closed)} ${closed.length > 1 ? 'ne sont pas ouverts' : 'n’est pas ouvert'} en ce moment.` : undefined }
}

/** Ce que Hune propose de faire pour cette phrase, le plus probable d'abord. */
export function understand(raw: string, ctx: AskContext): Understood {
  const text = raw.trim()
  const t = tokenize(text)
  if (!t.length) return { asks: [] }
  // Un lien contient n'importe quelles lettres : on le regarde avant les mots. « ouvre <lien> » reste une ouverture de site.
  const link = videoLinkIn(text)
  if (link && !has(tokenize(text.split(/https?:/i)[0]), OPEN)) return { asks: [toolAsk('video-link', 'Récupérer cette vidéo en MP4', 'Si c’est la tienne, ou si tu en as le droit', 'video-link', ['video-link'], { link })] }
  // Avant les mots interdits : un titre a le droit de contenir « pas » ou « jamais ».
  const planned = livePlan(text, ctx)
  if (planned) return planned
  const question = ['comment', 'pourquoi', 'est', 'quand', 'quel', 'quels', 'quelle', 'quelles'].includes(t[0])
  const negated = t.includes('pas') || t.includes('jamais') || t.includes('plus') && t.some((w) => w === 'ne' || w === 'n')
  if (question || negated) return { asks: pcAsks(t, ctx, true) }

  // Un titre ou une idée peut contenir n'importe quel mot : on n'y cherche rien d'autre.
  const live = liveAsks(t, text, ctx)
  if (live.some((a) => a.id === 'ask-title' || a.job.kind === 'idea') || (t.includes('titre') && has(t, CHANGE))) return { asks: live }
  const panel = panelAsks(t, ctx)
  if (panel.length) return { asks: panel }
  // « coupe le son de Spotify » parle de Spotify, pas du son envoyé dans OBS.
  const volume = volumeAsks(t, text, ctx)
  if (volume.app) return volume
  const direct = [...live, ...volume.asks, ...modeAsks(t, ctx), ...pcAsks(t, ctx, false)]
  if (direct.length || volume.note) return { asks: direct, note: volume.note }
  const tools = toolAsks(t)
  if (tools.length) return { asks: tools }
  // OBS a ses propres règles : jamais fermé en live, et « obs » n'est pas Obsidian.
  if (t.includes('obs')) {
    if (has(t, OPEN) && (ctx.obs?.connected || ctx.obs?.running)) return { asks: [], note: 'OBS est déjà ouvert.' }
    if (has(t, CLOSE) && ctx.obs?.streaming) return { asks: [], note: 'Tu es en live : OBS reste ouvert.' }
    return { asks: [] }
  }
  return tidyAsks(t, ctx) ?? appAsks(text, ctx)
}

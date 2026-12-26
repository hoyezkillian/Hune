// Tout ce que Hune sait faire d'autre quand on le lui demande : enregistrer avec OBS, prévoir un live, bloquer
// une adresse, régler le brief, le téléphone, les modes, les raccourcis… Lu dans les deux langues, sans IA.
// Les gestes de tous les jours (ouvrir, fermer, ranger, son, live) sont dans asks.ts, l'allure de Hune dans
// looks.ts. Ici on ne fait que comprendre : deedsDo.ts agit.
//
// Règles à garder :
//  - chaque mot doit être compris (words.ts), sauf dans un texte dicté : une note, un titre, un nom ;
//  - ce qui supprime, bloque ou envoie quelque chose ailleurs porte un `confirm` ;
//  - ce qui affaiblirait la protection du PC (couper le pare-feu) n'est jamais proposé.
import type { Route } from '../../App'
import { readyId } from '../stream/challengeBlocks'
import type { BackupInput, ChallengePress, ModeId, ModeItem, ModeProgram, ObsKind, PanelChange, Reminder, ShortcutAction } from '../../core/types'
import { isIp } from '../actions/actions'
import { modeInfo } from '../modes/modes'
import { siteAddress, siteName } from '../overview/siteLinks'
import { dayText, repeatText } from '../reminders/when'
import type { Corner } from '../stream/mini'
import type { Ask, AskContext, Understood } from './asks'
import type { IconName } from './commands'
import { readLive } from './liveDetails'
import { tokenize } from './match'
import { readReminder } from './reminders'
import { monthNames, readLength, readTime, readWhen } from './when'
import { any, BIGGER, forbids, level, list, named, OFF, ON, said, sceneIn, sites, SMALLER, words } from './words'

type Page = Exclude<Route, 'landing'>

export type Deed =
  | { do: 'go'; route: Page; anchors: string[] }
  // OBS et live
  | { do: 'record'; on: boolean } | { do: 'replay' } | { do: 'obs-window'; show: boolean } | { do: 'obs-connect' }
  | { do: 'transition'; name: string } | { do: 'obs-volume'; name: string; volume: number }
  | { do: 'scene-new'; template: string } | { do: 'scene-rename'; from: string; to: string } | { do: 'scene-delete'; name: string }
  | { do: 'item-show'; scene: string; id: number; name: string; visible: boolean } | { do: 'item-new'; scene: string; what: ObsKind; text?: string }
  | { do: 'challenge'; what: ChallengePress; name?: string; by?: number }
  | { do: 'challenge-add'; name: string }
  | { do: 'discord-live'; which: 'announce' | 'recap'; on: boolean }
  | { do: 'plan'; start: Date; minutes: number; title: string; game: string } | { do: 'plan-remove'; id: string; title: string }
  | { do: 'idea-status'; id: string; title: string } | { do: 'idea-remove'; id: string; title: string }
  | { do: 'mini'; video?: boolean; chat?: boolean; corner?: Corner }
  // PC et protection
  | { do: 'capture'; delay: number } | { do: 'snip' }
  | { do: 'ip'; block: boolean; ip: string } | { do: 'firewall' } | { do: 'defender' }
  | { do: 'brief'; discord: boolean } | { do: 'brief-hour'; hour: number } | { do: 'brief-discord'; on: boolean }
  | { do: 'backup-new'; input: BackupInput } | { do: 'backup-remove'; id: string; name: string }
  | { do: 'undo-sort' }
  // Réglages
  | { do: 'autostart'; on: boolean } | { do: 'server'; on: boolean } | { do: 'update' } | { do: 'elevate' }
  | { do: 'phone-test' } | { do: 'phone-off' } | { do: 'phone-kind'; kind: PhoneKind; on: boolean }
  | { do: 'discord-test' } | { do: 'severity'; critical: boolean }
  | { do: 'panel-set'; patch: PanelChange }
  | { do: 'key'; what: string; keys: string }
  | { do: 'mode-edit'; mode: ModeId; open: { add: ModeItem[]; remove: ModeItem[] }; close: { add: ModeProgram[]; remove: ModeProgram[] } }
  | { do: 'tour'; assistant?: boolean } | { do: 'news' } | { do: 'edit-menu' }
  // Jeux, vidéos, notes
  | { do: 'deals' } | { do: 'goal'; appId: number; game: string; title: string; hours: number }
  | { do: 'goal-done'; id: string; title: string }
  | { do: 'vod' }
  | { do: 'remind'; text: string; at: Date; repeat: Reminder['repeat'] } | { do: 'remind-list' } | { do: 'remind-remove'; id: string; text: string } | { do: 'remind-clear' }
  | { do: 'memo'; text: string } | { do: 'memo-read' } | { do: 'memo-clear' }
  | { do: 'link-add'; url: string } | { do: 'link-remove'; url: string }

type PhoneKind = 'security' | 'live' | 'upload' | 'chat'

const NOW = 'Tout de suite'
const make = (id: string, title: string, sub: string, icon: IconName, deed: Deed, more: Pick<Ask, 'confirm' | 'replaces'> = {}): Ask =>
  ({ id: `ask-${id}`, title, sub, icon, job: { kind: 'deed', deed }, ...more })
/** Gardé par la page elle-même : le panneau par-dessus le jeu, qui a la sienne, ne peut pas le faire. */
export const ownPage: Deed['do'][] = ['go', 'tour', 'news', 'edit-menu', 'memo', 'memo-read', 'memo-clear', 'link-add', 'link-remove', 'mini']
/** Ce qui se fait en démo comme dans l'appli */
export const inPage: Deed['do'][] = [...ownPage, 'remind', 'remind-list', 'remind-remove', 'remind-clear']
const sure = (step: string, button: string, more: { danger?: boolean; warning?: string } = {}): Pick<Ask, 'confirm'> => ({ confirm: { steps: [step], close: [], button, ...more } })
const one = (ask: Ask): Understood => ({ asks: [ask] })
const note = (text: string): Understood => ({ asks: [], note: text })
const assistantTour = () => one(make('assistant-tour', 'Faire la visite de l’Assistant', 'Ce que tu peux me demander, exemple par exemple', 'gear', { do: 'tour', assistant: true }, { replaces: ['assistant-tour'] }))

const START = words('lance lancer demarre demarrer commence commencer start begin fais faire do make')
const END = words('arrete arreter stoppe stopper stop termine terminer finis finir coupe couper end finish')
const SHOW = words('affiche afficher montre montrer ouvre ouvrir remets remettre mets mettre show display open bring put')
const HIDE = words('cache cacher masque masquer enleve enlever retire retirer reduis reduire hide remove minimize')
const DELETE = words('supprime supprimer efface effacer enleve enlever retire retirer annule annuler delete remove cancel erase')
const ADD = words('ajoute ajouter mets mettre add put insere inserer')
const PHONE = words('telephone tel portable mobile iphone smartphone phone')
const NOTIFY = words('notification notifications notif notifs alerte alertes alert alerts previens prevenir notifie notifier avertis avertir notify message messages')

type Reader = (raw: string, ctx: AskContext) => Understood | null

// ── Texte dicté : lu avant les mots interdits, car il peut contenir « pas » ou « jamais » ──

const reminders: Reader = (raw, ctx) => {
  const now = ctx.today ?? new Date()
  const r = readReminder(raw, now, ctx.reminders)
  switch (r?.kind) {
    case undefined: return null
    case 'add': {
      const when = [dayText(r.at, now), repeatText(r.repeat, r.at)].filter(Boolean).join(' · ')
      return one(make('remind', `Te rappeler « ${r.text} »`, `${when.slice(0, 1).toUpperCase()}${when.slice(1)}`, 'bell', { do: 'remind', text: r.text, at: r.at, repeat: r.repeat }, { replaces: ['reminders', 'note'] }))
    }
    case 'list': return one(make('remind-list', 'Tes rappels', 'Ce que Hune va te rappeler', 'bell', { do: 'remind-list' }, { replaces: ['reminders'] }))
    case 'remove': return one(make('remind-remove', `Supprimer le rappel « ${r.text} »`, 'Hune ne te préviendra plus', 'bell', { do: 'remind-remove', id: r.id, text: r.text }, { ...sure('Hune ne te préviendra plus.', 'Supprimer'), replaces: ['reminders'] }))
    case 'clear': return one(make('remind-clear', 'Supprimer tous tes rappels', 'Hune ne te préviendra plus', 'bell', { do: 'remind-clear' }, { ...sure('Tous tes rappels sont supprimés pour de bon.', 'Tout supprimer', { danger: true }), replaces: ['reminders'] }))
    case 'hour': return note('À quelle heure ? Par exemple : « rappelle-moi de lancer le live à 20 h ».')
    case 'past': return note('Cette heure est déjà passée. Redis-moi le jour et l’heure.')
    case 'often': return note('Je sais répéter un rappel tous les jours, ou toutes les semaines.')
    case 'far': return note('C’est trop loin : choisis une date dans les deux ans.')
    case 'which': return note('Lequel ? Dis-moi son nom ou son heure.')
    case 'none': return note('Je ne trouve pas ce rappel.')
  }
}

const memo: Reader = (raw) => {
  const m = /^\s*(?:(?:peux[- ]tu|tu peux|can you|please)\s+)?(?:(?:note|noter|retiens|retenir|rappelle[- ]moi|souviens[- ]toi|remember|remind me|write down|note down|take a note)(?:\s*:\s*|\s+(?:que|qu['’]|de|d['’]|to|that)\s*|\s+)|(?:ajoute|add)\s+(?:à|a|dans|to|in)\s+(?:mon|ma|mes|my|the)\s+(?:pense[- ]b[êe]te|notes?|liste|list)\s*:?\s*)(.+?)\s*$/i.exec(raw)
  // « ajoute du pain à ma liste »
  const onto = /^\s*(?:ajoute|mets|add|put)\s+(?:(?:du|de la|de l['’]|des)\s*)?(.+?)\s+(?:à|a|dans|sur|to|on|in)\s+(?:mon|ma|mes|my|the)\s+(?:pense[- ]b[êe]te|notes?|liste(?: de courses)?|(?:shopping |to[- ]do )?list|sticky note)\s*$/i.exec(raw)
  if (onto && !forbids(raw)) return one(make('memo', 'Noter dans ton pense-bête', `« ${onto[1]} »`, 'grid', { do: 'memo', text: onto[1] }, { replaces: ['note'] }))
  if (!m) return null
  const text = m[1].replace(/^(?:ça|ca|this)\s*:\s*/i, '').replace(/^[«"“]\s*|\s*[»"”]$/g, '').trim()
  const t = tokenize(raw)
  if (any(t, 'idee', 'idees', 'idea', 'stream') || ['pas', 'not'].includes(tokenize(text)[0]) || tokenize(text).length < 2 && !raw.includes(':')) return null
  const later = /rappelle|remind/i.test(m[0])
  return one(make('memo', 'Noter dans ton pense-bête', `« ${text.slice(0, 80)}${text.length > 80 ? '…' : ''} »${later ? '. Ajoute une heure pour que Hune te prévienne' : ''}`, 'grid', { do: 'memo', text }, { replaces: ['note'] }))
}

const scenes: Reader = (raw, ctx) => {
  const names = ctx.obs?.scenes.map((s) => s.name) ?? []
  const rename = /^\s*(?:renomme[rz]?|rename)\s+(?:la\s+|ma\s+|the\s+|my\s+)?(?:sc[èe]ne\s+(.+?)|(.+?)\s+scene)\s+(?:en|to|as|par)\s+[«"“]?\s*(.+?)\s*[»"”]?\s*$/i.exec(raw)
  if (!rename) return null
  if (!ctx.obs?.connected) return note('Ouvre d’abord OBS, puis redemande-le-moi.')
  const from = sceneIn(rename[1] ?? rename[2], names)
  if (!from) return note('Je ne trouve pas cette scène dans OBS.')
  const to = rename[3].slice(0, 60)
  return one(make('scene-rename', `Renommer la scène « ${from} » en « ${to} »`, 'Dans OBS', 'twitch', { do: 'scene-rename', from, to }, { replaces: ['obs-scenes'] }))
}

/** Un jeu de sa bibliothèque. « Hades 2 » s'écrit « Hades II » sur Steam. */
export function gameIn(text: string, { games }: AskContext) {
  const typed = tokenize(text)
  const roman = typed.map((w) => ({ 2: 'ii', 3: 'iii', 4: 'iv', 5: 'v' })[w] ?? w)
  return named(typed, games, (g) => g.name) ?? named(roman, games, (g) => g.name)
}

const planning: Reader = (raw, ctx) => {
  const t = tokenize(raw)
  if (!any(t, 'live', 'lives', 'stream', 'streams')) return null
  const now = ctx.today ?? new Date()
  const cancel = /^\s*(?:supprime|annule|retire|enl[èe]ve|delete|cancel|remove)\b/i.test(raw)
  const plan = /(?<!\p{L})(?:pr[ée]vo(?:is|ir|ie)|planifie[rz]?|programme[rz]?|schedule|plan)(?!\p{L})|^\s*(?:ajoute|add|mets|put)\b.*\b(?:planning|calendrier|agenda|schedule|calendar)\b/iu.test(raw)
  // « mets un live demain à 21 h »
  const put = /^\s*(?:mets?|ajoute|cale|add|put|set)\s+(?:un|a)\s+(?:live|stream)(?!\p{L})/iu.test(raw) && !!readWhen(raw, now)?.time
  if (!(cancel || plan || put) || forbids(raw)) return null
  const when = readWhen(raw, now)
  if (cancel) {
    const plans = (ctx.twitch?.plans ?? []).filter((p) => new Date(p.start) >= now)
    const about = said(raw)
    about.eat(words('supprime annule retire enleve delete cancel remove live lives stream streams prevu prevus prevue planning planifie prochain next scheduled planned demain tomorrow'))
    const p = when ? plans.find((x) => new Date(x.start).toDateString() === when.day.toDateString())
      : /prochain|next/i.test(raw) && about.only() ? [...plans].sort((a, b) => a.start.localeCompare(b.start))[0] : named(about.rest, plans, (x) => `${x.title} ${x.game}`)
    if (!p) return when || /pr[ée]vu|planning|prochain|next|scheduled/i.test(raw) ? note('Je ne trouve pas ce live dans ton planning.') : null
    return one(make('plan-remove', `Retirer « ${p.title} » du planning`, 'Seulement dans Hune, pas sur Twitch', 'twitch', { do: 'plan-remove', id: p.id, title: p.title }, { ...sure('Ce live n’est plus dans ton planning Hune.', 'Retirer'), replaces: ['plan-form'] }))
  }
  if (!when) return null
  if (!when.time) return note('À quelle heure ? Par exemple : « prévois un live demain à 21 h ».')
  const start = new Date(when.day)
  start.setHours(when.time.hours, when.time.minutes)
  if (start <= now) return note('Cette heure est déjà passée. Redis-moi le jour et l’heure.')
  const length = readLength(raw) ?? 180
  // « le 28 décembre », « le 28/12 », « le 31 », « on january 3rd »
  const monthDay = new RegExp(String.raw`\s(?:(?:pour|for|le|on|the)\s+)*(?:\d{1,2}(?:er|st|nd|rd|th)?\s+(?:of\s+)?(?:${monthNames})(?!\p{L})|(?:${monthNames})\s+\d{1,2}(?:st|nd|rd|th)?(?!\d)|\d{1,2}\/\d{1,2}(?!\d))|\s(?:le|on the)\s+\d{1,2}(?:er|st|nd|rd|th)?(?=\s+(?:à|a|at|sur|on|dans)\s|\s*$)`, 'giu')
  // Le jour et l'heure ne sont ni dans le titre ni dans le nom du jeu.
  const without = raw.replace(/\s(?:dans|sur|in|on|to)\s+(?:mon |le |my |the )?(?:planning|calendrier|agenda|schedule|calendar)\b/gi, ' ').replace(/(?:\s|^)(?:pour|for|le|on|ce|this|next)?\s*(?:apr[èe]s[- ]demain|demain|tomorrow|ce soir|soir|tonight|aujourd['’]hui|today|(?:lun|mar|mercre|jeu|vendre|same)di|dimanche|\w+day)(?:\s+(?:prochain|next|soir|matin|evening|night))?(?:\s+\d{1,2}(?!\s*(?:h|:|am|pm|\d)))?/gi, ' ').replace(monthDay, ' ').replace(/\s(?:à|a|at|vers|around)\s+\d{1,2}\s*(?:h(?:eures?)?|:|am|pm)?\s*\d{0,2}\s*(?:am|pm)?(?![\p{L}\d])/giu, ' ').replace(/\s(?:pendant|durant|for)\s+\d+\s*(?:h(?:eures?|ours?)?|min\w*)\s*\d{0,2}/gi, ' ')
  const details = readLive(without.replace(/^\s*\S+/, 'mets').replace(/\s+/g, ' '), true)?.details ?? {}
  // « prévois un live warthunder demain » : ce qui suit « live »
  const after = /(?:live|stream)s?\s+(?:de |d['’]|sur |on )?(.+?)\s*$/i.exec(without.replace(/\s+/g, ' ').replace(/(?:\s(?:à|a|at|le|on|pour|for|de|du|soir|matin|twitch|stp|svp|please))+\s*$/i, ''))?.[1]
  const game = details.category ?? (details.title ? '' : (after ?? ''))
  const own = gameIn(game, ctx)?.name ?? game
  const title = details.title ?? (own ? `Live ${own}` : 'Live')
  const at = start.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  return one(make('plan', `Prévoir « ${title} »`, `${at}, pendant ${length % 60 ? `${Math.floor(length / 60)} h ${length % 60}` : `${length / 60} h`}`, 'twitch', { do: 'plan', start, minutes: length, title: title.slice(0, 140), game: details.category || own !== game ? own : '' }, { replaces: ['plan-form'] }))
}

const goals: Reader = (raw, ctx) => {
  const done = /^\s*(?:l['’]\s*|mon |my |the )?(?:objectif|goal)\s+[«"“]?(.+?)[»"”]?\s+(?:est |is )?(?:fini|atteint|termin[ée]|fait|done|reached|finished|complete)\s*$/i.exec(raw)
  if (done) {
    const g = named(tokenize(done[1]), (ctx.goals ?? []).filter((x) => !x.done), (x) => x.title)
    return g ? one(make('goal-done', `Cocher l’objectif « ${g.title} »`, 'Dans HUNE Gaming', 'gamepad', { do: 'goal-done', id: g.id, title: g.title })) : note('Je ne trouve pas cet objectif dans HUNE Gaming.')
  }
  const m = /^\s*(?:ajoute|cr[ée]e|mets|note|nouveau|add|set|create|new)\b.*?\b(?:objectif|goal)\b\s*(.*)$/i.exec(raw)
  if (!m || !m[1] || forbids(m[1])) return null
  // « … sur Elden Ring : battre Malenia », « … : battre Malenia sur Elden Ring »
  const [head, tail] = m[1].includes(':') ? m[1].split(/\s*:\s*(.*)/s) : ['', m[1]]
  const inGame = /\s*(?:sur|dans|pour|on|in|for)\s+(.+?)\s*$/i.exec(head || tail)
  const game = inGame && gameIn(inGame[1], ctx)
  if (!game) return note('Dis-moi pour quel jeu. Par exemple : « ajoute un objectif sur Elden Ring : battre Malenia ».')
  const title = (head ? tail : tail.slice(0, inGame.index)).replace(/^(?:de|d['’]|to)\s*/i, '').trim()
  if (!title) return note('Quel est l’objectif ? Par exemple : « ajoute un objectif sur Elden Ring : battre Malenia ».')
  const hours = Number(/(\d{1,4})\s*(?:h|heures?|hours?)\b/i.exec(title)?.[1] ?? 0)
  return one(make('goal', `Ajouter l’objectif « ${title} »`, game.name, 'gamepad', { do: 'goal', appId: game.appId, game: game.name, title: title.slice(0, 140), hours }))
}

// ── Un nom de scène, d'appli ou de fichier dans la phrase ──

const modeIds: [ModeId, Set<string>][] = [['game', words('jeu jeux gaming game')], ['work', words('travail work')], ['evening', words('soiree soir evening')]]

const modeEdit: Reader = (raw, ctx) => {
  const m = /^\s*(ajoute|mets|add|put|retire|enl[èe]ve|supprime|remove|ferme|close|ouvre|open)\s+(.+?)\s+(?:au|aux|dans|du|de|to|in|from|en|with|avec|quand je (?:passe|suis) en|when i(?:['’]?m| am| switch) (?:in|to))\s+(?:le\s+|the\s+|my\s+|mon\s+)?(?:mode\s+(\p{L}+)|(\p{L}+)\s+mode)\s*$/iu.exec(raw)
  if (!m || !ctx.modes?.available || forbids(raw.replace(/quand|when/i, ''))) return null
  const id = modeIds.find(([, w]) => w.has(tokenize(m[3] ?? m[4])[0]))?.[0]
  const mode = ctx.modes.modes.find((x) => x.id === id)
  if (!id || !mode) return null
  const verb = m[1].toLowerCase()
  const closes = /^(ferme|close)$/.test(verb), removes = /^(retire|enl|supprime|remove)/.test(verb)
  const open = { add: [] as ModeItem[], remove: [] as ModeItem[] }, close = { add: [] as ModeProgram[], remove: [] as ModeProgram[] }
  const missing: string[] = []
  for (const part of m[2].split(/\s*,\s*|\s+(?:et|and)\s+/i)) {
    const typed = tokenize(part).filter((w) => !['le', 'la', 'the', 'l'].includes(w))
    const site = /\.[a-z]{2,}/i.test(part) ? siteAddress(part) : null
    if (removes) {
      const o = named(typed, mode.open, (x) => x.name), c = named(typed, mode.close, (x) => x.label)
      if (o) open.remove.push(o)
      if (c) close.remove.push(c)
      if (!o && !c) missing.push(part)
    } else if (closes) {
      const p = named(typed, [...(ctx.choices?.running ?? []), ...(ctx.choices ? Object.values(ctx.choices.suggestions).flatMap((s) => s.close) : [])], (x) => x.label)
      if (p) close.add.push({ name: p.name, label: p.label }); else missing.push(part)
    } else if (site) open.add.push({ kind: 'site', id: site, name: siteName(site) })
    else {
      const app = named(typed, ctx.choices?.apps ?? [], (x) => x.name)
      if (app) open.add.push({ kind: 'app', id: app.id, name: app.name }); else missing.push(part)
    }
  }
  const name = modeInfo[id].name
  if (missing.length) return note(removes ? `${list(missing)} : ce n’est pas dans le mode ${name}.` : closes ? `Je ne trouve pas ${list(missing)}. Ouvre-le une fois, puis redemande-le-moi.` : `Je ne trouve pas ${list(missing)} parmi tes applis.`)
  const what = list([...open.add, ...open.remove].map((x) => x.name).concat([...close.add, ...close.remove].map((x) => x.label)))
  return one(make('mode-edit', removes ? `Retirer ${what} du mode ${name}` : closes ? `Fermer ${what} avec le mode ${name}` : `Ouvrir ${what} avec le mode ${name}`, 'Au prochain lancement du mode', 'bolt', { do: 'mode-edit', mode: id, open, close }, { replaces: [`mode-${id}`] }))
}

const KEY_NAMES: Record<string, string> = {
  espace: 'Space', space: 'Space', gauche: 'Left', left: 'Left', droite: 'Right', right: 'Right', haut: 'Up', up: 'Up', bas: 'Down', down: 'Down', pause: 'Pause',
  inser: 'Insert', insert: 'Insert', suppr: 'Delete', delete: 'Delete', fin: 'End', end: 'End', debut: 'Home', home: 'Home',
}
/** « ctrl + maj + h » devient « Ctrl+Shift+H », comme Hune l'enregistre. */
export function readKeys(raw: string): { keys: string; rest: string } | null {
  const m = /(?<![\p{L}\d])((?:(?:ctrl|control|contr[ôo]le|alt|maj|shift|majuscule)\s*[+\- ]\s*)+(?:f\d{1,2}|espace|space|gauche|droite|haut|bas|left|right|up|down|pause|inser|insert|suppr|delete|fin|end|d[ée]but|home|[a-z\d])|f\d{1,2})(?![\p{L}\d])/iu.exec(raw)
  if (!m) return null
  const parts = tokenize(m[1])
  const key = parts.at(-1)!
  const mods = [['Ctrl', /^(ctrl|control|controle)$/], ['Alt', /^alt$/], ['Shift', /^(maj|shift|majuscule)$/]] as const
  const keys = [...mods.filter(([, re]) => parts.slice(0, -1).some((p) => re.test(p))).map(([n]) => n), KEY_NAMES[key] ?? key.toUpperCase()].join('+')
  return { keys, rest: raw.replace(m[1], ' ') }
}

const shortcut: Reader = (raw, ctx) => {
  if (!ctx.panel) return null
  const key = readKeys(raw)
  const s = said(key?.rest ?? raw)
  // « mets ctrl + maj + h pour le panneau »
  const about = (!!key && /(?<!\p{L})(?:pour|sur|for|to)(?!\p{L})/iu.test(key.rest)) || !!s.eat(words('raccourci raccourcis touche touches shortcut hotkey key keys clavier keyboard'))
  if (!about) return null
  if (!key) {
    if (!s.eat(OFF)) return null
    const gone = s.rest.filter((w) => !['le', 'la', 'de', 'du', 'pour', 'the', 'for', 'of', 'my', 'mon'].includes(w)).join(' ')
    if (!gone) return null
    return one(make('key', 'Retirer ce raccourci', `Pour : ${gone}`, 'twitch', { do: 'key', what: gone, keys: '' }, { replaces: ['shortcuts'] }))
  }
  s.eat(words('raccourci raccourcis touche touches shortcut hotkey key keys clavier keyboard')); s.eat(ON); s.eat(words('ouvrir open assigne assigner attribue associe assign bind'))
  const what = s.rest.filter((w) => !['le', 'la', 'un', 'une', 'de', 'du', 'pour', 'sur', 'a', 'the', 'for', 'of', 'to', 'my', 'mon', 'ma', 'd', 'l'].includes(w)).join(' ')
  if (!what) return note('Pour faire quoi ? Par exemple : « mets le raccourci Ctrl + Maj + H pour le panneau ».')
  return one(make('key', `Mettre un raccourci : ${key.keys.replace('Shift', 'Maj').replaceAll('+', ' + ')}`, `Pour : ${what}`, 'twitch', { do: 'key', what, keys: key.keys }, { replaces: ['shortcuts'] }))
}

/** L'action de raccourci qu'on veut dire : « le panneau », « couper mon micro », « la scène Pause ». */
export function shortcutFor(what: string, actions: ShortcutAction[]): ShortcutAction | null {
  const t = tokenize(what)
  const id = (x: string) => actions.find((a) => a.id === x) ?? null
  if (any(t, 'panneau', 'overlay', 'panel')) return id('panel:toggle')
  if (any(t, 'parler', 'dicter', 'talk', 'speak', 'dictate') || t.includes('hune')) return id('voice:toggle')
  if (any(t, 'micro', 'microphone') || t.includes('mic')) return actions.find((a) => a.group === 'sound' && a.mic) ?? null
  if (any(t, 'zone', 'region')) return id('tool:snip')
  if (any(t, 'capture', 'screenshot')) return id('tool:capture')
  if (any(t, 'enregistrement', 'enregistrer', 'record', 'recording')) return id('live:record')
  if (any(t, 'moment', 'clip', 'replay')) return id('live:replay')
  const rest = t.filter((w) => !['scene', 'mode', 'la', 'le', 'the', 'affiche', 'afficher', 'montre', 'montrer', 'passer', 'passe', 'en', 'lancer', 'mon', 'my', 'show', 'start'].includes(w))
  if (t.includes('mode')) return any(t, 'jeu', 'game', 'gaming') ? id('mode:game') : any(t, 'travail', 'work') ? id('mode:work') : any(t, 'soiree', 'evening') ? id('mode:evening') : null
  if (any(t, 'live', 'stream')) return id('live:stream')
  return named(rest, actions, (a) => a.label)
}

const backups: Reader = (raw, ctx) => {
  const paths = raw.match(/[a-z]:\\[^"»”]*?(?=\s+(?:dans|vers|sur|to|in|into|on|tous|toutes|chaque|every|et|and)\s|["»”]|$)/gi) ?? []
  if (paths.length === 2 && /sauvegarde|copie|back ?up|copy/i.test(raw)) {
    const every = /(?:toutes les|every)\s+(\d+)\s*(?:h|heures?|hours?)/i.exec(raw)
    const everyHours = every ? Math.max(1, Math.min(720, Number(every[1]))) : /semaine|week/i.test(raw) ? 168 : /jours?|day|daily/i.test(raw) ? 24 : 0
    const [source, destination] = paths.map((p) => p.trim())
    const name = source.split('\\').filter(Boolean).at(-1)!.slice(0, 60)
    return one(make('backup-new', `Sauvegarder « ${name} »`, everyHours === 0 ? 'Quand tu le demandes' : everyHours === 24 ? 'Tous les jours' : everyHours === 168 ? 'Toutes les semaines' : `Toutes les ${everyHours} h`, 'archive',
      { do: 'backup-new', input: { name, source, destination, everyHours, keep: 7 } }, { confirm: { steps: [`Copier ${source}`, `Dans ${destination}`, 'Garder les 7 dernières copies'], close: [], button: 'Créer la sauvegarde' }, replaces: ['backup-form'] }))
  }
  const s = said(raw)
  if (!s.eat(words('sauvegarde sauvegardes backup backups')) || !/^\s*(?:supprime|efface|enl[èe]ve|retire|delete|remove)/i.test(raw)) return null
  s.eat(DELETE)
  const job = named(s.rest.filter((w) => !['la', 'ma', 'de', 'du', 'des', 'the', 'my', 'of', 'mes'].includes(w)), ctx.backups, (b) => b.name)
  return job ? one(make('backup-remove', `Arrêter la sauvegarde « ${job.name} »`, 'Les copies déjà faites restent', 'archive', { do: 'backup-remove', id: job.id, name: job.name }, sure('Hune ne fera plus cette sauvegarde. Les copies déjà faites ne sont pas supprimées.', 'Arrêter la sauvegarde'))) : null
}

const address: Reader = (raw) => {
  const ip = raw.split(/[\s,;«»"“”]+/).find((w) => isIp(w))
  if (!ip) return null
  const s = said(raw.replace(ip, ' '))
  const unblock = !!s.eat(words('debloque debloquer autorise autoriser unblock allow')), block = !!s.eat(words('bloque bloquer bannis bannir ban block'))
  s.eat(words('ip adresse address'))
  if (!s.only() || unblock === block) return null
  return one(make('ip', block ? `Bloquer ${ip}` : `Débloquer ${ip}`, 'Avec le pare-feu de ton PC', 'shield', { do: 'ip', block, ip }, {
    ...sure(block ? `Ton PC n’échangera plus rien avec ${ip}. Tu pourras la débloquer quand tu veux.` : `${ip} pourra de nouveau communiquer avec ton PC.`, block ? 'Bloquer' : 'Débloquer'), replaces: ['blocked'],
  }))
}

const ideas: Reader = (raw, ctx) => {
  const all = ctx.twitch?.ideas ?? []
  const m = /^\s*(supprime|efface|retire|enl[èe]ve|delete|remove)\s+(?:l['’]\s*|mon |the |my )?(?:id[ée]e|idea)\s+(.+)$/i.exec(raw) ?? /^\s*(?:l['’]\s*|the |my )?(?:id[ée]e|idea)\s+(.+?)\s+(?:est |is )?(?:faite|finie|done)\s*$/i.exec(raw)
  if (!m || !all.length) return null
  const remove = m.length > 2
  const idea = named(tokenize(m.at(-1)!).filter((w) => !['de', 'stream', 'live'].includes(w)), all, (i) => i.title)
  if (!idea) return note('Je ne trouve pas cette idée dans HUNE Studio.')
  return one(remove
    ? make('idea-remove', `Supprimer l’idée « ${idea.title} »`, 'Dans HUNE Studio', 'twitch', { do: 'idea-remove', id: idea.id, title: idea.title }, sure('Cette idée est supprimée pour de bon.', 'Supprimer', { danger: true }))
    : make('idea-done', `Marquer « ${idea.title} » comme faite`, 'Dans HUNE Studio', 'twitch', { do: 'idea-status', id: idea.id, title: idea.title }))
}

const links: Reader = (raw) => {
  if (!/\b(?:liens?|links?|favoris|favou?rites|sites? pr[ée]f[ée]r[ée]s?)\b/i.test(raw) || /sc[èe]ne/i.test(raw)) return null
  const typed = raw.split(/[\s,;«»"“”]+/).find((w) => /^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/i.test(w))
  const site = Object.keys(sites).find((k) => tokenize(raw).includes(k))
  const url = typed ? siteAddress(typed) : site ? siteAddress(sites[site]) : null
  if (!url) return null
  const s = said(raw.replace(typed ?? new RegExp(site!, 'i'), ' '))
  s.eat(words('lien liens link links favoris favorites favourites site sites prefere preferes accueil'))
  const remove = !!s.eat(DELETE), add = !remove && (!!s.eat(ADD) || !!s.eat(ON))
  return s.only() && (add || remove) ? one(make('link', add ? `Ajouter ${siteName(url)} à tes liens` : `Retirer ${siteName(url)} de tes liens`, 'Sur la vue d’ensemble', 'grid', { do: add ? 'link-add' : 'link-remove', url }, { replaces: ['links'] })) : null
}

// ── Des demandes toutes simples : des mots reconnus, et plus rien d'autre ──

const templates: [string, Set<string>, string][] = [
  ['pause', words('pause brb'), 'Pause'], ['end', words('fin end ending'), 'Fin'], ['soon', words('commence commencer attente debut starting soon intro'), 'Ça commence'],
  ['chat', words('discussion chat chatting'), 'Discussion'], ['screen', words('ecran screen desktop'), 'Écran + webcam'], ['game', words('jeu game gaming'), 'Jeu + webcam'], ['empty', words('vide empty blank'), 'Vide'],
]
const itemKinds: [ObsKind, Set<string>][] = [['webcam', words('webcam camera cam')], ['chat', words('chat tchat')], ['challenge', words('defi challenge')], ['text', words('texte text')], ['screen', words('ecran screen')], ['game', words('jeu game')], ['image', words('image logo')], ['window', words('fenetre window')]]

const obsAsks: Reader = (raw, ctx) => {
  const { obs } = ctx
  const closed = note('Ouvre d’abord OBS, puis redemande-le-moi.')
  const twitch = (id: string, title: string, sub: string, deed: Deed, more: Pick<Ask, 'confirm' | 'replaces'> = {}) => one(make(id, title, sub, 'twitch', deed, more))

  let s = said(raw)
  // « enregistre ma partie », « arrête l'enregistrement ». Une vidéo à télécharger ou une sauvegarde, c'est autre chose.
  if (s.eat(words('enregistre enregistrer enregistrement record recording'))) {
    const stop = !!s.eat(END), start = !!s.eat(START) || /^\s*(?:enregistre|record)/i.test(raw)
    const what = !!s.eat(words('ecran partie jeu gameplay session obs live stream screen game match'))
    if (s.only() && (stop || (start && (what || /enregistrement|recording/i.test(raw))))) {
      return obs?.connected ? twitch('record', stop ? 'Arrêter l’enregistrement' : 'Lancer l’enregistrement', stop ? 'Tu le retrouveras dans HUNE Editor' : 'OBS filme ce que montre ta scène', { do: 'record', on: !stop }) : closed
    }
  }
  if (/^(?:garde|sauvegarde|enregistre|clippe?|save|clip|keep) (?:moi )?(?:(?:ce|le|ca|that|this|the)(?: |$))?(?:moment|instant|clip|(?:les )?\d* ?dernieres (?:secondes|minutes)|(?:the )?last (?:\d+ )?(?:seconds|minutes?)|$)/.test(tokenize(raw).join(' ')) && tokenize(raw).length <= 7 && !/^\s*\S+\s*$/.test(raw)) {
    return obs?.connected ? twitch('replay', 'Garder ce moment', 'OBS enregistre les dernières secondes', { do: 'replay' }) : closed
  }

  s = said(raw)
  if (s.take(/\bobs\b/)) {
    const connect = s.eat(words('branche brancher connecte connecter relie relier connect plug link'))
    if (connect && s.only()) return obs?.connected ? note('OBS est déjà branché.') : twitch('obs-connect', 'Brancher OBS', 'Hune règle la liaison tout seul', { do: 'obs-connect' }, { replaces: ['live-setup'] })
    s.eat(words('fenetre window'))
    const hide = !!s.eat(HIDE), show = !hide && !!s.eat(words('affiche afficher montre montrer show display'))
    if ((hide || show) && s.only()) return obs?.window ? twitch('obs-window', hide ? 'Cacher OBS' : 'Afficher OBS', hide ? 'Il continue de tourner, près de l’horloge' : 'Sa fenêtre revient à l’écran', { do: 'obs-window', show }, { replaces: ['obs-window'] }) : closed
  }

  s = said(raw)
  if (s.eat(words('transition transitions')) && !/vid[ée]o|montage/i.test(raw)) {
    s.eat(ON); s.eat(words('scene scenes obs'))
    const cut = s.eat(words('coupure cut')), fade = !cut && s.eat(words('fondu fade'))
    const name = cut || fade ? obs?.transitions.find((x) => (cut ? /coupure|cut/i : /^fondu$|^fade$/i).test(x)) : named(s.rest.filter((w) => w !== 'la' && w !== 'the'), obs?.transitions ?? [], (x) => x)
    if (name) return twitch('transition', `Mettre la transition « ${name} »`, 'Entre tes scènes OBS', { do: 'transition', name })
    if ((cut || fade) && !obs?.connected) return closed
  }

  // Le son envoyé en live : « mets mon micro à 80 »
  s = said(raw)
  if (s.eat(words('micro microphone mic')) && obs?.connected) {
    const to = level(raw)
    const up = !!s.eat(BIGGER) || !!s.eat(words('monte monter raise')) || !!s.take(/\b(?:plus fort|louder|up)\b/), down = !up && (!!s.eat(SMALLER) || !!s.eat(words('baisse baisser lower')) || !!s.take(/\b(?:moins fort|quieter|down)\b/))
    s.eat(ON); s.eat(words('volume son obs live stream a fond max maximum')); s.take(/\b\d{1,3}\b/)
    const mic = obs.sounds.find((x) => x.kind === 'mic')
    if (mic && s.only() && (to !== null || up || down)) {
      const volume = to ?? Math.max(5, Math.min(100, Math.round(mic.volume) + (up ? 15 : -15)))
      return twitch('obs-volume', `Mettre « ${mic.name} » à ${volume} %`, 'Ce que tes spectateurs entendent', { do: 'obs-volume', name: mic.name, volume }, { replaces: ['obs-mute'] })
    }
  }

  // Scènes
  s = said(raw)
  if (s.eat(words('scene scenes')) || /^(?:cr[ée]e|create)\b.*\bsc[èe]nes?\b/i.test(raw)) {
    const into = /\b(?:dans|sur|in|to|into|on)\s+(?:la|ma|the|my)?\s*(?:sc[èe]ne|\S+ scene)\b/i.test(raw)
    const create = !into && !!s.eat(words('cree creer ajoute ajouter create add make')), remove = !create && !!s.eat(DELETE)
    s.eat(words('obs nouvelle new depart'))
    if (create && !any(tokenize(raw), 'favorite', 'favorites', 'favori', 'favoris')) {
      const found = templates.find(([, set]) => s.eat(set))
      s.eat(words('webcam ca plus'))
      if (s.only()) {
        if (found) return obs?.connected ? twitch('scene-new', `Créer la scène « ${found[2]} »`, 'Dans OBS, prête à servir', { do: 'scene-new', template: found[0] }, { replaces: ['obs-scenes'] }) : closed
        if (/sc[èe]nes/i.test(raw)) return obs?.connected ? twitch('scene-new', 'Créer cinq scènes toutes prêtes', 'Début, jeu, discussion, pause et fin', { do: 'scene-new', template: 'pack' }, { ...sure('Hune ajoute cinq scènes dans OBS, sans toucher aux tiennes.', 'Créer mes scènes'), replaces: ['obs-scenes'] }) : closed
        return note('Quelle scène ? Par exemple : « crée une scène pause », ou jeu, discussion, début, fin.')
      }
    }
    if (remove && obs?.connected && !any(tokenize(raw), 'favorite', 'favorites', 'favori', 'favoris')) {
      const name = sceneIn(s.rest.join(' '), obs.scenes.map((x) => x.name))
      if (name && tokenize(name).length >= s.rest.filter((w) => !['la', 'ma', 'the', 'my'].includes(w)).length) {
        if (obs.streaming) return note('Tu es en live : attends la fin pour supprimer une scène.')
        return twitch('scene-delete', `Supprimer la scène « ${name} »`, 'Dans OBS', { do: 'scene-delete', name }, { ...sure(`La scène « ${name} » et son contenu disparaissent d’OBS.`, 'Supprimer', { danger: true }), replaces: ['obs-scenes'] })
      }
    }
  }

  // Le défi montré aux viewers : « ajoute une mort », « boss battu : Malenia », « nouvelle tentative »
  const toChallenge = String.raw`(?:\s+(?:à|au|dans|sur|to|in)\s+(?:mon|le|my|the)\s+(?:d[ée]fi|challenge))?`
  const inChallenge = /\b(?:d[ée]fi|challenge)\b/i.test(raw)
  const newCounter = new RegExp(String.raw`^(?:ajoute|cr[ée]e|mets|add|create)\s+(?:(?:un|a)\s+)?(?:compteur\s+(?:de\s+|d[’'])(.{2,24}?)|(.{2,24}?)\s+counter)${toChallenge}\s*[.!]?$`, 'i').exec(raw.trim())
  if (newCounter) {
    const name = newCounter[1] ?? newCounter[2]
    return twitch('challenge', `Ajouter le compteur « ${name} » à ton défi`, 'Il part de zéro', { do: 'challenge-add', name }, { replaces: ['obs-challenge'] })
  }
  const counted = new RegExp(String.raw`^(?:([+-])\s?(\d{1,3})|(?:(ajoute|compte|add|count)|enl[èe]ve|retire|remove)\s+(?:une?|an?|one|(\d{1,3})))\s+(.{2,24}?)${toChallenge}\s*[.!]?$`, 'i').exec(raw.trim())
  const beaten = /^(?:boss battu|j[’']ai battu le boss|boss beaten|i beat the boss)\s*:?\s+(.{1,60}?)\s*[.!]?$/i.exec(raw.trim())
  const word = counted?.[5] ?? '', aboutBoss = !!beaten || /^boss(?:es)?$/i.test(word)
  if (beaten || (counted && (aboutBoss || readyId(word) || inChallenge))) {
    const name = beaten?.[1], by = beaten ? 1 : (counted?.[1] === '-' || (!counted?.[1] && !counted?.[3]) ? -1 : 1) * Number(counted?.[2] ?? counted?.[4] ?? 1)
    const what = aboutBoss ? 'boss' : readyId(word) || word
    const title = name ? `Compter « ${name} » dans ton défi` : `${by > 0 ? `+${by}` : by} « ${word} » dans ton défi`
    return twitch('challenge', title, 'Visible par tes viewers si ton défi est dans la scène', { do: 'challenge', what, ...(name && { name }), ...(by !== 1 && { by }) }, { replaces: ['obs-challenge'] })
  }
  if (new RegExp(String.raw`^(?:nouvelle tentative|new attempt)${toChallenge}\s*[.!]?$`, 'i').test(raw.trim())) return twitch('challenge', 'Commencer une nouvelle tentative', 'Dans ton défi', { do: 'challenge', what: 'attempt' }, { ...sure('Les compteurs repartent à zéro, sauf ceux que tu as choisi de garder. Tes jeux et tes textes restent.', 'Recommencer'), replaces: ['obs-challenge'] })

  // Un élément de la scène affichée : « cache ma webcam », « ajoute le texte « À tout de suite » dans la scène Pause »
  const quote = /[«"“]\s*(.+?)\s*[»"”]/.exec(raw)?.[1]
  s = said(quote ? raw.replace(quote, ' ') : raw)
  const kind = itemKinds.find(([, set]) => s.eat(set))?.[0]
  if (kind && obs?.connected) {
    const named = /sc[èe]ne|\bobs\b/i.test(raw)
    const names = obs.scenes.map((x) => x.name)
    const scene = named ? sceneIn((/sc[èe]ne\b(.*)|(\S+) scene\b/i.exec(raw)?.slice(1).join(' ')) ?? '', names) || obs.current : obs.current
    for (const w of tokenize(scene)) s.eat(new Set([w]))
    s.eat(words('scene obs live stream element source'))
    const items = obs.scenes.find((x) => x.name === scene)?.items.filter((i) => i.kind === kind) ?? []
    const add = !!s.eat(words('ajoute ajouter add insere inserer')), hide = !add && !!s.eat(HIDE), show = !add && !hide && !!s.eat(SHOW)
    // Sans « scène », seule la webcam ne se confond avec rien.
    if (s.only() && (named || kind === 'webcam')) {
      if (add && (kind !== 'text' || quote) && kind !== 'image') return twitch('item-new', `Ajouter ${kind === 'webcam' ? 'ta webcam' : kind === 'text' ? `le texte « ${quote} »` : kind === 'screen' ? 'ton écran' : kind === 'game' ? 'ton jeu' : kind === 'chat' ? 'ton chat' : kind === 'challenge' ? 'ton défi' : 'une fenêtre'} à « ${scene} »`, 'Dans OBS', { do: 'item-new', scene, what: kind, ...(quote && { text: quote }) }, { replaces: ['obs-scenes'] })
      if ((hide || show) && items.length === 0) return note(`Je ne trouve pas ça dans la scène « ${scene} ».`)
      const item = items.find((i) => i.visible === hide)
      if ((hide || show) && !item) return note(hide ? 'C’est déjà caché.' : 'C’est déjà affiché.')
      if (item) return twitch('item-show', `${hide ? 'Cacher' : 'Afficher'} « ${item.name} »`, `Dans la scène « ${scene} »`, { do: 'item-show', scene, id: item.id, name: item.name, visible: !hide }, { replaces: ['obs-scenes'] })
    }
  }

  // Le live ou le chat en petit, dans un coin
  s = said(raw)
  const chat = !!s.eat(words('chat tchat')), video = !!s.eat(words('live stream retour apercu video preview'))
  const small = !!s.take(/\b(?:en petit|mini|petit|petite fenetre|mini fenetre|in a corner|small|picture in picture|pip|dans un coin|flottant)\b/)
  const corner: Corner | undefined = s.take(/\ben haut a gauche\b|\btop left\b/) ? 'tl' : s.take(/\ben haut a droite\b|\btop right\b/) ? 'tr' : s.take(/\ben bas a gauche\b|\bbottom left\b/) ? 'bl' : s.take(/\ben bas a droite\b|\bbottom right\b/) ? 'br' : undefined
  if ((chat || video) && (small || corner)) {
    const off = !!s.eat(HIDE) || !!s.eat(OFF) || !!s.eat(words('ferme fermer close'))
    s.eat(SHOW); s.eat(ON); s.eat(words('garde garder keep laisse twitch visible fenetre window coin corner'))
    if (s.only()) {
      const deed: Deed = { do: 'mini', ...(chat && { chat: !off }), ...((video || !chat) && { video: !off }), ...(corner && { corner }) }
      return twitch('mini', off ? 'Fermer la petite fenêtre' : chat && !video ? 'Garder ton chat en petit' : 'Garder ton live en petit', off ? NOW : 'Sur toutes les pages de Hune', deed, { replaces: ['obs-mini'] })
    }
  }

  // Annonce et bilan sur Discord
  s = said(raw)
  const recap = !!s.eat(words('recap rapport rapports bilan bilans report summary')), announce = !recap && !!s.eat(words('annonce annonces annoncer announce announcement announcements'))
  if (announce || recap) {
    s.eat(words('discord live lives stream streams apres after fin'))
    const off = !!s.eat(OFF)
    s.eat(ON); s.eat(words('envoie envoyer send'))
    if (s.only() && /discord|live|stream/i.test(raw)) return twitch(`${recap ? 'recap' : 'announce'}`, `${off ? 'Couper' : 'Activer'} ${recap ? 'le bilan de tes lives' : 'l’annonce de tes lives'} sur Discord`, off ? NOW : recap ? 'Envoyé après chaque live' : 'Envoyée quand tu passes en direct', { do: 'discord-live', which: recap ? 'recap' : 'announce', on: !off }, { replaces: ['live-announce'] })
  }
  return null
}

const pcAsks: Reader = (raw, ctx) => {
  let s = said(raw)
  if (ctx.panel && s.eat(words('capture capturer captures screenshot'))) {
    const zone = !!s.eat(words('zone partie morceau area region part'))
    const wait = s.take(/\b(\d{1,2}) ?(?:s|secondes?|seconds?|sec)\b/)?.[1]
    s.eat(ON); s.eat(words('ecran screen take prends prendre'))
    if (s.only() && zone) return one(make('snip', 'Capturer une zone de l’écran', 'Trace un cadre avec la souris', 'wrench', { do: 'snip' }, { replaces: ['capture'] }))
    if (s.only() && wait) {
      const delay = Math.max(1, Math.min(10, Number(wait)))
      return one(make('capture-now', `Capturer l’écran dans ${delay} s`, 'Le temps de montrer la bonne fenêtre', 'wrench', { do: 'capture', delay }, { replaces: ['capture'] }))
    }
  }

  s = said(raw)
  if (s.eat(words('firewall')) || s.take(/\bpare ?feu\b/)) {
    const off = !!s.eat(OFF)
    s.eat(ON); s.eat(words('reactive reactiver windows'))
    if (s.only() && off) return note('Je ne coupe jamais ton pare-feu : il protège ton PC. Si tu y tiens, ça se règle dans Windows.')
    if (s.only() && /activ|allum|remet|turn on|enable/i.test(raw)) return one(make('firewall', 'Réactiver ton pare-feu', 'Hune vérifie, et rallume ce qui est coupé', 'shield', { do: 'firewall' }, { ...sure('Le pare-feu filtre ce qui peut entrer sur ton PC. Windows peut te demander ton accord.', 'Réactiver'), replaces: ['protection'] }))
  }
  s = said(raw)
  if (ctx.panel && (s.eat(words('antivirus defender')) || s.take(/\b(?:securite windows|windows security)\b/))) {
    const off = !!s.eat(OFF), open = !!s.eat(SHOW) || !!s.eat(words('lance launch run fais')) || !!s.eat(words('scan scanne analyse'))
    s.eat(words('windows scan analyse virus pc'))
    if (s.only() && off) return note('Je ne touche pas à ton antivirus : il protège ton PC. Windows ne laisse aucun programme le couper.')
    if (s.only() && open) return one(make('defender', 'Ouvrir Sécurité Windows', 'L’antivirus de ton PC', 'shield', { do: 'defender' }, { replaces: ['protection'] }))
  }

  s = said(raw)
  if (s.eat(words('brief')) || s.take(/\bresume (?:du jour|du matin|de la journee)\b/)) {
    const always = !!s.take(/\b(?:tous les jours|tous les matins|chaque jour|chaque matin|every day|every morning)\b/)
    s.eat(words('matin morning du jour day'))
    const discord = !!s.eat(words('discord')), off = !!s.eat(OFF)
    const time = readTime(raw)
    if (time && !off) {
      s.take(/\b\d{1,2}(?: ?h\d{0,2})?\b|\b\d{1,2} ?(?:am|pm)\b/); s.eat(words('h heure heures am pm a midi minuit noon midnight hour 00')); s.eat(ON); s.eat(words('regle regler prepare'))
      if (s.only()) return one(make('brief-hour', `Préparer ton brief à ${time.hours} h`, 'Tous les jours', 'grid', { do: 'brief-hour', hour: time.hours }, { replaces: ['brief-setup'] }))
    }
    const send = !!s.eat(words('envoie envoyer send'))
    s.eat(ON); s.eat(words('prepare preparer actualise actualiser refais refaire refresh prepare update lis lire read montre'))
    if (s.only() && discord && (off || always || (!send && /activ|enable|turn on/i.test(raw)))) return one(make('brief-discord', off ? 'Ne plus envoyer le brief sur Discord' : 'Envoyer le brief sur Discord tous les jours', off ? NOW : 'Une fois par jour, quand il est prêt', 'grid', { do: 'brief-discord', on: !off }, { replaces: ['brief-setup'] }))
    if (s.only() && !off) return one(make('brief', discord ? 'Envoyer ton brief sur Discord' : 'Faire ton brief maintenant', discord ? 'Dans le salon que tu as réglé' : 'Ta journée en quelques lignes', 'grid', { do: 'brief', discord }, discord ? sure('Ton brief part dans ton salon Discord.', 'Envoyer') : { replaces: ['brief'] }))
  }

  s = said(raw)
  if (/^\s*(?:annule|d[ée]fais|remets|undo)/i.test(raw) && s.eat(words('telechargement telechargements downloads'))) {
    s.eat(words('annule annuler defais remets remettre undo rangement tri place sorting tidying tidy sort comme avant back'))
    if (s.only()) return one(make('undo-sort', 'Annuler le rangement des téléchargements', 'Tes fichiers reviennent où ils étaient', 'wrench', { do: 'undo-sort' }, { replaces: ['sort-downloads'] }))
  }
  return null
}

const settingsAsks: Reader = (raw, ctx) => {
  const gear = (id: string, title: string, sub: string, deed: Deed, more: Pick<Ask, 'confirm' | 'replaces'> = {}) => one(make(id, title, sub, 'gear', deed, more))
  const phoneOff = () => gear('phone-off', 'Couper les notifications du téléphone', 'Il faudra le relier de nouveau pour les remettre', { do: 'phone-off' }, { ...sure('Ton téléphone ne recevra plus rien. Pour y revenir, il faudra scanner un nouveau code.', 'Couper'), replaces: ['phone-alerts'] })
  let s = said(raw)

  // « lance Hune avec Windows », « au démarrage du PC »
  if (s.take(/\b(?:avec|au (?:demarrage|lancement) (?:de|du)|quand j allume|with|at|on) (?:mon |le |my |the )?(?:windows|pc|ordi|ordinateur|computer|startup|demarrage)\b(?: (?:startup|demarre|s allume|starts))?|\bau demarrage\b|\bdemarrage automatique\b|\bautomatiquement\b|\bautomatically\b/) && /hune|d[ée]marrage automatique/i.test(raw)) {
    const off = !!s.eat(OFF) || !!s.take(/\bplus\b/)
    s.eat(START); s.eat(ON); s.eat(words('ouvre open launch run demarrage windows pc hune'))
    if (s.only()) return ctx.panel ? gear('autostart', off ? 'Ne plus lancer Hune avec Windows' : 'Lancer Hune avec Windows', off ? 'Tu l’ouvriras toi-même' : 'Sans fenêtre, près de l’horloge', { do: 'autostart', on: !off }, { replaces: ['autostart'] }) : note('Ça se règle dans l’application Hune, sur un PC Windows.')
  }

  s = said(raw)
  if (/^\s*(?:installe|fais|lance|install|run|download|mets?\s+hune|bring\s+hune)(?!\p{L})/iu.test(raw) && s.take(/\b(?:mises? a jour|a jour|up to date|maj|updates?|nouvelle version|new version)\b/) && !/windows|\bpc\b/i.test(raw)) {
    s.eat(words('installe installer fais lance install run download met mets bring hune'))
    if (s.only()) return gear('install-update', 'Mettre Hune à jour', 'S’il existe une nouvelle version', { do: 'update' }, { ...sure('Hune télécharge la dernière version, puis redémarre tout seul.', 'Mettre à jour', { warning: ctx.obs?.streaming ? 'Tu es en live : attends plutôt la fin.' : undefined }) })
  }
  s = said(raw)
  if (ctx.panel && s.eat(words('admin administrateur administrator')) && /hune/i.test(raw)) {
    s.eat(ON); s.eat(words('relance relancer redemarre redemarrer lance restart relaunch run mode'))
    if (s.only()) return gear('elevate', 'Relancer Hune en administrateur', 'Pour voir le journal de Windows et les FPS', { do: 'elevate' }, { ...sure('Hune se ferme et se rouvre. Windows te demande ton accord : réponds Oui.', 'Relancer'), replaces: ['admin'] })
  }

  // « affiche mon serveur », « masque le serveur »
  s = said(raw)
  if (!any(tokenize(raw), 'discord') && s.eat(words('serveur server'))) {
    const show = !!s.eat(SHOW), hide = !show && !!s.eat(HIDE)
    s.eat(words('a cote avec next to beside pc hune maison linux home'))
    if (s.only() && (show || hide)) return gear('server-show', show ? 'Voir ton serveur à côté de ton PC' : 'Masquer ton serveur', show ? 'S’il est relié à Hune' : 'Il reste relié, Hune ne s’y connecte plus', { do: 'server', on: show }, { replaces: ['server'] })
  }

  // Téléphone et Discord
  s = said(raw)
  const phone = !!s.eat(PHONE), discord = !phone && !!s.eat(words('discord'))
  if (phone || discord) {
    const test = !!s.eat(words('teste tester test essai essaie essayer try')), about = !!s.eat(NOTIFY)
    const off = !!s.eat(OFF)
    s.eat(ON); s.eat(words('envoie envoyer send recois recevoir receive get'))
    const kinds: [PhoneKind, RegExp, string][] = [
      ['chat', /\b(?:chat|tchat)\b/, 'les messages de ton chat'], ['live', /\b(?:(?:quand )?mon live (?:demarre|commence)|live|stream)\b/, 'le début de tes lives'],
      ['upload', /\b(?:videos? (?:est )?(?:envoyees?|prete|publiee?s?)|videos?|envois?|uploads?)\b/, 'l’envoi de tes vidéos'], ['security', /\b(?:securite|security|danger)\b/, 'la sécurité de ton PC'],
    ]
    const kind = phone ? kinds.find(([, re]) => s.take(re)) : undefined
    s.eat(words('quand when des mes twitch demarre commence starts begins lien link'))
    if (s.only() && test) return phone ? gear('phone-test', 'Tester ton téléphone', 'Une notification arrive dans 10 secondes', { do: 'phone-test' }, { replaces: ['phone-alerts'] }) : gear('discord-test', 'Tester les alertes Discord', 'Un message d’essai dans ton salon', { do: 'discord-test' }, { replaces: ['discord-alerts'] })
    if (s.only() && kind && about) {
      const [id, , label] = kind
      return gear(`phone-${id}`, `${off ? 'Ne plus recevoir' : 'Recevoir'} ${label} sur ton téléphone`, NOW, { do: 'phone-kind', kind: id, on: !off }, {
        ...(id === 'chat' && !off ? sure('Les pseudos et les messages de ton chat passeront par ntfy, le service qui envoie les notifications.', 'Activer') : {}), replaces: ['phone-twitch'],
      })
    }
    if (s.only() && phone && off && about) return phoneOff()
  }
  // « relie mon téléphone », « active les alertes sur mon téléphone »
  s = said(raw)
  if (s.eat(PHONE)) {
    const link = !!s.eat(words('relie relier connecte connecter branche brancher lie lier link connect pair'))
    const alerts = !!s.eat(NOTIFY), on = !!s.eat(ON) || !!s.eat(words('recois recevoir envoie send receive get'))
    s.eat(words('hune'))
    if (s.only() && (link || (alerts && on))) return gear('phone', 'Relier ton téléphone', 'Un code à scanner dans les réglages', { do: 'go', route: 'settings', anchors: ['phone'] }, { replaces: ['phone-alerts'] })
  }
  // « coupe les notifications » : celles qui arrivent sur le téléphone, Hune n'en a pas d'autres
  s = said(raw)
  if (s.eat(words('notification notifications notif notifs')) && s.eat(OFF)) {
    s.eat(ON); s.eat(words('hune'))
    if (s.only()) return phoneOff()
  }
  s = said(raw)
  if (s.eat(NOTIFY) && s.eat(words('graves grave urgentes urgente importantes critiques serious urgent critical important seulement only toutes tout all')) ) {
    const all = !/grave|urgent|import|critiq|critical|serious/i.test(raw)
    s.eat(ON); s.eat(words('envoie envoyer send seulement only que recevoir alertes'))
    if (s.only() && /seulement|only|\bque\b|toutes|all/i.test(raw)) return gear('severity', all ? 'Recevoir toutes les alertes' : 'Recevoir seulement les alertes graves', 'Sur ton téléphone et sur Discord', { do: 'severity', critical: !all }, { replaces: ['phone-alerts'] })
  }

  // Panneau par-dessus le jeu : son allure (« panneau blanc », « panneau à 60 % », « caméra dans le panneau »)
  s = said(raw)
  if (ctx.panel && !/(?<!\p{L})(?:est|is)(?!\p{L})/iu.test(raw) && s.eat(words('panneau overlay panel vignette'))) {
    const set = (title: string, patch: PanelChange) => gear('panel-look', title, NOW, { do: 'panel-set', patch }, { replaces: ['panel', 'panel-look'] })
    const percent = s.take(/\b(\d{1,3})\s*(?:%|pour ?cents?|percent)?/)
    const about = !!s.eat(words('opacite opacity transparence transparency'))
    const look = s.eat(words('noir noire sombre black dark')) ? 'dark' : s.eat(words('blanc blanche clair claire white light')) ? 'light' : s.eat(words('theme couleur couleurs colors colours colour color')) ? 'hune' : null
    const cam = !!s.eat(words('camera cam webcam facecam'))
    const split = !!s.eat(words('separe separer separes part split separate'))
    const chat = !!s.eat(words('chat tchat'))
    const reset = !!s.eat(words('origine original reset'))
    const off = !!s.eat(HIDE) || !!s.eat(OFF)
    s.eat(SHOW); s.eat(ON); s.eat(words('fond background taille size ma mon mes my hune ajoute ajouter add retour garde avec with en in passe remets'))
    if (s.only()) {
      const only = [!!percent, !!look, cam && !split, split, reset].filter(Boolean).length === 1
      const v = percent ? Number(percent[1]) : 0
      if (only && percent && !chat && !off && v >= 30 && v <= 100) return set(`Opacité du panneau : ${v} %`, { opacity: v })
      if (only && look && !chat && !off && !about) return set(look === 'dark' ? 'Panneau sur fond noir' : look === 'light' ? 'Panneau sur fond blanc' : 'Panneau aux couleurs de Hune', { look })
      if (only && split && chat && !off) return set('Séparer le chat et la caméra', { cam: true, keepChat: true, layout: 'split' })
      if (only && cam && !chat && !about) return set(off ? 'Enlever ta caméra du panneau' : 'Montrer ta caméra dans le panneau', { cam: !off })
      if (only && reset && !off && !chat) return set('Remettre la taille d’origine du panneau', { reset: true })
    }
  }

  // Panneau par-dessus le jeu : ce qui reste à l'écran
  s = said(raw)
  if (ctx.panel && s.eat(words('panneau overlay panel'))) {
    const chat = !!s.eat(words('chat tchat')), stream = !!s.eat(words('live stream captures capture spectateurs viewers'))
    const small = !!s.eat(words('discret discrete discreet version toujours always reste'))
    const off = !!s.eat(HIDE) || !!s.eat(OFF)
    s.eat(SHOW); s.eat(ON); s.eat(words('garde garder keep laisse ferme closed hune pendant during'))
    if (s.only() && stream && !chat) return gear('panel-hidden', off ? 'Cacher le panneau dans ton live' : 'Montrer le panneau dans ton live', 'Il reste visible pour toi', { do: 'panel-set', patch: { hidden: off } }, { replaces: ['panel'] })
    if (s.only() && chat) return gear('panel-chat', off ? 'Enlever le chat du panneau discret' : 'Garder le chat dans le panneau discret', NOW, { do: 'panel-set', patch: { keepChat: !off } }, { replaces: ['panel'] })
    if (s.only() && small) return gear('panel-keep', off ? 'Fermer complètement le panneau' : 'Garder une version discrète du panneau', 'Quand tu refermes le panneau', { do: 'panel-set', patch: { keep: !off } }, { replaces: ['panel'] })
  }

  s = said(raw)
  // « montre-moi ce que tu sais faire », « visite de l'assistant »
  if (s.take(/\b(?:(?:tout )?ce que (?:tu|l assistant) (?:sais|sait|peux|peut) faire|(?:everything |all )?(?:what )?(?:you|the assistant) can do|de quoi (?:tu es|t es) capable|(?:visite(?: guidee)?|tour|tuto(?:riel)?|presentation) (?:de |of |du |pour )?(?:l |the )?assistant|assistant (?:guided )?tour)\b/)) {
    s.eat(ON); s.eat(words('montre montrer explique expliquer refais refaire lance relance revoir show take start redo tell what'))
    if (s.only()) return assistantTour()
  }
  s = said(raw)
  if (s.take(/\b(?:visite guidee|visite|guided tour|tour|tutoriel de hune|premiere question)\b/)) {
    s.eat(ON); s.eat(words('take refais refaire lance relance relancer recommence recommencer start redo restart again revoir'))
    if (s.only()) return gear('tour', 'Refaire la visite de Hune', NOW, { do: 'tour' }, { replaces: ['do-tour'] })
  }
  s = said(raw)
  if (s.eat(words('personnalise personnaliser customize customise modifie modifier arrange organise organiser edit'))) {
    if (s.eat(words('menu')) && s.only()) return gear('edit-menu', 'Personnaliser le menu', 'Glisse, renomme ou masque ce que tu veux', { do: 'edit-menu' }, { replaces: ['edit-menu'] })
    if (s.take(/\b(?:vue d ensemble|page d accueil|accueil|widgets|overview|home ?page)\b/) && s.only()) return gear('customize', 'Personnaliser la vue d’ensemble', 'Glisse les blocs où tu veux', { do: 'go', route: 'overview', anchors: ['customize'] }, { replaces: ['customize'] })
  }
  return null
}

const gamesAsks: Reader = (raw) => {
  let s = said(raw)
  if (s.eat(words('promo promos promotions soldes solde deals sales'))) {
    s.eat(words('cherche chercher regarde regarder actualise actualiser verifie check refresh look find steam jeux jeu games wishlist souhaits liste')); s.eat(ON)
    if (s.only()) return one(make('deals', 'Chercher les promos de tes envies', 'Dans ta liste de souhaits Steam', 'gamepad', { do: 'deals' }, { replaces: ['deals'] }))
  }
  s = said(raw)
  if (s.eat(words('telecharge telecharger recupere recuperer download')) && s.take(/\b(?:derniere?|last|latest) (?:vod|rediffusion|rediff|replay|live|stream)\b/) && s.only()) {
    return one(make('vod', 'Télécharger ta dernière rediffusion', 'Elle se retrouve dans HUNE Editor', 'scissors', { do: 'vod' }, { replaces: ['edit-vod'] }))
  }
  s = said(raw)
  if (s.take(/\b(?:mon pense bete|pense bete|mes notes|ma note|my notes?|bloc notes)\b/)) {
    const clear = !!s.eat(words('efface effacer vide vider supprime supprimer clear erase delete empty')), read = !clear && !!s.eat(words('lis lire montre montrer affiche read show'))
    if (s.only() && clear) return one(make('memo-clear', 'Effacer ton pense-bête', 'Tout ce qui est écrit dedans', 'grid', { do: 'memo-clear' }, sure('Ta note est effacée pour de bon.', 'Effacer', { danger: true })))
    if (s.only() && read) return one(make('memo-read', 'Ton pense-bête', 'Gardé sur ce PC', 'grid', { do: 'memo-read' }, { replaces: ['note'] }))
  }
  return null
}

// ── Aller quelque part ──

const destinations: [RegExp, Page, string[], string, IconName][] = [
  [/\b(?:vue d ensemble|page d accueil|accueil|overview|home ?page)\b/, 'overview', [], 'la vue d’ensemble', 'grid'],
  [/\b(?:reglages?|settings|options de hune|preferences)\b/, 'settings', [], 'les réglages', 'gear'],
  [/\b(?:premier lancement|first launch|setup)\b/, 'setup', [], 'le premier lancement', 'sliders'],
  [/\b(?:journal|event log)\b/, 'security', ['journal'], 'le journal de sécurité', 'shield'],
  [/\b(?:historique(?: (?:des|de mes) alertes)?|history)\b/, 'security', ['history'], 'l’historique des alertes', 'shield'],
  [/\b(?:security|securite)\b/, 'security', [], 'HUNE Security', 'shield'],
  [/\b(?:sauvegardes|backups)\b/, 'home', ['backups'], 'tes sauvegardes', 'archive'],
  [/\b(?:composants|specs|hardware|fiche du pc)\b/, 'home', ['hardware'], 'les composants de ton PC', 'server'],
  [/\b(?:network|reseau)\b/, 'home', [], 'HUNE Network', 'server'],
  [/\btout ranger\b/, 'tidy', [], 'Tout ranger', 'archive'],
  [/\b(?:mon pc|my pc)\b/, 'care', [], 'Mon PC', 'broom'],
  [/\b(?:scenes(?: obs)?)\b/, 'stream', ['obs-scenes'], 'tes scènes OBS', 'twitch'],
  [/\b(?:planning|calendrier|schedule)\b/, 'stream', ['planning'], 'ton planning', 'twitch'],
  [/\b(?:chat|tchat)\b/, 'stream', ['chat', 'twitch-needed'], 'ton chat', 'twitch'],
  [/\b(?:idees(?: de (?:stream|live))?|stream ideas|ideas)\b/, 'stream', ['ideas'], 'tes idées de stream', 'twitch'],
  [/\b(?:raccourcis(?: clavier)?|shortcuts)\b/, 'stream', ['shortcuts'], 'tes raccourcis', 'twitch'],
  [/\b(?:mode live|live mode)\b/, 'stream', ['live', 'twitch-needed'], 'le Mode Live', 'twitch'],
  [/\bstudio\b/, 'stream', [], 'HUNE Studio', 'twitch'],
  [/\b(?:clips)\b/, 'editor', ['clips'], 'tes clips', 'scissors'],
  [/\b(?:editor|editeur|montage)\b/, 'editor', [], 'HUNE Editor', 'scissors'],
  [/\b(?:bibliotheque|tous mes jeux|library|mes jeux|my games)\b/, 'gaming', ['library'], 'tes jeux', 'gamepad'],
  [/\b(?:gaming)\b/, 'gaming', [], 'HUNE Gaming', 'gamepad'],
  [/\b(?:outils|tools)\b/, 'tools', [], 'les outils', 'wrench'],
  [/\b(?:mes modes|page modes|modes)\b/, 'modes', [], 'les modes', 'bolt'],
]

const go: Reader = (raw, ctx) => {
  const s = said(raw)
  s.take(/\bhune(?= (?:security|network|studio|gaming|editor))/)
  const verb = s.take(/^(?:va|aller|vas|emmene|amene|ramene|go|take|bring|navigate)\b(?: (?:sur|dans|to|moi|me))*|\b(?:ouvre|ouvrir|affiche|montre|montrer|show|open)\b/)
  if (!verb) return null
  const place = destinations.find(([re]) => s.take(re))
  s.eat(words('page onglet module section tab dans sur sais'))
  if (!place || !s.only()) return null
  const [, route, anchors, name, icon] = place
  // Une appli du même nom passe avant : « ouvre Editor » peut être un logiciel installé.
  const typed = tokenize(raw).filter((w) => !['ouvre', 'ouvrir', 'open', 'les', 'le', 'la', 'the', 'mes', 'my'].includes(w))
  if (/^\s*(?:ouvre|ouvrir|open)/i.test(raw) && !/hune/i.test(raw) && ctx.choices?.apps.some((a) => tokenize(a.name).join(' ') === typed.join(' '))) return null
  return one(make(`go-${route}${anchors[0] ? `-${anchors[0]}` : ''}`, `Ouvrir ${name}`, 'Notre discussion t’attend ici', icon, { do: 'go', route, anchors }))
}

const dictated: Reader[] = [reminders, goals, scenes, planning, ideas, memo]
const plain: Reader[] = [modeEdit, shortcut, backups, address, links, obsAsks, pcAsks, settingsAsks, gamesAsks, go]
const run = (readers: Reader[], raw: string, ctx: AskContext): Understood | null => {
  for (const read of readers) {
    const found = read(raw, ctx)
    if (found) return found
  }
  return null
}

/** Une demande qui contient un texte à garder tel quel. */
export const dictatedDeed = (raw: string, ctx: AskContext) => run(dictated, raw, ctx)
/** « quoi de neuf ? », « what’s new? » : une question, mais dont toute la phrase est connue. Lue avant les mots interdits. */
export function newsAsk(raw: string): Understood | null {
  if (/\b(?:ne|pas|jamais|not|never|don['’]?t)\b/i.test(raw)) return null
  // « show me what you can do » : son « what » passerait pour une question.
  if (/^(?:please )?(?:show|tell) me what (?:you|the assistant) can do(?: please)?[ .!?]*$/i.test(raw.trim())) return assistantTour()
  const s = said(raw)
  if (s.take(/\b(?:quoi de neuf|what s new|(?:dernieres? )?nouveautes?|(?:new features?|release notes|changelog)|qu est ce qui (?:a change|est nouveau)|what (?:has )?changed)\b/)) {
    s.eat(SHOW); s.eat(words('hune dans in les la des the of version derniere last latest maj mise jour a update voir see regarder'))
    if (s.only()) return one(make('news', 'Voir les nouveautés de Hune', NOW, 'help', { do: 'news' }, { replaces: ['news'] }))
  }
  return null
}

/** Toutes les autres : jamais avec une négation, une question ou un « sauf ». */
export const plainDeed = (raw: string, ctx: AskContext) => (forbids(raw) || /https?:/i.test(raw) && !links(raw, ctx) ? null : run(plain, raw, ctx))
/** Faut-il lire la liste des applis ? « ajoute Spotify au mode travail » */
export const namesApps = (raw: string) => /\bmodes?\b/i.test(raw) && /(?<!\p{L})(?:ajoute|mets|retire|enl[èe]ve|ferme|ouvre|add|put|remove|close|open)(?!\p{L})/iu.test(raw)

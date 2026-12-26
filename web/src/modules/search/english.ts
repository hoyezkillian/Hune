// Demandes en anglais dans Ctrl+K : « close Chrome and open Spotify » devient « ferme Chrome et ouvre
// Spotify », puis asks.ts la lit avec ses règles habituelles. Une seule liste de règles, donc les
// mêmes garde-fous dans les deux langues.
//
// Règles à garder :
//  - une négation, une question ou un « except » se traduit toujours, sinon Hune agirait à contresens ;
//  - un mot inconnu reste tel quel : asks.ts ne le reconnaît pas et ne propose rien.
import { chain } from './chain'
import { dictatedDeed } from './deeds'
import { directly, livePlan, understand, wantsApps, wantsSound, type AskContext, type Understood } from './asks'
import { language } from '../../i18n'

type Rule = [RegExp, string]
const rule = (en: string, fr: string): Rule => [new RegExp(`(?<![\\w'’-])(?:${en})(?![\\w'’-])`, 'gi'), fr]

// Ce qu'on veut faire, et ce qui l'empêche. Dans l'ordre : le plus long d'abord.
const actions: Rule[] = [
  // Ne pas faire
  [/\b\w+n['’]t\b/gi, 'pas'],
  rule('dont|cant|wont|not|never|no longer|anymore|nothing|cannot|stop closing|avoid|instead of', 'pas'),
  rule('all but|everything but|except for|except|apart from|aside from|other than|excluding|besides|without|unless|but', 'tout sauf'),
  rule('keep|leave', 'laisse'),
  // Formules de politesse
  rule('(?:hey|hi|hello)?\\s*hune', 'hune'),
  rule('(?:can|could|would|will) you(?: please)?|please|pls|thanks|thank you|let[\'’]?s|just|now|right now|for me|a bit|a little|kind of', ''),
  // Live
  rule('(?:i[\'’]?m|i am) (?:going|about|ready) to stream|i (?:want|wanna) (?:to )?stream|i[\'’]?m gonna stream', 'je vais streamer'),
  rule('get (?:my |the )?(?:live ?)?stream ready|(?:prepare|prep|set up|get ready for) (?:my |the |a )?(?:live ?)?stream', 'prépare mon live'),
  rule('go live|start (?:my |the )?(?:live ?)?stream(?:ing)?', 'lance mon live'),
  rule('(?:end|stop|finish) (?:my |the )?(?:live ?)?stream(?:ing)?|turn off (?:my |the )?(?:live ?)?stream', 'arrête mon live'),
  // PC
  rule('free up|make room|make some room|make space', 'libère de la place'),
  rule('clean ?up|clean', 'nettoie'),
  rule('empty', 'vide'),
  rule('restart|reboot', 'redémarre'),
  rule('(?:shut ?down|power off|turn off|switch off)(?= (?:my |the |this )?(?:pc|computer|laptop)$)|shut ?down|power off', 'éteins'),
  rule('(?:check for |any |install )?(?:windows updates?|update windows)', 'mise à jour pc'),
  rule('(?:check for |any )?updates?|up to date|new version', 'mise à jour'),
  rule('back ?up', 'sauvegarde'),
  // Jouer, travailler
  rule('(?:i[\'’]?m|i am) (?:going|about) to|i[\'’]?m gonna', 'je vais'),
  rule('i want to|i wanna|i[\'’]?d like to|i would like to', 'je veux'),
  // Son : « turn off » un son le coupe, « turn off » une appli la ferme
  [/\bturn\s+(?!up\b|down\b|on\b|off\b)([^,]+?)\s+(up|down|on|off)\b/gi, 'turn $2 $1'],
  [/\bturn off (?=(?:my |the |all )*(?:mic|microphone|sounds?|audio|volume|music)\b)/gi, 'coupe '],
  [/\bturn (?:back )?on (?=(?:my |the )*(?:mic|microphone|sounds?|audio|volume|music)\b)/gi, 'remets '],
  rule('turn down|turn it down|lower|quieten', 'baisse'),
  rule('turn up|turn it up|raise|boost', 'monte'),
  rule('turn off|close|quit|exit|kill', 'ferme'),
  rule('turn on|open up|open|launch|start|run', 'ouvre'),
  rule('unmute', 'remets'),
  rule('mute|cut', 'coupe'),
  rule('louder', 'plus fort'), rule('quieter|softer', 'moins fort'),
  rule('increase', 'augmente'), rule('decrease', 'diminue'),
  [/(?<=^je (?:veux|vais) )play\b/i, 'jouer'],
  rule('play', 'joue'),
  rule('stop|end', 'arrête'),
  // Montrer, changer, ranger
  rule('switch to|go to|move to', 'passe'),
  rule('show me|show|display', 'montre'),
  [/\bput (?=.*\b(?:away|aside)\b)/gi, 'range '],
  rule('set|put|switch', 'mets'),
  rule('change', 'change'),
  rule('tidy ?up|tidy|sort out|sort|organi[sz]e', 'range'),
  rule('re-?open|bring back|restore', 'rouvre'),
  rule('compress|shrink|reduce', 'compresse'),
  [/\bmake\s+(.+?)\s+(?:smaller|lighter)\b/gi, 'compresse $1'],
  rule('convert|turn', 'convertis'),
  rule('merge|combine|join', 'fusionne'), rule('split', 'découpe'),
  rule('take a screenshot|take a screen ?shot|capture (?:my |the )?screen', 'fais une capture'),
  rule('download|save', 'télécharge'),
  rule('delete', 'supprime'),
  // Petits mots
  rule('everything|every|all of|all', 'tout'),
  rule('and then|then', 'puis'), rule('and', 'et'),
  rule('my|your|the|a|an|this|that|these|those|it|its|some|of|for|in|on|with|from|away|aside|up|down|is|are', ''),
  [/\bto\s+(?=\d)/gi, 'à '],
  rule('to|at|into|as', 'en'),
]

// Les choses dont on parle. À part, car une appli peut porter ces mots (« Game Bar »).
const things: Rule[] = [
  rule('game mode|gaming mode', 'mode jeu'), rule('work mode', 'mode travail'), rule('evening mode|movie mode', 'mode soirée'),
  rule('printers?', 'imprimante'), rule('temperatures?|temps', 'température'), rule('(?:too |so |very )?hot|overheat(?:s|ing)?', 'chauffe'), rule('graphics card|gpu', 'carte graphique'),
  rule('working', 'travailler'), rule('work', 'travailler'),
  rule('recycle bin|trash ?can|trash|bin', 'corbeille'),
  rule('computer|pc|laptop|machine', 'pc'),
  rule('so slow|slow|laggy|lagging|lags|freezing|freezes|sluggish', 'rame'),
  rule('space|disk space|storage', 'place'),
  rule('microphone|mic', 'micro'), rule('sounds?|audio', 'son'), rule('music', 'musique'),
  rule('live ?streams?|streams?', 'live'),
  rule('ideas?', 'idée'), rule('schedule|plan|calendar', 'planning'), rule('title', 'titre'), rule('category', 'catégorie'),
  rule('old|past|previous|last', 'ancien'), rule('announcements?|announce', 'annonce'), rule('notifications?|alerts?', 'notification'),
  rule('phone', 'téléphone'), rule('small|mini', 'petit'),
  rule('scenes', 'scènes'), rule('scene', 'scène'), rule('favou?rites?', 'favorites'), rule('panel|overlay', 'panneau'), rule('control', 'contrôle'), rule('settings', 'configuration'),
  rule('tabs', 'onglets'), rule('tab', 'onglet'),
  rule('apps|applications|programs', 'applis'), rule('app|application|program', 'appli'), rule('windows(?! \\w)', 'fenêtres'), rule('desktop', 'bureau'), rule('mess', 'bazar'),
  rule('lying around|left open', 'qui traîne'),
  rule('downloads(?: folder)?', 'téléchargements'),
  rule('videos?', 'vidéo'), rule('pictures?|images?|photos?', 'photo'), rule('files?', 'fichier'), rule('pdfs', 'pdf'),
  rule('games', 'jeux'), rule('game', 'jeu'), rule('website|site', 'site'),
]

const questions = /^\s*(?:how|why|what|when|where|which|who|should|shall|is|are|am|does|do|did|can i|could i|may i|will)\b|\bhow (?:to|do|can)\b/i
const apply = (s: string, rules: Rule[]) => rules.reduce((text, [en, fr]) => text.replace(en, fr), s).replace(/\s+/g, ' ').trim()

/** La même demande en français. all : traduire aussi les noms de choses. */
export function toFrench(raw: string, all = true): string {
  // Une adresse ne se traduit pas.
  if (/https?:\/\//i.test(raw)) return raw.replace(/^\s*(?:please\s+)?(?:open|launch)\b/i, 'ouvre')
  // Ni un titre ou une idée : seul le début de la phrase est à Hune.
  const title = /^\s*(?:please\s+)?(?:change|set|rename|update)\s+(?:my\s+|the\s+)?(?:(?:live\s?)?stream(?:['’]s)?\s+)?title(?:\s+of\s+(?:my|the)\s+(?:live\s?)?stream)?\s*(?:\bto\b|[:=])\s*(.+)$/i.exec(raw)
  if (title) return `change le titre du live en ${title[1]}`
  const idea = /^\s*(?:please\s+)?(?:note|write down|save|add|keep|remember)\s+(?:down\s+)?(?:a\s+|an\s+|this\s+|my\s+)?(?:(?:live\s?)?stream\s+)?idea(?:\s+for\s+(?:a|my|the)\s+(?:live\s?)?stream)?\s*[:,]?\s+(.+)$/i.exec(raw)
  if (idea) return `note une idée de stream : ${idea[1]}`
  // Les choses d'abord : « turn off the sound » a besoin de son verbe entier.
  const question = questions.test(raw)
  const verbs = apply(raw, actions)
  return `${question ? 'comment ' : ''}${all ? apply(verbs, things) : verbs}`
}

/** understand() dans la langue de Hune. Les noms d'applis passent avant : « open Game Bar ». */
export function understandEnglish(raw: string, ctx: AskContext): Understood {
  // Un titre ne se traduit pas : la préparation d'un live se lit sur la phrase d'origine.
  const planned = dictatedDeed(raw, ctx) ?? livePlan(raw, ctx) ?? directly(raw, ctx)
  if (planned) return planned
  const first = understand(toFrench(raw), ctx)
  if (first.asks.length || first.note) return first
  return understand(toFrench(raw, false), ctx)
}

const english = language === 'en'
/** Une ou plusieurs demandes dans la même phrase. */
export const grasp = (raw: string, ctx: AskContext) => (english ? chain(raw, ctx, understandEnglish, toFrench) : chain(raw, ctx, understand))
export const speaksOfApps = english ? (raw: string) => wantsApps(raw) || wantsApps(toFrench(raw)) : wantsApps
export const speaksOfSound = english ? (raw: string) => wantsSound(toFrench(raw)) : wantsSound

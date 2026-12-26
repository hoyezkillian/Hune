// Les questions sur le PC auxquelles Hune répond seul, sans IA : place libre, état, programmes
// gourmands, protection… Rien n'est lu avant que la question soit posée.
import { agree, dec, formatGb, formatUptime, pct, timeAgo } from '../../core/format'
import type { Game, Goal, Hardware, HomeOverview, Machine, Metrics, ObsState, SecurityReport, TwitchOverview } from '../../core/types'
import { language } from '../../i18n'
import { tokenize } from '../search/match'
import { named } from '../search/words'
import { watchList } from '../server/watch'

export interface PcFacts {
  machine: Machine | null
  metrics: Metrics | null
  home: HomeOverview | null
  security: SecurityReport | null
  now: Date
  hardware?: Hardware | null
  twitch?: TwitchOverview | null
  games?: Game[]
  goals?: Goal[]
  obs?: ObsState | null
  server?: { machine: Machine; metrics: Metrics | null } | null
}

/** `see` : l'endroit de Hune qui en dit plus (id de commands.ts) */
export interface Fact { text: string; see: string[] }

interface Topic { fr: RegExp; en: RegExp; tell: (f: PcFacts, text: string) => Fact | null; /** attendre la fiche des composants */ parts?: boolean }

const ram = (mb: number) => (mb >= 1024 ? `${dec(mb / 1024)} Go` : `${Math.round(mb)} Mo`)
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`)

// Les phrases sont relues sans accents ni ponctuation : « Combien d’espace ? » → « combien d espace ».
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const hours = (minutes: number) => (minutes < 60 ? `${Math.round(minutes)} min` : `${minutes >= 600 || minutes % 60 === 0 ? Math.round(minutes / 60) : dec(minutes / 60)} h`)
const whole = (n: number) => (Number.isInteger(n) ? n : dec(n))
const playing = /\b(?:how|what|temps|combien|heures?|long|hours|time|much|many|ai|j|je|did|have|i|spent|passe|passees|joue|jouer|played|play|playing|sur|a|au|on|in|de|d|cette|semaine|this|week|jeu|jeux|games?|the|le|la)\b/g

const topics: Topic[] = [
  // Avant les questions sur le PC : « il reste combien de place sur mon serveur ? »
  {
    fr: /^(?:comment (?:va|vas|se porte) (?:mon |le )?serveur|(?:est ce que )?(?:mon |le )?serveur (?:va bien|est allume|marche|repond|tourne)|(?:il |combien |quelle? ).*\b(?:reste|place|espace|memoire|etat)\b.*\b(?:mon|le|du) serveur|depuis (?:quand|combien).*\b(?:mon|le) serveur\b.*)(?: (?:va|tourne|encore|bien|maintenant))*$/,
    en: /^(?:(?:how is|hows|how s) (?:my|the) server(?: doing)?|is (?:my|the) server (?:ok|okay|fine|up|on|online|running)|how (?:much|many) .*\b(?:space|room|memory|disk)\b.*\b(?:my|the) server|how long has (?:my|the) server .*)$/,
    tell: ({ server }) => {
      if (!server) return { text: 'Aucun serveur n’est affiché dans Hune. Tu peux le relier dans les réglages.', see: ['server'] }
      const { machine: mc, metrics: m } = server
      if (!mc.online || !m) return { text: `${mc.name} ne répond pas. Est-il allumé, et sur le même réseau que ce PC ?`, see: ['home', 'server'] }
      const todo = watchList(mc)
      const room = m.disks.map((d) => `${formatGb(Math.max(0, d.totalGb - d.usedGb))} sur ${d.mount}`)
      return { text: `${todo.length ? `À surveiller : ${list(todo)}.` : `${mc.name} va bien.`} Processeur à ${Math.round(m.cpuPercent)} %, mémoire à ${Math.round(pct(m.ramUsedGb, m.ramTotalGb))} %.${room.length ? ` Place libre : ${list(room)}.` : ''} Allumé depuis ${formatUptime(mc.uptimeSeconds)}.`, see: ['home'] }
    },
  },
  {
    parts: true,
    fr: /^(?:c est quoi |quel(?:le)? (?:est |sont )?|quels (?:sont )?|combien |j ai |qu est ce que j ai (?:comme )?).*\b(?:mon|ma|mes|j ai|ai je|a mon)\b.*\b(?:carte graphique|gpu|processeur|cpu|composants|config|configuration|ram|memoire vive|carte mere)\b|^(?:quel(?:le)?|quels|combien)(?: de)? (?:carte graphique|gpu|processeur|cpu|ram|memoire|carte mere).*\b(?:j ai|ai je|a mon|dans mon)\b/,
    en: /^(?:what|which|whats|how much)\b(?!.*\b(?:using|uses|eating|taking|hogging|free|left)\b)(?=.*\b(?:my|do i have|have i got|i have)\b).*\b(?:graphics card|video card|gpu|processor|cpu|ram|memory|motherboard|specs|components|parts|hardware)\b/,
    tell: ({ hardware: h }, text) => {
      if (!h?.cpu.model) return null
      const see = ['hardware']
      if (/graphique|gpu|graphics|video card/.test(text)) return h.gpus.length ? { text: `Ta carte graphique : ${list(h.gpus.map((g) => (g.vramGb ? `${g.name} (${whole(g.vramGb)} Go)` : g.name)))}.`, see } : null
      if (/carte mere|motherboard/.test(text)) return h.board.product ? { text: `Ta carte mère : ${h.board.manufacturer} ${h.board.product}.`, see } : null
      if (/\bram\b|memoire|memory/.test(text)) return { text: `Ton PC a ${whole(h.memory.totalGb)} Go de mémoire.`, see }
      if (/processeur|cpu|processor/.test(text)) return { text: `Ton processeur : ${h.cpu.model}.`, see }
      if (!/composant|config|specs|parts|components|hardware/.test(text)) return null
      return { text: `Ton PC : ${list([h.cpu.model, ...h.gpus.map((g) => g.name), `${whole(h.memory.totalGb)} Go de mémoire`])}.`, see }
    },
  },
  {
    fr: /\b(?:combien).*\b(?:viewers?|spectateurs?|gens|personnes|monde)\b.*\b(?:live|stream|regardent|regarde|chaine|moyenne|j ai)\b|^combien de (?:viewers?|spectateurs?)$|^(?:je suis|suis je) en (?:live|direct)$/,
    en: /^how many (?:viewers|people)\b.*\b(?:watching|stream|live|have|average)\b|^how many viewers$|^am i live$/,
    tell: ({ twitch }) => {
      if (!twitch?.configured) return null
      const { live, stats } = twitch
      if (live) return { text: agree(live.viewerCount, `Tu es en live : ${live.viewerCount} spectateur(s) en ce moment.`), see: ['stream'] }
      return { text: `Tu n’es pas en live.${stats.streams30d ? ` Sur les 30 derniers jours, tu as eu ${Math.round(stats.avgViewers30d)} spectateurs en moyenne.` : ''}`, see: ['stream'] }
    },
  },
  {
    fr: /^(?:c est )?quand (?:est |c est )?(?:mon |le )?prochain (?:live|stream)|^(?:quel|quels|c est quoi|j ai).*\b(?:planning|prochains? (?:live|lives|stream))\b|^j ai (?:un|des) lives? (?:de )?prevus?$/,
    en: /^when(?: is| s)? my next (?:stream|live)|^whens my next|^what(?: is| s)? (?:on )?my (?:schedule|next stream)|^do i have (?:a |any )?streams? (?:planned|scheduled)/,
    tell: ({ twitch, now }) => {
      if (!twitch) return null
      const next = twitch.plans.filter((p) => new Date(p.start) > now).sort((a, b) => a.start.localeCompare(b.start))[0]
      if (!next) return { text: 'Aucun live n’est prévu. Dis-moi par exemple : « prévois un live demain à 21 h ».', see: ['plan-form'] }
      const at = new Date(next.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      return { text: `Ton prochain live : « ${next.title} », ${day(next.start)} à ${at}.`, see: ['plan-form'] }
    },
  },
  {
    fr: /^(?:quel|quelle|c est quoi).*\b(?:titre|categorie)\b.*\b(?:live|stream|chaine|twitch)\b/,
    en: /^what(?: is| s)?.*\b(?:title|category)\b.*\b(?:stream|live|channel|twitch)\b|^what(?: is| s)? my (?:stream|live) (?:title|category)/,
    tell: ({ twitch }) => (twitch?.info ? { text: `Ton titre : « ${twitch.info.title} ».${twitch.info.gameName ? ` Ta catégorie : ${twitch.info.gameName}.` : ''}`, see: ['live-title'] } : null),
  },
  {
    fr: /^(?:quelles?|c est quoi|liste).*\bscenes?\b/,
    en: /^(?:what|which|list).*\bscenes?\b/,
    tell: ({ obs }) => (obs?.connected && obs.scenes.length ? { text: `La scène affichée est « ${obs.current} ». Tes scènes : ${list(obs.scenes.map((s) => s.name))}.`, see: ['obs-scenes'] } : null),
  },
  {
    fr: /^(?:quels?|c est quoi|liste|il me reste quoi comme).*\bobjectifs?\b/,
    en: /^(?:what|which|list|whats).*\bgoals?\b/,
    tell: ({ goals }) => {
      if (!goals) return null
      const open = goals.filter((g) => !g.done).map((g) => g.title)
      return { text: open.length ? `Tes objectifs en cours : ${list(open)}.` : 'Tu n’as pas d’objectif en cours.', see: ['gaming'] }
    },
  },
  {
    fr: /^(?:combien (?:de temps|d heures?).*\bjou|j ai joue combien|temps de jeu|a quoi j ai joue)/,
    en: /^(?:how (?:long|much|many hours)).*\b(?:play|played|playing|spent|hours)\b|^what (?:did|have) i played?\b/,
    tell: ({ games }, text) => {
      if (!games?.length || !/jou|jeu|heures|play|game|hours/.test(text)) return null
      const typed = text.replace(playing, ' ').split(' ').filter(Boolean)
      const game = named(typed, games, (g) => g.name)
      if (game) return { text: `Tu as joué ${hours(game.playtimeMinutes)} à ${game.name}${game.playtime2WeeksMinutes ? `, dont ${hours(game.playtime2WeeksMinutes)} ces deux dernières semaines` : ''}.`, see: ['library'] }
      if (typed.length) return null
      const recent = games.filter((g) => g.playtime2WeeksMinutes > 0 && !g.notAGame).sort((a, b) => b.playtime2WeeksMinutes - a.playtime2WeeksMinutes)
      if (!recent.length) return { text: 'Tu n’as pas joué sur Steam ces deux dernières semaines.', see: ['library'] }
      const total = recent.reduce((sum, g) => sum + g.playtime2WeeksMinutes, 0)
      return { text: `Ces deux dernières semaines, tu as joué ${hours(total)} : ${list(recent.slice(0, 3).map((g) => `${g.name} (${hours(g.playtime2WeeksMinutes)})`))}.`, see: ['library'] }
    },
  },
  {
    fr: /^(il me |il )?(reste|combien).*\b(place|espace|stockage|disque|disques)\b|^(quelle|quel).*\b(place|espace)\b.*(reste|libre|dispo)/,
    en: /\b(how much|how many|what).*\b(space|storage|disk|disks|room)\b.*\b(left|free|available|have)\b|\bfree (disk )?space\b.*\b(left|have)\b/,
    tell: ({ metrics }) => {
      if (!metrics?.disks.length) return null
      const parts = metrics.disks.map((d) => `${formatGb(Math.max(0, d.totalGb - d.usedGb))} sur le disque ${d.mount.replace(/:$/, '')}`)
      const full = metrics.disks.find((d) => pct(d.usedGb, d.totalGb) >= 85)
      return { text: `Il te reste ${list(parts)}.${full ? ` Le disque ${full.mount.replace(/:$/, '')} est presque plein.` : ''}`, see: ['clean', 'disks'] }
    },
  },
  {
    fr: /^(comment (va|vas|se porte)|est ce que).*\b(pc|ordi|ordinateur)\b.*\b(va|bien|sante|forme)?$|^(mon |le )?(pc|ordi|ordinateur) va( t il)? bien|^comment va (mon |le )?(pc|ordi|ordinateur)|^tout va bien( sur mon (pc|ordi))?$/,
    en: /^(how is|hows|how s) (my )?(pc|computer)\b|^is (my )?(pc|computer) (ok|okay|fine|healthy|doing)|^is everything (ok|okay|fine)/,
    tell: ({ metrics: m }) => {
      if (!m) return null
      const memory = pct(m.ramUsedGb, m.ramTotalGb)
      const disk = m.disks.find((d) => pct(d.usedGb, d.totalGb) >= 90)
      const worry = [m.cpuPercent >= 90 && 'il travaille à fond', memory >= 90 && 'sa mémoire est presque pleine', disk && `le disque ${disk.mount.replace(/:$/, '')} est presque plein`].filter((w): w is string => !!w)
      const numbers = `Processeur à ${Math.round(m.cpuPercent)} %, mémoire à ${Math.round(memory)} %.`
      // Un pic d'activité n'est pas une panne, mais « tout va bien » sonnerait faux.
      if (!worry.length && m.cpuPercent >= 75) return { text: `Rien de grave, mais il est bien occupé. ${numbers}`, see: ['slow', 'home'] }
      return { text: worry.length ? `Attention : ${list(worry)}. ${numbers}` : `Oui, tout va bien. ${numbers}`, see: worry.length ? ['slow', 'home'] : ['home'] }
    },
  },
  {
    fr: /^(qu est ce qui|qu est|quoi|qui|quel|quelle|quels|quelles).*\b(consomme|consomment|utilise|utilisent|prend|prennent|bouffe|mange|gourmand|gourmands|ram|memoire|processeur|cpu)\b/,
    en: /^(what|which|who).*\b(using|uses|eating|eats|taking|hogging|ram|memory|cpu|processor)\b/,
    tell: ({ home }) => {
      const top = home?.processes.byRam.slice(0, 3)
      if (!top?.length) return null
      return { text: `En ce moment, ce qui prend le plus de mémoire : ${list(top.map((p) => `${p.name} (${ram(p.ramMb)})`))}.`, see: ['slow', 'processes'] }
    },
  },
  {
    fr: /^(depuis (quand|combien)|combien de temps).*\b(allume|demarre|tourne|redemarre|redemarrage)\b/,
    en: /^(how long|since when|when).*\b(on|running|uptime|restarted|rebooted|last restart)\b/,
    tell: ({ machine }) => (machine?.online ? { text: `Ton PC est allumé depuis ${formatUptime(machine.uptimeSeconds)}.`, see: ['home'] } : null),
  },
  {
    fr: /\b(protege|protegee|antivirus|pare feu|virus|securise|en securite)\b/,
    en: /\b(protected|antivirus|firewall|virus|viruses|secure|safe)\b/,
    tell: ({ security }) => {
      const p = security?.protection
      if (!p?.available) return null
      const off = p.firewall.filter((f) => !f.enabled).length
      const threats = Math.max(0, p.threatsActive)
      if (threats) return { text: agree(threats, `Attention : ${threats} menace(s) encore active(s) sur ton PC.`), see: ['security'] }
      if (!p.realTime || off) return { text: !p.realTime ? 'Attention : la protection de ton antivirus est coupée.' : 'Attention : ton pare-feu est coupé, au moins en partie.', see: ['security'] }
      return { text: `Ton antivirus est actif et ton pare-feu aussi. ${p.threatsActive === 0 ? 'Aucune menace en cours.' : ''}`.trim(), see: ['security'] }
    },
  },
  {
    fr: /^(quand|de quand|ma derniere|quelle|est ce que|a quand).*\b(sauvegarde|sauvegardes|sauvegarder|sauvegarde s)\b/,
    en: /^(when|what|is|are|did|my last).*\b(backup|backups|backed up)\b/,
    tell: ({ home }) => {
      if (!home) return null
      const done = home.backups.filter((b) => b.lastRun && b.lastStatus === 'success').sort((a, b) => b.lastRun!.localeCompare(a.lastRun!))[0]
      return { text: done ? `Ta dernière sauvegarde réussie est « ${done.name} », ${timeAgo(done.lastRun!)}.` : 'Tu n’as pas encore de sauvegarde réussie.', see: ['backups'] }
    },
  },
  // Deux questions dont la réponse est une carte de Hune, pas une conversation avec l'IA.
  {
    fr: /^(?:a quoi (?:je|on) (?:joue|jouer|peux jouer|pourrais jouer)|je (?:joue|jouer) a quoi|(?:a )?quel jeu (?:lancer|jouer|je lance))(?: (?:ce soir|maintenant|aujourd hui))?$/,
    en: /^(?:what|which game)(?: game)? (?:should|can|could|do) i play(?: tonight| now| today)?$/,
    tell: () => ({ text: 'Dis combien de temps tu as juste ici, et je choisis dans tes jeux.', see: ['tonight'] }),
  },
  {
    fr: /^(?:est ce que )?(?:c est|est ce) (?:une? )?(?:arnaque|fraude|faux message|message louche)$/,
    en: /^is (?:this|it|that) (?:a )?(?:scam|fraud|fake|legit)$/,
    tell: () => ({ text: 'Colle le message juste ici, avant de cliquer sur quoi que ce soit. Je te montre ce qui cloche.', see: ['scam'] }),
  },
  {
    fr: /^(il est )?quelle heure|^on est quel jour|^(quel jour|quelle date)/,
    en: /^what (time|day|date)|^what s the (time|date)|^whats the (time|date)/,
    tell: ({ now }) => ({
      text: `Il est ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, ${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.`, see: [],
    }),
  },
]

const topicOf = (raw: string, lang = language) => {
  const text = tokenize(raw).join(' ')
  return topics.find((t) => t[lang].test(text))
}

/** La phrase demande-t-elle un chiffre que Hune connaît ? */
export const asksFact = (raw: string, lang = language) => topicOf(raw, lang) !== undefined
export const tellFact = (raw: string, facts: PcFacts, lang = language): Fact | null => topicOf(raw, lang)?.tell(facts, tokenize(raw).join(' ')) ?? null
/** Faut-il attendre la fiche des composants ? */
export const asksParts = (raw: string, lang = language) => topicOf(raw, lang)?.parts === true

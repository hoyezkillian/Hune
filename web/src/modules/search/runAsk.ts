// Faire ce que l'utilisateur a choisi dans Ctrl+K (voir asks.ts), et le raconter en phrases simples.
import { addReminder, addStreamIdea, checkUpdateNow, closePanel, emptyRecycleBin, generateTutorial, isLive, launchObs, openPanel, openRecycleBin, openSearch, openWindowsSettings, readTemps, readObs, readReminders, removeReminder, reopenStash, restartComputer, runBackup, runMode, runOnce, saveDescription, searchTutorials, send, sendObs, setSound, shutdownComputer, tidyUp } from '../../core/api'
import type { Route } from '../../App'
import { setLanguage } from '../../core/language'
import type { ModeItem, ModeProgram, ModeResult } from '../../core/types'
import { demoResults, summary } from '../modes/modes'
import { reopenSummary, tidySummary } from '../tidy/tidy'
import type { Ask, EveningJob, Job, LivePlan } from './asks'
import { askResearch } from '../gaming/research'
import { NOTE_KEY, NOTE_MAX } from '../overview/siteLinks'
import { inPage } from './deeds'
import { keep as keepNote, perform as doDeed, pretend, read as readNote, reminderWays, showBlock } from './deedsDo'
import { momentOf, writeEvening, writtenSteps } from './evening'
import { changeLook, undoLook } from './looksDo'

export interface Outcome {
  ok: boolean
  lines: string[]
  /** Un texte à lire, en Markdown (tuto) */
  text?: string
  /** Suite logique, proposée sur un bouton */
  next?: { label: string } & ({ route: Exclude<Route, 'landing'>; anchors: string[] } | { /** une autre action, sans accord à demander */ job: Extract<Job, { kind: 'look-undo' }> })
}

async function apps(open: ModeItem[], close: ModeProgram[]): Promise<ModeResult[]> {
  return isLive ? (await runOnce(open, close)).results : demoResults({ id: 'game', configured: true, open, close })
}

/** OBS met quelques secondes à répondre après son ouverture. */
async function obsReady(seconds: number): Promise<void> {
  for (let i = 0; i < seconds; i++) {
    if ((await readObs()).connected) return
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('OBS ne répond pas encore : ta scène n’a pas changé.')
}

/** Le titre, la catégorie, la description et les scènes, chacun de son côté. */
async function applyPlan({ title, category, description, scene, create }: LivePlan, obs: 'open' | 'starting' | 'failed', step: (f: () => Promise<Outcome>) => Promise<void>) {
  if (obs !== 'failed' && (scene || create.length)) {
    await step(async () => {
      if (isLive) await obsReady(obs === 'starting' ? 30 : 3)
      const lines: string[] = []
      let ok = true
      for (const template of create) {
        const made = await sendObs<{ scenes: string[]; warnings: string[] }>('POST', '/scenes', { template })
        lines.push(`Scène « ${made.scenes[0]} » ajoutée.`, ...made.warnings)
        ok = ok && !made.warnings.length
      }
      if (scene) {
        await sendObs('POST', '/switch', { scene })
        lines.push(`Première scène : « ${scene} ».`)
      }
      return { ok, lines }
    })
  }
  if (title || category) {
    await step(async () => {
      if (isLive) await send('POST', '/api/live/channel', { title, gameId: category?.id ?? '' })
      return { ok: true, lines: [...(title ? [`Titre : « ${title} ».`] : []), ...(category ? [`Catégorie : ${category.name}.`] : [])] }
    })
  }
  if (description) {
    await step(async () => {
      if (!isLive) return done('Description gardée pour ton annonce Discord.')
      const { announce } = await saveDescription(description)
      return done(announce ? 'Description gardée pour ton annonce Discord.' : 'Description gardée. Elle partira si tu actives l’annonce Discord, dans les réglages du Mode Live.')
    })
  }
}

const done = (line: string): Outcome => ({ ok: true, lines: [line] })

// Repères prudents : une carte graphique récente ralentit d'elle-même vers 85 à 90 °C.
const hot = (t: number) => (t >= 85 ? 'C’est très chaud. Vérifie que l’air circule bien et enlève la poussière.' : t >= 75 ? 'C’est chaud, mais normal pendant un jeu.' : 'Tout va bien.')

/** Les sources les mieux notées, puis le tuto de l'IA. Si elle échoue, les sources restent à un clic. */
async function makeTuto({ appId, game, question, write }: Extract<Job, { kind: 'tuto' }>): Promise<Outcome> {
  askResearch(appId, question)
  const sources: Outcome['next'] = { label: 'Voir les vidéos et les guides', route: 'gaming', anchors: ['research'] }
  if (!write) return { ok: true, lines: [`Voilà de quoi réussir dans ${game}. Pour que j’écrive le tuto à ta place, branche une IA gratuite dans les Réglages.`], next: sources }
  try {
    const { youtube, guides } = await searchTutorials(appId, game, question)
    const { content } = await generateTutorial(appId, game, question, [...youtube.slice(0, 4), ...guides.slice(0, 3)])
    return { ok: true, lines: [isLive ? 'Ton tuto est prêt. L’IA peut se tromper : regarde aussi les vidéos.' : 'Démo : voici un tuto d’exemple.'], text: content, next: sources }
  } catch (e) {
    return { ok: false, lines: [`Ton IA n’a pas pu écrire le tuto. ${(e as Error).message}`], next: sources }
  }
}

async function perform(job: Exclude<Job, { kind: 'show' | 'chain' }>): Promise<Outcome> {
  switch (job.kind) {
    case 'mode': return summary(isLive ? (await runMode(job.mode.id)).results : demoResults(job.mode))
    case 'apps': return summary(await apps(job.open, job.close))
    case 'prepare-live': {
      const lines: string[] = []
      let ok = true
      // Une étape qui échoue n'empêche pas les autres.
      const step = async (f: () => Promise<{ ok: boolean; lines: string[] }>) => {
        try {
          const r = await f()
          ok = ok && r.ok
          lines.push(...r.lines)
        } catch (e) {
          ok = false
          lines.push((e as Error).message)
        }
      }
      if (job.close.length) await step(async () => summary(await apps([], job.close)))
      let obs: 'open' | 'starting' | 'failed' = job.launchObs ? 'failed' : 'open'
      if (job.launchObs) await step(async () => { const said = await launchObs(); obs = 'starting'; return done(said) })
      if (job.plan) await applyPlan(job.plan, obs, step)
      if (job.only) return { ok, lines }
      if (!lines.length) lines.push('OBS est ouvert, tout est prêt.')
      return { ok, lines, next: { label: 'Aller au Mode Live', route: 'stream', anchors: ['live', 'twitch-needed'] } }
    }
    case 'obs-launch': return done(await launchObs())
    case 'obs-quit': await sendObs('POST', '/quit'); return done('OBS est fermé.')
    case 'live-start': {
      const { warnings } = await send<{ warnings: string[] }>('POST', '/api/live/start', { title: '', gameId: '', startObs: true })
      return { ok: !warnings.length, lines: ['C’est parti : tu passes en direct.', ...warnings], next: { label: 'Suivre mon live', route: 'stream', anchors: ['live', 'twitch-needed'] } }
    }
    case 'live-stop': await send('POST', '/api/live/stop'); return done('Ton live est arrêté. Le rapport arrive dans HUNE Studio.')
    case 'scene': await sendObs('POST', '/switch', { scene: job.name }); return done(`La scène « ${job.name} » est affichée.`)
    case 'favorite': await sendObs('PUT', '/favorite', { scene: job.name, on: job.on }); return done(job.on ? `« ${job.name} » est dans tes scènes favorites.` : `« ${job.name} » n’est plus dans tes scènes favorites.`)
    case 'sound': await sendObs('PUT', '/sound', { name: job.name, muted: job.muted }); return done(job.muted ? `« ${job.name} » est coupé.` : `« ${job.name} » est remis.`)
    case 'volume': {
      await setSound({ id: job.id, muted: job.muted, ...(job.volume !== undefined && { volume: job.volume }) })
      const of = job.id ? ` de ${job.name}` : ' du PC'
      return done(job.volume !== undefined ? `Le son${of} est à ${job.volume} %.` : `Le son${of} est ${job.muted ? 'coupé' : 'remis'}.`)
    }
    case 'panel': await (job.open ? openPanel() : closePanel()); return done(job.open ? 'Le panneau est ouvert.' : 'Le panneau est fermé.')
    case 'idea': await addStreamIdea({ title: job.title, notes: '', tags: [] }); return done('Idée notée dans HUNE Studio.')
    case 'tidy': return tidySummary(await tidyUp(job.request))
    case 'tidy-back': return reopenSummary(await reopenStash(job.id))
    case 'empty-bin': await emptyRecycleBin(); return done('La corbeille est vide.')
    case 'open-bin': await openRecycleBin(); return done('La corbeille est ouverte.')
    case 'restart': await restartComputer(); return done('Ton PC va redémarrer.')
    case 'shutdown': await shutdownComputer(); return done('Ton PC va s’éteindre.')
    case 'windows-settings': await openWindowsSettings(job.page); return done(job.page === 'update' ? 'Les mises à jour de Windows sont ouvertes.' : 'Les imprimantes sont ouvertes dans Windows.')
    case 'check-update': {
      const u = await checkUpdateNow()
      if (u.error) return { ok: false, lines: ['Impossible de vérifier : regarde ta connexion Internet, puis réessaie.'] }
      if (!u.supported) return done('Cette copie de Hune est une version de développement : rien à mettre à jour.')
      return done(u.available ? `Hune ${u.latest} est sortie. Clique sur « Mettre à jour » en haut de la page.` : `Hune est à jour (${u.current}).`)
    }
    case 'temperature': {
      const { cpu, gpu } = await readTemps()
      if (cpu === null && gpu === null) return { ok: false, lines: ['Hune ne peut pas lire la température de ce PC : Windows ne la donne pas.'] }
      const lines: string[] = []
      if (gpu !== null) lines.push(`Carte graphique : ${Math.round(gpu)} °C.`, hot(gpu))
      // Pas d'avis sur le processeur : Windows donne une valeur approchée, qui réagit en retard.
      lines.push(cpu !== null ? `Processeur : environ ${Math.round(cpu)} °C.` : 'Processeur : Windows ne donne pas sa température sur ce PC.')
      if (!isLive) lines.push('Démo : ce chiffre est un exemple.')
      return { ok: true, lines }
    }
    case 'backup': await runBackup(job.id); return done(`La sauvegarde « ${job.name} » est lancée. Son résultat s’affiche dans HUNE Network.`)
    case 'game': window.location.href = `steam://rungameid/${job.appId}`; return done(`Steam lance ${job.name}.`)
    case 'look': return { ...done(job.done), next: { label: 'Remettre comme avant', job: { kind: 'look-undo', group: changeLook(job.change) } } }
    case 'look-undo': return undoLook(job.group) ? done('C’est comme avant.') : { ok: false, lines: ['Il n’y a rien à annuler. Je sais revenir sur un changement d’affichage que tu m’as demandé.'] }
    case 'language': await setLanguage(job.to); return done('Hune change de langue.')
    case 'web': {
      // En démo, ou depuis un autre appareil que le PC, Hune ne peut pas ouvrir : on donne le lien.
      const link = `[${job.query.replace(/[[\]]/g, ' ')}](${job.url})`
      if (!isLive) return { ok: true, lines: ['Démo : dans l’application, la recherche s’ouvre toute seule. Ici, clique :'], text: link }
      let found: boolean
      try {
        found = await openSearch(job.url, job.browser)
      } catch (e) {
        if (e instanceof TypeError) throw e
        return { ok: true, lines: ['Je ne peux pas l’ouvrir d’ici. Clique sur ta recherche :'], text: link }
      }
      return done(found ? `C’est ouvert : « ${job.query} ».` : `Je ne trouve pas ${job.name} sur ce PC. J’ai ouvert la recherche dans ton navigateur habituel.`)
    }
    case 'tuto': return makeTuto(job)
    case 'evening': {
      const before = readNote(NOTE_KEY) ?? ''
      const heading = `Soirée du ${job.date}`
      const text = writeEvening(before, heading, job.steps)
      if (text.length > NOTE_MAX) return { ok: false, lines: ['Ton pense-bête est plein. Fais un peu de tri, puis réessaie.'] }
      keepNote(NOTE_KEY, text)
      const lines = ['Ta soirée est prête.', ...await eveningReminders(job, writtenSteps(before, heading)), ...showBlock('note')]
      return { ok: true, lines, next: { label: 'Voir mon planning', route: 'overview', anchors: ['note'] } }
    }
    case 'deed': return doDeed(job.deed)
  }
}

// Ce qui se manipule aussi en démo : fausses scènes, faux sons, faux programmes.
const inDemo = ['look', 'look-undo', 'language', 'mode', 'apps', 'prepare-live', 'favorite', 'scene', 'sound', 'volume', 'tidy', 'tidy-back', 'temperature']

export async function runAsk(job: Exclude<Job, { kind: 'show' }>): Promise<Outcome> {
  if (job.kind === 'chain') return runChain(job.asks)
  const deed = job.kind === 'deed' ? job.deed.do : null
  const harmless = ['web', 'tuto', 'evening', 'temperature', 'look', 'look-undo', 'language'].includes(job.kind) || (deed !== null && inPage.includes(deed))
  if (!isLive && !harmless && !inDemo.includes(job.kind) && !(deed && pretend.includes(deed))) return done('Démo : dans l’application, Hune l’aurait fait pour de vrai.')
  const out = await perform(job)
  if (harmless) return out
  if (!isLive) out.lines.push('Démo : rien n’a bougé sur ton PC.')
  return out
}

/** Un rappel par étape à venir. Ceux de l'ancien planning du même soir partent, sinon Hune préviendrait aux mauvaises heures. */
async function eveningReminders({ day, steps, remind }: EveningJob, old: EveningJob['steps']): Promise<string[]> {
  if (!remind && !old.length) return []
  try {
    const { reminders } = await readReminders()
    for (const r of reminders) if (!r.repeat && old.some((s) => s.text === r.text && +momentOf(day, s.at) === Date.parse(r.at))) await removeReminder(r.id)
    if (!remind) return []
    const ahead = steps.filter((s) => +momentOf(day, s.at) > Date.now())
    for (const s of ahead) await addReminder(s.text.trim(), momentOf(day, s.at))
    return ahead.length ? ['Je te préviens à chaque étape.', ...await reminderWays()] : []
  } catch (e) {
    return [`Je n’ai pas pu créer tous les rappels. ${e instanceof TypeError ? 'Hune ne répond pas.' : (e as Error).message}`]
  }
}

/** L'une après l'autre : une étape ratée n'empêche pas les suivantes. */
async function runChain(asks: Ask[]): Promise<Outcome> {
  const lines = new Set<string>()
  let ok = true
  let next: Outcome['next']
  for (const { title, job } of asks) {
    if (job.kind === 'show') continue
    try {
      const out = await runAsk(job)
      ok = ok && out.ok
      next = out.next ?? next
      out.lines.forEach((l) => lines.add(l))
    } catch (e) {
      ok = false
      lines.add(`${title} : ${e instanceof TypeError ? 'Hune ne répond pas.' : (e as Error).message}`)
    }
  }
  return { ok, lines: [...lines], next }
}

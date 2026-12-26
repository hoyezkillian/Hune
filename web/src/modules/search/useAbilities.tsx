// Tout ce que Hune peut faire ou montrer en ce moment. Partagé par la recherche Ctrl+K et la page Assistant.
import type { ReactNode } from 'react'
import { IconArchive, IconBell, IconBolt, IconBroom, IconGamepad, IconGear, IconGrid, IconHelp, IconLookout, IconScissors, IconServer, IconShield, IconSliders, IconSun, IconTwitch, IconWrench } from '../../components/icons'
import { editMenu } from '../../components/menuEditing'
import { useTheme } from '../../components/theme'
import { isLive, runBackup, useAppsWhen, useGaming, useHome, useLive, useModes, useObs, usePanel, useReminders, useSoundWhen, useTidy, useTwitch } from '../../core/api'
import { selectGame } from '../../core/goto'
import type { ModuleId } from '../../core/menu'
import { setPrefs, usePrefs } from '../../core/prefs'
import { recipient } from '../gaming/aiPrivacy'
import { openNews } from '../news/news'
import { showGuide } from '../setup/guide'
import type { Pick } from './aiAsk'
import type { Ask, AskContext } from './asks'
import { actionCommands, staticCommands, type ActionName, type Command, type IconName } from './commands'
import { grasp, speaksOfSound } from './english'
import { readLook } from './looksDo'
import { search } from './match'

export const icons: Record<IconName, ReactNode> = {
  grid: <IconGrid />, shield: <IconShield />, server: <IconServer />, broom: <IconBroom />, twitch: <IconTwitch />, gamepad: <IconGamepad />,
  scissors: <IconScissors />, gear: <IconGear />, sliders: <IconSliders />, theme: <IconSun />, archive: <IconArchive />, bolt: <IconBolt />, help: <IconHelp />, lookout: <IconLookout />, wrench: <IconWrench />, bell: <IconBell />,
}

/** Une ligne de résultat : une commande du catalogue, un jeu ou une sauvegarde de l'utilisateur */
export interface Entry extends Command {
  discreet?: boolean
  run?: () => void | Promise<unknown>
  /** Une action que Hune fait lui-même */
  ask?: Ask
  /** Un exemple de demande, à mettre dans le champ */
  example?: string
  /** La ligne « Demander à l'IA » */
  toAi?: boolean
}

export const askEntry = (a: Ask): Entry => ({ id: a.id, title: a.title, sub: a.sub, words: '', icon: a.icon, ask: a })

/** Les réglages que l'on change sur place, sans ouvrir de page */
export function useCommandActions(): Record<ActionName, () => void> {
  const [, toggleTheme] = useTheme()
  const prefs = usePrefs()
  return {
    theme: toggleTheme,
    text: () => setPrefs({ text: prefs.text === 'large' ? 'normal' : 'large' }),
    'text-small': () => setPrefs({ text: prefs.text === 'small' ? 'normal' : 'small' }),
    menu: () => setPrefs({ menu: !prefs.menu }),
    'edit-menu': editMenu,
    motion: () => setPrefs({ motion: !prefs.motion }),
    ascii: () => setPrefs({ ascii: !prefs.ascii }),
    hints: () => setPrefs({ menuHints: !prefs.menuHints }),
    tour: () => showGuide({ view: 'ask' }),
    'assistant-tour': () => showGuide({ view: 'assistant' }),
    news: openNews,
  }
}

/** Ce que l'IA a choisi dans la liste d'aiAsk.ts, relu avec les règles de Hune. */
export function fromPicks(picks: Pick[], entries: Entry[], context: AskContext): Entry[] {
  return picks.flatMap((p): Entry[] => {
    if ('command' in p) return entries.filter((e) => e.id === p.command)
    const own = grasp(p.phrase, context).asks.map(askEntry)
    return own.length ? own : search(p.phrase, entries, 1) // mode pas encore réglé, OBS fermé…
  }).filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i)
}

/**
 * @param text la phrase tapée : le son n'est lu que si elle en parle
 * @param appsWanted lire la liste des applis (une à trois secondes sous Windows)
 */
export function useAbilities(text: string, appsWanted: boolean) {
  const [theme] = useTheme()
  const prefs = usePrefs()
  const gaming = useGaming(0)
  const home = useHome(0)
  const apps = useAppsWhen(appsWanted)
  const sound = useSoundWhen(speaksOfSound(text))
  const panel = usePanel()
  const modes = useModes()
  const live = useLive()
  const obs = useObs()
  const tidy = useTidy()
  const twitch = useTwitch(0)
  const reminders = useReminders(0)
  const games = gaming.data?.library ?? []
  const jobs = home.data?.backups ?? []

  const entries: Entry[] = [
    // Un module renommé dans le menu se trouve aussi par son nouveau nom.
    ...staticCommands.map((c) => (c.id in prefs.names ? { ...c, words: `${c.words} ${prefs.names[c.id as ModuleId]}` } : c)),
    ...actionCommands({ dark: theme === 'dark', text: prefs.text, menu: prefs.menu, motion: prefs.motion, ascii: prefs.ascii, hints: prefs.menuHints }),
    ...(isLive ? jobs : []).map((j): Entry => ({
      id: `backup-${j.id}`, title: `Lancer la sauvegarde « ${j.name} »`, sub: 'Tout de suite', words: 'sauvegarder copie backup demarrer', icon: 'archive',
      route: 'home', anchors: ['backups'], discreet: true, run: () => runBackup(j.id),
    })),
    ...games.map((g): Entry => ({
      id: `game-${g.appId}`, title: g.name, sub: 'Jeu Steam', words: '', icon: 'gamepad',
      route: 'gaming', anchors: ['game'], run: () => selectGame(g.appId),
    })),
  ]

  const settings = gaming.data?.settings
  /** L'IA réglée dans HUNE Gaming. `to` : chez qui partent les phrases, null si elle tourne sur ce PC */
  const ai = { ready: settings?.aiReady ?? false, to: settings ? recipient(settings.aiKind, settings.aiBaseUrl) : null }
  const context: AskContext = { modes: modes.data, choices: apps.data, obs: obs.data, live: live.data, backups: jobs, games, now: sound, panel: panel.data?.available ?? false, tidy: tidy.data, twitch: twitch.data, goals: gaming.data?.goals ?? [], reminders: reminders.data, look: readLook(), ai }
  return {
    entries, context, apps,
    /** Chaque module a répondu, ou échoué : la phrase peut être lue */
    settled: [gaming, home, panel, modes, live, obs, tidy, twitch, reminders].every((r) => r.data !== null || r.error !== null) && (!appsWanted || apps.data !== null || apps.failed) && (!speaksOfSound(text) || sound !== null),
    ai,
  }
}

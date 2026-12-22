// Modes de la démo : deux déjà réglés, le troisième à faire.
import type { ModeChoices, ModesOverview } from './types'

const app = (name: string) => ({ kind: 'app' as const, id: name, name })
const site = (host: string) => ({ kind: 'site' as const, id: `https://${host}`, name: host })

export const modesOverview: ModesOverview = {
  available: true,
  modes: [
    { id: 'game', configured: true, open: [app('Steam'), app('Discord')], close: [{ name: 'ms-teams', label: 'Microsoft Teams' }, { name: 'chrome', label: 'Google Chrome' }] },
    { id: 'work', configured: true, open: [app('Visual Studio Code'), app('Obsidian'), site('github.com')], close: [{ name: 'steam', label: 'Steam' }, { name: 'epicgameslauncher', label: 'Epic Games Launcher' }] },
    { id: 'evening', configured: false, open: [], close: [] },
  ],
  last: { mode: 'work', at: new Date(Date.now() - 3 * 3_600_000).toISOString() },
}

const none = { configured: false }
export const modeChoices: ModeChoices = {
  apps: ['Battle.net', 'Calculatrice', 'Discord', 'Epic Games Launcher', 'Google Chrome', 'Microsoft Teams', 'Obsidian', 'Spotify', 'Steam', 'Visual Studio Code', 'VLC media player', 'Word'].map((name) => ({ id: name, name })),
  running: [
    { name: 'code', label: 'Visual Studio Code', windowed: true },
    { name: 'chrome', label: 'Google Chrome', windowed: true },
    { name: 'ms-teams', label: 'Microsoft Teams', windowed: true },
    { name: 'discord', label: 'Discord', windowed: false },
    { name: 'epicgameslauncher', label: 'Epic Games Launcher', windowed: false },
    { name: 'steam', label: 'Steam', windowed: false },
  ],
  suggestions: {
    game: { id: 'game', ...none, open: [app('Steam'), app('Discord')], close: [{ name: 'ms-teams', label: 'Microsoft Teams' }] },
    work: { id: 'work', ...none, open: [app('Visual Studio Code'), app('Obsidian')], close: [{ name: 'steam', label: 'Steam' }] },
    evening: { id: 'evening', ...none, open: [app('Spotify')], close: [{ name: 'ms-teams', label: 'Microsoft Teams' }, { name: 'code', label: 'Visual Studio Code' }] },
  },
}

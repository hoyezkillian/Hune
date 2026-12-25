// « Tout ranger » de la démo : on peut vraiment ranger et rouvrir, avec de fausses applis.
import type { TidyApp, TidyOverview, TidyReopened, TidyReport, TidyRequest, TidyTab } from './types'

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const app = (name: string, label: string, minutes: number | null, reason: TidyApp['reason'] = ''): TidyApp =>
  ({ name, label, reason, selected: reason === '', lastUsed: minutes === null ? null : ago(minutes) })
let n = 0
const tab = (window: number, title: string, url: string, extra: Partial<TidyTab> = {}): TidyTab =>
  ({ id: ++n, window, title, url, pinned: false, audible: false, selected: !extra.pinned && !extra.audible, ...extra })

let state: TidyOverview = {
  available: true,
  live: false,
  apps: [
    app('winword', 'Microsoft Word', 190), app('epicgameslauncher', 'Epic Games Launcher', null), app('ms-teams', 'Microsoft Teams', 95), app('notepad', 'Bloc-notes', 260),
    app('code', 'Visual Studio Code', 3, 'recent'), app('spotify', 'Spotify', 48, 'ambient'),
  ],
  browsers: [{ name: 'chrome', label: 'Google Chrome', supported: true, connected: true }],
  tabs: [{
    client: 'demo', label: 'Google Chrome',
    tabs: [
      tab(1, 'Boîte de réception', 'https://mail.google.com/', { pinned: true }),
      tab(1, 'Elden Ring : où trouver les Larmes sacrées', 'https://www.jeuxvideo.com/'),
      tab(1, 'convertir webp en png gratuit', 'https://www.google.com/search'),
      tab(1, 'Compresser une vidéo en ligne', 'https://www.freeconvert.com/'),
      tab(1, 'Lofi pour travailler', 'https://www.youtube.com/', { audible: true }),
      tab(2, 'Créateurs Twitch : tableau de bord', 'https://dashboard.twitch.tv/'),
      tab(2, 'OBS : meilleurs réglages en 1080p', 'https://www.reddit.com/'),
      tab(2, 'Météo Nantes', 'https://meteofrance.com/'),
    ],
  }],
  pairing: [],
  stashes: [{
    id: 'd0', at: ago(26 * 60), openedAt: null,
    apps: [{ name: 'excel', label: 'Microsoft Excel' }],
    browsers: [{ client: 'demo', name: 'chrome', label: 'Google Chrome', windows: [[
      { title: 'Alternance cybersécurité à Nantes', url: 'https://www.hellowork.com/' }, { title: 'Modèle de CV', url: 'https://www.canva.com/' }, { title: 'Guide du subnetting', url: 'https://openclassrooms.com/' },
    ]] }],
  }],
}

const listeners = new Set<() => void>()
const set = (next: TidyOverview) => { state = next; listeners.forEach((l) => l()) }
const wait = () => new Promise((ok) => setTimeout(ok, 700))

export const demoTidy = {
  get state() { return state },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  async tidy(r: TidyRequest): Promise<TidyReport> {
    await wait()
    const apps = state.apps.filter((a) => r.apps.includes(a.name))
    const ids = r.tabs.flatMap((t) => t.ids)
    const id = `d${++n}`
    const browsers = state.tabs.map((g) => ({ client: g.client, name: 'chrome', label: g.label, windows: [1, 2].map((w) => g.tabs.filter((t) => t.window === w && ids.includes(t.id))).filter((w) => w.length) })).filter((b) => b.windows.length)
    set({
      ...state,
      apps: state.apps.filter((a) => !apps.includes(a)),
      tabs: state.tabs.map((g) => ({ ...g, tabs: g.tabs.filter((t) => !ids.includes(t.id)) })),
      stashes: [{ id, at: new Date().toISOString(), openedAt: null, apps, browsers }, ...state.stashes],
    })
    return { stash: id, apps: apps.length, tabs: ids.length, waiting: [], refused: [], tabsLeft: 0 }
  },
  async reopen(id: string): Promise<TidyReopened> {
    await wait()
    const s = state.stashes.find((x) => x.id === id)
    if (!s) return { apps: 0, tabs: 0, failed: [] }
    const tabs = s.browsers.flatMap((b) => b.windows.flat())
    set({
      ...state,
      apps: [...state.apps, ...s.apps.filter((a) => !state.apps.some((x) => x.name === a.name)).map((a) => app(a.name, a.label, 0, 'recent'))],
      tabs: state.tabs.map((g) => ({ ...g, tabs: [...g.tabs, ...tabs.map((t) => tab(3, t.title, t.url, { pinned: t.pinned }))] })),
      stashes: state.stashes.map((x) => (x.id === id ? { ...x, openedAt: new Date().toISOString() } : x)),
    })
    return { apps: s.apps.length, tabs: tabs.length, failed: [] }
  },
  async forget(id: string) {
    set({ ...state, stashes: state.stashes.filter((s) => s.id !== id) })
  },
}

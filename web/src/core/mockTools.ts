// Page « Outils » de la démo : les images se convertissent pour de vrai (tout se fait dans la page),
// le reste demande l'application.
import type { DownloadFamily, ToolboxOverview, ToolJob } from './types'

const MB = 1_000_000
const job = (id: string, kind: ToolJob['kind'], file: string, bytes: number, minutes: number, extra: Partial<ToolJob> = {}): ToolJob =>
  ({ id, kind, title: file, file, bytes, state: 'done', step: '', progress: 1, error: '', note: '', started: new Date(Date.now() - minutes * 60_000).toISOString(), ...extra })

export const toolboxOverview: ToolboxOverview = {
  local: true,
  windows: true,
  outputDir: 'C:\\Users\\killian\\Downloads\\Hune',
  canUndo: 0,
  jobs: [
    job('j1', 'discord', 'clutch 1v4 (Discord).mp4', 18.8 * MB, 1, { title: 'clutch 1v4.mp4', state: 'running', step: 'compression…', progress: 0.62 }),
    job('j2', 'pdf', 'cours réseaux (assemblé).pdf', 4.1 * MB, 12),
    job('j3', 'discord', 'fin de partie (Discord).mp4', 19 * MB, 48, { note: 'Image réduite en 720p pour rester nette.' }),
  ],
}

export const demoDownloads: DownloadFamily[] = [
  { name: 'Images', count: 41, bytes: 96 * MB, files: ['IMG_2041.HEIC', 'fond-ecran.png', 'miniature-live.jpg'] },
  { name: 'Vidéos', count: 7, bytes: 2_300 * MB, files: ['clutch 1v4.mp4', 'intro.mov'] },
  { name: 'Documents', count: 18, bytes: 34 * MB, files: ['cours-reseaux.pdf', 'convention-stage.docx'] },
  { name: 'Programmes', count: 9, bytes: 1_100 * MB, files: ['OBS-Studio-Installer.exe', 'SteamSetup.exe'] },
]

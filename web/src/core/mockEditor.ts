// HUNE Editor de la démo : trois VOD (une déjà téléchargée), un enregistrement OBS et un export.
import type { EditorOverview, PublishStatus } from './types'

const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

export const editorOverview: EditorOverview = {
  settings: { recordingsDir: '', musicDir: '', outputDir: '' },
  dirs: { recordingsDir: 'C:\\Users\\keywoz\\Videos', musicDir: 'C:\\Users\\keywoz\\Music', outputDir: 'C:\\Users\\keywoz\\Videos\\Hune' },
  tools: { ytdlp: true, ffmpeg: true, whisper: false },
  vods: [
    { id: '2301', title: 'Malenia sans invocation, ce soir on la couche', url: 'https://www.twitch.tv/videos/2301', thumbnailUrl: '', durationSeconds: 3 * 3600 + 21 * 60, createdAt: ago(26), media: { id: 'vod/2301.mp4', name: '2301.mp4', sizeMb: 5120, modTime: ago(20) } },
    { id: '2298', title: 'Terraria : on attaque le Mur de chair', url: 'https://www.twitch.tv/videos/2298', thumbnailUrl: '', durationSeconds: 2 * 3600 + 5 * 60, createdAt: ago(74), media: null },
    { id: '2290', title: 'War Thunder avec les viewers', url: 'https://www.twitch.tv/videos/2290', thumbnailUrl: '', durationSeconds: 4 * 3600 + 2 * 60, createdAt: ago(140), media: null },
  ],
  recordings: [{ id: 'rec/2026-12-20 21-04-11.mkv', name: '2026-12-20 21-04-11.mkv', sizeMb: 2310, modTime: ago(38) }],
  music: [{ id: 'music/lofi-chill.mp3', name: 'lofi-chill.mp3', sizeMb: 4.2, modTime: ago(400) }, { id: 'music/epic-boss.mp3', name: 'epic-boss.mp3', sizeMb: 6.8, modTime: ago(500) }],
  exports: [{ id: 'out/Best of Malenia.mp4', name: 'Best of Malenia.mp4', sizeMb: 212, modTime: ago(19) }],
  jobs: [{ id: 'demo1', kind: 'download', title: 'Terraria : on attaque le Mur de chair', target: '2298', state: 'running', step: 'téléchargement depuis Twitch…', progress: 0.42, error: '', started: ago(0.1) }],
}

export const publishStatus: PublishStatus = {
  youtube: { clientId: '', hasSecret: false, connected: true, account: 'Keywoz', redirectUri: 'http://127.0.0.1:8484/api/editor/youtube/callback' },
  tiktok: { clientId: '', hasSecret: false, connected: false, account: '', redirectUri: 'http://localhost:8484/api/editor/tiktok/callback/' },
}

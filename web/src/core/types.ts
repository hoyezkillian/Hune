// Types partagés par tous les modules.
// L'agent Go renverra exactement ces formes en JSON : c'est le "contrat" entre le front et le back.

export type Status = 'ok' | 'warning' | 'critical'

/** Un rappel à venir. repeat : '' une seule fois, 'day' tous les jours, 'week' toutes les semaines */
export interface Reminder { id: string; text: string; at: string; repeat: '' | 'day' | 'week' }
/** Un rappel qui a sonné et attend une réponse */
export interface RungReminder { id: string; text: string; at: string; rangAt: string }
export interface Reminders { reminders: Reminder[]; rung: RungReminder[] }

/** Une petite notification envoyée par Hune (agent/internal/notices) */
export interface Notice { id: number; kind: 'reminder' | 'alert' | 'task'; tone?: 'warning' | 'critical'; title: string; text?: string; route?: string; anchor?: string; ref?: string; at: string }
export interface NoticeFeed { last: number; notices: Notice[]; pinned: Notice[] }
/** Notifications hors de Hune. available : sur un PC Windows */
export interface NoticeSettings { windows: boolean; game: boolean; sound: boolean }

export interface Machine {
  id: string
  name: string
  os: string
  ip: string
  online: boolean
  uptimeSeconds: number
  /** Ton serveur, lu à distance ; absent pour ce PC */
  server?: { failed: string[]; reboot: boolean }
}

/** Le serveur relié (GET /api/server) */
export interface ServerState {
  linked: boolean
  enabled: boolean
  address: string
  user: string
  name: string
  status: 'off' | 'connecting' | 'online' | 'offline'
  error: string
}

export interface Metrics {
  machineId: string
  cpuPercent: number
  ramUsedGb: number
  ramTotalGb: number
  disks: Disk[]
  /** Historique récent du CPU (%), du plus ancien au plus récent */
  cpuHistory: number[]
  ramHistory: number[]
  /** % par cœur logique */
  cpuPerCore: number[]
  /** °C, approchée ; null : ce PC ne la donne pas */
  cpuTemp: number | null
  swapUsedGb: number
  swapTotalGb: number
  processes: number
  /** Débits en octets par seconde */
  netRxBps: number
  netTxBps: number
  diskReadBps: number
  diskWriteBps: number
  netRxHistory: number[]
  netTxHistory: number[]
  diskReadHistory: number[]
  diskWriteHistory: number[]
  /** Secondes entre deux points d'historique */
  intervalSeconds: number
}

export interface Disk {
  mount: string
  /** Système de fichiers (NTFS, ext4…) */
  fs: string
  usedGb: number
  totalGb: number
}

/** Fiche des composants, lue une fois au démarrage de l'agent. Chaîne vide = inconnu. */
export interface Hardware {
  machineId: string
  system: Board
  board: Board
  bios: string
  cpu: { model: string; vendor: string; cores: number; threads: number; baseMhz: number }
  gpus: Gpu[]
  memory: { totalGb: number; slotsTotal: number; modules: MemoryModule[] }
  storage: Drive[]
  os: { name: string; kernel: string; arch: string }
}

export interface Board {
  manufacturer: string
  product: string
}

export interface Gpu {
  name: string
  vramGb: number
  driverVersion: string
}

export interface MemoryModule {
  slot: string
  manufacturer: string
  partNumber: string
  capacityGb: number
  speedMhz: number
  /** DDR4, DDR5… */
  type: string
}

export interface Drive {
  model: string
  sizeGb: number
  /** SSD, HDD ou vide */
  media: string
  /** NVMe, SATA, USB… */
  bus: string
}

export interface Service {
  name: string
  description: string
  status: 'running' | 'stopped' | 'failed'
  machineId: string
}

export type SecurityEventKind =
  | 'login_success'
  | 'login_failed'
  | 'sudo'
  | 'port_scan'
  | 'service_down'
  | 'lockout'
  | 'account_change'
  | 'log_cleared'
  | 'protection'
  | 'breach'
  | 'suspicious'
  | 'new_port'
  | 'resource'
  | 'backup'
  | 'action'

export interface SecurityEvent {
  id: string
  time: string // ISO 8601
  kind: SecurityEventKind
  severity: Status
  machineId: string
  sourceIp?: string
  user?: string
  /** moyen d'accès : ssh, rdp (bureau à distance), network, local */
  method?: LoginMethod
  message: string
}

export type LoginMethod = 'ssh' | 'rdp' | 'network' | 'local'

/** Partie Détection du rapport de sécurité (agent/internal/security/detect.go) */
export interface Detection {
  risk: Risk
  attackers: Attacker[]
  newPorts: NewPort[]
  suspicious: Suspicious[]
}

export interface Risk {
  /** 0 = rien à signaler, 100 = maximum */
  score: number
  level: 'low' | 'medium' | 'high'
  factors: { points: number; text: string }[]
}

export interface Attacker {
  /** adresse IP, ou « compte <nom> » si l'IP est inconnue */
  source: string
  scope: 'lan' | 'internet' | ''
  method: LoginMethod | ''
  failures: number
  users: string[]
  first: string // ISO 8601
  last: string
  bruteForce: boolean
  /** la même source a fini par se connecter */
  succeeded: boolean
  /** adresse bloquée depuis Hune */
  blocked?: boolean
}

export interface NewPort {
  port: number
  process: string
  since: string // ISO 8601
}

export interface Suspicious {
  process: string
  remoteIp: string
  remotePort: number
  localPort: number
  severity: 'warning' | 'critical'
  reason: string
}

/** Sauvegarde configurée dans l'agent (agent/internal/home/backup.go) */
export interface BackupJob {
  id: string
  name: string
  source: string
  destination: string
  /** 0 = seulement à la main */
  everyHours: number
  keep: number
  lastRun: string | null
  lastStatus: '' | 'running' | 'success' | 'failed'
  lastError: string
  lastSizeBytes: number
  lastFile: string
  lastSkipped: number
  nextRun: string | null
}

export interface BackupInput {
  name: string
  source: string
  destination: string
  everyHours: number
  keep: number
}

/** Un programme, toutes ses copies regroupées */
export interface Proc {
  name: string
  count: number
  cpuPercent: number
  ramMb: number
}

/** GET /api/update (agent/internal/update) */
export interface UpdateInfo {
  current: string
  latest: string
  available: boolean
  /** false pour une version de développement : rien à mettre à jour */
  supported: boolean
  notesUrl: string
  /** Ce qu'apporte `latest`, dans les deux langues */
  news: { fr: string[]; en: string[] }
  error: string
}

/** GET /api/home (agent/internal/home/module.go) */
export interface HomeOverview {
  processes: { machineId: string; updatedAt: string; byCpu: Proc[]; byRam: Proc[] }
  thresholds: { cpu: number; ram: number; diskWarning: number; diskCritical: number; sustainedMinutes: number }
  backups: BackupJob[]
}

/** Rapport du module HUNE Security (GET /api/security), miroir de agent/internal/security/types.go */
export interface SecurityReport {
  machineId: string
  updatedAt: string // ISO 8601
  /** l'agent tourne-t-il en administrateur / root ? */
  elevated: boolean
  /** true = l'agent sait se relancer en administrateur (bouton « Relancer en admin », Windows) */
  canElevate: boolean
  listening: Listener[]
  connections: Connection[]
  protection: Protection
  services: ServiceList
  events: EventLog
  detection: Detection
}

export interface Listener {
  port: number
  address: string
  process: string
  pid: number
  /** true = joignable depuis le réseau, false = local uniquement */
  exposed: boolean
}

export interface Connection {
  process: string
  pid: number
  localPort: number
  remoteIp: string
  remotePort: number
  scope: 'lan' | 'internet'
}

export interface Protection {
  available: boolean
  antivirus: string[]
  /** inscriptions d'antivirus dont le programme n'existe plus (restes de désinstallation) */
  antivirusLeftovers: string[]
  defenderEnabled: boolean
  realTime: boolean
  signatureVersion: string
  signatureUpdated: string | null
  /** -1 = inconnu */
  quickScanAgeDays: number
  /** détections dans l'historique de l'antivirus, -1 = inconnu */
  threatsDetected: number
  /** menaces encore actives (non traitées), -1 = inconnu */
  threatsActive: number
  firewall: { profile: string; enabled: boolean }[]
  firewallAvailable: boolean
}

export interface ServiceList {
  available: boolean
  running: number
  stopped: number
  total: number
  items: SystemService[]
}

export interface SystemService {
  name: string
  displayName: string
  state: string
  startMode: string
  important: boolean
  /** état souhaité : 'running', 'stopped' ou '' */
  expected: string
}

export interface EventLog {
  available: boolean
  /** pourquoi le journal n'est pas lisible */
  reason: string
  hours: number
  items: SecurityEvent[]
}

/** GET /api/actions (agent/internal/actions) : agir depuis une alerte */
export interface ActionsState {
  blocked: { ip: string; since: string }[]
  /** full : déjà administrateur ; ask : Windows demandera ton accord ; none : pas les droits */
  rights: 'full' | 'ask' | 'none'
  /** programmes que Hune ne ferme jamais */
  protected: string[]
}

/** Types de notifications du téléphone, miroir de defaultKinds (agent/internal/alerts/phone.go) */
export type PhoneKind = 'security' | 'live' | 'upload' | 'chat'

/** Réglages des alertes (GET /api/settings/alerts), miroir de agent/internal/alerts */
export interface AlertSettings {
  discordConfigured: boolean
  /** fin de l'adresse du webhook, pour reconnaître le salon (l'adresse complète ne quitte jamais l'agent) */
  discordHint: string
  /** réglé par la variable HUNE_DISCORD_WEBHOOK : non modifiable depuis l'interface */
  fromEnv: boolean
  minSeverity: 'critical' | 'warning'
  lastError: string
  lastSent: string | null
  /** notifications sur le téléphone (ntfy) */
  phoneConfigured: boolean
  /** Fin du code du téléphone, à comparer avec celui affiché dans ntfy. */
  phoneHint: string
  phoneLastError: string
  phoneLastSent: string | null
  phoneKinds: Record<PhoneKind, boolean>
}

// ── HUNE Studio (GET /api/twitch, agent/internal/twitch/module.go) ──

export interface TwitchVideo { id: string; title: string; url: string; thumbnailUrl: string; viewCount: number; durationSeconds: number; createdAt: string }
export interface TwitchClip { id: string; title: string; url: string; thumbnailUrl: string; viewCount: number; creatorName: string; duration: number; createdAt: string }
export interface TwitchSegment { id: string; title: string; start: string; end: string | null; category: string; canceled: boolean }
export interface TwitchSession { id: string; startedAt: string; lastSeen: string; title: string; gameName: string; peakViewers: number; avgViewers: number }
export interface StreamPlan { id: string; start: string; durationMinutes: number; title: string; game: string; notes: string }
export type IdeaStatus = 'idea' | 'planned' | 'done'
export interface StreamIdea { id: string; title: string; notes: string; tags: string[]; status: IdeaStatus; createdAt: string }

export interface TwitchOverview {
  configured: boolean
  channel: string
  clientHint: string
  /** compte connecté avec « Se connecter avec Twitch » (titre et catégorie modifiables) */
  account: { login: string } | null
  authError: string
  error: string
  updatedAt: string | null
  user: { login: string; displayName: string; description: string; profileImageUrl: string; broadcasterType: string; createdAt: string } | null
  live: { title: string; gameName: string; viewerCount: number; startedAt: string; thumbnailUrl: string } | null
  info: { title: string; gameName: string; tags: string[] } | null
  vods: TwitchVideo[]
  clips: TwitchClip[]
  schedule: TwitchSegment[]
  sessions: TwitchSession[]
  plans: StreamPlan[]
  ideas: StreamIdea[]
  stats: { streams30d: number; hours30d: number; views30d: number; avgViewers30d: number; peakViewers30d: number }
}

/** Le chat de la chaîne (GET /api/twitch/chat, agent/internal/twitch/chat.go) */
export type ChatBadge = 'broadcaster' | 'moderator' | 'vip' | 'subscriber'
export interface ChatMessage {
  id: string
  time: string
  login: string
  name: string
  /** #rrggbb, ou vide */
  color: string
  badges: ChatBadge[]
  /** emote : identifiant de l'image chez Twitch */
  parts: { text: string; emote?: string }[]
  /** annonce de Twitch (« s'abonne »…), vide pour un message */
  notice: string
  action: boolean
  bits: number
}
export interface TwitchChat { version: number; channel: string; connected: boolean; messages: ChatMessage[] }

// ── HUNE Gaming (GET /api/gaming, agent/internal/gaming/module.go) ──

export interface Game {
  appId: number
  name: string
  installed: boolean
  sizeBytes: number
  playtimeMinutes: number
  playtime2WeeksMinutes: number
  lastPlayed: string | null
  headerUrl: string
  /** Durée d'une partie, 0 = inconnue (agent/internal/gaming/tonight.go) */
  typicalMinutes: number
  typicalFrom: '' | 'sessions' | 'genre'
  /** Logiciel acheté sur Steam (Wallpaper Engine…) */
  notAGame: boolean
}
export interface Deal { appId: number; name: string; headerUrl: string; finalCents: number; originalCents: number; percent: number; endsAt: string | null }
/** Promos de la liste de souhaits (GET /api/gaming/deals). 'empty' = liste vide ou cachée par le profil */
export interface Deals { state: 'loading' | 'ok' | 'no_account' | 'empty' | 'error'; wishlist: number; items: Deal[]; error: string; updatedAt: string | null }
export interface Goal { id: string; appId: number; title: string; targetHours: number; done: boolean; doneAt: string | null; createdAt: string }
export interface GameNote { id: string; appId: number; kind: 'note'; title: string; content: string; updatedAt: string }
export interface ResearchSource {
  kind: 'youtube' | 'guide' | 'note'
  id: string
  title: string
  url: string
  author: string
  description: string
  thumbnail: string
  /** j'aime (YouTube) ou votes positifs (guides) */
  score: number
  views: number
  published: string
}
export interface Tutorial { id: string; appId: number; question: string; content: string; sources: ResearchSource[]; model: string; createdAt: string }
export interface SearchResult { query: string; game: string; notes: ResearchSource[]; youtube: ResearchSource[]; guides: ResearchSource[]; links: { youtube: string; guides?: string }; warnings: string[] }
export interface Achievement { apiName: string; name: string; description: string; achieved: boolean; unlockedAt: string | null; iconUrl: string }
/** '' = automatique (Ollama s'il tourne sur ce PC), 'off' = aucune IA */
export type AiKind = '' | 'anthropic' | 'claude-code' | 'openrouter' | 'groq' | 'mistral' | 'openai' | 'off'
/** Claude Code de ce PC, visible seulement si HUNE_CLAUDE_CODE=1 (usage personnel) */
export interface ClaudeCodeStatus { allowed: boolean; installed: boolean; loggedIn: boolean; auth: string }
export interface OllamaStatus { running: boolean; models: string[]; model: string; pulling: string; progress: number; error: string }
export interface GamingSettings { steamKey: boolean; steamId: string; youtubeKey: boolean; aiKind: AiKind; aiBaseUrl: string; aiModel: string; aiKeySet: boolean; aiReady: boolean; aiModelUsed: string; ollama: OllamaStatus; claudeCode: ClaudeCodeStatus }

/** Un message de la discussion avec l'IA (agent/internal/ask/chat.go) */
export interface ChatTurn { mine: boolean; text: string }

/** Partie détectée toute seule (agent/internal/gaming/sessions.go) */
export interface GameSession {
  id: string
  appId: number
  name: string
  start: string
  end: string
  minutes: number
  live: boolean
  cpuAvg: number
  cpuMax: number
  /** en % */
  ramMax: number
  /** null sans carte NVIDIA */
  gpuAvg: number | null
  gpuMax: number | null
  gpuTempMax: number | null
  /** null sans mesure des FPS (PresentMon : Windows, mode admin) */
  fpsAvg: number | null
  /** « 1 % low » : les saccades */
  fpsLow: number | null
  /** 20 dernières secondes, partie en cours */
  fpsNow: number | null
}
export type FPSState = '' | 'installing' | 'running' | 'needs_admin' | 'no_process' | 'error' | 'unsupported'
export interface FPSStatus { state: FPSState; message: string }
export interface SessionStats { weekMinutes: number; weekSessions: number; topGame: string; daysMinutes: number[] }

export interface GamingOverview {
  steam: {
    found: boolean
    path: string
    users: { steamId: string; personaName: string; accountName: string; mostRecent: boolean }[]
    steamId: string
    profile: { steamId: string; personaName: string; avatarUrl: string; profileUrl: string } | null
    /** "api" = bibliothèque complète, "local" = jeux vus sur ce PC */
    source: 'api' | 'local'
  }
  settings: GamingSettings
  library: Game[]
  stats: { games: number; installed: number; totalHours: number; hours2Weeks: number; playedThisYear: number }
  goals: Goal[]
  notes: GameNote[]
  tutorials: Tutorial[]
  sessions: GameSession[]
  current: GameSession | null
  sessionStats: SessionStats
  fps: FPSStatus
  error: string
  updatedAt: string | null
}

// ── Brief du matin (GET /api/brief, agent/internal/brief) ──

export interface BriefItem { module: 'security' | 'home' | 'stream' | 'gaming'; level: Status; text: string; href: string }
export interface Brief {
  /** AAAA-MM-JJ, heure locale de l'agent */
  date: string
  generatedAt: string
  greeting: string
  headline: string
  items: BriefItem[]
  /** Markdown écrit par l'IA, vide sans IA */
  aiText: string
  model: string
  aiError: string
}
export interface BriefSettings { hour: number; discord: boolean; discordHint: string; aiReady: boolean; discordError: string }
export interface BriefOverview { brief: Brief | null; settings: BriefSettings; busy: boolean }

// ── Mode Live (GET /api/live, agent/internal/live) ──

export interface LiveSample {
  t: string
  viewers: number
  cpu: number
  ram: number
  obsCpu: number
  fps: number
  kbps: number
  dropped: number
  total: number
  renderSkipped: number
  renderTotal: number
  encodeSkipped: number
  encodeTotal: number
  game?: string
  gameFps?: number | null
  gpuTemp?: number | null
}
export interface LiveMoment { at: string; offsetMinutes: number; kind: 'network' | 'render' | 'encode' | 'cpu' | 'peak'; level: Status; text: string; viewers: number }
export interface LiveReport {
  id: string
  title: string
  game: string
  start: string
  end: string
  minutes: number
  peakViewers: number
  peakAt: string | null
  avgViewers: number
  droppedPct: number
  renderPct: number
  encodePct: number
  cpuAvg: number
  cpuMax: number
  avgKbps: number
  gameFpsAvg: number | null
  gpuTempMax: number | null
  hasObs: boolean
  verdict: string
  level: Status
  moments: LiveMoment[]
  /** une mesure par minute ; vide sauf pour le dernier rapport */
  samples: LiveSample[] | null
}
export interface OBSStats {
  streaming: boolean
  reconnecting: boolean
  durationMs: number
  bytes: number
  congestion: number
  droppedFrames: number
  totalFrames: number
  renderSkipped: number
  renderTotal: number
  encodeSkipped: number
  encodeTotal: number
  fps: number
  cpu: number
}
export interface HeavyApp { name: string; count: number; cpuPercent: number; ramMb: number; checked: boolean }
export interface LiveSettings { obsAddr: string; obsPassword: boolean; announce: boolean; announceHint: string; announceText: string; recap: boolean; recapHint: string }
export interface LiveOverview {
  active: boolean
  start: string | null
  source: '' | 'obs' | 'twitch'
  title: string
  game: string
  recent: LiveSample[] | null
  now: LiveSample | null
  obs: { configured: boolean; connected: boolean; error: string; stats: OBSStats | null }
  twitch: { channel: string; title: string; game: string; connected: boolean }
  heavy: HeavyApp[]
  checks: { level: Status; text: string }[]
  settings: LiveSettings
  /** Part avec l'annonce Discord du prochain live : Twitch n'a pas de description */
  description: string
  discordError: string
  reports: LiveReport[]
}
export interface TwitchCategory { id: string; name: string; boxArtUrl: string }

// ── HUNE Editor ─────────────────────────────────────────────
export interface EditorMedia { id: string; name: string; sizeMb: number; modTime: string }
export interface EditorVod { id: string; title: string; url: string; thumbnailUrl: string; durationSeconds: number; createdAt: string; media: EditorMedia | null }
export interface EditorJob { id: string; kind: 'download' | 'export' | 'captions' | 'upload'; title: string; target: string; state: 'running' | 'done' | 'error'; step: string; progress: number; error: string; started: string; link?: string }
export interface EditorSettings { recordingsDir: string; musicDir: string; outputDir: string }
export interface EditorOverview {
  settings: EditorSettings
  dirs: EditorSettings
  tools: { ytdlp: boolean; ffmpeg: boolean; whisper: boolean }
  vods: EditorVod[]
  recordings: EditorMedia[]
  music: EditorMedia[]
  exports: EditorMedia[]
  jobs: EditorJob[]
}
/** Clips proposés après un live (agent/internal/clips), en secondes de la vidéo */
export type ClipKind = 'clip' | 'laugh' | 'hype' | 'surprise' | 'busy'
export interface ClipIdea { id: string; start: number; end: number; peak: number; kind: ClipKind; messages: number; ratio: number }
export interface ClipLive { source: string; title: string; thumbnailUrl: string; startedAt: string; durationSeconds: number; clips: ClipIdea[] }
export interface ClipsOverview { lives: ClipLive[]; heard: boolean; onAir: boolean; checked: number }
export interface EditorSegment { start: number; end: number }
/** Un texte à l'écran ; start/end en temps de la vidéo d'origine (voir agent/internal/editor/text.go) */
export interface EditorText {
  text: string
  font: string
  size: 's' | 'm' | 'l' | 'xl'
  color: string
  style: 'outline' | 'box' | 'shadow' | 'plain'
  pos: number
  anim: 'none' | 'fade' | 'pop' | 'slide'
  start: number
  end: number
  always: boolean
  /** Placement libre : centre du texte en fractions de l'image finale (sinon la case pos). */
  at?: { x: number; y: number }
  /** Taille libre en pixels sur une image de 1080 (sinon size). */
  px?: number
}
/** Sous-titres (agent/internal/editor/captions.go), temps de la vidéo d'origine */
export interface EditorWord { start: number; end: number; text: string }
export interface EditorCaption { start: number; end: number; text: string; words: EditorWord[] }
export interface EditorCaptionStyle {
  font: string
  size: 's' | 'm' | 'l' | 'xl'
  color: string
  highlight: string
  style: 'outline' | 'box' | 'shadow' | 'plain'
  pos: 'top' | 'middle' | 'bottom'
  mode: 'line' | 'karaoke' | 'word'
}
export interface EditorCaptionInput { source: string; segments: EditorSegment[]; language: string; model: 'fast' | 'precise' | 'best'; translate?: boolean }
/** Comptes de publication (agent/internal/editor/publish.go) : jamais de secret ni de jeton */
export interface PublishPlatform { clientId: string; hasSecret: boolean; connected: boolean; account: string; redirectUri: string }
export interface PublishStatus { youtube: PublishPlatform; tiktok: PublishPlatform }
export interface PublishInput { id: string; title: string; description: string; tags: string[]; privacy: 'private' | 'unlisted' | 'public' }
export interface EditorRect { x: number; y: number; w: number; h: number }
export interface EditorExport { source: string; segments: EditorSegment[]; videoVolume: number; music: string; musicVolume: number; texts: EditorText[]; transition: string; transitionDur: number; fadeEdges: boolean; captions: EditorCaption[]; captionStyle: EditorCaptionStyle | null; format: string; reframe: string; cam: EditorRect | null; crop: EditorRect | null; voice: boolean; name: string }

// ── Modes en un clic (agent/internal/modes) ──────────────────

export type ModeId = 'game' | 'work' | 'evening'

/** Une chose à ouvrir : une appli du menu Démarrer, ou un site (id = son adresse) */
export interface ModeItem { kind: 'app' | 'site'; id: string; name: string }

/** Un programme à fermer (name = nom du processus, label = nom lisible) */
export interface ModeProgram { name: string; label: string }

export interface Mode { id: ModeId; open: ModeItem[]; close: ModeProgram[]; configured: boolean }

// ── « Tu as économisé » (agent/internal/savings) ──

/** days : nombre de jours où elle a été évitée, sur les 7 derniers */
export interface SavedApp { name: string; days: number; did: string[] }
export interface SavingsDay { day: string; apps: number; tabs: number }
export interface SavingsTotals { apps: number; tabs: number; closedApps: number; closedTabs: number }
export interface Savings {
  /** 7 derniers jours, aujourd'hui compris */
  week: SavingsTotals
  /** depuis `since` ('' si rien n'est encore compté) */
  total: SavingsTotals
  since: string
  days: SavingsDay[]
  apps: SavedApp[]
  tabs: SavedApp[]
}

export interface ModesOverview {
  /** false ailleurs que sous Windows */
  available: boolean
  modes: Mode[]
  last: { mode: ModeId; at: string } | null
}

export interface ModeChoices {
  apps: { id: string; name: string }[]
  running: (ModeProgram & { windowed: boolean })[]
  suggestions: Record<ModeId, Mode>
}

export interface ModeResult {
  name: string
  action: 'opened' | 'already' | 'failed' | 'closed' | 'waiting' | 'refused' | 'spared'
}

/** Ce que l'agent apprend en ligne sur un lien (agent/internal/scam). Vide = on ne sait pas. */
export interface LinkFacts {
  url: string
  /** Vraie destination d'un lien raccourci, sinon "" */
  final: string
  domain: string
  created: string | null
  blocked: boolean
  missing: boolean
  /** false : aucune vérification en ligne n'a répondu */
  checked: boolean
}

// ── Outils (GET /api/toolbox, agent/internal/toolbox) ───────
export interface ToolJob {
  id: string
  kind: 'discord' | 'mp4' | 'mp3' | 'gif' | 'image' | 'pdf' | 'link' | 'capture'
  title: string
  state: 'running' | 'done' | 'error'
  step: string
  progress: number
  error: string
  started: string
  file: string
  bytes: number
  note: string
}
export interface ToolboxOverview {
  /** La page est ouverte sur ce PC : on peut ouvrir le dossier */
  local: boolean
  /** Capture d'écran et presse-papiers */
  windows: boolean
  outputDir: string
  jobs: ToolJob[]
  /** Fichiers rangés la dernière fois, qu'on peut remettre */
  canUndo: number
}
export interface DownloadFamily { name: string; count: number; bytes: number; files: string[] }
export interface SortResult { moved: number; skipped: number }
// ── Tout ranger (GET /api/tidy, agent/internal/tidy) ─────────
export interface TidyApp {
  name: string
  label: string
  /** Cochée d'avance */
  selected: boolean
  /** Pourquoi elle ne l'est pas */
  reason: '' | 'game' | 'live' | 'recent' | 'ambient' | 'kept'
  /** null : pas utilisée depuis que Hune est lancé */
  lastUsed: string | null
}
/** supported : l'extension de Hune existe pour ce navigateur. connected : elle y est installée. */
export interface TidyBrowser { name: string; label: string; supported: boolean; connected: boolean }
export interface TidyTab { id: number; window: number; url: string; title: string; pinned: boolean; audible: boolean; selected: boolean }
export interface TidyTabs { client: string; label: string; tabs: TidyTab[] }
export interface TidySavedTab { url: string; title: string; pinned?: boolean }
/** Ce qu'un rangement a mis de côté */
export interface TidyStash {
  id: string
  at: string
  openedAt: string | null
  apps: { name: string; label: string }[]
  browsers: { client: string; name: string; label: string; windows: TidySavedTab[][] }[]
}
export interface TidyOverview { available: boolean; live: boolean; apps: TidyApp[]; browsers: TidyBrowser[]; tabs: TidyTabs[]; stashes: TidyStash[] }
/** choices : les applis cochées ou décochées à la main, retenues pour la prochaine fois */
export interface TidyRequest { apps: string[]; tabs: { client: string; ids: number[] }[]; choices: Record<string, boolean> }
export interface TidyReport { stash: string; apps: number; tabs: number; waiting: string[]; refused: string[]; tabsLeft: number }
export interface TidyReopened { apps: number; tabs: number; failed: string[] }

// ── Mon PC (GET /api/care, agent/internal/care) ─────────────
export interface CareItem { id: string; name: string; folder: string; bytes: number; date: string; dir: boolean; installer: boolean }
/** Plusieurs exemplaires du même fichier, le plus ancien en premier */
export interface CareGroup { id: string; bytes: number; files: CareItem[] }
export interface CareScan {
  state: 'idle' | 'running' | 'done'
  step: string
  finishedAt: string | null
  temp: { files: number; bytes: number }
  downloads: CareItem[]
  duplicates: CareGroup[]
  moreDownloads: number
  moreDuplicates: number
}
export interface CareOverview { scan: CareScan; bin: { supported: boolean; count: number; bytes: number } }
export interface CareCleanResult { freedBytes: number; trashedBytes: number; trashedCount: number; skipped: number }
export interface CareAction { kind: 'close' | 'clean' | 'restart'; app: string; label: string }
export interface CareFinding { id: string; level: Status; title: string; text: string; actions: CareAction[] }
export interface CareDiagnosis { at: string; level: Status; headline: string; findings: CareFinding[]; checked: string[] }

// ── Scènes OBS (agent/internal/live/scenes.go) ──
export interface ObsRect { x: number; y: number; w: number; h: number }
export type ObsKind = 'screen' | 'game' | 'window' | 'webcam' | 'chat' | 'challenge' | 'text' | 'image' | 'web' | 'color' | 'media' | 'audio' | 'scene' | 'group' | 'other'
/** Ce qui est coupé sur chaque bord, en fractions de l'image d'origine */
export interface ObsCrop { l: number; t: number; r: number; b: number }
/** Le chat Twitch posé dans une scène, vu par les viewers */
export interface ObsChatLook {
  background: string; opacity: number; size: number; fade: number; commands: boolean
  /** Une bulle par message ; names : couleur de l'étiquette du pseudo, vide = sans */
  bubbles: boolean; names: string
  /** Contour et coins, en % de la taille du texte */
  border: number; color: string; radius: number
  /** Les anciens messages s'effacent vers le haut */
  top: boolean
}
/** Contour (en millièmes), coins et fondu (en %) mesurés sur le petit côté de l'image */
export interface ObsDecor { border: number; color: string; radius: number; fade: number; opacity: number }
/** Ce qui retire le vrai fond d'une webcam ; none : c'est déjà fait ailleurs */
export type ObsCut = 'nvidia' | 'ai' | 'green' | 'none'
/** Une photo derrière la webcam. color et tolerance servent au fond vert. */
export interface ObsBehind { method: ObsCut; color: 'green' | 'blue'; tolerance: number }
export interface ObsItem {
  id: number; name: string; kind: ObsKind; visible: boolean; rect: ObsRect | null; ratio: number; shared: string[]
  crop: ObsCrop; stretched: boolean; chat: ObsChatLook | null
  /** null si OBS ne peut pas habiller cet élément */
  decor: ObsDecor | null
  behind: ObsBehind | null
}
/** Une place, avec ce qui va avec : bords coupés, image étirée, taille du texte du chat */
export interface ObsPlace { rect: ObsRect; crop?: ObsCrop; stretch?: boolean; chat?: ObsChatLook }
export interface ObsScene { name: string; items: ObsItem[] }
export interface ObsSound { name: string; kind: 'mic' | 'desktop' | 'media'; muted: boolean; volume: number }
export interface ObsState {
  connected: boolean
  error: string
  /** OBS est ouvert sur ce PC (utile seulement quand il n'est pas branché) */
  running: boolean
  /** Fenêtre d'OBS sur ce PC ; vide si OBS est ailleurs, ou hors de Windows */
  window: 'shown' | 'hidden' | ''
  streaming: boolean
  /** La page peut lire la vraie vidéo d'OBS (sa caméra virtuelle) */
  video: boolean
  width: number
  height: number
  current: string
  scenes: ObsScene[]
  sounds: ObsSound[]
  transition: string
  transitions: string[]
  kinds: ObsKind[]
  /** Façons de retirer le fond d'une webcam avec cet OBS */
  cuts: ObsCut[]
  /** Scènes marquées d'une étoile : connues même quand OBS est fermé */
  favorites: string[]
}
export interface ObsChoice { value: string | number; label: string; detail: string; current: boolean; screen: ObsRect | null }
export interface ObsSource { kind: ObsKind | 'mic' | 'desktop' | ''; choices: ObsChoice[]; text: string; color: string; url: string }
/** Ce qui change sur un élément d'une scène (absent = inchangé) */
export interface ObsItemChange { visible?: boolean; rect?: ObsRect; move?: 1 | -1; choice?: string | number; text?: string; color?: string; url?: string; crop?: ObsCrop; stretch?: boolean; chat?: ObsChatLook; decor?: ObsDecor; behind?: ObsBehind & { image?: string; off?: boolean } }

// ── Défi montré aux viewers (agent/internal/challenge) ──

export interface ChallengeGame { id: string; name: string; appId: number; image: string; done: number; total: number }
/** goal : 0 = sans objectif ; keep : garde sa valeur à la tentative suivante */
export interface ChallengeCounter { id: string; name: string; value: number; goal: number; keep: boolean }
export type ChallengeBlockKind = 'title' | 'text' | 'game' | 'cover' | 'boss' | 'total' | 'done' | 'last' | 'games' | 'bar' | 'attempt' | 'counter' | 'versus' | 'ratio' | 'clock' | 'hour' | 'image'
export interface ChallengeBlock {
  id: string; kind: ChallengeBlockKind
  /** Le texte, ou le nom sous un nombre ; « - » : aucun nom */
  text: string
  counter: string; versus: string
  /** En %, quand Hune range les blocs */
  size: number
  /** '' : lisible sur le fond ; accent ; #rrggbb */
  color: string
  align: '' | 'left' | 'right'
  plate: boolean; hidden: boolean; image: string; ratio: number
  /** Sa place en fractions du panneau, quand on place à la main */
  at: ObsRect | null
}
export type ChallengeFont = 'serif' | 'sans' | 'montserrat' | 'poppins' | 'bebas' | 'anton' | 'bangers' | 'marker' | 'pacifico' | 'mono'
/** free : blocs placés à la main ; sinon, Hune les range */
export interface ChallengeLook { background: string; opacity: number; accent: string; font: ChallengeFont; border: number; radius: number; free: boolean }
export interface Challenge {
  blocks: ChallengeBlock[]; counters: ChallengeCounter[]
  /** Ce qu'on bat dans chaque jeu ; vide = « boss » */
  unit: string
  games: ChallengeGame[]; current: string; last: string; attempt: number; look: ChallengeLook
  /** Le fond importé ; id vide = aucun */
  picture: { id: string; ratio: number }
  elapsedMs: number; running: boolean
  /** Le jeu lancé en ce moment, s'il est connu */
  playing: string
}
export type ChallengePatch = Partial<Pick<Challenge, 'blocks' | 'counters' | 'unit' | 'games' | 'current' | 'last' | 'look'>>
/** boss, attempt, attempt-fix, clock, clock-reset, ou l'identifiant d'un compteur */
export type ChallengePress = string

// ── Raccourcis clavier et Stream Deck ─────────────────────

// ── Panneau par-dessus le jeu (agent/internal/panel et mixer) ──

export type PanelLook = 'dark' | 'light' | 'hune'
export type PanelStat = 'fps' | 'cpu' | 'gpu' | 'ram'
/** Place du chat autour de la caméra ; split : chacun sa fenêtre */
export type PanelLayout = 'below' | 'above' | 'right' | 'left' | 'split'
/** Couleurs de Hune, données au panneau : il a son propre navigateur, qui ne voit pas hune-prefs */
export interface PanelTheme { mode: 'dark' | 'light'; palette: string; glow: string; tint: [string, string] }

export interface PanelSettings {
  /** Une version discrète reste affichée quand on referme le panneau */
  keep: boolean
  keepChat: boolean
  /** Absent des captures d'écran, donc du live */
  hidden: boolean
  look: PanelLook
  theme: PanelTheme
  /** En %, pour toute la fenêtre */
  opacity: number
  stats: PanelStat[]
  /** Montrer la caméra d'OBS ; camName : '' la première, LIVE_SCENE ce que voient les spectateurs */
  cam: boolean
  camName: string
  layout: PanelLayout
  /** Part du chat à côté de la caméra, de 0,2 à 0,8 */
  share: number
}
/** Ce qu'on envoie pour changer un réglage ; reset : places et tailles d'origine */
export type PanelChange = Partial<PanelSettings> & { reset?: boolean }

export interface PanelOverview {
  available: boolean
  state: 'open' | 'kept' | 'arrange' | 'voice' | 'closed'
  /** Le jeu s'est réduit en ouvrant le panneau (plein écran exclusif) */
  minimized: boolean
  error: string
  /** La raison exacte de l'erreur */
  detail: string
  settings: PanelSettings
}

/** En %, sauf cpuTemp et gpuTemp (°C) et fps ; null : inconnu */
export interface PanelStats {
  cpu: number
  cpuTemp: number | null
  ram: number
  gpu: number | null
  gpuTemp: number | null
  fps: number | null
  game: string
  needsAdmin: boolean
}

export interface PanelSound {
  /** null : aucune sortie audio */
  master: { volume: number; muted: boolean } | null
  apps: { id: string; name: string; volume: number; muted: boolean; active: boolean }[]
}

export interface PanelNow { stats: PanelStats; sound: PanelSound | null }

export type ShortcutGroup = 'panel' | 'scene' | 'sound' | 'live' | 'challenge' | 'mode' | 'tool'

export interface ShortcutAction {
  id: string
  group: ShortcutGroup
  label: string
  /** Scène affichée, son coupé, live ou enregistrement en cours */
  on: boolean
  mic: boolean
  /** « Ctrl+Shift+1 », '' sans raccourci */
  keys: string
  /** Pourquoi Windows refuse ces touches */
  error: string
  /** Introuvable pour l'instant : OBS fermé ou scène supprimée */
  missing: boolean
}

export interface ShortcutsOverview {
  /** Raccourcis clavier possibles sur cette machine (Windows) */
  keyboard: boolean
  actions: ShortcutAction[]
  last: { at: string; label: string; text: string; ok: boolean } | null
  deck: { app: boolean; connected: boolean; outdated: boolean }
}

// ── Parler à l'Assistant (agent/internal/voice) ──

export interface VoiceState {
  /** Change à chaque nouveauté */
  v: number
  /** Hune est ouvert sur ce PC Windows */
  available: boolean
  /** Activé et installé : prêt à écouter */
  on: boolean
  phase: 'idle' | 'installing' | 'listening' | 'writing'
  /** Activé, mais il manque ce qu'il faut pour écrire */
  missing: boolean
  /** De l'installation, de 0 à 1 */
  progress: number
  /** Force de la voix, de 0 à 1 */
  level: number
  id: number
  /** La fenêtre qui aura la phrase */
  target: string
  ready: boolean
  /** Ce qui est déjà écrit pendant qu'on parle */
  partial: string
  /** La voix la plus forte de l'écoute, de 0 à 1 */
  peak: number
  /** Trop fort : le son est coupé en haut */
  clipped: boolean
  /** Millisecondes entre le dernier mot et la phrase écrite */
  took: number
  error: string
}
export interface VoiceSettings { on: boolean; /** '' : celui de Windows */ device: string; sound: boolean }
export interface VoiceOverview { state: VoiceState; settings: VoiceSettings; devices: string[] }

// ── Sauvegarder et retrouver ses réglages (agent/internal/transfer) ──

/** Le fichier .hune : la page n'en lit que les réglages d'affichage. */
export interface SettingsFile { app: 'hune'; browser: Record<string, string> | null }

/** Ce que contient un fichier, montré avant de remplacer quoi que ce soit */
export interface SettingsSummary {
  at: string
  pc: string
  version: string
  /** Comptes et clés chiffrés par un mot de passe */
  locked: boolean
  items: string[]
  backups: string[]
}

export interface TransferState {
  last: { at: string; skipped: { item: string; name: string }[] } | null
}

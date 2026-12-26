// Point d'entrée unique des données pour toutes les pages.
//
// Trois modes :
//  - "intégré" : la page est servie par l'agent lui-même (le .exe). L'agent injecte
//                window.__HUNE__ avec le jeton : rien à configurer.
//  - "dev"     : VITE_API_URL + VITE_API_TOKEN dans web/.env.local (pour développer l'interface).
//  - "démo"    : ni l'un ni l'autre → données fictives (c'est le cas sur GitHub Pages).
//
// Les écritures (relance admin, réglages des alertes) passent aussi par ici.

import { forget, keeper, recall } from './recall'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { actionsState, hardware as mockHardware, homeOverview, machines as mockMachines, securityEvents, securityReports, serverState, tickMetrics } from './mock'
import { demoDeals, demoSearch, demoTutorial, gamingOverview } from './mockGaming'
import { demoChat } from './mockAssistant'
import type { ChatTurn, ServerState } from './types'
import { briefOverview } from './mockBrief'
import { demoCategories, liveOverview } from './mockLive'
import { demoObs, demoShot, demoSource } from './mockObs'
import type { ObsSource, ObsState } from './types'
import { demoShortcuts } from './mockShortcuts'
import type { ShortcutsOverview } from './types'
import { demoPanel } from './mockPanel'
import type { PanelChange, PanelNow, PanelOverview, VoiceOverview, VoiceSettings, VoiceState } from './types'
import { demoVoice } from './mockVoice'
import { modeChoices, modesOverview } from './mockModes'
import { demoChallenge } from './mockChallenge'
import type { Challenge, ChallengePatch, ChallengePress } from './types'
import { demoReminders } from './mockReminders'
import type { NoticeFeed, NoticeSettings, Reminder, Reminders } from './types'
import { demoTidy } from './mockTidy'
import type { TidyOverview, TidyReopened, TidyReport, TidyRequest } from './types'
import { savingsOverview } from './mockSavings'
import { twitchOverview } from './mockTwitch'
import { clipsOverview, editorOverview, publishStatus } from './mockEditor'
import { toolboxOverview, demoDownloads } from './mockTools'
import type { DownloadFamily, SortResult, ToolboxOverview, ToolJob } from './types'
import { careDiagnosis, careOverview } from './mockCare'
import type { SettingsFile, SettingsSummary, TransferState } from './types'
import type { Savings, ClipsOverview, CareCleanResult, CareDiagnosis, CareOverview, ActionsState, LinkFacts, TwitchChat, Mode, ModeChoices, ModeId, ModeItem, ModeProgram, ModeResult, ModesOverview, PublishInput, PublishStatus, EditorCaption, EditorCaptionInput, EditorExport, EditorJob, EditorOverview, EditorSettings, Achievement, AiKind, AlertSettings, BriefOverview, Deals, LiveOverview, TwitchCategory, GameNote, GamingOverview, GamingSettings, Goal, ResearchSource, SearchResult, Tutorial, BackupInput, BackupJob, Hardware, HomeOverview, IdeaStatus, StreamIdea, StreamPlan, TwitchOverview, UpdateInfo, Machine, Metrics, SecurityEvent, SecurityReport } from './types'

declare global {
  interface Window {
    /** token : mode normal (sur ce PC). login : mode mot de passe (accès par le réseau), aucun secret dans la page */
    __HUNE__?: { token?: string; login?: boolean; lang?: string; trial?: boolean }
  }
}

const embedded = window.__HUNE__
const API_URL = embedded ? '' : import.meta.env.VITE_API_URL?.replace(/\/$/, '')
const API_TOKEN = embedded?.token ?? import.meta.env.VITE_API_TOKEN ?? ''

/** true quand l'interface est branchée sur un vrai agent */
export const isLive = API_URL !== undefined

/** Version d'essai (agent/internal/trial), ouverte avant une publication */
export const isTrial = embedded?.trial === true

/** Mode mot de passe : la page doit se connecter (cookie de session) avant de lire quoi que ce soit */
export const needsLogin = embedded?.login === true

/**
 * En-têtes d'authentification : le jeton s'il existe, sinon le cookie de session part tout seul.
 * X-Hune prouve à l'agent que la requête vient bien de cette page (un autre site ne peut pas l'ajouter).
 */
const auth = (): Record<string, string> => (API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}`, 'X-Hune': '1' } : { 'X-Hune': '1' })

/** Connexion (mode mot de passe). Renvoie un message d'erreur, ou null si c'est bon. */
export async function login(password: string): Promise<string | null> {
  const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) })
  if (res.ok) return null
  const err = (await res.json().catch(() => ({}))) as { error?: string }
  return err.error ?? `Hune a répondu une erreur (${res.status})`
}

export async function logout() {
  await fetch('/api/logout', { method: 'POST' })
  window.location.reload()
}

/** Session encore ouverte ? (mode mot de passe) */
export async function hasSession(): Promise<boolean> {
  const res = await fetch('/api/session', { cache: 'no-store' })
  return res.ok && ((await res.json()) as { authenticated: boolean }).authenticated
}

async function fetchJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: auth(),
    signal,
  })
  if (res.status === 401) {
    if (needsLogin) window.location.reload() // session expirée : retour à l'écran de connexion
    throw new Error('Accès refusé : relance Hune, puis recharge la page.')
  }
  if (!res.ok) throw new Error(`Hune a répondu une erreur (${res.status})`)
  return res.json() as Promise<T>
}

export type ElevateResult = 'restarting' | 'cancelled' | 'unsupported' | 'demo'

/**
 * Demande à l'agent de se relancer en administrateur (Windows affiche la fenêtre UAC).
 * 'restarting' : accepté, l'agent redémarre et la page se reconnecte toute seule.
 */
export async function requestElevation(): Promise<ElevateResult> {
  if (!isLive) return 'demo'
  const res = await fetch(`${API_URL}/api/elevate`, {
    method: 'POST',
    headers: auth(),
  })
  if (res.status === 202) return 'restarting'
  if (res.status === 409) return 'cancelled'
  if (res.status === 501) return 'unsupported'
  throw new Error(`Hune a répondu une erreur (${res.status})`)
}

/**
 * Après une relance : attend que l'ancienne copie de l'agent soit partie et que la
 * nouvelle réponde, puis recharge la page (toutes les données repartent de zéro).
 */
export async function reloadWhenAgentIsBack(timeoutMs = 30_000, ready: () => Promise<boolean> = isElevated) {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  await sleep(1500) // l'ancienne copie s'arrête 0,3 s après sa réponse
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      if (await ready()) break
    } catch {
      // agent en cours de redémarrage : on réessaie
    }
    await sleep(1000)
  }
  window.location.reload()
}

async function isElevated() {
  const res = await fetch(`${API_URL}/api/security`, { headers: auth(), cache: 'no-store' })
  if (!res.ok) return false
  const reports = (await res.json()) as Record<string, SecurityReport>
  return Object.values(reports).some((r) => r.elevated)
}

// ── Mise à jour ──────────────────────────────────────────────

/** Version installée et dernière release GitHub (null en démo) */
// Toutes les 10 min, comme l'agent (agent/internal/update, CheckEvery).
export const useUpdate = () => usePolled<UpdateInfo | null>('/api/update', null, 600_000)

/** Relit tout de suite la dernière release sur GitHub (bouton « Vérifier »). */
export async function checkUpdateNow(): Promise<UpdateInfo> {
  const info = await fetchJSON<UpdateInfo>('/api/update?fresh=1')
  updateListeners.forEach((l) => l(info)) // la barre du haut suit, même si la demande vient de Ctrl+K
  return info
}
const updateListeners = new Set<(info: UpdateInfo) => void>()
export function onUpdateChecked(l: (info: UpdateInfo) => void) {
  updateListeners.add(l)
  return () => { updateListeners.delete(l) }
}

/** Installe la dernière version : l'agent redémarre, puis la page se recharge sur la nouvelle. */
export async function applyUpdate(from: string) {
  await send('POST', '/api/update')
  await reloadWhenAgentIsBack(120_000, async () => {
    const res = await fetch(`${API_URL}/api/update`, { headers: auth(), cache: 'no-store' })
    return res.ok && ((await res.json()) as UpdateInfo).current !== from
  })
}

export interface SystemState {
  machines: Machine[]
  metrics: Record<string, Metrics>
  /** message d'erreur si l'agent est injoignable, sinon null */
  error: string | null
  loading: boolean
}

/** Hook React : machines + métriques, rafraîchies toutes les `intervalMs` */
export function useSystem(intervalMs = 2000): SystemState {
  const [state, setState] = useState<SystemState>(() =>
    isLive
      ? { machines: [], metrics: {}, error: null, loading: true }
      : { machines: mockMachines, metrics: tickMetrics(), error: null, loading: false },
  )

  useEffect(() => {
    let cancelled = false // évite de mettre à jour une page qu'on a quittée

    async function refresh() {
      if (!isLive) {
        setState((s) => ({ ...s, metrics: tickMetrics() }))
        return
      }
      try {
        const [machines, metrics] = await Promise.all([
          fetchJSON<Machine[]>('/api/machines'),
          fetchJSON<Record<string, Metrics>>('/api/metrics'),
        ])
        if (!cancelled) setState({ machines, metrics, error: null, loading: false })
      } catch (e) {
        const message =
          e instanceof TypeError ? 'Hune ne répond plus. Est-il toujours ouvert ?' : (e as Error).message
        if (!cancelled) setState((s) => ({ ...s, error: message, loading: false }))
      }
    }

    if (isLive) refresh()
    const id = setInterval(refresh, intervalMs)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [intervalMs])

  return state
}

/**
 * Hook React : fiche des composants de chaque machine.
 * Elle ne change pas : on la redemande seulement tant qu'elle est vide
 * (l'agent la lit en tâche de fond au démarrage, ça peut prendre quelques secondes).
 */
export function useHardware(): Record<string, Hardware> {
  const [hw, setHw] = useState<Record<string, Hardware>>(() => (isLive ? {} : mockHardware))

  useEffect(() => {
    if (!isLive) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const data = await fetchJSON<Record<string, Hardware>>('/api/hardware')
        const ready = Object.values(data).some((h) => h.cpu.model !== '')
        if (!cancelled) setHw(data)
        if (!ready && !cancelled) timer = setTimeout(load, 2000)
      } catch {
        if (!cancelled) timer = setTimeout(load, 5000)
      }
    }
    load()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  return hw
}

/**
 * Hook React : rapport de sécurité de chaque machine (connexions, ports, antivirus,
 * pare-feu, services, journal des sessions), rafraîchi toutes les `intervalMs`.
 */
export function useSecurity(intervalMs = 5000): { reports: Record<string, SecurityReport>; error: string | null } {
  const [state, setState] = useState<{ reports: Record<string, SecurityReport>; error: string | null }>(() => ({
    reports: isLive ? {} : securityReports,
    error: null,
  }))

  useEffect(() => {
    if (!isLive) return
    let cancelled = false
    async function refresh() {
      try {
        const reports = await fetchJSON<Record<string, SecurityReport>>('/api/security')
        if (!cancelled) setState({ reports, error: null })
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, error: (e as Error).message }))
      }
    }
    refresh()
    const id = setInterval(refresh, intervalMs)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [intervalMs])

  return state
}

/**
 * Hook React : historique des événements gardés en base par l'agent (SQLite, 90 jours max).
 * En démo, on reprend les événements fictifs.
 */
export function useHistory(days: number, intervalMs = 30_000): { history: Record<string, SecurityEvent[]>; error: string | null } {
  const [state, setState] = useState<{ history: Record<string, SecurityEvent[]>; error: string | null }>(() => ({
    history: isLive ? {} : groupByMachine(securityEvents),
    error: null,
  }))

  useEffect(() => {
    if (!isLive) return
    let cancelled = false
    async function refresh() {
      try {
        const history = await fetchJSON<Record<string, SecurityEvent[]>>(`/api/history?days=${days}`)
        if (!cancelled) setState({ history, error: null })
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, error: (e as Error).message }))
      }
    }
    refresh()
    const id = setInterval(refresh, intervalMs)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [days, intervalMs])

  return state
}

function groupByMachine(events: SecurityEvent[]) {
  const out: Record<string, SecurityEvent[]> = {}
  for (const e of events) (out[e.machineId] ??= []).push(e)
  return out
}

/** Lit l'état d'un module une fois, au moment d'agir */
export const readNow = <T>(path: string) => fetchJSON<T>(path)

/** Réglages des alertes (téléphone, Discord). En démo : null (rien à régler). */
export const getAlertSettings = () => (isLive ? fetchJSON<AlertSettings>('/api/settings/alerts') : Promise.resolve(null))

/** discordWebhook : undefined = inchangé, '' = supprimer ; phone : true = relier, false = couper */
export async function saveAlertSettings(change: { discordWebhook?: string; phone?: boolean; phoneKinds?: Partial<AlertSettings['phoneKinds']>; minSeverity?: AlertSettings['minSeverity'] }) {
  const res = await fetch(`${API_URL}/api/settings/alerts`, {
    method: 'PUT',
    headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  })
  if (res.status === 400) throw new Error('Ce n’est pas une adresse de webhook Discord (elle commence par https://discord.com/api/webhooks/).')
  if (!res.ok) throw new Error(`Hune a répondu une erreur (${res.status})`)
  return (await res.json()) as AlertSettings
}

async function sendTest(path: string): Promise<string | null> {
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: auth() })
  if (res.ok) return null
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  return body.error ?? `Hune a répondu une erreur (${res.status})`
}

/** Envoie un message d'essai sur Discord ; renvoie l'erreur éventuelle, sinon null. */
export const testAlert = () => sendTest('/api/settings/alerts/test')
/** Pareil sur le téléphone. */
export const testPhone = () => sendTest('/api/settings/alerts/phone/test')
/** Le code secret du téléphone, à montrer seulement pour le relier. */
export const getPhoneLink = () => fetchJSON<{ topic: string }>('/api/settings/alerts/phone')

/**
 * Envoie une requête d'écriture (POST, PUT, DELETE) à l'agent.
 * En cas de refus, l'agent répond {"error": "..."} : on renvoie ce message tel quel.
 */
export async function send<T = void>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  if (!isLive) throw new Error('Disponible dans l’application (.exe) : ici, ce sont des données de démo.')
  forget()
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...auth(), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  forget() // une lecture partie pendant l'écriture ne doit pas être gardée non plus
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(err.error ?? `Hune a répondu une erreur (${res.status})`)
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

// ── Sauvegarder et retrouver ses réglages ─────────────────────

export const useTransfer = () => usePolled<TransferState>('/api/transfer', { last: null })
/** password vide : sans les comptes ni les clés. Renvoie le fichier à enregistrer. */
export const saveSettings = (browser: Record<string, string>, password: string) => send<SettingsFile>('POST', '/api/transfer/save', { browser, password })
export const checkSettings = (file: unknown) => send<SettingsSummary>('POST', '/api/transfer/check', { file })

/** Hune redémarre avec ces réglages. `place` pose ceux de la page, juste avant de la recharger. */
export async function restoreSettings(file: unknown, password: string, place: () => void) {
  const before = (await fetchJSON<TransferState>('/api/transfer')).last?.at
  await send('POST', '/api/transfer/restore', { file, password })
  await reloadWhenAgentIsBack(60_000, async () => {
    const res = await fetch(`${API_URL}/api/transfer`, { headers: auth(), cache: 'no-store' })
    // Accès par mot de passe : le redémarrage a fermé la session, il faudra se reconnecter.
    const back = res.status === 401 || (res.ok && ((await res.json()) as TransferState).last?.at !== before)
    if (back) place()
    return back
  })
}

/** Vérificateur d'arnaque : ce que l'agent apprend en ligne sur ces liens (5 au plus) */
export const checkLinks = (urls: string[]) => send<LinkFacts[]>('POST', '/api/scam/links', { urls })

/** Fait relire un message par l'IA installée sur ce PC. available : false s'il n'y en a pas. */
export const askLocalAi = (text: string) => send<{ available: boolean; suspicious: boolean; reason: string }>('POST', '/api/scam/read', { text })

/**
 * Hook générique : lit `path` toutes les `intervalMs` (0 = une seule fois).
 * En démo, renvoie `demo`. reload() relit tout de suite (après une modification).
 * Une page déjà vue s'ouvre avec sa dernière réponse (core/recall.ts), relue aussitôt.
 */
export function usePolled<T>(path: string, demo: T, intervalMs = 0): { data: T | null; error: string | null; reload: () => void } {
  const [data, setData] = useState<T | null>(() => (isLive ? recall<T>(path) : demo))
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!isLive) return
    let cancelled = false
    async function refresh() {
      try {
        const keep = keeper(path)
        const d = await fetchJSON<T>(path)
        keep(d)
        if (!cancelled) {
          setData(d)
          setError(null)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof TypeError ? 'Hune ne répond plus. Est-il toujours ouvert ?' : (e as Error).message)
      }
    }
    refresh()
    const id = intervalMs > 0 ? setInterval(refresh, intervalMs) : undefined
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [path, intervalMs, tick])

  return { data, error, reload: () => setTick((t) => t + 1) }
}

/** Lancement de Hune à l'ouverture de Windows. supported = false : rien à proposer (démo, Linux). */
export interface Autostart { supported: boolean; enabled: boolean }
export const useAutostart = () => usePolled<Autostart>('/api/autostart', { supported: false, enabled: false })
export const setAutostart = (enabled: boolean) => send<Autostart>('PUT', '/api/autostart', { enabled })

// ── Agir depuis une alerte ───────────────────────────────────

export const useActionsState = () => usePolled<ActionsState>('/api/actions', actionsState, 15_000)
export const runAction = (kind: string, target: string) => send<{ message: string }>('POST', '/api/actions', { kind, target })

// ── Ton serveur, à côté du PC ────────────────────────────────

export const useServer = () => usePolled<ServerState>('/api/server', serverState, 3000)
/** fingerprint renvoyée non vide : serveur jamais vu, à accepter en la renvoyant. */
export const linkServer = (input: { address: string; user: string; password: string; fingerprint: string }) => send<{ fingerprint: string }>('POST', '/api/server', input)
export const showServer = (enabled: boolean) => send<ServerState>('PUT', '/api/server', { enabled })
/** keyLeft : le serveur ne répondait pas, la clé de Hune y est encore. */
export const removeServer = () => send<{ keyLeft: boolean }>('DELETE', '/api/server')

// ── HUNE Network ─────────────────────────────────────────────

/** Processus gourmands, seuils d'alerte et sauvegardes */
export const useHome = (intervalMs = 5000) => usePolled<HomeOverview>('/api/home', homeOverview, intervalMs)

export const createBackup = (input: BackupInput) => send<BackupJob>('POST', '/api/home/backups', input)
export const deleteBackup = (id: string) => send('DELETE', `/api/home/backups/${encodeURIComponent(id)}`)
export const runBackup = (id: string) => send('POST', `/api/home/backups/${encodeURIComponent(id)}/run`)

// ── Mon PC ────────────────────────────────────────────────

export const useCare = () => usePolled<CareOverview>('/api/care', careOverview, 15_000)
export const startCareScan = () => send('POST', '/api/care/scan')
/** ids : éléments de la dernière recherche. L'agent ne reçoit jamais de chemin. */
export const cleanComputer = (input: { temp: boolean; ids: string[] }) => send<CareCleanResult>('POST', '/api/care/clean', input)
/** Ouvre la corbeille de Windows sur le PC, pour y récupérer un fichier */
export const openRecycleBin = () => send('POST', '/api/care/open-bin')
export const emptyRecycleBin = () => send('POST', '/api/care/empty-bin')
export const getDiagnosis = () => (isLive ? fetchJSON<CareDiagnosis>('/api/care/diagnosis') : Promise.resolve(careDiagnosis()))
/** closed = false : le programme est encore ouvert (il demande sûrement d'enregistrer) */
export const closeCareApp = (name: string, force: boolean) => send<{ closed: boolean }>('POST', '/api/care/close', { name, force })
export const restartComputer = () => send('POST', '/api/care/restart')
export const shutdownComputer = () => send('POST', '/api/care/shutdown')
/** Ouvre une page des Paramètres de Windows, parmi celles que l'agent connaît. */
export const openWindowsSettings = (page: 'update' | 'printers' | 'microphone') => send('POST', '/api/care/settings', { page })

// ── Outils ────────────────────────────────────────────────

export const useToolbox = (intervalMs: number) => usePolled<ToolboxOverview>('/api/toolbox', toolboxOverview, intervalMs)

/** Envoie un fichier à Hune (sur ce PC). XMLHttpRequest plutôt que fetch : lui seul donne l'avancement. */
function post<T>(path: string, body: Blob, onProgress?: (share: number) => void): Promise<T> {
  if (!isLive) return Promise.reject(new Error('Disponible dans l’application (.exe) : ici, c’est une démo.'))
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', `${API_URL}${path}`)
    for (const [k, v] of Object.entries(auth())) x.setRequestHeader(k, v)
    x.setRequestHeader('Content-Type', 'application/octet-stream')
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total) }
    x.onerror = () => reject(new Error('Hune ne répond plus. Est-il toujours ouvert ?'))
    x.onload = () => {
      const data = (() => { try { return JSON.parse(x.responseText) as T & { error?: string } } catch { return null } })()
      if (x.status < 300 && data) resolve(data)
      else reject(new Error(data?.error ?? `Hune a répondu une erreur (${x.status})`))
    }
    x.send(body)
  })
}

/** Dépose un fichier ; l'identifiant rendu sert à lancer un outil dessus. */
export const sendToolFile = async (file: Blob, name: string, onProgress?: (share: number) => void) =>
  (await post<{ id: string }>(`/api/toolbox/files?name=${encodeURIComponent(name)}`, file, onProgress)).id
/** Range une image déjà convertie par la page */
export const saveToolImage = (image: Blob, name: string, kind: 'image' | 'discord') =>
  post<ToolJob>(`/api/toolbox/save?kind=${kind}&name=${encodeURIComponent(name)}`, image)
export const convertFile = (file: string, to: string, limit = 0) => send<ToolJob>('POST', '/api/toolbox/convert', { file, to, limit })
/** pages : « 1-3, 5 », ou '' pour tout assembler */
export const makePdf = (files: string[], pages = '') => send<ToolJob>('POST', '/api/toolbox/pdf', { files, pages })
export const fetchVideoLink = (url: string, allowed: boolean) => send<ToolJob>('POST', '/api/toolbox/link', { url, allowed })
export const captureScreen = (delay: number) => send<ToolJob>('POST', '/api/toolbox/capture', { delay })
export const captureZone = () => send('POST', '/api/toolbox/snip')
export const toolJobAction = (id: string, action: 'cancel' | 'open' | 'copy') => send('POST', `/api/toolbox/jobs/${id}/${action}`)
/** Retire une tâche finie de la liste. Son fichier reste dans le dossier. */
export const dismissToolJob = async (id: string) => { if (isLive) await send('DELETE', `/api/toolbox/jobs/${id}`) }
/** Lien direct vers un résultat, pour le récupérer depuis un autre appareil (session par cookie) */
export const toolFileUrl = (id: string) => `${API_URL ?? ''}/api/toolbox/jobs/${id}/file`
export async function toolFileBlob(id: string): Promise<Blob> {
  const res = await fetch(toolFileUrl(id), { headers: auth() })
  if (!res.ok) throw new Error('Ce fichier n’est plus dans le dossier.')
  return res.blob()
}
export const getLooseDownloads = () => (isLive ? fetchJSON<DownloadFamily[]>('/api/toolbox/downloads') : Promise.resolve(demoDownloads))
export const sortDownloads = (families: string[]) => send<SortResult>('POST', '/api/toolbox/downloads/sort', { families })
export const undoSort = () => send<SortResult>('POST', '/api/toolbox/downloads/undo')

// ── HUNE Studio (Twitch) ──────────────────────────────────

export const useTwitch = (intervalMs = 30_000) => usePolled<TwitchOverview>('/api/twitch', twitchOverview, intervalMs)

/** Le chat, dès qu'il a changé depuis `version` (sinon au bout de 25 s) */
export const nextChat = (version: number, signal: AbortSignal) => fetchJSON<TwitchChat>(`/api/twitch/chat?v=${version}`, signal)

/** clientSecret : undefined = inchangé */
export const saveTwitchSettings = (s: { clientId?: string; clientSecret?: string; channel?: string }) => send('PUT', '/api/twitch/settings', s)
export const addStreamPlan = (p: Omit<StreamPlan, 'id'>) => send<StreamPlan>('POST', '/api/twitch/plans', p)
export const deleteStreamPlan = (id: string) => send('DELETE', `/api/twitch/plans/${encodeURIComponent(id)}`)
export const addStreamIdea = (i: { title: string; notes: string; tags: string[] }) => send<StreamIdea>('POST', '/api/twitch/ideas', i)
export const setStreamIdeaStatus = (id: string, status: IdeaStatus) => send('PUT', `/api/twitch/ideas/${encodeURIComponent(id)}`, { status })
export const deleteStreamIdea = (id: string) => send('DELETE', `/api/twitch/ideas/${encodeURIComponent(id)}`)

// ── HUNE Gaming ───────────────────────────────────────────

export const useLive = () => usePolled<LiveOverview>('/api/live', liveOverview, 5_000)

/** Scènes OBS. En démo, les boutons agissent sur de fausses scènes (demoObs). */
export function useObs(every = 2_000) {
  const live = usePolled<ObsState>('/api/live/obs', demoObs.state, every)
  const demo = useSyncExternalStore(demoObs.subscribe, () => demoObs.state)
  return isLive ? live : { ...live, data: demo }
}
export const sendObs = <T = void>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> =>
  isLive ? send<T>(method, `/api/live/obs${path}`, body) : demoObs.send<T>(method, path, body)
/** Ouvre OBS et le branche. Sans show, il reste caché près de l'horloge. */
export const launchObs = async (show = false) => (await sendObs<{ message: string }>('POST', '/launch', { show })).message
/** L'état d'OBS, lu une fois */
export const readObs = async (): Promise<ObsState> => (isLive ? fetchJSON<ObsState>('/api/live/obs') : demoObs.state)
/** Garde la description pour l'annonce du prochain live, et dit si cette annonce est activée. */
export async function saveDescription(description: string): Promise<{ announce: boolean }> {
  await send('PUT', '/api/live/description', { description })
  return { announce: (await fetchJSON<LiveOverview>('/api/live')).settings.announce }
}
/** Image d'une scène, telle que les spectateurs la voient (adresse data:) */
export const obsShot = async (scene: string, width: number) =>
  isLive ? (await fetchJSON<{ image: string }>(`/api/live/obs/shot?scene=${encodeURIComponent(scene)}&w=${width}`)).image : demoShot(scene)
/** Une image de l'aperçu animé. busy : OBS peine en plein live, il faut lui en demander moins. */
export async function obsFrame(scene: string, width: number, signal: AbortSignal): Promise<{ image: Blob; busy: boolean }> {
  const res = await fetch(`${API_URL}/api/live/obs/frame?scene=${encodeURIComponent(scene)}&w=${width}`, { headers: auth(), signal })
  if (!res.ok) throw new Error(`Hune a répondu une erreur (${res.status})`)
  return { image: await res.blob(), busy: res.headers.get('X-Obs-Busy') === '1' }
}
/** Allume la caméra virtuelle d'OBS. À rappeler tant qu'on la regarde : sinon Hune l'éteint. */
export const watchObsVideo = () => send<{ busy: boolean }>('POST', '/api/live/obs/video')
/** De faux messages pendant 20 s, pour régler le chat des viewers avant que quelqu'un n'écrive */
export const sampleObsChat = async () => { if (isLive) await send('POST', '/api/twitch/overlay/sample') }

const CHALLENGE = 'hune-challenge'
/** Le défi montré aux viewers */
export function useChallenge(intervalMs = 5_000) {
  const live = usePolled<Challenge>('/api/challenge', demoChallenge.state, intervalMs)
  const demo = useSyncExternalStore(demoChallenge.subscribe, () => demoChallenge.state)
  const { reload } = live
  useEffect(() => {
    window.addEventListener(CHALLENGE, reload)
    return () => window.removeEventListener(CHALLENGE, reload)
  })
  return isLive ? live : { ...live, data: demo }
}
export async function setChallenge(patch: ChallengePatch) {
  if (!isLive) return demoChallenge.set(patch)
  await send('PUT', '/api/challenge', patch)
  window.dispatchEvent(new Event(CHALLENGE))
}
/** Le fond importé (data:image/…), ou '' pour l'enlever */
export async function setChallengePicture(image: string, ratio: number) {
  if (!isLive) return demoChallenge.picture(image, ratio)
  await send('PUT', '/api/challenge/image', { image })
  window.dispatchEvent(new Event(CHALLENGE))
}
export const readChallengePicture = async () => (isLive ? (await fetchJSON<{ image: string }>('/api/challenge/image')).image : demoChallenge.image)
export const readChallenge = async (): Promise<Challenge> => (isLive ? fetchJSON<Challenge>('/api/challenge') : demoChallenge.state)
/** Change un compteur : by = -1 pour corriger ; sans jeu, celui en cours */
export async function pressChallenge(what: ChallengePress, more: { by?: number; game?: string; name?: string } = {}) {
  if (!isLive) return demoChallenge.press(what, more)
  await send('POST', '/api/challenge/press', { what, ...more })
  window.dispatchEvent(new Event(CHALLENGE))
}
export const obsSource = async (name: string): Promise<ObsSource> =>
  isLive ? fetchJSON<ObsSource>(`/api/live/obs/source?name=${encodeURIComponent(name)}`) : demoSource(name)

// ── Raccourcis clavier et Stream Deck ─────────────────────

/** En démo, on peut choisir des touches pour essayer : rien n'est enregistré. */
export function useShortcuts() {
  const live = usePolled<ShortcutsOverview>('/api/shortcuts', demoShortcuts.state, 2_000)
  const demo = useSyncExternalStore(demoShortcuts.subscribe, () => demoShortcuts.state)
  return isLive ? live : { ...live, data: demo }
}
/** keys : action → touches, '' pour retirer un raccourci */
export const saveShortcuts = async (keys: Record<string, string>) => (isLive ? send('PUT', '/api/shortcuts', { keys }) : demoShortcuts.save(keys))
/** Rend les touches au clavier pendant qu'on en choisit de nouvelles */
export const pauseShortcuts = async (on: boolean) => { if (isLive) await send('POST', '/api/shortcuts/pause', { on }) }
/** Fait une action de raccourci, et dit ce qui s'est passé */
export const runShortcut = async (id: string) => (isLive ? (await send<{ message: string }>('POST', '/api/shortcuts/run', { id })).message : demoPanel.run(id))
export const installDeckPlugin = () => send('POST', '/api/shortcuts/deck')

// ── Parler à l'Assistant ──────────────────────────────────

/** Attend une nouveauté depuis la version v (20 s au plus) */
export const nextVoice = (v: number, client: string, front: boolean, signal: AbortSignal) =>
  fetchJSON<VoiceState>(`/api/voice?v=${v}&client=${encodeURIComponent(client)}&front=${front ? 1 : 0}`, signal)
export function useVoiceSettings() {
  const live = usePolled<VoiceOverview>('/api/voice/settings', demoVoice.overview, 3_000)
  const demo = useSyncExternalStore(demoVoice.subscribe, () => demoVoice.state)
  return isLive ? live : { ...live, data: { ...demoVoice.overview, state: demo } }
}
export const saveVoice = async (change: Partial<Pick<VoiceSettings, 'on' | 'device' | 'sound'>>) => { if (isLive) await send('PUT', '/api/voice/settings', change); else demoVoice.save(change) }
/** Télécharge ce qu'il faut pour ce modèle, puis active le micro */
export const installVoice = async () => { if (isLive) await send('POST', '/api/voice/install'); else demoVoice.save({ on: true }) }
/** Allume le micro, ou dit que la phrase est finie */
export const toggleVoice = async (client: string) => { if (isLive) await send('POST', '/api/voice/toggle', { client }); else demoVoice.toggle(client) }
/** Le son du dernier essai de micro, gardé une minute en mémoire par Hune. */
export async function trialSound(): Promise<Blob> {
  const res = await fetch(`${API_URL}/api/voice/trial`, { headers: auth() })
  if (!res.ok) throw new Error('Ta voix a déjà été effacée. Refais un essai.')
  return res.blob()
}
export const cancelVoice = async () => { if (isLive) await send('POST', '/api/voice/cancel'); else demoVoice.cancel() }
/** La phrase écrite, donnée une seule fois ; '' si elle n'est plus là */
export const takeVoice = async (id: number, client: string) => (isLive ? (await send<{ text: string }>('POST', '/api/voice/take', { id, client })).text : demoVoice.take())

// ── Panneau par-dessus le jeu ─────────────────────────────

export function usePanel() {
  const live = usePolled<PanelOverview>('/api/panel', demoPanel.overview, 3_000)
  const demo = useSyncExternalStore(demoPanel.subscribe, () => demoPanel.overview)
  return isLive ? live : { ...live, data: demo }
}
/** Températures en °C ; null si Hune ne peut pas les lire (carte autre que NVIDIA, processeur sans sonde ouverte). */
export async function readTemps(): Promise<{ cpu: number | null; gpu: number | null }> {
  const { stats } = isLive ? await fetchJSON<PanelNow>('/api/panel/now') : demoPanel.now
  return { cpu: stats.cpuTemp, gpu: stats.gpuTemp }
}

/** Performances, et son des applis quand le panneau est ouvert */
export function usePanelNow(sound: boolean) {
  const live = usePolled<PanelNow>(`/api/panel/now${sound ? '?sound=1' : ''}`, demoPanel.now, sound ? 1_000 : 2_000)
  const demo = useSyncExternalStore(demoPanel.subscribe, () => demoPanel.now)
  return isLive ? live : { ...live, data: demo }
}
/** Le son de chaque appli, lu seulement quand on en parle (demande dans Ctrl+K) */
export function useSoundWhen(on: boolean): PanelNow | null {
  const [live, setLive] = useState<PanelNow | null>(null)
  const demo = useSyncExternalStore(demoPanel.subscribe, () => demoPanel.now)
  useEffect(() => {
    if (!on || !isLive) return
    let cancelled = false
    const read = () => fetchJSON<PanelNow>('/api/panel/now?sound=1').then((d) => { if (!cancelled) setLive(d) }, () => {})
    read()
    const timer = setInterval(read, 2_000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [on])
  return isLive ? live : demo
}
export const savePanel = async (s: PanelChange) => { if (isLive) await send('PUT', '/api/panel', s); else demoPanel.save(s) }
export const openPanel = () => send('POST', '/api/panel/open')
/** Montre la version discrète telle qu'en jeu, à déplacer et à agrandir à la souris ; keepPanel : c'est fini */
export const arrangePanel = () => send('POST', '/api/panel/arrange')
export const keepPanel = () => send('POST', '/api/panel/keep')
export const closePanel = () => send('POST', '/api/panel/close')
/** id : '' pour tout le PC */
export const setSound = async (c: { id: string; volume?: number; muted?: boolean }) => { if (isLive) await send('PUT', '/api/panel/sound', c); else demoPanel.sound(c) }
/** Montre Hune en grand sur ce PC : sa fenêtre déjà ouverte, sinon une nouvelle */
export const openHune = () => send('POST', '/api/launch?mode=show')

export const searchCategories = (q: string) =>
  isLive ? fetchJSON<TwitchCategory[]>(`/api/twitch/categories?q=${encodeURIComponent(q)}`) : Promise.resolve(demoCategories.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())))

let top: { at: number; list: Promise<{ top: TwitchCategory[]; mine: string[] }> } | null = null
/** Les catégories les plus regardées de Twitch et les noms de tes jeux Steam, pour reconnaître un jeu dans un titre. Gardés 10 min. */
export function topCategories() {
  if (!isLive) return Promise.resolve({ top: demoCategories, mine: [] as string[] })
  if (!top || Date.now() - top.at > 600_000) {
    const list = Promise.all([
      fetchJSON<TwitchCategory[]>('/api/twitch/categories/top').catch(() => []),
      fetchJSON<GamingOverview>('/api/gaming').then((g) => (g.library ?? []).map((x) => x.name), () => []),
    ]).then(([most, mine]) => {
      if (!most.length) top = null // Twitch n'a pas répondu : on redemandera
      return { top: most, mine }
    })
    top = { at: Date.now(), list }
  }
  return top.list
}

export const useBrief = () => usePolled<BriefOverview>('/api/brief', briefOverview, 300_000)

export const getAIStatus = () => fetchJSON<GamingSettings>('/api/gaming/ai')
/** Une toute petite demande à l'IA réglée : rejette avec la raison si elle ne répond pas. */
export const testAI = () => send('POST', '/api/gaming/ai/test', {})
export const pullModel = (model = '') => send('POST', '/api/gaming/ai/pull', { model })

/** L'IA cherche laquelle de ces actions répond à la demande ; elle n'en fait aucune. Renvoie des places dans la liste. */
export const askAi = async (text: string, choices: string[]) => (await send<{ picks: number[] }>('POST', '/api/ask', { text, choices })).picks

/** Discuter avec l'IA réglée (page Assistant). `picks` : places dans `choices` des actions qu'elle conseille. */
export const chatAi = (turns: ChatTurn[], choices: string[]) =>
  isLive ? send<{ text: string; picks: number[] }>('POST', '/api/ask/chat', { turns, choices }) : demoChat(turns)

export function useGaming(intervalMs = 60_000) {
  const gm = usePolled<GamingOverview>('/api/gaming', gamingOverview, intervalMs)
  // Hune vient de s'ouvrir et lit encore Steam : relire vite, sans attendre une minute.
  const { data, reload } = gm
  useEffect(() => {
    if (!isLive || !data || data.updatedAt) return
    const id = setTimeout(reload, 2000)
    return () => clearTimeout(id)
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps
  return gm
}

/** Promos de la liste de souhaits Steam */
export const useDeals = () => usePolled<Deals>('/api/gaming/deals', demoDeals, 60_000)
export const refreshDeals = () => send<Deals>('POST', '/api/gaming/deals/refresh')

/** Réglages : un champ absent reste inchangé ; '' retire une clé */
export const saveGamingSettings = (s: {
  steamApiKey?: string
  steamId?: string
  youtubeApiKey?: string
  ai?: { kind: AiKind; baseUrl: string; model: string; apiKey?: string }
}) => send<GamingSettings>('PUT', '/api/gaming/settings', s)

export const getAchievements = (appId: number) =>
  isLive ? fetchJSON<Achievement[]>(`/api/gaming/games/${appId}/achievements`) : Promise.reject(new Error('Démo : les succès viennent de l’API Steam, dans l’application.'))

export const searchTutorials = (appId: number, game: string, query: string) =>
  isLive ? send<SearchResult>('POST', '/api/gaming/search', { appId, game, query }) : Promise.resolve(demoSearch(query, game))

export const generateTutorial = (appId: number, game: string, question: string, sources: ResearchSource[]) =>
  isLive
    ? send<Tutorial>('POST', '/api/gaming/tutorials', { appId, game, question, sources })
    : new Promise<Tutorial>((ok) => setTimeout(() => ok(demoTutorial(question, sources)), 900))

export const addGoal = (g: { appId: number; title: string; targetHours: number }) => send<Goal>('POST', '/api/gaming/goals', g)
export const setGoalDone = (id: string, done: boolean) => send('PUT', `/api/gaming/goals/${encodeURIComponent(id)}`, { done })
export const saveNote = (n: { id?: string; appId: number; kind: 'build' | 'note'; title: string; content: string }) => send<GameNote>('POST', '/api/gaming/notes', n)
export const deleteGamingItem = (kind: 'goals' | 'notes' | 'tutorials', id: string) => send('DELETE', `/api/gaming/${kind}/${encodeURIComponent(id)}`)

// ── Tout ranger ──────────────────────────────────────────

/** En démo, on range et on rouvre de fausses applis (demoTidy). */
export function useTidy() {
  const live = usePolled<TidyOverview>('/api/tidy', demoTidy.state, 10_000)
  const demo = useSyncExternalStore(demoTidy.subscribe, () => demoTidy.state)
  return isLive ? live : { ...live, data: demo }
}
export const tidyUp = (r: TidyRequest) => (isLive ? send<TidyReport>('POST', '/api/tidy', r) : demoTidy.tidy(r))
export const reopenStash = (id: string) => (isLive ? send<TidyReopened>('POST', `/api/tidy/stashes/${encodeURIComponent(id)}/open`) : demoTidy.reopen(id))
export const forgetStash = (id: string) => (isLive ? send('DELETE', `/api/tidy/stashes/${encodeURIComponent(id)}`) : demoTidy.forget(id))
/** Prépare le dossier de l'extension et l'ouvre sur le PC */
export const prepareExtension = () => send<{ folder: string }>('POST', '/api/tidy/extension')

// ── Rappels et petites notifications ─────────────────────

const REMINDERS = 'hune:reminders'
/** En démo, les rappels sonnent pour de vrai, dans la page. */
export function useReminders(intervalMs = 5_000) {
  const live = usePolled<Reminders>('/api/reminders', demoReminders.state, intervalMs)
  const demo = useSyncExternalStore(demoReminders.subscribe, () => demoReminders.state)
  // Ajouté par l'Assistant, terminé depuis une notification : toutes les listes affichées se relisent.
  const { reload } = live
  useEffect(() => {
    window.addEventListener(REMINDERS, reload)
    return () => window.removeEventListener(REMINDERS, reload)
  })
  return isLive ? live : { ...live, data: demo }
}
async function changeReminders(method: 'POST' | 'DELETE', path: string, body?: unknown) {
  await send(method, `/api/reminders${path}`, body)
  window.dispatchEvent(new Event(REMINDERS))
}
export const readReminders = async (): Promise<Reminders> => (isLive ? readNow<Reminders>('/api/reminders') : demoReminders.state)
/** Crée un rappel : Hune prévient à l'heure, même page fermée. */
export const addReminder = async (text: string, at: Date, repeat: Reminder['repeat'] = '') => (isLive ? changeReminders('POST', '', { text, at: at.toISOString(), repeat }) : demoReminders.add(text, at, repeat))
/** Supprime un rappel à venir, ou range celui qui a sonné (« C'est fait ») */
export const removeReminder = async (id: string) => (isLive ? changeReminders('DELETE', `/${encodeURIComponent(id)}`) : demoReminders.remove(id))
export const snoozeReminder = async (id: string, minutes: number) => (isLive ? changeReminders('POST', `/${encodeURIComponent(id)}/snooze`, { minutes }) : demoReminders.snooze(id, minutes))
/** Montre un essai : par-dessus un jeu, ou la notification de Windows */
export const tryReminder = (game: boolean) => send('POST', '/api/reminders/try', { game })

/** after = 0 : rien d'ancien, seulement les rappels qui attendent une réponse */
export const readNotices = (after: number) => readNow<NoticeFeed>(`/api/notices?after=${after}`)
export const useNoticeSettings = () => usePolled<{ available: boolean; settings: NoticeSettings }>('/api/notices/settings', { available: false, settings: { windows: true, game: true, sound: true } })
/** null : pas de notification hors de Hune ici */
export async function readNoticeSettings(): Promise<NoticeSettings | null> {
  if (!isLive) return null
  const { available, settings } = await readNow<{ available: boolean; settings: NoticeSettings }>('/api/notices/settings')
  return available ? settings : null
}
export const saveNoticeSettings = (patch: Partial<NoticeSettings>) => send('PUT', '/api/notices/settings', patch)

/** Applis et onglets évités grâce à Hune */
export const useSavings = () => usePolled<Savings>('/api/savings', savingsOverview, 30_000)

// ── Modes en un clic ──────────────────────────────────────

export const useModes = () => usePolled<ModesOverview>('/api/modes', modesOverview)
/** Applis installées et ouvertes : la première lecture prend quelques secondes */
/** on = false : ne demande rien à Windows (la recherche n'en a pas toujours besoin) */
export function useAppsWhen(on: boolean): { data: ModeChoices | null; failed: boolean } {
  const [data, setData] = useState<ModeChoices | null>(isLive ? null : modeChoices)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!on || !isLive) return
    let cancelled = false
    fetchJSON<ModeChoices>('/api/modes/choices').then((d) => { if (!cancelled) setData(d) }, () => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [on])
  return { data, failed }
}
export const useModeChoices = () => usePolled<ModeChoices>('/api/modes/choices', modeChoices)
export const saveMode = (id: ModeId, m: Pick<Mode, 'open' | 'close'>) => send<Mode>('PUT', `/api/modes/${id}`, m)
/** Ouvre et ferme des applis une seule fois, sans rien enregistrer (demande dans Ctrl+K) */
export const runOnce = (open: ModeItem[], close: ModeProgram[]) => send<{ results: ModeResult[] }>('POST', '/api/modes/once', { open, close })
export const runMode = (id: ModeId) => send<{ results: ModeResult[] }>('POST', `/api/modes/${id}/run`)

// ── HUNE Editor ───────────────────────────────────────────

export const useEditor = () => usePolled<EditorOverview>('/api/editor', editorOverview, 2_000)
/** Clips proposés après un live : les moments où le chat s'est emballé */
export const useClips = () => usePolled<ClipsOverview>('/api/clips', clipsOverview, 30_000)
export const dismissClip = (id: string, dismissed: boolean) => (isLive ? send('PUT', `/api/clips/${encodeURIComponent(id)}`, { dismissed }) : Promise.resolve())
export const saveEditorSettings = (s: EditorSettings) => send('PUT', '/api/editor/settings', s)
export const downloadVod = (id: string, title: string, quality = 'source') => send<EditorJob>('POST', '/api/editor/download', { id, title, quality })
export const exportVideo = (e: EditorExport) => send<EditorJob>('POST', '/api/editor/export', e)
export const cancelEditorJob = (id: string) => send('POST', `/api/editor/jobs/${encodeURIComponent(id)}/cancel`)
/** Retire une tâche finie de la liste. Les vidéos restent sur le PC. */
export const dismissEditorJob = async (id: string) => { if (isLive) await send('DELETE', `/api/editor/jobs/${encodeURIComponent(id)}`) }
export const startCaptions = (c: EditorCaptionInput) => send<EditorJob>('POST', '/api/editor/captions', c)
export const jobCaptions = (id: string) => fetchJSON<EditorCaption[]>(`/api/editor/jobs/${encodeURIComponent(id)}/captions`)
export const usePublish = () => usePolled<PublishStatus>('/api/editor/publish', publishStatus, 3_000)
export const savePublishApp = (p: 'youtube' | 'tiktok', clientId: string, clientSecret: string) => send('PUT', `/api/editor/publish/${p}/app`, { clientId, clientSecret })
export const connectPublish = (p: 'youtube' | 'tiktok') => send<{ url: string }>('POST', `/api/editor/publish/${p}/connect`)
export const disconnectPublish = (p: 'youtube' | 'tiktok') => send('POST', `/api/editor/publish/${p}/disconnect`)
export const publishVideo = (p: 'youtube' | 'tiktok', input: PublishInput) => send<EditorJob>('POST', `/api/editor/publish/${p}/upload`, input)
/** Ouvre une adresse dans le navigateur par défaut (via l'agent), sinon dans un nouvel onglet. */
export const openExternal = (url: string) => send('POST', '/api/open', { url }).catch(() => { window.open(url, '_blank', 'noopener') })
/** Ouvre une recherche, dans le navigateur nommé s'il y en a un. false : il n'est pas installé, l'habituel a pris le relais. */
export const openSearch = async (url: string, browser?: string): Promise<boolean> =>
  (await send<{ found: boolean } | undefined>('POST', '/api/open', { url, browser }))?.found ?? true
export const deleteEditorMedia = (id: string) => send('DELETE', `/api/editor/media?id=${encodeURIComponent(id)}`)
/**
 * Adresse de lecture pour la balise <video> (lien temporaire donné par l'agent).
 * hls : VOD Twitch lue en streaming (liste de petits morceaux, à lire avec hls.js).
 */
export async function mediaUrl(id: string): Promise<{ url: string; hls: boolean } | null> {
  if (!isLive) return null
  const r = await send<{ url: string; hls: boolean }>('POST', '/api/editor/play', { id })
  return { url: `${API_URL}${r.url}`, hls: r.hls }
}

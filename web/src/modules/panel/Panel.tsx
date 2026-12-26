// Le panneau lui-même : performances, son par appli, scènes, caméra et chat. Ouvert, on clique
// dedans ; discret, il ne montre que l'essentiel pendant qu'on joue. Une partie sans rien à montrer
// (pas d'OBS, pas de chaîne Twitch) ne prend pas de place.
import { useCallback, useLayoutEffect, useState, type PointerEvent, type ReactNode } from 'react'
import { logoUrl } from '../../components/logo'
import { isLive, keepPanel, openHune, runShortcut, savePanel, usePanelNow, useShortcuts } from '../../core/api'
import type { PanelSettings, PanelStat, PanelStats, ShortcutAction } from '../../core/types'
import { ChatLog } from '../stream/Chat'
import { IconCross, IconMic, IconSpeaker } from '../stream/sceneIcons'
import { useChat } from '../stream/useChat'
import { PanelVoice } from '../voice/PanelVoice'
import { Duo } from './Duo'
import { edges, type PanelState, type Say } from './host'
import { lookOf } from './look'
import { LookForm } from './LookForm'
import { Mixer } from './Mixer'
import './panel.css'

interface Props {
  state: Exclude<PanelState, 'closed'>
  /** Le jeu s'est réduit en ouvrant le panneau */
  minimized: boolean
  /** La hauteur a été choisie en tirant les bords */
  sized?: boolean
  settings: PanelSettings | null
  onSettings: () => void
  tell: (message: Say) => void
  /** Le contenu remplit la fenêtre, ou lui donne sa hauteur */
  onFill?: (fill: boolean) => void
}

const onButton = (e: PointerEvent) => !!(e.target as HTMLElement).closest('button, input, select, a, label, .duo-bar')

export function Panel(props: Props) {
  const { state, tell, settings } = props
  const end = useCallback(() => tell('voice-end'), [tell])
  // En démo, le micro se montre dans l'Assistant : ici, il n'y a pas de jeu.
  const voice = isLive && <PanelVoice state={state} onEnd={end} />
  if (state === 'open') return <Open {...props} voice={voice} />
  if (state === 'voice' || !settings) return <Frame {...props} className="is-kept" fill={false}>{voice}</Frame>
  return <Kept {...props} settings={settings} voice={voice} />
}

/** Le chat seul, dans sa propre fenêtre */
export function ChatPanel(props: Props) {
  return (
    <Frame {...props} className="is-kept" fill={isLive}>
      <div className="panel-duo is-chat"><ChatLog /></div>
      {props.state === 'arrange' && <Placing tell={props.tell} />}
    </Frame>
  )
}

/** Le cadre de la vignette : ses couleurs, et ses bords à tirer quand la souris est pour elle */
function Frame({ state, settings, tell, onFill, fill, className = '', children }: Props & { fill: boolean; className?: string; children: ReactNode }) {
  useLayoutEffect(() => onFill?.(fill), [fill, onFill])
  const { style, ...look } = lookOf(settings)
  // La fenêtre ne dépasse jamais l'écran : un panneau trop long défile au milieu, ses boutons restent visibles.
  const tall = isLive && state === 'open' && !fill ? { maxHeight: window.screen.height - 32 } : undefined
  return (
    <div className={`panel ${className} ${fill ? 'is-fill' : ''} ${state === 'arrange' ? 'is-placing' : ''}`} {...look} style={{ ...style, ...tall }}
      onPointerDown={state === 'arrange' ? (e) => { if (e.button === 0 && !onButton(e)) tell('drag') } : undefined}>
      {children}
      {isLive && (state === 'open' || state === 'arrange') && edges.map((edge) => (
        <span key={edge} className={`panel-edge is-${edge}`} aria-hidden onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) tell(`edge:${edge}`) }} />
      ))}
    </div>
  )
}

function Open({ voice, ...props }: Props & { voice: ReactNode }) {
  const { minimized, settings, onSettings, tell, sized = false } = props
  const { data: now, error, reload } = usePanelNow(true)
  const { chat } = useChat()
  const [custom, setCustom] = useState(false)
  const [failed, setFailed] = useState('')
  function drag(e: PointerEvent) {
    if (e.button === 0 && !onButton(e)) tell('drag')
  }
  async function toHune() {
    tell('leave')
    try {
      await openHune()
      tell('gone')
    } catch (e) {
      setFailed((e as Error).message)
    }
  }
  const showChat = !!chat?.channel && !(settings?.layout === 'split' && settings.cam && settings.keepChat)
  return (
    <Frame {...props} fill={sized}>
      <header className="panel-head" onPointerDown={drag} title="Glisse-moi où tu veux">
        <img src={logoUrl} alt="" width={22} height={22} draggable={false} />
        <b>Hune</b>
        {settings && <button type="button" className="button button-sm" aria-expanded={custom} onClick={() => setCustom(!custom)}>{custom ? 'Terminé' : 'Personnaliser'}</button>}
        <button type="button" className="icon-button" title="Fermer complètement" aria-label="Fermer complètement le panneau" onClick={() => tell('off')}><IconCross /></button>
      </header>
      <div className="panel-body">
        {voice}
        {(error || failed) && <p className="panel-note accent-text-warn" role="alert">{error || failed}</p>}
        {minimized && <p className="panel-note" role="status">Ton jeu s’est réduit : il bloque les fenêtres par-dessus. Dans ses options d’affichage, choisis « fenêtré sans bordure ».</p>}
        {custom && settings && <section><LookForm settings={settings} onSettings={onSettings} /></section>}
        {now && <Stats s={now.stats} show={settings?.stats} />}
        {!custom && now?.stats.needsAdmin && settings?.stats.includes('fps') && <p className="panel-note muted">Pour voir tes FPS, relance Hune en administrateur (page Security).</p>}
        {!custom && now?.sound && <Mixer sound={now.sound} onDone={reload} />}
        {!custom && <Scenes />}
        {settings && (settings.cam || showChat) && <section className="panel-live"><Duo settings={settings} cam={settings.cam} chat={showChat} pull onSettings={onSettings} /></section>}
      </div>
      <footer className="panel-foot">
        <button type="button" className="button button-sm button-primary" onClick={() => tell('close')}>Revenir au jeu</button>
        <button type="button" className="button button-sm" onClick={() => void toHune()}>Ouvrir Hune</button>
        {settings && (
          <label className="check small" title="Une version discrète reste affichée pendant que tu joues">
            <input type="checkbox" checked={settings.keep} onChange={() => savePanel({ keep: !settings.keep }).then(onSettings, () => {})} />Garder à l’écran
          </label>
        )}
      </footer>
    </Frame>
  )
}

/** Pendant qu'on joue : une ligne de chiffres, puis la caméra et le chat. */
function Kept({ voice, ...props }: Props & { settings: PanelSettings; voice: ReactNode }) {
  const { settings: s, state, sized = false } = props
  const { data: now } = usePanelNow(false)
  const { chat } = useChat()
  const showChat = s.keepChat && !!chat?.channel && !(s.layout === 'split' && s.cam)
  const live = s.cam || showChat
  return (
    <Frame {...props} className="is-kept" fill={sized && live}>
      {voice}
      {now && s.stats.length > 0 && <Stats s={now.stats} show={s.stats} />}
      {(!live && (!now || s.stats.length === 0)) && <p className="panel-note muted">Hune</p>}
      {live && <Duo settings={s} cam={s.cam} chat={showChat} pull={state === 'arrange'} onSettings={props.onSettings} />}
      {state === 'arrange' && <Placing tell={props.tell} />}
    </Frame>
  )
}

/** Pendant qu'on place la vignette : par-dessus elle, pour qu'elle garde sa vraie taille. */
function Placing({ tell }: { tell: Props['tell'] }) {
  return (
    <div className="panel-placing">
      <span>Glisse-moi, ou tire mes bords et mes coins</span>
      <button type="button" className="button button-sm button-primary" onClick={() => keepPanel().catch(() => tell('close'))}>C’est bon</button>
    </div>
  )
}

function Stats({ s, show = ['fps', 'cpu', 'gpu', 'ram'] }: { s: PanelStats; show?: PanelStat[] }) {
  const fps = show.includes('fps') && s.fps !== null, gpu = show.includes('gpu') && s.gpu !== null
  if (!fps && !gpu && !show.includes('cpu') && !show.includes('ram')) return null
  return (
    <dl className="panel-stats" aria-label="Performances">
      {fps && s.fps !== null && <div><dt>FPS</dt><dd>{Math.round(s.fps)}</dd></div>}
      {show.includes('cpu') && <div><dt>Processeur</dt><dd>{Math.round(s.cpu)} %{s.cpuTemp !== null && <small> {Math.round(s.cpuTemp)}°</small>}</dd></div>}
      {gpu && s.gpu !== null && <div><dt>Carte graph.</dt><dd>{Math.round(s.gpu)} %{s.gpuTemp !== null && <small> {Math.round(s.gpuTemp)}°</small>}</dd></div>}
      {show.includes('ram') && <div><dt>Mémoire</dt><dd>{Math.round(s.ram)} %</dd></div>}
    </dl>
  )
}

/** Scènes, sons et live d'OBS : les mêmes actions que les raccourcis clavier. */
function Scenes() {
  const { data, reload } = useShortcuts()
  const [busy, setBusy] = useState('')
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const list = (data?.actions ?? []).filter((a) => !a.missing)
  const of = (group: ShortcutAction['group']) => list.filter((a) => a.group === group)
  if (of('scene').length === 0) return null

  async function run(a: ShortcutAction) {
    setBusy(a.id)
    try {
      setSaid({ ok: true, text: `${a.label} : ${await runShortcut(a.id)}` })
    } catch (e) {
      setSaid({ ok: false, text: (e as Error).message })
    }
    setBusy('')
    reload()
  }
  const button = (a: ShortcutAction) => (
    <button key={a.id} type="button" className={`panel-action is-${a.group}`} aria-pressed={a.on} disabled={busy !== ''} onClick={() => run(a)}>
      {a.group === 'sound' && (a.mic ? <IconMic off={a.on} /> : <IconSpeaker off={a.on} />)}
      {a.id === 'live:stream' && a.on && <span className="status-dot" aria-hidden />}
      <span>{a.id === 'live:stream' && a.on ? 'En direct' : a.label}</span>
    </button>
  )
  return (
    <section>
      <h2>Scènes OBS</h2>
      <div className="panel-actions">{of('scene').map(button)}</div>
      <div className="panel-actions">{of('sound').map(button)}{of('live').map(button)}</div>
      {said && <p className={`small ${said.ok ? 'muted' : 'accent-text-warn'}`} role="status">{said.text}</p>}
    </section>
  )
}

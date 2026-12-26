// Le panneau lui-même : performances, son par appli, scènes et chat. Ouvert, on clique dedans ;
// discret, il ne montre que l'essentiel pendant qu'on joue. Une partie sans rien à montrer
// (pas d'OBS, pas de chaîne Twitch) ne prend pas de place.
import { useCallback, useState, type PointerEvent, type ReactNode } from 'react'
import { logoUrl } from '../../components/logo'
import { isLive, openHune, runShortcut, savePanel, usePanelNow, useShortcuts } from '../../core/api'
import type { PanelSettings, PanelStats, ShortcutAction } from '../../core/types'
import { ChatLog } from '../stream/Chat'
import { IconCross, IconMic, IconSpeaker } from '../stream/sceneIcons'
import { useChat } from '../stream/useChat'
import { PanelVoice } from '../voice/PanelVoice'
import type { PanelState } from './host'
import { Mixer } from './Mixer'

interface Props {
  state: Exclude<PanelState, 'closed'>
  /** Le jeu s'est réduit en ouvrant le panneau */
  minimized: boolean
  settings: PanelSettings | null
  onSettings: () => void
  tell: (message: 'close' | 'off' | 'drag' | 'voice-end') => void
}

export function Panel(props: Props) {
  const { state, tell } = props
  const end = useCallback(() => tell('voice-end'), [tell])
  // En démo, le micro se montre dans l'Assistant : ici, il n'y a pas de jeu.
  const voice = isLive && <PanelVoice state={state} onEnd={end} />
  if (state === 'open') return <Open {...props} voice={voice} />
  if (state === 'kept') return <Kept chat={props.settings?.keepChat ?? false} voice={voice} />
  return <div className="panel is-kept">{voice}</div>
}

function Open({ minimized, settings, onSettings, tell, voice }: Props & { voice: ReactNode }) {
  const { data: now, error, reload } = usePanelNow(true)
  function drag(e: PointerEvent) {
    if (e.button === 0 && !(e.target as HTMLElement).closest('button')) tell('drag')
  }
  return (
    <div className="panel">
      <header className="panel-head" onPointerDown={drag} title="Glisse-moi où tu veux">
        <img src={logoUrl} alt="" width={22} height={22} draggable={false} />
        <b>Hune</b>
        <button type="button" className="icon-button" title="Fermer complètement" aria-label="Fermer complètement le panneau" onClick={() => tell('off')}><IconCross /></button>
      </header>
      {voice}
      {error && <p className="panel-note accent-text-warn" role="alert">{error}</p>}
      {minimized && <p className="panel-note" role="status">Ton jeu s’est réduit : il bloque les fenêtres par-dessus. Dans ses options d’affichage, choisis « fenêtré sans bordure ».</p>}
      {now && <Stats s={now.stats} />}
      {now?.stats.needsAdmin && <p className="panel-note muted">Pour voir tes FPS, relance Hune en administrateur (page Security).</p>}
      {now?.sound && <Mixer sound={now.sound} onDone={reload} />}
      <Scenes />
      <PanelChat className="panel-chat" title />
      <footer className="panel-foot">
        <button type="button" className="button button-sm button-primary" onClick={() => tell('close')}>Revenir au jeu</button>
        <button type="button" className="button button-sm" onClick={() => { openHune().catch(() => {}); tell('close') }}>Ouvrir Hune</button>
        {settings && (
          <label className="check small" title="Une version discrète reste affichée pendant que tu joues">
            <input type="checkbox" checked={settings.keep} onChange={() => savePanel({ keep: !settings.keep }).then(onSettings, () => {})} />Garder à l’écran
          </label>
        )}
      </footer>
    </div>
  )
}

/** Pendant qu'on joue : une ligne de chiffres, et le chat en dessous. */
function Kept({ chat, voice }: { chat: boolean; voice: ReactNode }) {
  const { data: now } = usePanelNow(false)
  return (
    <div className="panel is-kept">
      {voice}
      {now ? <Stats s={now.stats} /> : <p className="panel-note muted">Hune</p>}
      {chat && <PanelChat className="panel-chat" />}
    </div>
  )
}

function Stats({ s }: { s: PanelStats }) {
  return (
    <dl className="panel-stats" aria-label="Performances">
      {s.fps !== null && <div><dt>FPS</dt><dd>{Math.round(s.fps)}</dd></div>}
      <div><dt>Processeur</dt><dd>{Math.round(s.cpu)} %{s.cpuTemp !== null && <small> {Math.round(s.cpuTemp)}°</small>}</dd></div>
      {s.gpu !== null && <div><dt>Carte graph.</dt><dd>{Math.round(s.gpu)} %{s.gpuTemp !== null && <small> {Math.round(s.gpuTemp)}°</small>}</dd></div>}
      <div><dt>Mémoire</dt><dd>{Math.round(s.ram)} %</dd></div>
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

/** Le chat, seulement si une chaîne Twitch est branchée. */
function PanelChat({ className, title }: { className: string; title?: boolean }) {
  const { chat } = useChat()
  if (!chat?.channel) return null
  return (
    <section>
      {title && <h2>Chat</h2>}
      <div className={className}><ChatLog /></div>
    </section>
  )
}

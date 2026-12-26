// L'allure de ce que voient les viewers : le chat (bulles, contour) et les images (contour, coins, fondu).
// Un curseur n'est envoyé à OBS qu'une fois lâché : la page du chat se recharge, l'image se redessine.
import { useAction } from '../../components/useAction'
import { sampleObsChat, useTwitch } from '../../core/api'
import type { ObsChatLook, ObsDecor, ObsItem, ObsItemChange } from '../../core/types'
import { Colors, Slider } from './LookControls'
import { noDecor, squarePlace } from './scenes'

const percent = (v: number) => `${v} %`

export function ChatLookForm({ look, height, streaming, busy, onChange }: { look: ObsChatLook; height: number; streaming: boolean; busy: boolean; onChange: (l: ObsChatLook) => Promise<boolean> }) {
  const sample = useAction()
  const { data } = useTwitch(0)
  const set = (part: Partial<ObsChatLook>) => void onChange({ ...look, ...part })
  // Des bulles sans fond ne se verraient pas.
  const style = (bubbles: boolean) => set({ bubbles, ...(bubbles && { background: look.background || '#0b0b0a', names: look.names || '#b4622d' }) })
  const bare = look.background === ''
  return (
    <>
      {data && !data.channel && <p className="accent-text-warn small">Branche d’abord ta chaîne Twitch dans HUNE Studio : sans elle, ce chat reste vide.</p>}
      <div>
        <p className="stat-label">Messages</p>
        <div className="chip-row">
          {([[false, 'Dans un cadre'], [true, 'Dans des bulles']] as [boolean, string][]).map(([v, label]) => <button key={label} type="button" className={`button button-sm${look.bubbles === v ? ' is-on' : ''}`} aria-pressed={look.bubbles === v} disabled={busy} onClick={() => style(v)}>{label}</button>)}
        </div>
      </div>
      <Colors label={look.bubbles ? 'Couleur des bulles' : 'Fond du chat'} value={look.background} list={look.bubbles ? [['#0b0b0a', 'Noir'], ['#ffffff', 'Blanc'], ['#1d2f4a', 'Bleu nuit']] : [['', 'Aucun'], ['#0b0b0a', 'Noir'], ['#ffffff', 'Blanc']]} busy={busy} onPick={(background) => set({ background })} />
      {look.bubbles && <Colors label="Étiquette du pseudo" value={look.names} list={[['', 'Aucune'], ['#b4622d', 'Cuivre'], ['#6b3fa0', 'Violet']]} busy={busy} onPick={(names) => set({ names })} />}
      {!bare && <Slider label={look.bubbles ? 'Opacité des bulles' : 'Opacité du fond'} value={look.opacity} min={0} max={100} step={5} show={percent} onSet={(opacity) => set({ opacity })} />}
      <Slider label="Contour" value={look.border} min={0} max={30} step={2} show={(v) => (v === 0 ? 'Aucun' : `${v}`)} onSet={(border) => set({ border })} />
      {look.border > 0 && <Colors label="Couleur du contour" value={look.color} list={[['#ffffff', 'Blanc'], ['#0b0b0a', 'Noir']]} busy={busy} onPick={(color) => set({ color })} />}
      <Slider label="Coins arrondis" value={look.radius} min={0} max={100} step={5} show={percent} onSet={(radius) => set({ radius })} />
      <Slider label="Taille du texte" value={look.size} min={Math.round(height * 0.015)} max={Math.round(height * 0.07)} step={1} show={(v) => `${v}`} onSet={(size) => set({ size })} />
      <label className="stat-label chat-fade">Effacer les messages
        <select className="input" value={look.fade} disabled={busy} onChange={(e) => set({ fade: Number(e.target.value) })}>
          <option value={0}>Jamais</option>
          {[...new Set([15, 30, 60, 300, look.fade])].filter((s) => s > 0).sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s < 60 ? `Après ${s} secondes` : `Après ${Math.round(s / 60)} min`}</option>)}
        </select>
      </label>
      <label className="check small"><input type="checkbox" checked={look.top} disabled={busy} onChange={(e) => set({ top: e.target.checked })} /> Estomper les anciens messages vers le haut</label>
      <label className="check small"><input type="checkbox" checked={look.commands} disabled={busy} onChange={(e) => set({ commands: e.target.checked })} /> <span>Montrer aussi les commandes, comme <span className="nowrap">« !discord »</span></span></label>
      <div>
        <button type="button" className="button button-sm" disabled={sample.busy || streaming} title={streaming ? 'Tes viewers verraient les faux messages' : undefined} onClick={() => sample.run(sampleObsChat)}>Voir un exemple</button>
        {sample.msg && !sample.msg.ok
          ? <p className="accent-text-warn small">{sample.msg.text}</p>
          : <p className="muted small">Tant que personne n’écrit, tes viewers ne voient rien. L’exemple reste 20 secondes.</p>}
      </div>
    </>
  )
}

type Style = 'none' | 'border' | 'round' | 'fade'
const styles: [Style, string][] = [['none', 'Aucun'], ['border', 'Contour'], ['round', 'Rond'], ['fade', 'Bords en fondu']]

/** Webcam, image, jeu… : des styles prêts en un clic, puis chaque réglage à la main */
export function DecorForm({ item, decor, canvas, busy, change }: { item: ObsItem; decor: ObsDecor; canvas: number; busy: boolean; change: (c: ObsItemChange) => Promise<boolean> }) {
  const set = (part: Partial<ObsDecor>) => void change({ decor: { ...decor, ...part } })
  const now: Style = decor.fade > 0 ? 'fade' : decor.radius === 50 ? 'round' : decor.border > 0 ? 'border' : 'none'
  const pick = (s: Style) => {
    const base = { ...noDecor, color: decor.color, opacity: decor.opacity }
    if (s === 'round') return void change({ ...squarePlace(item, canvas), decor: { ...base, border: decor.border || 20, radius: 50 } })
    set({ ...base, ...(s === 'border' ? { border: decor.border || 14, radius: 8 } : s === 'fade' ? { fade: 15 } : { opacity: 100 }) })
  }
  return (
    <>
      <div>
        <p className="stat-label">Style</p>
        <div className="chip-row">
          {styles.map(([s, label]) => <button key={s} type="button" className={`button button-sm${now === s ? ' is-on' : ''}`} aria-pressed={now === s} disabled={busy} onClick={() => pick(s)}>{label}</button>)}
        </div>
        {item.shared.length > 0 && <p className="muted small">Aussi dans : {item.shared.join(', ')}. Le style s’y applique aussi.</p>}
      </div>
      {decor.fade > 0
        ? <Slider label="Fondu des bords" value={decor.fade} min={2} max={50} step={1} show={percent} onSet={(fade) => set({ fade })} />
        : now !== 'none' && (
          <>
            <Slider label="Contour" value={decor.border} min={0} max={60} step={2} show={(v) => (v === 0 ? 'Aucun' : `${v}`)} onSet={(border) => set({ border })} />
            {decor.border > 0 && <Colors label="Couleur du contour" value={decor.color} list={[['#ffffff', 'Blanc'], ['#0b0b0a', 'Noir']]} busy={busy} onPick={(color) => set({ color })} />}
          </>
        )}
      <Slider label="Coins arrondis" value={decor.radius} min={0} max={50} step={1} show={percent} onSet={(radius) => set({ radius })} />
      <Slider label="Opacité" value={decor.opacity} min={5} max={100} step={5} show={percent} onSet={(opacity) => set({ opacity })} />
    </>
  )
}

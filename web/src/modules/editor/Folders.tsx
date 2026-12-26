// Où chercher les vidéos et où ranger les montages : dans HUNE Editor et dans Réglages.
import { useState } from 'react'
import { useAction } from '../../components/useAction'
import { isLive, saveEditorSettings } from '../../core/api'
import type { EditorOverview } from '../../core/types'

export function Folders({ data, onSaved }: { data: EditorOverview; onSaved: () => void }) {
  const [s, setS] = useState(data.settings)
  const save = useAction(onSaved)
  const field = (key: keyof typeof s, label: string) => (
    <label>{label}<input className="input" value={s[key]} placeholder={data.dirs[key]} onChange={(e) => setS({ ...s, [key]: e.target.value })} /></label>
  )
  return (
    <form className="settings editor-folders" onSubmit={(e) => { e.preventDefault(); save.run(() => saveEditorSettings(s), 'Enregistré.') }}>
      <p className="muted small">Laisse vide pour garder le dossier proposé.</p>
      {field('recordingsDir', 'Enregistrements d’OBS')}
      {field('musicDir', 'Musiques')}
      {field('outputDir', 'Vidéos fabriquées')}
      <button type="submit" className="button button-primary button-sm" disabled={save.busy || !isLive}>Enregistrer</button>
      {save.msg && <p className={`small ${save.msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{save.msg.text}</p>}
    </form>
  )
}

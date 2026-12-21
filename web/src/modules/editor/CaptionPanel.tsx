// Carte « Sous-titres » : Whisper écrit ce que tu dis, puis on choisit l'allure et on corrige.
import { useEffect, useState } from 'react'
import { useAction } from '../../components/useAction'
import { isLive, jobCaptions, startCaptions } from '../../core/api'
import type { EditorCaption, EditorCaptionStyle, EditorJob, EditorSegment } from '../../core/types'
import { alignScript, CAPTION_POS, CAPTION_PRESETS, demoCaptions, editCaption, LANGUAGES, MODELS, MODES } from './captions'
import { COLORS, cssFamily, FONTS, SIZES, STYLES } from './fonts'
import { fmtTime, total } from './segments'

const prefKey = 'hune-editor-whisper'
type Pref = { language: string; model: 'fast' | 'precise' | 'best'; translate: boolean }

export function CaptionPanel({ source, segments, captions, style, jobs, whisperReady, onCaptions, onStyle, onSeek }: {
  source: string; segments: EditorSegment[]; captions: EditorCaption[]; style: EditorCaptionStyle; jobs: EditorJob[]; whisperReady: boolean
  onCaptions: (c: EditorCaption[]) => void; onStyle: (s: EditorCaptionStyle) => void; onSeek: (t: number) => void
}) {
  const [pref, setPref] = useState(() => {
    try { return { language: 'fr', model: 'precise', translate: false, ...JSON.parse(localStorage.getItem(prefKey) ?? '{}') } as Pref } catch { return { language: 'fr', model: 'precise', translate: false } as Pref }
  })
  useEffect(() => { try { localStorage.setItem(prefKey, JSON.stringify(pref)) } catch { /* rien */ } }, [pref])
  const [jobId, setJobId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [script, setScript] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const go = useAction()
  const job = jobId ? jobs.find((j) => j.id === jobId) : undefined

  // Tâche finie : on récupère les sous-titres une fois.
  useEffect(() => {
    if (!job || job.state !== 'done' || !jobId) return
    jobCaptions(jobId).then((c) => { onCaptions(c); setJobId(null) }).catch((e: Error) => setLoadErr(e.message))
  }, [job, jobId, onCaptions])

  const generate = () => {
    if (!isLive) { onCaptions(demoCaptions(segments)); return }
    go.run(async () => { const j = await startCaptions({ source, segments, ...pref, translate: pref.translate && pref.language !== 'en' }); setJobId(j.id) })
  }
  const running = job?.state === 'running'

  if (captions.length === 0 || running) {
    return (
      <div className="text-panel">
        <p className="muted small">Hune écoute ta voix dans les morceaux gardés et écrit les sous-titres, mot par mot. L’IA (Whisper) tourne sur ton PC : rien n’est envoyé en ligne.</p>
        <div className="text-row">
          <label className="text-fieldset"><span className="text-label muted small">Langue</span>
            <select className="input" value={pref.language} onChange={(e) => setPref({ ...pref, language: e.target.value })}>
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          <div className="text-fieldset"><span className="text-label muted small">Précision</span>
            <div className="seg">
              {MODELS.map((m) => <button key={m.id} type="button" className={pref.model === m.id ? 'is-on' : ''} aria-pressed={pref.model === m.id} title={m.hint} onClick={() => setPref({ ...pref, model: m.id })}>{m.label}</button>)}
            </div>
          </div>
        </div>
        {pref.language !== 'en' && (
          <label className="check small" title="Whisper écoute dans ta langue et écrit directement en anglais">
            <input type="checkbox" checked={pref.translate} onChange={(e) => setPref({ ...pref, translate: e.target.checked })} /> Traduire en anglais
          </label>
        )}
        <p className="muted small">Tu as écrit ce que tu dis ? Génère d’abord, puis « Coller mon texte » : Hune garde ton texte mot pour mot et le cale sur ta voix.</p>
        {!whisperReady && isLive && <p className="muted small">La première fois, Hune installe Whisper et télécharge le modèle choisi ({MODELS.find((m) => m.id === pref.model)?.hint}).</p>}
        <button type="button" className="button button-primary button-sm text-add" disabled={segments.length === 0 || go.busy || running} onClick={generate}>
          {segments.length === 0 ? 'Garde d’abord des morceaux' : `Générer les sous-titres (${fmtTime(total(segments))} à écouter)`}
        </button>
        {running && job && <><progress className="editor-progress" value={job.progress} max={1} aria-label="Sous-titres" /><p className="muted small">{job.step} {Math.round(job.progress * 100)} %</p></>}
        {job?.state === 'error' && <p className="accent-text-warn small">Échec : {job.error}</p>}
        {(go.msg && !go.msg.ok) && <p className="accent-text-warn small">{go.msg.text}</p>}
        {loadErr && <p className="accent-text-warn small">{loadErr}</p>}
      </div>
    )
  }

  const set = (patch: Partial<EditorCaptionStyle>) => onStyle({ ...style, ...patch })
  return (
    <div className="text-panel">
      <div className="chip-row">
        {CAPTION_PRESETS.map((p) => (
          <button key={p.label} type="button" className="chip" title={p.hint} onClick={() => onStyle(p.style)}>
            <span style={{ fontFamily: cssFamily(p.style.font) }}>{p.label}</span>
          </button>
        ))}
      </div>

      <div className="text-fieldset"><span className="text-label muted small">Affichage</span>
        <div className="seg">{MODES.map((m) => <button key={m.id} type="button" className={style.mode === m.id ? 'is-on' : ''} aria-pressed={style.mode === m.id} onClick={() => set({ mode: m.id })}>{m.label}</button>)}</div>
      </div>
      <div className="text-fieldset"><span className="text-label muted small">Police</span>
        <div className="seg">{FONTS.map((f) => <button key={f.id} type="button" className={style.font === f.id ? 'is-on' : ''} aria-pressed={style.font === f.id} style={{ fontFamily: cssFamily(f.id) }} onClick={() => set({ font: f.id })}>{f.label}</button>)}</div>
      </div>
      <div className="text-row">
        <div className="text-fieldset"><span className="text-label muted small">Taille</span>
          <div className="seg">{SIZES.map((s) => <button key={s.id} type="button" className={style.size === s.id ? 'is-on' : ''} aria-pressed={style.size === s.id} onClick={() => set({ size: s.id })}>{s.label}</button>)}</div>
        </div>
        <div className="text-fieldset"><span className="text-label muted small">Place</span>
          <div className="seg">{CAPTION_POS.map((p) => <button key={p.id} type="button" className={style.pos === p.id ? 'is-on' : ''} aria-pressed={style.pos === p.id} onClick={() => set({ pos: p.id })}>{p.label}</button>)}</div>
        </div>
      </div>
      <div className="text-fieldset"><span className="text-label muted small">Style</span>
        <div className="seg">{STYLES.map((s) => <button key={s.id} type="button" className={style.style === s.id ? 'is-on' : ''} aria-pressed={style.style === s.id} onClick={() => set({ style: s.id })}>{s.label}</button>)}</div>
      </div>
      <div className="text-row">
        <Swatches label="Couleur" value={style.color} onPick={(c) => set({ color: c })} />
        {style.mode === 'karaoke' && <Swatches label="Mot surligné" value={style.highlight} onPick={(c) => set({ highlight: c })} />}
      </div>

      <div className="caption-head">
        <span className="text-label muted small">{captions.length} lignes · clique une ligne pour t’y rendre</span>
        <span className="row-buttons">
          <button type="button" className="linkbtn small" onClick={() => setScript(script === null ? captions.map((c) => c.text).join('\n') : null)}>{script === null ? 'Coller mon texte' : 'Annuler'}</button>
          <button type="button" className="linkbtn small" onClick={() => setEditing((e) => !e)}>{editing ? 'Fini' : 'Corriger le texte'}</button>
        </span>
      </div>
      {script !== null && (
        <div className="text-fieldset">
          <span className="muted small">Colle ou écris ton texte exact (ton script). Hune le cale sur ta voix : un retour à la ligne = une nouvelle ligne de sous-titres.</span>
          <textarea className="input" rows={6} value={script} onChange={(e) => setScript(e.target.value)} />
          <button type="button" className="button button-primary button-sm" disabled={!script.trim()} onClick={() => { onCaptions(alignScript(captions, script)); setScript(null) }}>Caler sur ma voix</button>
        </div>
      )}
      <ol className="caption-list">
        {captions.map((c, i) => (
          <li key={`${c.start}-${i}`}>
            <button type="button" className="mono small caption-time" onClick={() => onSeek(c.start)}>{fmtTime(c.start)}</button>
            {editing
              ? <input className="input" value={c.text} maxLength={200} onChange={(e) => onCaptions(captions.map((x, k) => (k === i ? editCaption(x, e.target.value) : x)))} />
              : <button type="button" className="caption-text" onClick={() => onSeek(c.start)}>{c.text}</button>}
            {editing && <button type="button" className="button button-sm" aria-label="Supprimer la ligne" onClick={() => onCaptions(captions.filter((_, k) => k !== i))}>✕</button>}
          </li>
        ))}
      </ol>
      {editing && <p className="muted small">Une ligne corrigée s’affiche d’un bloc (l’heure de chaque mot est perdue).</p>}
      <div className="row-buttons">
        <button type="button" className="button button-sm" onClick={generate} disabled={go.busy}>Refaire</button>
        <button type="button" className="button button-sm" onClick={() => onCaptions([])}>Retirer les sous-titres</button>
      </div>
    </div>
  )
}

function Swatches({ label, value, onPick }: { label: string; value: string; onPick: (c: string) => void }) {
  return (
    <div className="text-fieldset"><span className="text-label muted small">{label}</span>
      <div className="chip-row">
        {COLORS.map((c) => <button key={c.hex} type="button" className={`color-dot${value.toLowerCase() === c.hex ? ' is-on' : ''}`} style={{ background: c.hex }} title={c.label} aria-label={c.label} aria-pressed={value.toLowerCase() === c.hex} onClick={() => onPick(c.hex)} />)}
        <label className="color-more" title="Autre couleur"><input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label={`${label} : autre couleur`} /></label>
      </div>
    </div>
  )
}

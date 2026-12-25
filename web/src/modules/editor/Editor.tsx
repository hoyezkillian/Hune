import { useCallback, useEffect, useRef, useState } from 'react'
import { HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { exportVideo, isLive, mediaUrl } from '../../core/api'
import type { ClipIdea, EditorCaption, EditorCaptionStyle, EditorOverview, EditorRect, EditorSegment, EditorText } from '../../core/types'
import { FrameGuide } from './FrameGuide'
import { CaptionPanel } from './CaptionPanel'
import { DEFAULT_CAPTION_STYLE } from './captions'
import { loadFonts, newText } from './fonts'
import { TextOverlay } from './TextOverlay'
import { TextPanel } from './TextPanel'
import { addSegment, adjust, clipName, clipView, defaultName, fmtTime, FORMATS, montageLength, isFramed, move, openedKey, REFRAMES, sorted, SPEEDS, TRANSITIONS } from './segments'

/** La vidéo ouverte : id du fichier côté agent, titre, durée connue (VOD) */
export interface Opened {
  id: string; title: string; duration?: number
  /** Clip proposé : l'éditeur s'ouvre dessus, déjà découpé et en vertical */
  clip?: ClipIdea
}

// Les morceaux posés sont gardés sur ce PC : on peut fermer l'éditeur et revenir plus tard.
const storeKey = (id: string) => `hune-editor-${id}`
function loadSegments(id: string): EditorSegment[] {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(id)) ?? '[]') as EditorSegment[]
    return Array.isArray(v) ? v.filter((s) => typeof s.start === 'number' && typeof s.end === 'number') : []
  } catch {
    return []
  }
}

// Les textes, à part (clé hune-editor-texts-<id>).
const textKey = (id: string) => `hune-editor-texts-${id}`
function loadTexts(id: string): EditorText[] {
  try {
    const v = JSON.parse(localStorage.getItem(textKey(id)) ?? '[]') as EditorText[]
    return Array.isArray(v) ? v.filter((t) => t && typeof t.text === 'string' && typeof t.start === 'number') : []
  } catch {
    return []
  }
}

// Sous-titres de cette vidéo (hune-editor-captions-<id>), et leur style, gardé pour toutes.
const capKey = (id: string) => `hune-editor-captions-${id}`
const capStyleKey = 'hune-editor-caption-style'
function loadJSON<T>(key: string, fallback: T, ok: (v: unknown) => boolean): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
    return ok(v) ? (v as T) : fallback
  } catch {
    return fallback
  }
}
function save(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* stockage plein ou bloqué */ }
}

// Format, cadrage, cadre de la caméra et voix : des préférences, gardées pour toutes les vidéos.
const formatKey = 'hune-editor-format'
// En 16:9 : l'image entière, ou un cadre à la main (un zoom sur une partie de l'image).
const LANDSCAPE_FRAMES = [
  { id: 'center', label: 'Image entière', hint: 'la vidéo telle quelle' },
  { id: 'manual', label: 'À la main', hint: 'tu places et agrandis le cadre toi-même (zoom)' },
] as const
interface FormatPref { format: string; reframe: string; cam: EditorRect; crop: EditorRect | null; voice: boolean }
const clipFormatKey = 'hune-editor-format-clip' // les clips restent en 9:16 sans changer le format des autres vidéos
const defaultFormat: FormatPref = { format: 'landscape', reframe: 'auto', cam: { x: 0.7, y: 0.62, w: 0.28, h: 0.34 }, crop: null, voice: false }

function loadFormat(clip: boolean): FormatPref {
  const isObj = (v: unknown) => !!v && typeof v === 'object'
  const usual: FormatPref = { ...defaultFormat, ...loadJSON<Partial<FormatPref>>(formatKey, {}, isObj) }
  if (!clip) return usual
  // Premier clip : vertical, avec le cadre de caméra déjà dessiné ; un cadre « à la main » serait à la mauvaise forme.
  const first: FormatPref = { ...usual, format: 'vertical', reframe: usual.reframe === 'manual' ? 'auto' : usual.reframe, crop: null }
  return { ...first, ...loadJSON<Partial<FormatPref>>(clipFormatKey, {}, isObj) }
}

// Le choix de transition est une préférence : il sert pour toutes les vidéos.
const transKey = 'hune-editor-transition'
interface TransPref { kind: string; dur: number; edges: boolean }
function loadTrans(): TransPref {
  try {
    const v = JSON.parse(localStorage.getItem(transKey) ?? 'null') as TransPref | null
    if (v && TRANSITIONS.some((t) => t.id === v.kind) && typeof v.dur === 'number') return { kind: v.kind, dur: v.dur, edges: !!v.edges }
  } catch { /* rien */ }
  return { kind: 'none', dur: 0.6, edges: false }
}

export function Editor({ media, data, onClose, onExported }: { media: Opened; data: EditorOverview; onClose: () => void; onExported: () => void }) {
  const clip = media.clip
  const key = openedKey(media)
  const video = useRef<HTMLVideoElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')
  const [time, setTime] = useState(clip?.start ?? 0)
  const [duration, setDuration] = useState(media.duration ?? (isLive ? 0 : 3 * 3600))
  const [mark, setMark] = useState<number | null>(null)
  const [segments, setSegments] = useState<EditorSegment[]>(() => {
    const kept = loadSegments(key)
    return kept.length === 0 && clip ? [{ start: clip.start, end: clip.end }] : kept
  })
  const [music, setMusic] = useState('')
  const [videoVolume, setVideoVolume] = useState(1)
  const [musicVolume, setMusicVolume] = useState(0.3)
  const [name, setName] = useState(clip ? clipName(media.title, clip.start) : defaultName(media.title))
  const [jobId, setJobId] = useState<string | null>(null)
  const [texts, setTexts] = useState<EditorText[]>(() => loadTexts(key))
  const [selected, setSelected] = useState<number | null>(null)
  const [replay, setReplay] = useState(0)
  const [trans, setTrans] = useState<TransPref>(loadTrans)
  const [captions, setCaptions] = useState<EditorCaption[]>(() => loadJSON(capKey(key), [], Array.isArray))
  const [capStyle, setCapStyle] = useState<EditorCaptionStyle>(() => ({ ...DEFAULT_CAPTION_STYLE, ...loadJSON(capStyleKey, {}, (v) => !!v && typeof v === 'object') }))
  useEffect(() => save(capKey(key), captions), [key, captions])
  useEffect(() => save(capStyleKey, capStyle), [capStyle])
  const [fmt, setFmt] = useState<FormatPref>(() => loadFormat(!!clip))
  useEffect(() => save(clip ? clipFormatKey : formatKey, fmt), [clip, fmt])
  const [whole, setWhole] = useState(false) // clip : revoir la barre de toute la vidéo
  const [drawing, setDrawing] = useState(false)
  const onCrop = useCallback((crop: EditorRect) => setFmt((f) => ({ ...f, crop })), [])
  // Cadre appliqué : à la main dans tous les formats ; les autres cadrages ne valent que hors 16:9.
  const manual = fmt.reframe === 'manual'
  const reframe = manual || isFramed(fmt.format) ? fmt.reframe : 'center'
  useEffect(() => { try { localStorage.setItem(transKey, JSON.stringify(trans)) } catch { /* rien */ } }, [trans])
  const placeholder = useRef<HTMLDivElement>(null)
  useEffect(loadFonts, [])
  const exp = useAction(onExported)

  const streaming = media.id.startsWith('twitch/')
  const [hlsUrl, setHlsUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!isLive) return
    mediaUrl(media.id).then((r) => {
      if (!r) return
      if (r.hls) setHlsUrl(r.url)
      else setSrc(r.url)
    }).catch((e: Error) => setLoadError(e.message))
  }, [media.id])

  // VOD en streaming : hls.js (chargé seulement ici) lit la liste de morceaux relayée par l'agent.
  useEffect(() => {
    const v = video.current
    if (!hlsUrl || !v) return
    if (!window.MediaSource && v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = hlsUrl
      return
    }
    let hls: import('hls.js').default | null = null
    let cancelled = false
    import('hls.js').then(({ default: Hls }) => {
      if (cancelled) return
      if (!Hls.isSupported()) { setLoadError('Ce navigateur ne sait pas lire les VOD en streaming : télécharge-la d’abord.'); return }
      hls = new Hls({ maxBufferLength: 20 })
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) setLoadError('Lecture interrompue depuis Twitch. Réessaie, ou télécharge la VOD.') })
      hls.loadSource(hlsUrl)
      hls.attachMedia(v)
    }).catch(() => setLoadError('Lecteur introuvable.'))
    return () => { cancelled = true; hls?.destroy() }
  }, [hlsUrl])

  useEffect(() => {
    try { localStorage.setItem(storeKey(key), JSON.stringify(segments)) } catch { /* stockage plein ou bloqué */ }
  }, [key, segments])
  useEffect(() => {
    try { localStorage.setItem(textKey(key), JSON.stringify(texts)) } catch { /* stockage plein ou bloqué */ }
  }, [key, texts])

  const seek = (t: number) => {
    const x = Math.max(0, Math.min(duration || t, t))
    if (video.current) video.current.currentTime = x
    setTime(x)
  }
  const now = () => video.current?.currentTime ?? time
  const setEnd = () => {
    if (mark === null) return
    setSegments((l) => addSegment(l, mark, now()))
    setMark(null)
  }

  // Raccourcis : I = début, O = fin, J / L = reculer / avancer de 5 s (hors champs de saisie)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'i') setMark(video.current?.currentTime ?? time)
      else if (k === 'o') setEnd()
      else if (k === 'j') seek(now() - 5)
      else if (k === 'l') seek(now() + 5)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const play = (s: EditorSegment) => {
    seek(s.start)
    video.current?.play().catch(() => {})
  }
  const job = jobId ? data.jobs.find((j) => j.id === jobId) : undefined
  const sum = montageLength(segments, trans.kind, trans.dur)
  // Barre de temps : toute la vidéo, ou seulement les minutes autour du clip (40 s sur 3 h seraient invisibles).
  const view = clip && !whole ? clipView(clip, duration) : { from: 0, to: duration }
  const width = view.to - view.from
  const pct = (t: number) => `${width > 0 ? ((t - view.from) / width) * 100 : 0}%`
  const pctLen = (d: number) => `${width > 0 ? (d / width) * 100 : 0}%`

  function runExport() {
    exp.run(async () => {
      const j = await exportVideo({ source: media.id, segments, videoVolume, music, musicVolume, texts, transition: trans.kind, transitionDur: trans.dur, fadeEdges: trans.edges, captions, captionStyle: captions.length ? capStyle : null, format: fmt.format, reframe, cam: reframe === 'facecam' ? fmt.cam : null, crop: manual ? fmt.crop : null, voice: fmt.voice, name })
      setJobId(j.id)
    })
  }

  return (
    <div className="editor">
      <div className="editor-top">
        <button type="button" className="button button-sm" data-opens="back" onClick={onClose}>← Retour aux vidéos</button>
        <h2 className="editor-title">{media.title}</h2>
      </div>

      <div className="grid-main editor-grid">
        <Card title="Vidéo">
          <div className="editor-player">
            {src || hlsUrl ? (
              <video ref={video} src={src ?? undefined} controls preload="metadata"
                onLoadedMetadata={(e) => {
                  setDuration(e.currentTarget.duration || media.duration || 0)
                  if (clip) e.currentTarget.currentTime = segments[0]?.start ?? clip.start
                }}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onError={() => setLoadError('Vidéo illisible ici. Dans OBS, choisis le format « mp4 ».')} />
            ) : (
              <div className="editor-placeholder" ref={placeholder}>
                <pre aria-hidden>{String.raw`   ┌──────────┐
   │  ▶  ▌▌   │
   └──────────┘`}</pre>
                <p className="muted small">{isLive ? (loadError || (streaming ? 'Connexion à Twitch… (un peu plus long la première fois)' : 'Chargement de la vidéo…')) : 'Démo : essaie la découpe avec la barre ci-dessous.'}</p>
              </div>
            )}
            <TextOverlay key={src || hlsUrl ? 'video' : 'placeholder'} target={src || hlsUrl ? video : placeholder} texts={texts} time={time} selected={selected} replay={replay} captions={captions} captionStyle={capStyle} format={fmt.format} crop={manual ? fmt.crop : null} editable={!drawing}
              onSelect={setSelected} onChange={(i, patch) => setTexts((l) => l.map((x, k) => (k === i ? { ...x, ...patch } : x)))} />
            <FrameGuide key={src || hlsUrl ? 'gv' : 'gp'} target={src || hlsUrl ? video : placeholder} format={fmt.format} reframe={reframe} cam={fmt.cam} crop={fmt.crop} drawing={drawing}
              onCam={(cam) => setFmt((f) => ({ ...f, cam }))} onCrop={onCrop} />
          </div>
          {loadError && (src || hlsUrl) && <p className="accent-text-warn small editor-pad">{loadError}</p>}

          <div className="editor-pad">
            <div className="timeline" role="slider" tabIndex={0} aria-label="Position dans la vidéo" aria-valuemin={Math.round(view.from)} aria-valuemax={Math.round(view.to)} aria-valuenow={Math.round(time)} aria-valuetext={fmtTime(time)}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(view.from + ((e.clientX - r.left) / r.width) * width) }}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft') seek(now() - 5); if (e.key === 'ArrowRight') seek(now() + 5) }}>
              {segments.map((s, i) => (
                <span key={i} className="timeline-seg" style={{ left: pct(s.start), width: pctLen(s.end - s.start) }} title={`Morceau ${i + 1}`}>{i + 1}</span>
              ))}
              {texts.map((t, i) => !t.always && (
                <span key={`t${i}`} className={`timeline-text${i === selected ? ' is-selected' : ''}`} style={{ left: pct(t.start), width: pctLen(t.end - t.start) }} title={`Texte : ${t.text}`} />
              ))}
              {mark !== null && <span className="timeline-mark" style={{ left: pct(Math.min(mark, time)), width: pctLen(Math.abs(time - mark)) }} />}
              <span className="timeline-head" style={{ left: pct(time) }} />
            </div>
            <div className="timeline-scale muted small mono"><span>{fmtTime(view.from)}</span><span>{fmtTime(time)}</span><span>{fmtTime(view.to)}</span></div>
            {!src && !hlsUrl && <input type="range" className="editor-scrub" min={view.from} max={view.to} step={1} value={time} onChange={(e) => seek(Number(e.target.value))} aria-label="Avancer dans la vidéo (démo)" />}

            {clip && <button type="button" className="linkbtn view-toggle" onClick={() => setWhole((w) => !w)}>{whole ? 'Revenir autour du clip' : 'Voir toute la vidéo'}</button>}

            <div className="row-buttons editor-tools">
              <button type="button" className="button button-sm" onClick={() => seek(now() - 5)} title="Raccourci : J">−5 s</button>
              <button type="button" className="button button-sm" onClick={() => seek(now() + 5)} title="Raccourci : L">+5 s</button>
              <button type="button" className="button button-primary button-sm" onClick={() => setMark(now())} title="Raccourci : I">Début ici</button>
              <button type="button" className="button button-primary button-sm" disabled={mark === null} onClick={setEnd} title="Raccourci : O">Fin ici</button>
              {mark !== null && <span className="muted small">début posé à <b className="mono">{fmtTime(mark)}</b> · <button type="button" className="linkbtn" onClick={() => setMark(null)}>annuler</button></span>}
            </div>
            <p className="muted small">{clip ? 'Le clip est déjà découpé. Regarde-le avec ▶, ajuste-le si besoin, puis fabrique la vidéo.' : 'Clique « Début ici » puis « Fin ici » autour de chaque passage à garder.'}</p>
            <HowTo title="Raccourcis clavier"><p>I : début · O : fin · J : reculer de 5 s · L : avancer de 5 s</p></HowTo>
          </div>
        </Card>

        <div className="stack">
          <Card title={`Morceaux gardés · ${fmtTime(sum)}`} action={segments.length > 1 && <button type="button" className="button button-sm" onClick={() => setSegments(sorted)}>Remettre dans l’ordre</button>}>
            {segments.length === 0 ? (
              <p className="empty muted">Rien de gardé pour l’instant.</p>
            ) : (
              <ol className="items editor-segs">
                {segments.map((s, i) => (
                  <li key={clip ? i : `${s.start}-${s.end}-${i}`}>
                    <span><b>{i + 1}.</b> <span className="mono">{fmtTime(s.start)} → {fmtTime(s.end)}</span> <span className="muted small">({fmtTime(s.end - s.start)})</span></span>
                    <span className="row-buttons">
                      <button type="button" className="button button-sm" onClick={() => play(s)} aria-label={`Revoir le morceau ${i + 1}`}>▶</button>
                      <button type="button" className="button button-sm" disabled={i === 0} onClick={() => setSegments((l) => move(l, i, -1))} aria-label="Monter">↑</button>
                      <button type="button" className="button button-sm" disabled={i === segments.length - 1} onClick={() => setSegments((l) => move(l, i, 1))} aria-label="Descendre">↓</button>
                      <button type="button" className="button button-sm" onClick={() => setSegments((l) => l.filter((_, k) => k !== i))} aria-label={`Retirer le morceau ${i + 1}`}>✕</button>
                    </span>
                    {clip && (
                      <span className="seg-adjust muted small">
                        {(['start', 'end'] as const).map((side) => (
                          <span key={side}>
                            {side === 'start' ? 'Début' : 'Fin'}
                            {[-2, 2].map((d) => (
                              <button key={d} type="button" className="button button-sm" aria-label={`${side === 'start' ? 'Début' : 'Fin'} ${d < 0 ? 'plus tôt' : 'plus tard'} de 2 s`}
                                onClick={() => { const next = adjust(s, side, d, duration); setSegments((l) => l.map((x, k) => (k === i ? next : x))); seek(side === 'start' ? next.start : Math.max(next.start, next.end - 2)) }}>{d < 0 ? '−2 s' : '+2 s'}</button>
                            ))}
                          </span>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {segments.length > 0 && <div className="trans">
              <span className="text-label muted small">Entre les morceaux</span>
              {segments.length < 2 ? <p className="muted small">À partir de deux morceaux.</p> : <div className="trans-grid">
                {TRANSITIONS.map((t) => (
                  <button key={t.id} type="button" className={`trans-opt${trans.kind === t.id ? ' is-on' : ''}`} aria-pressed={trans.kind === t.id} onClick={() => setTrans({ ...trans, kind: t.id })}>
                    <span className={`trans-demo tr-${t.id}`} aria-hidden><i /><b /></span>
                    <span className="small">{t.label}</span>
                  </button>
                ))}
              </div>}
              {trans.kind !== 'none' && segments.length > 1 && (
                <div className="seg" role="group" aria-label="Durée de la transition">
                  {SPEEDS.map((v) => <button key={v.label} type="button" className={trans.dur === v.s ? 'is-on' : ''} aria-pressed={trans.dur === v.s} onClick={() => setTrans({ ...trans, dur: v.s })}>{v.label}</button>)}
                </div>
              )}
              <label className="check small"><input type="checkbox" checked={trans.edges} onChange={(e) => setTrans({ ...trans, edges: e.target.checked })} /> Fondu au noir au début et à la fin</label>
            </div>}
          </Card>

          <Card title={`Textes${texts.length ? ` · ${texts.length}` : ''}`}>
            <TextPanel texts={texts} segments={segments} selected={selected} now={now}
              onSelect={(i) => { setSelected(i); if (i !== null && !texts[i].always) seek(texts[i].start) }}
              onChange={setTexts} onReplay={() => setReplay((r) => r + 1)}
              onAdd={() => { setTexts((l) => [...l, newText(now(), duration)]); setSelected(texts.length); setReplay((r) => r + 1) }} />
          </Card>

          <Card title={`Sous-titres${captions.length ? ` · ${captions.length}` : ''}`}>
            <CaptionPanel source={media.id} segments={segments} captions={captions} style={capStyle} jobs={data.jobs} whisperReady={data.tools.whisper}
              onCaptions={setCaptions} onStyle={setCapStyle} onSeek={seek} />
          </Card>

          <Card title="Format, son et export">
            <form className="stack-form bordered editor-export" onSubmit={(e) => { e.preventDefault(); runExport() }}>
              <div className="text-fieldset"><span className="text-label muted small">Format</span>
                <div className="format-grid">
                  {FORMATS.map((f) => (
                    <button key={f.id} type="button" className={`format-opt${fmt.format === f.id ? ' is-on' : ''}`} aria-pressed={fmt.format === f.id} onClick={() => setFmt({ ...fmt, format: f.id })}>
                      <span className={`format-shape shape-${f.id}`} aria-hidden />
                      <b className="small">{f.label}</b><span className="muted small">{f.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-fieldset"><span className="text-label muted small">Cadrage</span>
                <div className="seg">
                  {(isFramed(fmt.format) ? REFRAMES : LANDSCAPE_FRAMES).map((r) => {
                    const on = reframe === r.id
                    return <button key={r.id} type="button" className={on ? 'is-on' : ''} aria-pressed={on} title={r.hint} onClick={() => { setFmt({ ...fmt, reframe: r.id }); setDrawing(r.id === 'facecam' || r.id === 'manual') }}>{r.label}</button>
                  })}
                </div>
                <span className="muted small">{(isFramed(fmt.format) ? REFRAMES : LANDSCAPE_FRAMES).find((r) => r.id === reframe)?.hint}</span>
                {(reframe === 'facecam' || manual) && (
                  <button type="button" className={`button button-sm${drawing ? ' button-primary' : ''}`} onClick={() => setDrawing((d) => !d)}>
                    {drawing ? 'C’est bon, cadre placé' : manual ? 'Déplacer ou agrandir le cadre' : 'Redessiner le cadre de ma caméra'}
                  </button>
                )}
              </div>
              <label>Musique de fond
                <select className="input" value={music} onChange={(e) => setMusic(e.target.value)}>
                  <option value="">Aucune</option>
                  {data.music.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              {data.music.length === 0 && <p className="muted small">Mets des .mp3 dans {data.dirs.musicDir || 'ton dossier Musique'} pour les voir ici.</p>}
              <label className="check small" title="Garde ta voix, enlève le bruit de fond et égalise le volume">
                <input type="checkbox" checked={fmt.voice} onChange={(e) => setFmt({ ...fmt, voice: e.target.checked })} /> Enlever le bruit de fond (clavier, ventilo)
              </label>
              <label>Son de la vidéo · {Math.round(videoVolume * 100)} %
                <input type="range" min={0} max={1.5} step={0.05} value={videoVolume} onChange={(e) => setVideoVolume(Number(e.target.value))} />
              </label>
              {music && (
                <label>Volume de la musique · {Math.round(musicVolume * 100)} %
                  <input type="range" min={0} max={1.5} step={0.05} value={musicVolume} onChange={(e) => setMusicVolume(Number(e.target.value))} />
                </label>
              )}
              <label>Nom du fichier
                <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
              </label>
              <button type="submit" className="button button-primary" disabled={exp.busy || !isLive || segments.length === 0 || job?.state === 'running'}>
                Fabriquer la vidéo ({fmtTime(sum)})
              </button>
              {job?.state === 'running' && <><progress className="editor-progress" value={job.progress} max={1} aria-label="Export" /><p className="muted small">{job.step} {Math.round(job.progress * 100)} %</p></>}
              {job?.state === 'done' && <p className="small">C’est prêt : <b>{job.title}.mp4</b> dans <code className="mono">{data.dirs.outputDir}</code>.</p>}
              {job?.state === 'error' && <p className="accent-text-warn small">Échec : {job.error}</p>}
              {exp.msg && !exp.msg.ok && <p className="accent-text-warn small">{exp.msg.text}</p>}
              {streaming && <p className="muted small">Seuls les passages gardés seront téléchargés, en qualité d’origine.</p>}
              {!isLive && <p className="muted small">Démo : ce bouton marche dans l’application.</p>}
            </form>
          </Card>
        </div>
      </div>
    </div>
  )
}

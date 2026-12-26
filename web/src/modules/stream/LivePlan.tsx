// Tout le live sur une carte : titre, catégorie, description et première scène, à corriger avant de dire oui.
// Affichée par une demande (« prépare mon live… »), dans l'Assistant comme dans Ctrl+K.
import { useEffect, useId, useState } from 'react'
import { IconStar } from '../../components/icons'
import { useAction } from '../../components/useAction'
import { goTo } from '../../core/goto'
import { isLive, launchObs, obsShot, sendObs, useLive, useObs } from '../../core/api'
import type { TwitchCategory } from '../../core/types'
import type { LiveJob } from '../search/asks'
import { firstScene, missingScenes } from './planChoices'
import './live-plan.css'
import { useCategories } from './useCategories'
import { useGuess, type Clue } from './useGuess'

export function LivePlan({ job, busy, onChange }: { job: LiveJob; busy: boolean; /** ready : la carte peut être acceptée */ onChange: (job: LiveJob, ready: boolean) => void }) {
  const { details, only } = job
  const live = useLive()
  const obs = useObs()
  const id = useId()
  const connected = live.data?.twitch.connected ?? false
  const now = live.data?.twitch.title ?? ''

  // null : pas touché, on montre ce qui est déjà sur Twitch.
  const [title, setTitle] = useState<string | null>(details.title ?? null)
  // null : pas touchée. Hune suit le jeu nommé dans la phrase, sinon il le devine d'après le titre.
  const [query, setQuery] = useState<string | null>(details.category === '' ? '' : null)
  const [picked, setPicked] = useState<TwitchCategory | null>(null)
  const [description, setDescription] = useState<string | null>(details.description ?? null)
  const [scene, setScene] = useState<string | null>(details.scene ?? null)
  const [all, setAll] = useState(false)
  const [skipped, setSkipped] = useState<string[]>([])
  const open = useAction(obs.reload)
  const star = useAction(obs.reload)

  const clue: Clue | null = !connected || query !== null || picked ? null
    : details.category ? { text: details.category, from: 'name' }
      : title?.trim() ? { text: title, from: 'title' } : details.hint ? { text: details.hint, from: 'sentence' } : null
  const guess = useGuess(clue)
  const unsure = clue?.from === 'name' && guess === null
  // Un nom tapé ici, ou introuvable, se choisit dans la liste.
  const typed = picked ? '' : (query ?? (unsure ? details.category! : ''))
  const found = useCategories(typed, query === null ? 0 : 300)
  const category = picked ?? guess ?? null
  const guessed = !!guess && clue?.from !== 'name'
  const current = live.data?.twitch.game ?? ''

  const names = obs.data?.scenes.map((s) => s.name) ?? []
  const here = obs.data?.connected ?? false
  const favorites = (obs.data?.favorites ?? []).filter((f) => !here || names.includes(f))
  const missing = here && details.suggest ? missingScenes(names) : []
  // Une scène nommée dans la phrase mais absente d'OBS : on le dit, sans deviner.
  const unknown = here && scene !== null && scene !== '' && !names.includes(scene)
  const suggested = details.favorites ? firstScene(favorites) : details.suggest ? firstScene(names) : ''
  const start = scene === null || unknown ? suggested : scene
  const few = favorites.length > 0 && !all && !details.suggest && (!start || favorites.includes(start))
  const shown = here ? (few ? favorites : names) : favorites

  const text = (description ?? live.data?.description ?? '').trim()
  const plan = {
    title: connected && title !== null && title.trim() !== now ? title.trim() : '',
    category: connected && category && category.name !== current ? { id: category.id, name: category.name } : null,
    description: description === null ? '' : text,
    scene: only || start === obs.data?.current ? '' : start,
    create: missing.filter((t) => !skipped.includes(t.id)).map((t) => t.id as string),
  }
  const ready = guess !== undefined && !(typed && found === null) && (!only || !!(plan.title || plan.category || plan.description))
  // Après chaque affichage : la carte qui contient celle-ci garde toujours les derniers choix.
  useEffect(() => {
    onChange({
      ...job, plan, launchObs: job.launchObs && !here,
      details: { ...details, title: title ?? undefined, category: picked?.name ?? query ?? details.category, description: description ?? undefined, scene: scene ?? undefined },
    }, ready)
  })

  const writing = description !== null
  const announced = live.data?.settings.announce ?? false
  return (
    <div className="live-plan">
      {live.data && !connected && (
        <p className="notice small">Connecte ton compte Twitch pour changer le titre et la catégorie d’ici. <button type="button" className="linkbtn" onClick={() => goTo('stream', ['live', 'twitch-needed'])}>Le connecter</button></p>
      )}
      {connected && (
        <div className="live-plan-info">
          <label>Titre<input className="input" value={title ?? now} maxLength={140} disabled={busy} onChange={(e) => setTitle(e.target.value)} /></label>
          <div>
            <label>Catégorie<input className="input" value={category?.name ?? (typed || (query ?? ''))} disabled={busy} placeholder={current ? `${current} (actuelle)` : 'Chercher un jeu…'}
              onChange={(e) => { setPicked(null); setQuery(e.target.value) }} /></label>
            {guess === undefined && <p className="muted small">Je cherche le jeu…</p>}
            {guessed && <p className="muted small">{clue?.from === 'title' ? 'Devinée d’après ton titre.' : 'Devinée d’après ta phrase.'} <button type="button" className="linkbtn" disabled={busy} onClick={() => setQuery('')}>{current && current !== category?.name ? `Garder ${current}` : 'Ne rien changer'}</button></p>}
            {!category && typed.trim().length >= 2 && (found === null ? <p className="muted small">Je cherche sur Twitch…</p>
              : found.length === 0 ? <p className="accent-text-warn small">Rien trouvé sur Twitch. La catégorie ne changera pas.</p>
                : <ul className="live-plan-found" aria-label="Catégories trouvées">{found.slice(0, 5).map((c) => <li key={c.id}><button type="button" className="button button-sm" disabled={busy} onClick={() => setPicked(c)}>{c.name}</button></li>)}</ul>)}
          </div>
        </div>
      )}

      {writing && <div>
        <label htmlFor={id}>Description</label>
        <textarea id={id} className="input" rows={1} maxLength={500} disabled={busy} value={description ?? live.data?.description ?? ''} placeholder="Facultatif" onChange={(e) => setDescription(e.target.value)} />
        <p className="muted small">{announced ? 'Twitch n’a pas de description pour un live. Elle partira avec ton annonce Discord.' : 'Twitch n’a pas de description pour un live. Hune peut l’ajouter à ton annonce Discord, si tu en actives une.'}
          {!announced && text && <> <button type="button" className="linkbtn" onClick={() => void navigator.clipboard?.writeText(text)}>Copier</button></>}</p>
      </div>}

      {!only && (
        <fieldset disabled={busy} className="live-plan-scenes">
          <legend>Première scène</legend>
          {unknown && <p className="accent-text-warn small">Je ne trouve pas la scène « {scene} » dans OBS. Choisis-la ici.</p>}
          {details.favorites && !favorites.length && here && <p className="small">Tu n’as pas encore de scène favorite. Clique sur l’étoile de celles que tu utilises : je m’en souviendrai.</p>}
          {!here && (
            <p className="small">{favorites.length ? 'OBS est fermé. Voici tes scènes favorites.' : 'OBS est fermé : ouvre-le pour choisir ta scène.'}{' '}
              <button type="button" className="button button-sm" disabled={open.busy || !isLive} onClick={() => open.run(() => launchObs())}>{open.busy ? 'Ouverture…' : 'Ouvrir OBS maintenant'}</button></p>
          )}
          {open.msg && !open.msg.ok && <p className="accent-text-warn small">{open.msg.text}</p>}
          <ul>
            {shown.map((name) => {
              const on = (start || obs.data?.current) === name
              const fav = favorites.includes(name)
              return (
                <li key={name} className={on ? 'is-on' : ''}>
                  <button type="button" aria-pressed={on} onClick={() => setScene(name)}>
                    <Shot scene={name} on={here} />
                    <span>{name}</span>
                  </button>
                  <FavoriteStar name={name} on={fav} busy={star.busy} onToggle={() => { setAll(true); void star.run(() => sendObs('PUT', '/favorite', { scene: name, on: !fav })) }} />
                </li>
              )
            })}
          </ul>
          {star.msg && !star.msg.ok && <p className="accent-text-warn small">{star.msg.text}</p>}
          {here && few && favorites.length < names.length && <button type="button" className="linkbtn small" onClick={() => setAll(true)}>Voir toutes mes scènes</button>}
        </fieldset>
      )}
      {missing.length > 0 && (
        <fieldset disabled={busy}>
          <legend>Scènes que je te propose d’ajouter</legend>
          {missing.map((t) => (
            <label key={t.id} className="check">
              <input type="checkbox" checked={!skipped.includes(t.id)} onChange={() => setSkipped((l) => (l.includes(t.id) ? l.filter((x) => x !== t.id) : [...l, t.id]))} />
              <span>{t.label} <span className="muted small">{t.help}</span></span>
            </label>
          ))}
        </fieldset>
      )}
      {details.suggest && here && !missing.length && <p className="muted small">Tu as déjà toutes les scènes utiles : attente, jeu, discussion, pause et fin.</p>}
    </div>
  )
}

export function FavoriteStar({ name, on, busy, onToggle }: { name: string; on: boolean; busy: boolean; onToggle: () => void }) {
  const label = on ? `Retirer « ${name} » de tes scènes favorites` : `Ajouter « ${name} » à tes scènes favorites`
  return <button type="button" className={`scene-star${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={label} title={label} disabled={busy} onClick={onToggle}><IconStar /></button>
}

/** Une seule image par scène : la carte se lit en quelques secondes, OBS n'a pas à en fabriquer plus. */
function Shot({ scene, on }: { scene: string; on: boolean }) {
  const [image, setImage] = useState('')
  useEffect(() => {
    if (!on) return
    let cancelled = false
    obsShot(scene, 240).then((i) => { if (!cancelled) setImage(i) }).catch(() => {})
    return () => { cancelled = true }
  }, [scene, on])
  return <span className="live-plan-shot">{image && <img src={image} alt="" draggable={false} />}</span>
}

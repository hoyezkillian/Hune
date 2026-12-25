import { useEffect, useRef, useState } from 'react'
import { logoUrl } from '../../components/logo'
import { goTo } from '../../core/goto'
import { moduleGroups } from '../../core/modules'
import { palettes, type PaletteId } from '../../core/palettes'
import { setPrefs, usePrefs } from '../../core/prefs'
import { applyProfileLayout } from '../overview/layout'
import { showGuide } from './guide'
import { hiddenFor, layoutFor, profileOf, profiles, savedProfile, saveProfile, type ProfileId } from './profiles'
import { closeWelcome, welcomeHidden } from './steps'
import './setup.css'

// Première question de Hune : « Tu fais quoi avec ton PC ? ». La réponse se voit tout de suite
// derrière la fenêtre (menu et couleurs) ; fermer sans valider remet tout comme avant.
// <dialog> natif : focus gardé dans la fenêtre, Échap pour fermer, fond assombri.

const drawings: Record<ProfileId, string> = {
  games: ' ╭───────────╮\n │ ✚      ○ ○│\n │  ╭─────╮  │\n ╰──╯     ╰──╯',
  stream: '  ╭───────╮\n  │  ▶ ●  │ ))\n  ╰───┬───╯\n    ──┴──',
  work: '  ┌───────┐\n  │ ▤ ▤ ▤ │\n  │ ▤ ▤   │\n ▔▔▔▔▔▔▔▔▔▔▔',
  all: '  ┌──┐ ┌──┐\n  │▶ │ │▤ │\n  ├──┤ ├──┤\n  │✚ │ │● │',
}

const paletteName = (id: PaletteId) => palettes.find((p) => p.id === id)?.label ?? 'Mes couleurs'

export function WelcomeDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  const prefs = usePrefs()
  const [before] = useState({ palette: prefs.palette, hidden: prefs.hidden })
  const [chosen, setChosen] = useState<ProfileId | null>(null)
  const [known] = useState(savedProfile) // réponse d'une fois précédente
  const [never, setNever] = useState(welcomeHidden)

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
    ref.current?.focus() // et pas la première carte, qui aurait l'air déjà choisie
  }, [])

  const choose = (id: ProfileId) => {
    const p = profileOf(id)
    setChosen(id)
    // Des couleurs déjà choisies à la main restent en place.
    setPrefs({ hidden: hiddenFor(p), palette: before.palette === 'hune' ? p.palette : before.palette })
  }

  const cancel = () => {
    setPrefs(before)
    closeWelcome(never)
    showGuide(null)
  }

  const confirm = (tour: boolean) => {
    if (!chosen) return
    saveProfile(chosen)
    applyProfileLayout(layoutFor(profileOf(chosen)))
    closeWelcome(true)
    showGuide(tour ? { view: 'tour', profile: chosen } : null)
  }

  const suggested = chosen && profileOf(chosen).palette
  const colors: PaletteId[] = [...new Set<PaletteId>([before.palette, suggested ?? 'hune', 'hune'])]

  return (
    <dialog ref={ref} className="welcome" tabIndex={-1} aria-labelledby="welcome-title" onCancel={(e) => { e.preventDefault(); cancel() }}>
      <div className="welcome-head">
        <img src={logoUrl} alt="" width={44} height={44} />
        <div>
          <h2 id="welcome-title">Tu fais quoi avec ton PC&nbsp;?</h2>
          <p className="muted">Hune s’arrange autour de toi. Tu pourras tout changer plus tard.</p>
        </div>
      </div>

      <div className="profile-grid" role="group" aria-labelledby="welcome-title">
        {profiles.map((p) => (
          <button key={p.id} type="button" className="profile" aria-pressed={chosen === p.id} onClick={() => choose(p.id)}>
            <pre aria-hidden>{drawings[p.id]}</pre>
            <b>{p.label}{chosen === null && known === p.id && <span className="tag">ton choix</span>}</b>
            <span className="muted">{p.sub}</span>
          </button>
        ))}
      </div>

      {chosen && (
        <div className="profile-result">
          <div>
            <h3 id="welcome-menu">Dans ton menu</h3>
            <p className="muted">Clique pour ajouter ou retirer.</p>
            <div className="profile-modules" role="group" aria-labelledby="welcome-menu">
              {moduleGroups.flatMap((g) => g.modules).map((m) => {
                const on = !prefs.hidden.includes(m.id)
                return (
                  <button key={m.id} type="button" className="profile-module" aria-pressed={on} title={m.can[0]}
                    onClick={() => setPrefs({ hidden: on ? [...prefs.hidden, m.id] : prefs.hidden.filter((id) => id !== m.id) })}>
                    {m.icon}{m.label}
                  </button>
                )
              })}
            </div>
          </div>
          {colors.length > 1 && (
            <div className="profile-colors">
              <h3 id="welcome-colors">Tes couleurs</h3>
              <div className="segmented" role="group" aria-labelledby="welcome-colors">
                {colors.map((id) => (
                  <button key={id} type="button" className={prefs.palette === id ? 'is-active' : ''} aria-pressed={prefs.palette === id} onClick={() => setPrefs({ palette: id })}>
                    {id === 'hune' ? 'Noir et blanc' : paletteName(id)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="welcome-actions">
        {chosen ? (
          <>
            <button type="button" className="button" onClick={() => confirm(false)}>Commencer sans la visite</button>
            <button type="button" className="button button-primary" onClick={() => confirm(true)}>Montre-moi Hune</button>
          </>
        ) : (
          <>
            <label className="check"><input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} /> Ne plus demander au démarrage</label>
            <button type="button" className="linklike" onClick={() => { cancel(); goTo('settings', ['transfer']) }}>J’ai déjà une sauvegarde</button>
            <button type="button" className="button" onClick={cancel}>Plus tard</button>
          </>
        )}
      </div>
    </dialog>
  )
}

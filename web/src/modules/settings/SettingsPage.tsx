// Page Réglages : l'affichage de l'outil, réglé par chacun. Tout est gardé dans ce navigateur.
import type { ReactNode } from 'react'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Card, PageHero } from '../../components/ui'
import { setTheme, useTheme } from '../../components/theme'
import { isLive, setAutostart, useAutostart } from '../../core/api'
import { goTo } from '../../core/goto'
import { moduleGroups } from '../../core/modules'
import { defaultPrefs, setPrefs, usePrefs, type IconSize } from '../../core/prefs'
import { defaultLayout, saveLayout } from '../overview/layout'
import { setWelcomeHidden, welcomeHidden } from '../setup/steps'
import { settingsArt } from './art'
import { useState } from 'react'

/** Une ligne de réglage : libellé et explication à gauche, choix à droite. */
function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <li className="setting">
      <div><b>{label}</b><span className="muted small">{hint}</span></div>
      {children}
    </li>
  )
}

/** Choix en boutons, comme les sélecteurs de machine. */
function Choice<T extends string | number | boolean>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { value: T; text: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? 'is-active' : ''} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.text}
        </button>
      ))}
    </div>
  )
}

const onOff = [{ value: true, text: 'Oui' }, { value: false, text: 'Non' }]

/** Hune se lance avec Windows : réglage gardé par Windows lui-même. Ailleurs, la ligne dit où le trouver. */
function AutostartRow() {
  const { data, error: readError, reload } = useAutostart()
  const [error, setError] = useState<string | null>(null)
  const label = 'Lancer Hune avec Windows'
  if (!data) return <Row label={label} hint={readError ?? 'Lecture du réglage…'}>{null}</Row>
  if (!data.supported) return <Row label={label} hint="Se règle dans l’application Hune, sur un PC Windows.">{null}</Row>

  async function change(enabled: boolean) {
    setError(null)
    try {
      await setAutostart(enabled)
    } catch (e) {
      setError((e as Error).message)
    }
    reload()
  }

  return (
    <>
      <Row label={label} hint="Hune démarre sans ouvrir de fenêtre et te prévient en cas de problème. Il t’attend près de l’horloge.">
        <Choice label={label} value={data.enabled} options={onOff} onChange={change} />
      </Row>
      {error && <li className="small accent-text-warn" role="alert">{error}</li>}
    </>
  )
}

export function SettingsPage() {
  const prefs = usePrefs()
  const [theme] = useTheme()
  const [welcomeOff, setWelcomeOff] = useState(welcomeHidden)
  const [layoutReset, setLayoutReset] = useState(false)

  return (
    <>
      <AsciiBackdrop art={settingsArt} />
      <PageHero path="settings" title="Réglages" intro="Adapte l’affichage à tes goûts." />

      <div className="grid-2 settings">
        <Card title="Apparence">
          <ul className="settings-list">
            <Row label="Thème" hint="Fond sombre ou crème.">
              <Choice label="Thème" value={theme} options={[{ value: 'dark', text: 'Sombre' }, { value: 'light', text: 'Clair' }]} onChange={setTheme} />
            </Row>
            <Row label="Taille des icônes du menu" hint="Les icônes de la barre de gauche.">
              <Choice<IconSize> label="Taille des icônes" value={prefs.icons} options={[{ value: 20, text: '20 px' }, { value: 16, text: '16 px' }, { value: 12, text: '12 px' }]} onChange={(icons) => setPrefs({ icons })} />
            </Row>
            <Row label="Taille du texte" hint="Dans les pages et dans le menu.">
              <Choice label="Taille du texte" value={prefs.text} options={[{ value: 'small', text: 'Petit' }, { value: 'normal', text: 'Normal' }, { value: 'large', text: 'Grand' }]} onChange={(text) => setPrefs({ text })} />
            </Row>
          </ul>
        </Card>

        <Card title="Confort">
          <ul className="settings-list">
            <Row label="Explications dans le menu" hint="La petite ligne sous chaque module.">
              <Choice label="Explications dans le menu" value={prefs.menuHints} options={onOff} onChange={(menuHints) => setPrefs({ menuHints })} />
            </Row>
            <Row label="Animations" hint="« Non » pour un affichage plus calme.">
              <Choice label="Animations" value={prefs.motion} options={onOff} onChange={(motion) => setPrefs({ motion })} />
            </Row>
            <Row label="Dessins en haut des pages" hint="Les décors faits de lettres et de symboles.">
              <Choice label="Décors ASCII" value={prefs.ascii} options={onOff} onChange={(ascii) => setPrefs({ ascii })} />
            </Row>
          </ul>
        </Card>

        <Card anchor="menu-modules" title="Mes modules" className="module-card">
          <p className="muted small customize-help">Décoche ce qui ne te sert pas : le menu devient plus court. Rien n’est supprimé, et la recherche le retrouve toujours.</p>
          <div className="module-choices">
            {moduleGroups.map((g) => (
              <fieldset key={g.title} className="module-choice">
                <legend className="side-title">{g.title}</legend>
                {g.modules.map((m) => {
                  const on = !prefs.hidden.includes(m.id)
                  return (
                    <label key={m.id} className="check">
                      <input type="checkbox" checked={on} onChange={() => setPrefs({ hidden: on ? [...prefs.hidden, m.id] : prefs.hidden.filter((id) => id !== m.id) })} />
                      <span><b>{m.label}</b><span className="muted small">{m.sub}</span></span>
                    </label>
                  )
                })}
              </fieldset>
            ))}
          </div>
        </Card>

        <Card title="Vue d’ensemble" action={<a href="#/overview">Ouvrir</a>}>
          <div className="row-buttons">
            <button type="button" className="button button-sm" onClick={() => goTo('overview', ['customize'])}>Personnaliser mes widgets</button>
            <button type="button" className="button button-sm" onClick={() => { saveLayout(defaultLayout()); setLayoutReset(true) }}>
              {layoutReset ? 'Widgets remis par défaut' : 'Remettre les widgets par défaut'}
            </button>
          </div>
        </Card>

        <Card anchor="startup" title="Démarrage et alertes">
          <ul className="settings-list">
            <AutostartRow />
            <Row label="Alertes sur mon téléphone" hint="Une notification si ton PC a un problème.">
              <button type="button" className="button button-sm" onClick={() => goTo('security', ['alerts'])}>Ouvrir les alertes</button>
            </Row>
            {isLive && (
              <Row label="Fenêtre de bienvenue" hint="La présentation des modules à l’ouverture de l’appli.">
                <Choice label="Fenêtre de bienvenue" value={!welcomeOff} options={[{ value: true, text: 'Afficher' }, { value: false, text: 'Masquer' }]} onChange={(show) => { setWelcomeHidden(!show); setWelcomeOff(!show) }} />
              </Row>
            )}
            <Row label="Discord, Twitch, Steam, IA" hint="Brancher ou changer tes services, étape par étape.">
              <a className="button button-sm" href="#/setup">Premier lancement</a>
            </Row>
          </ul>
        </Card>
      </div>

      <p className="settings-reset">
        <button type="button" className="linklike" onClick={() => setPrefs(defaultPrefs)}>Remettre l’affichage par défaut</button>
      </p>
    </>
  )
}

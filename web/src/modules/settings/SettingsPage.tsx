// Page Réglages : l'affichage de l'outil, réglé par chacun. Tout est gardé dans ce navigateur.
import { useState } from 'react'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { EditionCard } from '../../components/FullVersion'
import { LanguagePicker } from '../../components/LanguagePicker'
import { Card, PageHero } from '../../components/ui'
import { iconSizes, menuSpaces } from '../../components/menuChoices'
import { editMenu } from '../../components/menuEditing'
import { setAutostart, useAutostart } from '../../core/api'
import { goTo } from '../../core/goto'
import { defaultPrefs, setPrefs, usePrefs } from '../../core/prefs'
import { defaultLayout, saveLayout } from '../overview/layout'
import { showGuide } from '../setup/guide'
import { PhoneCard } from '../phone/PhoneCard'
import { ReportCard } from '../report/ReportCard'
import { TransferCard } from '../transfer/TransferCard'
import { ColorsCard } from './ColorsCard'
import { Choice, Row } from './fields'
import { settingsArt } from './art'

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
  const [layoutReset, setLayoutReset] = useState(false)

  return (
    <>
      <AsciiBackdrop art={settingsArt} />
      <PageHero title="Réglages" intro="Mets Hune à ton goût, et relie ton téléphone." />

      <div className="grid-2 settings">
        <PhoneCard />

        <ColorsCard />

        <Card anchor="language" title="Langue et confort">
          <ul className="settings-list">
            <Row label="Langue" hint="Hune se recharge dans la langue choisie.">
              <LanguagePicker />
            </Row>
            <Row label="Taille du texte" hint="Dans les pages et dans le menu.">
              <Choice label="Taille du texte" value={prefs.text} options={[{ value: 'small', text: 'Petit' }, { value: 'normal', text: 'Normal' }, { value: 'large', text: 'Grand' }]} onChange={(text) => setPrefs({ text })} />
            </Row>
            <Row label="Animations" hint="« Non » pour un affichage plus calme.">
              <Choice label="Animations" value={prefs.motion} options={onOff} onChange={(motion) => setPrefs({ motion })} />
            </Row>
            <Row label="Dessins en haut des pages" hint="Les décors faits de lettres et de symboles.">
              <Choice label="Décors ASCII" value={prefs.ascii} options={onOff} onChange={(ascii) => setPrefs({ ascii })} />
            </Row>
          </ul>
        </Card>

        <Card anchor="menu-modules" title="Menu de gauche">
          <ul className="settings-list">
            <Row label="Ton menu" hint="Déplace, renomme ou masque ce que tu veux. Rien n’est supprimé.">
              <button type="button" className="button button-sm button-primary" onClick={editMenu}>Personnaliser le menu</button>
            </Row>
            <Row label="Espace entre les lignes" hint="Plus d’air, ou plus de lignes à l’écran.">
              <Choice label="Espace entre les lignes" value={prefs.menuSpace} options={menuSpaces} onChange={(menuSpace) => setPrefs({ menuSpace })} />
            </Row>
            <Row label="Taille des icônes" hint="Les icônes du menu.">
              <Choice label="Taille des icônes" value={prefs.icons} options={iconSizes} onChange={(icons) => setPrefs({ icons })} />
            </Row>
            <Row label="Explications" hint="La petite ligne sous chaque module.">
              <Choice label="Explications dans le menu" value={prefs.menuHints} options={onOff} onChange={(menuHints) => setPrefs({ menuHints })} />
            </Row>
          </ul>
        </Card>

        <Card title="Vue d’ensemble" action={<a href="#/overview">Ouvrir</a>}>
          <div className="row-buttons">
            <button type="button" className="button button-sm" onClick={() => goTo('overview', ['customize'])}>Personnaliser mes widgets</button>
            <button type="button" className="button button-sm" onClick={() => { saveLayout(defaultLayout()); setLayoutReset(true) }}>
              {layoutReset ? 'Widgets remis par défaut' : 'Remettre les widgets par défaut'}
            </button>
          </div>
        </Card>

        <Card anchor="startup" title="Démarrage et services">
          <ul className="settings-list">
            <AutostartRow />
            <Row label="Visite guidée" hint="Redis ce que tu fais avec ton PC, et revois les boutons utiles un par un.">
              <button type="button" className="button button-sm" onClick={() => showGuide({ view: 'ask' })}>Refaire la visite</button>
            </Row>
            <Row label="Discord, Twitch, Steam, IA" hint="Brancher ou changer tes services, étape par étape.">
              <a className="button button-sm" href="#/setup">Premier lancement</a>
            </Row>
          </ul>
        </Card>

        <TransferCard />

        <EditionCard />
        <Card anchor="privacy" title="Tes données restent chez toi">
          <p className="muted">Hune range tout sur ton PC, sans compte et sans publicité. Il ne contacte que les services que tu branches.</p>
          <a className="button button-sm" href="https://khoyez.me/hune/confidentialite.html" target="_blank" rel="noopener noreferrer">Voir le détail</a>
        </Card>

        <ReportCard />
      </div>

      {/* Le rangement du menu est gardé : il a son propre « Tout remettre par défaut » */}
      <p className="settings-reset">
        <button type="button" className="linklike" onClick={() => setPrefs({ ...defaultPrefs, families: prefs.families, names: prefs.names, moduleIcons: prefs.moduleIcons, hidden: prefs.hidden, footHidden: prefs.footHidden })}>Remettre l’affichage par défaut</button>
      </p>
    </>
  )
}

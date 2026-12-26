// Page Réglages : un menu de sections à gauche, les cartes de la section à droite. Les cartes qui
// viennent d'un module (IA, comptes, raccourcis…) sont les mêmes que sur sa page.
import { useRef, useState, type ComponentType, type KeyboardEvent } from 'react'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { IconArchive, IconBell, IconGear, IconHelp, IconKeyboard, IconLink, IconLookout, IconSliders, IconSun } from '../../components/icons'
import { LanguagePicker } from '../../components/LanguagePicker'
import { Card, PageHero } from '../../components/ui'
import { iconSizes, menuSpaces } from '../../components/menuChoices'
import { editMenu } from '../../components/menuEditing'
import { isLive, setAutostart, useAutostart, useBrief, useEditor, useGaming, useSecurity } from '../../core/api'
import { goTo } from '../../core/goto'
import { defaultPrefs, setPrefs, usePrefs } from '../../core/prefs'
import { BriefSettingsForm } from '../brief/BriefSettingsForm'
import { Folders } from '../editor/Folders'
import { AISettingsCard } from '../gaming/AISettingsCard'
import { openNews } from '../news/news'
import { defaultBoard, saveBoard } from '../overview/layout'
import { PanelCard } from '../panel/PanelCard'
import { AlertsCard } from '../security/AlertsCard'
import { ElevateButton } from '../security/ElevateButton'
import { showGuide } from '../setup/guide'
import { PopupsCard } from '../notices/PopupsCard'
import { RemindersCard } from '../reminders/RemindersCard'
import { PhoneCard } from '../phone/PhoneCard'
import { ReportCard } from '../report/ReportCard'
import { ShortcutsPanel } from '../stream/ShortcutsPanel'
import { TransferCard } from '../transfer/TransferCard'
import { VoiceCard } from '../voice/VoiceCard'
import { AccountsSection } from './AccountsSection'
import { ColorsCard } from './ColorsCard'
import { Choice, Row } from './fields'
import { settingsArt } from './art'
import { keepSection, lastSection, sections, type SectionId } from './sections'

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

/** Relancer Hune en administrateur : le même bouton que dans HUNE Security. */
function AdminRow() {
  const { reports, error } = useSecurity(60_000)
  const report = Object.values(reports)[0]
  const label = 'Mode administrateur'
  if (!isLive || (report && !report.elevated && !report.canElevate)) return <Row label={label} hint="Se règle dans l’application Hune, sur un PC Windows.">{null}</Row>
  if (!report) return <Row label={label} hint={error ?? 'Lecture du réglage…'}>{null}</Row>
  return (
    <Row label={label} hint="Pour voir qui tente de se connecter à ton PC, et les FPS de tes jeux. À refaire à chaque lancement de Hune.">
      {report.elevated ? <span className="muted">Activé</span> : <ElevateButton />}
    </Row>
  )
}

function General() {
  return (
    <Card anchor="general" title="Langue et démarrage">
      <ul className="settings-list">
        <Row label="Langue" hint="Hune se recharge dans la langue choisie.">
          <LanguagePicker />
        </Row>
        <AutostartRow />
        <AdminRow />
      </ul>
    </Card>
  )
}

function Look() {
  const prefs = usePrefs()
  return (
    <>
      <ColorsCard />
      <Card anchor="comfort" title="Confort">
        <ul className="settings-list">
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
      {/* Le rangement du menu est gardé : il a son propre « Tout remettre par défaut » */}
      <p className="settings-reset">
        <button type="button" className="linklike" onClick={() => setPrefs({ ...defaultPrefs, families: prefs.families, names: prefs.names, moduleIcons: prefs.moduleIcons, hidden: prefs.hidden, footHidden: prefs.footHidden })}>Remettre l’affichage par défaut</button>
      </p>
    </>
  )
}

function MenuAndHome() {
  const prefs = usePrefs()
  const [layoutReset, setLayoutReset] = useState(false)
  return (
    <>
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
      <Card anchor="home-page" title="Vue d’ensemble" action={<a href="#/overview">Ouvrir</a>}>
        <div className="row-buttons">
          <button type="button" className="button button-sm" onClick={() => goTo('overview', ['customize'])}>Personnaliser ma page</button>
          <button type="button" className="button button-sm" onClick={() => { saveBoard(defaultBoard()); setLayoutReset(true) }}>
            {layoutReset ? 'Blocs remis par défaut' : 'Remettre les blocs par défaut'}
          </button>
        </div>
      </Card>
    </>
  )
}

function Notifications() {
  const { data, reload } = useBrief()
  return (
    <>
      <RemindersCard settings />
      <PopupsCard />
      <PhoneCard />
      <AlertsCard discordOnly />
      <Card title="Brief du matin" action={<button type="button" className="linklike" onClick={() => goTo('overview', ['brief'])}>Le lire</button>}>
        {!isLive ? <p className="muted small">Se règle dans l’application Hune, sur ton PC.</p>
          : data ? <BriefSettingsForm s={data.settings} onSaved={reload} /> : <p className="muted small">Lecture des réglages…</p>}
      </Card>
    </>
  )
}

function Intelligence() {
  const { data, reload } = useGaming()
  return (
    <>
      {data ? <AISettingsCard s={data.settings} onSaved={reload} /> : <Card anchor="ai" title="Ton IA"><p className="muted small">Lecture des réglages…</p></Card>}
      <VoiceCard />
    </>
  )
}

function Keys() {
  return (
    <>
      <ShortcutsPanel />
      <PanelCard />
    </>
  )
}

function Data() {
  const { data, reload } = useEditor()
  return (
    <>
      <TransferCard />
      <Card anchor="editor-folders" title="Dossiers de tes vidéos">
        {!isLive ? <p className="muted small">Se règle dans l’application Hune, sur ton PC.</p>
          : data ? <Folders data={data} onSaved={reload} /> : <p className="muted small">Lecture des réglages…</p>}
      </Card>
    </>
  )
}

function HelpSection() {
  return (
    <>
      <Card anchor="tour" title="Découvrir Hune">
        <ul className="settings-list">
          <Row label="Visite guidée" hint="Redis ce que tu fais avec ton PC, et revois les boutons utiles un par un.">
            <button type="button" className="button button-sm" onClick={() => showGuide({ view: 'ask' })}>Refaire la visite</button>
          </Row>
          <Row label="L’Assistant" hint="Tout ce que tu peux lui demander, exemple par exemple.">
            <button type="button" className="button button-sm" onClick={() => showGuide({ view: 'assistant' })}>Voir la visite</button>
          </Row>
          <Row label="Nouveautés" hint="Ce que les dernières versions ont apporté, et les mises à jour.">
            <button type="button" className="button button-sm" onClick={openNews}>Voir</button>
          </Row>
          <Row label="Premier lancement" hint="Brancher ou changer tes services, étape par étape.">
            <a className="button button-sm" href="#/setup">Ouvrir</a>
          </Row>
        </ul>
      </Card>
      <ReportCard />
    </>
  )
}

const views: Record<SectionId, { icon: ComponentType; view: ComponentType }> = {
  general: { icon: IconGear, view: General },
  look: { icon: IconSun, view: Look },
  menu: { icon: IconSliders, view: MenuAndHome },
  alerts: { icon: IconBell, view: Notifications },
  ai: { icon: IconLookout, view: Intelligence },
  accounts: { icon: IconLink, view: AccountsSection },
  keys: { icon: IconKeyboard, view: Keys },
  data: { icon: IconArchive, view: Data },
  help: { icon: IconHelp, view: HelpSection },
}

export function SettingsPage() {
  const [current, setCurrent] = useState<SectionId>(lastSection)
  // Une section n'est lue qu'à sa première ouverture, puis reste en place : un texte commencé n'est pas perdu.
  const [opened, setOpened] = useState<SectionId[]>([current])
  const nav = useRef<HTMLDivElement>(null)

  function open(id: SectionId) {
    setCurrent(id)
    setOpened((all) => (all.includes(id) ? all : [...all, id]))
    keepSection(id)
  }

  // Flèches, Début et Fin, comme pour les autres onglets de Hune
  function onKeyDown(e: KeyboardEvent) {
    const i = sections.findIndex((s) => s.id === current)
    const n = sections.length
    const next = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i - 1 + n) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    open(sections[next].id)
    nav.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus()
  }

  return (
    <>
      <AsciiBackdrop art={settingsArt} />
      <PageHero title="Réglages" intro="Tout ce qui se règle dans Hune, au même endroit." />

      <div className="settings-page">
        <div className="settings-layout">
          <div ref={nav} className="settings-nav" role="tablist" aria-orientation="vertical" aria-label="Sections des réglages" onKeyDown={onKeyDown}>
            {sections.map((s) => {
              const Icon = views[s.id].icon
              return (
                <button key={s.id} id={`tab-${s.id}`} type="button" role="tab" data-opens={s.opens.join(' ')}
                  aria-selected={s.id === current} aria-controls={`panel-${s.id}`} tabIndex={s.id === current ? 0 : -1}
                  onClick={() => { open(s.id); window.scrollTo(0, 0) }}>
                  <Icon />{s.label}
                </button>
              )
            })}
          </div>
          <div>
            {sections.map((s) => {
              const View = views[s.id].view
              return (
                <div key={s.id} id={`panel-${s.id}`} className="settings-panel" role="tabpanel" aria-labelledby={`tab-${s.id}`} hidden={s.id !== current}>
                  {opened.includes(s.id) && <View />}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </>
  )
}

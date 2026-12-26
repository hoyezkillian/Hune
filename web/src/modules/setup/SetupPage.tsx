import { useEffect, useState, type ReactNode } from 'react'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Help } from '../../components/Help'
import { Card, PageHero } from '../../components/ui'
import { getAlertSettings, isLive, useGaming, useSecurity, useSystem, useTwitch } from '../../core/api'
import { mark } from '../../core/format'
import { goTo } from '../../core/goto'
import { AISettingsCard } from '../gaming/AISettingsCard'
import { GamingSettingsCard } from '../gaming/GamingSettingsCard'
import { PhoneCard } from '../phone/PhoneCard'
import { AlertsCard } from '../security/AlertsCard'
import { ElevateButton } from '../security/ElevateButton'
import { TwitchSetup } from '../stream/TwitchSetup'
import { setupArt } from './art'
import { showGuide } from './guide'
import { isDone, markSetupSeen, order, progress, type SetupStatus, type StepId } from './steps'

// Assistant de premier lancement : un seul endroit pour tout brancher, étape par étape.
// Il réutilise les cartes de réglage des modules : rien n'est dupliqué, et chaque
// réglage reste aussi modifiable depuis la page de son module.

const titles: Record<StepId, string> = {
  welcome: 'Bienvenue',
  admin: 'Mode administrateur',
  discord: 'Alertes',
  twitch: 'Chaîne Twitch',
  gaming: 'Steam et IA',
  done: 'C’est prêt',
}

export function SetupPage() {
  const [step, setStep] = useState<StepId>('welcome')
  const { machines } = useSystem(10_000)
  const { reports } = useSecurity(10_000)
  const twitch = useTwitch(0)
  const gaming = useGaming(0)
  const [discord, setDiscord] = useState<boolean | null>(isLive ? null : false)

  // L'assistant compte comme « vu » dès qu'on l'ouvre : il ne reviendra pas tout seul.
  useEffect(() => markSetupSeen(), [])

  // Relire l'état des alertes à chaque changement d'étape (on vient peut-être de le régler).
  useEffect(() => {
    if (!isLive) return
    getAlertSettings().then((a) => setDiscord(Boolean(a?.phoneConfigured || a?.discordConfigured))).catch(() => setDiscord(null))
  }, [step])

  const report = Object.values(reports)[0]
  const status: SetupStatus = {
    admin: report ? report.elevated : null,
    adminSupported: machines.length === 0 || /windows/i.test(machines[0].os),
    discord,
    twitch: twitch.data ? twitch.data.configured : null,
    steam: gaming.data ? gaming.data.steam.found : null,
    ai: gaming.data ? gaming.data.settings.aiReady : null,
  }
  const p = progress(status)
  const i = order.indexOf(step)
  const go = (d: number) => setStep(order[Math.min(order.length - 1, Math.max(0, i + d))])

  return (
    <>
      <AsciiBackdrop art={setupArt} />
      <PageHero
        title="Premier lancement"
        intro="Quelques minutes pour un Hune à ta mesure. Tout est facultatif."
        aside={<span className="pill">{p.done} / {p.total} réglée{mark(p.done)}</span>}
      />

      <div className="setup">
        <nav aria-label="Étapes" className="setup-nav">
          <ol>
            {order.map((id, n) => {
              const done = isDone(id, status)
              return (
                <li key={id}>
                  <button type="button" aria-current={id === step ? 'step' : undefined} onClick={() => setStep(id)}>
                    <span className="setup-num">{n + 1}</span>
                    <span>{titles[id]}</span>
                    {done === true && <span className="setup-check" aria-label="réglé">✓</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <div className="setup-body">
          <StepContent step={step} status={status} twitch={twitch} gaming={gaming} />
          <div className="setup-actions">
            {i > 0 && <button type="button" className="button button-sm" onClick={() => go(-1)}>Retour</button>}
            {step === 'done'
              ? <a className="button button-primary button-sm" href="#/overview">Ouvrir Hune</a>
              : <button type="button" className="button button-primary button-sm" onClick={() => go(1)}>{step === 'welcome' ? 'Commencer' : 'Suivant'}</button>}
          </div>
        </div>
      </div>
    </>
  )
}

function StepContent({ step, status, twitch, gaming }: {
  step: StepId
  status: SetupStatus
  twitch: ReturnType<typeof useTwitch>
  gaming: ReturnType<typeof useGaming>
}) {
  switch (step) {
    case 'welcome':
      return (
        <Card title="Ce que fait Hune">
          <ul className="setup-list">
            <li><b>Assistant</b> : fait ce que tu lui demandes, à l’écrit ou au micro, et te rappelle tout à l’heure dite.</li>
            <li><b>Tout ranger</b> : ferme ce qui traîne, et le rouvre quand tu veux.</li>
            <li><b>Mon PC</b> : trouve ce qui le ralentit et fait de la place.</li>
            <li><b>HUNE Security</b> : repère les arnaques et les risques sur ton PC.</li>
            <li><b>HUNE Network</b> : montre ce qui le fatigue, à côté de ton serveur si tu en as un, et met tes dossiers à l’abri.</li>
            <li><b>Modes</b> : prépare ton PC en un clic, pour jouer ou travailler.</li>
            <li><b>Outils</b> : allège, convertit et assemble tes fichiers.</li>
            <li><b>HUNE Gaming</b> : trouve le bon jeu pour ce soir, t’aide quand tu bloques et s’affiche par-dessus ta partie.</li>
            <li><b>HUNE Studio</b> : toute ta régie Twitch sur un seul écran : scènes OBS, chat en bulles, contour de ta caméra, compteur de boss et de morts.</li>
            <li><b>HUNE Editor</b> : transforme tes lives en vidéos pour YouTube et TikTok.</li>
          </ul>
          <p><button type="button" className="button button-sm" onClick={() => showGuide({ view: 'ask' })}>Faire la visite guidée</button></p>
          <p className="muted small">Tes mots de passe et tes codes restent sur ton PC.</p>
          <p className="small">Tu as déjà Hune ailleurs ? <button type="button" className="linklike" onClick={() => goTo('settings', ['transfer'])}>Retrouver mes réglages</button></p>
        </Card>
      )
    case 'admin':
      return (
        <Card title="Voir qui tente de se connecter">
          {!status.adminSupported ? (
            <p>Rien à faire ici.</p>
          ) : status.admin ? (
            <p>C’est déjà réglé.</p>
          ) : (
            <>
              <p>Windows ne le montre qu’à l’administrateur. Un clic suffit.</p>
              <ElevateButton />
            </>
          )}
        </Card>
      )
    case 'discord':
      return (
        <>
          <Explain>Un message sur ton téléphone si ton PC a un problème : connexion suspecte, disque plein, sauvegarde ratée.</Explain>
          <PhoneCard />
          <AlertsCard discordOnly />
        </>
      )
    case 'twitch':
      if (!twitch.data) return <Loading />
      return <TwitchSetup channel={twitch.data.channel} clientHint={twitch.data.clientHint} onSaved={twitch.reload} />
    case 'gaming':
      if (!gaming.data) return <Loading />
      return (
        <>
          <Explain>
            {gaming.data.steam.found
              ? <>Steam est trouvé, tes jeux s’affichent déjà.</>
              : <>Steam est introuvable sur ce PC. Tu peux relier ton compte ci-dessous.</>}{' '}
            Le reste est un bonus. L’IA, elle, écrit tes tutos. <Help term="localAi" />
          </Explain>
          <AISettingsCard s={gaming.data.settings} onSaved={gaming.reload} />
          <GamingSettingsCard s={gaming.data.settings} onSaved={gaming.reload} />
        </>
      )
    case 'done':
      return (
        <Card title="Tout est en place">
          <p>Tu peux revenir ici quand tu veux : « Premier lancement », dans la barre du haut.</p>
          <p className="muted small">Hune continue de veiller tant que son icône est présente près de l’horloge.</p>
        </Card>
      )
  }
}

const Explain = ({ children }: { children: ReactNode }) => <p className="setup-explain">{children}</p>
const Loading = () => <p className="empty">{isLive ? 'Lecture des réglages…' : 'Démo : les réglages se font dans l’application.'}</p>

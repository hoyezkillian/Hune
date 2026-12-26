import { useEffect, useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { hasSession, isLive, needsLogin } from './core/api'
import { PanelColors } from './modules/panel/PanelColors'
import { PanelPage } from './modules/panel/PanelPage'
import { PhonePage } from './modules/phone/PhonePage'
import { topicFromHash } from './modules/phone/link'
import { LoginPage } from './modules/login/LoginPage'
import { TidyPage } from './modules/tidy/TidyPage'
import { AssistantPage } from './modules/assistant/AssistantPage'
import { CarePage } from './modules/care/CarePage'
import { HomePage } from './modules/home/HomePage'
import { LandingScreen } from './modules/landing/LandingScreen'
import { landingTitle } from './modules/landing/title'
import { OverviewPage } from './modules/overview/OverviewPage'
import { SecurityPage } from './modules/security/SecurityPage'
import { GamingPage } from './modules/gaming/GamingPage'
import { StreamPage } from './modules/stream/StreamPage'
import { EditorPage } from './modules/editor/EditorPage'
import { Popups } from './modules/notices/Popups'
import { MiniLive } from './modules/stream/MiniLive'
import { ModesPage } from './modules/modes/ModesPage'
import { ToolsPage } from './modules/tools/ToolsPage'
import { SetupPage } from './modules/setup/SetupPage'
import { SettingsPage } from './modules/settings/SettingsPage'
import { FirstRun } from './modules/setup/FirstRun'
import { SearchDialog } from './modules/search/SearchDialog'
import { TopBar } from './components/TopBar'
import { Splash } from './components/Splash'

export type Route = 'landing' | 'overview' | 'assistant' | 'security' | 'home' | 'tidy' | 'care' | 'stream' | 'gaming' | 'editor' | 'modes' | 'tools' | 'setup' | 'settings'
const routes: Route[] = ['overview', 'assistant', 'security', 'home', 'tidy', 'care', 'stream', 'gaming', 'editor', 'modes', 'tools', 'setup', 'settings']

// Navigation par "hash" (#/security) : fonctionne sur GitHub Pages sans configuration serveur.
// Sans hash : page d'accueil sur le site public, dashboard directement dans l'application (.exe).
function readRoute(): Route {
  const r = window.location.hash.replace('#/', '') as Route
  if (routes.includes(r)) return r
  return isLive ? 'overview' : 'landing'
}

export default function App() {
  // Page ouverte sur le téléphone par le QR code des alertes : elle n'a besoin de rien d'autre.
  const topic = topicFromHash(window.location.hash)
  // Mode mot de passe : on vérifie la session avant d'afficher quoi que ce soit.
  const [session, setSession] = useState<'checking' | 'in' | 'out'>(needsLogin ? 'checking' : 'in')
  useEffect(() => {
    if (needsLogin) hasSession().then((ok) => setSession(ok ? 'in' : 'out')).catch(() => setSession('out'))
  }, [])
  if (topic) return <PhonePage topic={topic} />
  if (session === 'checking') return null
  if (session === 'out') return <LoginPage onDone={() => setSession('in')} />
  if (window.location.hash.startsWith('#/panel')) return <PanelPage chatOnly={window.location.hash === '#/panel/chat'} /> // dans la fenêtre par-dessus le jeu
  return <Dashboard />
}

const pageLabel: Record<Route, string> = {
  landing: 'Accueil', overview: 'Vue d’ensemble', assistant: 'Assistant', security: 'Security', home: 'Network', tidy: 'Tout ranger', care: 'Mon PC',
  stream: 'Studio', gaming: 'Gaming', editor: 'Editor', modes: 'Modes', tools: 'Outils', setup: 'Premier lancement', settings: 'Réglages',
}

function Dashboard() {
  const [route, setRoute] = useState<Route>(readRoute)
  useEffect(() => {
    const onHash = () => {
      // les ancres de la page d'accueil (#installer…) ne changent pas de page
      if (!window.location.hash.startsWith('#/') && window.location.hash !== '') return
      setRoute(readRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  // Titre de l'onglet (et de la fenêtre de l'appli installée) : « Sécurité · Hune »
  useEffect(() => {
    document.title = route === 'landing' ? landingTitle : `${pageLabel[route]} · Hune`
  }, [route])

  if (route === 'landing') {
    return (
      <>
        <Splash />
        <LandingScreen />
      </>
    )
  }

  return (
    <div className="app">
      <Splash />
      <a className="skip-link" href="#contenu">Aller au contenu</a>
      <TopBar current={route} />
      <Sidebar current={route} />
      <main id="contenu" className="app-main" key={route} data-route={route}>
        <div className="app-inner">
          {route === 'overview' && <OverviewPage />}
          {route === 'assistant' && <AssistantPage />}
          {route === 'security' && <SecurityPage />}
          {route === 'home' && <HomePage />}
          {route === 'tidy' && <TidyPage />}
          {route === 'care' && <CarePage />}
          {route === 'stream' && <StreamPage />}
          {route === 'gaming' && <GamingPage />}
          {route === 'editor' && <EditorPage />}
          {route === 'modes' && <ModesPage />}
          {route === 'tools' && <ToolsPage />}
          {route === 'setup' && <SetupPage />}
          {route === 'settings' && <SettingsPage />}
        </div>
      </main>
      <MiniLive />
      <Popups route={route} />
      <SearchDialog />
      <FirstRun route={route} />
      <PanelColors />
    </div>
  )
}

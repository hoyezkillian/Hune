// L'écran d'accueil public complet : en-tête, page et bas de page.
// Aussi rendu en HTML au build du site (site/prerender.ts), pour les moteurs de recherche.
import { LandingHeader } from '../../components/LandingHeader'
import { LandingPage } from './LandingPage'

export function LandingScreen() {
  return (
    <>
      <a className="skip-link" href="#contenu">Aller au contenu</a>
      <LandingHeader />
      <main id="contenu" className="landing">
        <LandingPage />
      </main>
      <footer className="site-footer">
        <div className="wrap footer-inner">
          <span>Hune · open source · par Killian Hoyez</span>
          <nav>
            <a href="https://khoyez.me" target="_blank" rel="noopener noreferrer">khoyez.me ↗</a>
            <a href="https://github.com/hoyezkillian/hune" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
          </nav>
        </div>
      </footer>
    </>
  )
}

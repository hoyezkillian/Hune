// En-tête du site public : liens d'ancre + boutons « Tester » et « Ouvrir la démo », comme Hermes.
import { LanguagePicker } from './LanguagePicker'
import { IconGithub, IconMoon, IconSun } from './icons'
import { useTheme } from './theme'
import { logoUrl } from './logo'

export function LandingHeader() {
  const [theme, toggle] = useTheme()
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <a className="brand" href="#/">
          <img className="brand-mark" src={logoUrl} alt="" />Hune
        </a>
        <nav className="site-nav" aria-label="Sur cette page">
          <a href="#fonctionnalites" onClick={go('fonctionnalites')}>Fonctionnalités</a>
          <a href="#installer" onClick={go('installer')}>Installer</a>
          <a href="#feuille-de-route" onClick={go('feuille-de-route')}>Feuille de route</a>
          <a href="https://github.com/hoyezkillian/hune" target="_blank" rel="noopener noreferrer" className="with-icon"><IconGithub />GitHub</a>
        </nav>
        <div className="header-tools">
          <LanguagePicker short />
          <button className="icon-button" type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre'}>
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <a className="button button-sm" href="https://github.com/hoyezkillian/hune/releases/latest" target="_blank" rel="noopener noreferrer">Télécharger</a>
          <a className="button button-sm button-primary" href="#/overview">Ouvrir la démo</a>
        </div>
      </div>
    </header>
  )
}

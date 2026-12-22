// Barre latérale de l'outil (inspirée d'Hermes), aux couleurs du portfolio.
import type { ReactNode } from 'react'
import type { Route } from '../App'
import { isLive, logout, needsLogin } from '../core/api'
import { IconBolt, IconBroom, IconGear, IconGamepad, IconGrid, IconHome, IconLock, IconMoon, IconScissors, IconSearch, IconServer, IconShield, IconSliders, IconSun, IconTwitch } from './icons'
import { useTheme } from './theme'
import { InstallButton } from './InstallButton'
import { UpdateButton } from './UpdateButton'
import { logoUrl } from './logo'
import { openSearch, shortcutLabel } from '../modules/search/openSearch'

// sub : quelques mots pour comprendre le module sans l'ouvrir
const items: { route: Route; label: string; sub: string; icon: ReactNode; soon?: boolean }[] = [
  { route: 'overview', label: 'Vue d’ensemble', sub: 'Ton résumé du jour', icon: <IconGrid /> },
  { route: 'modes', label: 'Modes', sub: 'Jeu, travail, soirée', icon: <IconBolt /> },
  { route: 'security', label: 'Security', sub: 'Ton PC est-il protégé ?', icon: <IconShield /> },
  { route: 'home', label: 'Network', sub: 'Vitesse, sauvegardes', icon: <IconServer /> },
  { route: 'care', label: 'Mon PC', sub: 'Nettoyer, accélérer', icon: <IconBroom /> },
  { route: 'stream', label: 'Studio', sub: 'Tes lives Twitch', icon: <IconTwitch /> },
  { route: 'gaming', label: 'Gaming', sub: 'Tes jeux, tes tutos', icon: <IconGamepad /> },
  { route: 'editor', label: 'Editor', sub: 'Monter tes vidéos', icon: <IconScissors /> },
]

export function Sidebar({ current }: { current: Route }) {
  const [theme, toggle] = useTheme()
  return (
    <aside className="sidebar">
      <a className="side-brand" href={isLive ? '#/overview' : '#/'}>
        <img className="brand-mark" src={logoUrl} alt="" />
        <span>Hune</span>
      </a>
      <button type="button" className="side-search" onClick={openSearch} aria-label="Rechercher" aria-haspopup="dialog">
        <IconSearch />
        <span>Rechercher</span>
        <span className="kbd">{shortcutLabel}</span>
      </button>
      <nav aria-label="Modules">
        <p className="side-title">Modules</p>
        <ul>
          {items.map((it) => (
            <li key={it.route}>
              <a href={`#/${it.route}`} aria-current={current === it.route ? 'page' : undefined} title={`${it.label} : ${it.sub}`}>
                <span className="nav-icon">{it.icon}</span>
                <span className="nav-text">
                  <span className="nav-label">{it.label}</span>
                  <span className="nav-sub">{it.sub}</span>
                </span>
                {it.soon && <span className="kbd">bientôt</span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="side-foot">
        <UpdateButton />
        <div className="side-bottom">
          {!isLive && (
            <a className="side-link" href="#/">
              <IconHome />
              <span>Accueil</span>
            </a>
          )}
          <InstallButton />
          <a className="side-link" href="#/setup" aria-current={current === 'setup' ? 'page' : undefined}>
            <IconSliders />
            <span>Premier lancement</span>
          </a>
          <a className="side-link" href="#/settings" aria-current={current === 'settings' ? 'page' : undefined}>
            <IconGear />
            <span>Réglages</span>
          </a>
          <button className="side-link" type="button" onClick={toggle}>
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
            <span>{theme === 'dark' ? 'Thème clair' : 'Thème sombre'}</span>
          </button>
          {needsLogin && (
            <button className="side-link" type="button" onClick={logout}>
              <IconLock />
              <span>Se déconnecter</span>
            </button>
          )}
          <p className="side-mode">
            <span className={`status-dot ${isLive ? '' : 'is-demo'}`} aria-hidden />
            {isLive ? 'Hune veille sur ce PC' : 'Démo · données fictives'}
          </p>
        </div>
      </div>
    </aside>
  )
}

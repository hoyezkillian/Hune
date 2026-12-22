// Barre latérale de l'outil (inspirée d'Hermes), aux couleurs du portfolio.
import type { ReactNode } from 'react'
import type { Route } from '../App'
import { isLive, logout, needsLogin } from '../core/api'
import { overviewItem, visibleGroups } from '../core/modules'
import { usePrefs } from '../core/prefs'
import { IconGear, IconHome, IconLock, IconMoon, IconSearch, IconSliders, IconSun } from './icons'
import { useTheme } from './theme'
import { InstallButton } from './InstallButton'
import { UpdateButton } from './UpdateButton'
import { logoUrl } from './logo'
import { openSearch, shortcutLabel } from '../modules/search/openSearch'

function NavItem({ id, label, sub, icon, current }: { id: Route; label: string; sub: string; icon: ReactNode; current: Route }) {
  return (
    <li>
      <a href={`#/${id}`} aria-current={current === id ? 'page' : undefined} title={`${label} : ${sub}`}>
        <span className="nav-icon">{icon}</span>
        <span className="nav-text">
          <span className="nav-label">{label}</span>
          <span className="nav-sub">{sub}</span>
        </span>
      </a>
    </li>
  )
}

export function Sidebar({ current }: { current: Route }) {
  const [theme, toggle] = useTheme()
  const { hidden } = usePrefs()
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
        <ul><NavItem {...overviewItem} current={current} /></ul>
        {visibleGroups(hidden).map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <p className="side-title" aria-hidden>{g.title}</p>
            <ul>{g.modules.map((m) => <NavItem key={m.id} id={m.id} label={m.label} sub={m.sub} icon={m.icon} current={current} />)}</ul>
          </div>
        ))}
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

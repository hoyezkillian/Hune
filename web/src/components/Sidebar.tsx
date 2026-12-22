// Barre latérale de l'outil (inspirée d'Hermes), aux couleurs du portfolio.
import { useState, type ReactNode } from 'react'
import type { Route } from '../App'
import { isLive, logout, needsLogin } from '../core/api'
import { moduleGroups, overviewItem, visibleGroups } from '../core/modules'
import { usePrefs } from '../core/prefs'
import { IconChevron, IconGear, IconHome, IconLock, IconMoon, IconSearch, IconSliders, IconSun } from './icons'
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

const FAMILY_KEY = 'hune-menu-family'

/**
 * La famille dépliée du menu : une seule à la fois. Changer de page ouvre la famille du
 * module affiché ; ailleurs (vue d'ensemble, réglages), la dernière ouverte le reste.
 */
function useOpenFamily(current: Route): [string, (title: string) => void] {
  const familyOf = (route: Route) => moduleGroups.find((g) => g.modules.some((m) => m.id === route))?.title
  const [open, setOpen] = useState(() => {
    try {
      return familyOf(current) ?? localStorage.getItem(FAMILY_KEY) ?? moduleGroups[0].title
    } catch {
      return familyOf(current) ?? moduleGroups[0].title
    }
  })
  const [route, setRoute] = useState(current)
  const change = (title: string) => {
    setOpen(title)
    try { localStorage.setItem(FAMILY_KEY, title) } catch { /* navigation privée */ }
  }
  if (route !== current) {
    setRoute(current)
    const family = familyOf(current)
    if (family && family !== open) change(family)
  }
  return [open, (title) => change(title === open ? '' : title)]
}

export function Sidebar({ current }: { current: Route }) {
  const [theme, toggle] = useTheme()
  const { hidden } = usePrefs()
  const groups = visibleGroups(hidden)
  const [open, toggleFamily] = useOpenFamily(current)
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
        {groups.map((g) => {
          const isOpen = open === g.title
          return (
            <div key={g.title} className={`side-family ${isOpen ? 'is-open' : ''}`} role="group" aria-label={g.title}>
              <button type="button" aria-expanded={isOpen} onClick={() => toggleFamily(g.title)}>
                <span>{g.title}</span>
                <IconChevron />
              </button>
              <ul>{g.modules.map((m) => <NavItem key={m.id} id={m.id} label={m.label} sub={m.sub} icon={m.icon} current={current} />)}</ul>
            </div>
          )
        })}
      </nav>

      <div className="side-foot">
        <UpdateButton />
        <div className="side-bottom">
          {!isLive && (
            <a className="side-link" href="#/" title="Accueil">
              <IconHome />
              <span>Accueil</span>
            </a>
          )}
          <InstallButton />
          <a className="side-link" href="#/setup" title="Premier lancement" aria-current={current === 'setup' ? 'page' : undefined}>
            <IconSliders />
            <span>Premier lancement</span>
          </a>
          <a className="side-link" href="#/settings" title="Réglages" aria-current={current === 'settings' ? 'page' : undefined}>
            <IconGear />
            <span>Réglages</span>
          </a>
          <button className="side-link" type="button" title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'} onClick={toggle}>
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
            <span>{theme === 'dark' ? 'Thème clair' : 'Thème sombre'}</span>
          </button>
          {needsLogin && (
            <button className="side-link" type="button" title="Se déconnecter" onClick={logout}>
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

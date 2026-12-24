// Barre latérale de l'outil (inspirée d'Hermes), aux couleurs du portfolio.
import { useEffect, useState, type ReactNode } from 'react'
import type { Route } from '../App'
import { isLive, logout, needsLogin } from '../core/api'
import { moduleGroups, overviewItem, visibleGroups } from '../core/modules'
import { setPrefs, usePrefs } from '../core/prefs'
import { IconChevron, IconGear, IconHome, IconLock, IconMenuHide, IconMenuShow, IconMoon, IconSearch, IconSliders, IconSun } from './icons'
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

const FAMILIES_KEY = 'hune-menu-families'

function savedFamilies(): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(FAMILIES_KEY) ?? '')
    if (Array.isArray(data)) return data.filter((t): t is string => typeof t === 'string')
  } catch { /* rien d'enregistré, ou illisible */ }
  return [moduleGroups[0].title]
}

/**
 * Les familles dépliées du menu. Chacune s'ouvre et se ferme sans toucher aux autres, et le
 * choix est gardé. Changer de page ouvre aussi la famille du module affiché.
 */
function useOpenFamilies(current: Route): [string[], (title: string) => void] {
  const withCurrent = (list: string[]) => {
    const family = moduleGroups.find((g) => g.modules.some((m) => m.id === current))?.title
    return family && !list.includes(family) ? [...list, family] : list
  }
  const [open, setOpen] = useState(() => withCurrent(savedFamilies()))
  const [route, setRoute] = useState(current)
  if (route !== current) {
    setRoute(current)
    setOpen(withCurrent(open))
  }
  useEffect(() => {
    try { localStorage.setItem(FAMILIES_KEY, JSON.stringify(open)) } catch { /* navigation privée */ }
  }, [open])
  return [open, (title) => setOpen(open.includes(title) ? open.filter((t) => t !== title) : [...open, title])]
}

/** Range ou réaffiche le menu ; le clavier passe sur la flèche qui fait l'inverse. */
function toggleMenu(menu: boolean) {
  setPrefs({ menu })
  requestAnimationFrame(() => document.getElementById(menu ? 'menu-hide' : 'menu-show')?.focus({ preventScroll: true }))
}

/** La flèche qui reste à l'écran quand le menu est rangé (cachée par index.css sinon) */
export const MenuShowButton = () => (
  <button id="menu-show" type="button" className="icon-button menu-toggle menu-show" aria-label="Afficher le menu" title="Afficher le menu" onClick={() => toggleMenu(true)}><IconMenuShow /></button>
)

export function Sidebar({ current }: { current: Route }) {
  const [theme, toggle] = useTheme()
  const { hidden } = usePrefs()
  const groups = visibleGroups(hidden)
  const [open, toggleFamily] = useOpenFamilies(current)
  return (
    <aside className="sidebar">
      <div className="side-top">
        <a className="side-brand" href={isLive ? '#/overview' : '#/'}>
          <img className="brand-mark" src={logoUrl} alt="" />
          <span>Hune</span>
        </a>
        <button id="menu-hide" type="button" className="icon-button menu-toggle" aria-label="Cacher le menu" title="Cacher le menu" onClick={() => toggleMenu(false)}><IconMenuHide /></button>
      </div>
      <button type="button" className="side-search" onClick={openSearch} aria-label="Rechercher" aria-haspopup="dialog">
        <IconSearch />
        <span>Rechercher</span>
        <span className="kbd">{shortcutLabel}</span>
      </button>
      <nav aria-label="Modules">
        <ul><NavItem {...overviewItem} current={current} /></ul>
        {groups.map((g) => {
          const isOpen = open.includes(g.title)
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

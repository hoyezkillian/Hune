// Barre latérale de l'outil (inspirée d'Hermes), aux couleurs du portfolio.
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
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
  const { menu } = usePrefs()
  return (
    <li>
      <a href={`#/${id}`} aria-current={current === id ? 'page' : undefined} title={menu ? `${label} : ${sub}` : undefined}>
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

/** Menu réduit à ses icônes : le nom de celle qu'on survole (ou qu'on atteint au clavier) s'affiche à côté. */
function useIconNames(rail: boolean) {
  const [tip, setTip] = useState<{ text: string; top: number } | null>(null)
  const show = (e: SyntheticEvent) => {
    const el = (e.target as HTMLElement).closest('a, button')
    const text = el && (el.getAttribute('aria-label') ?? (el.querySelector('.nav-label') ?? el.querySelector('span'))?.textContent)
    if (!rail || !el || !text) return setTip(null)
    const r = el.getBoundingClientRect()
    setTip({ text, top: r.top + r.height / 2 })
  }
  const hide = () => setTip(null)
  return { tip: rail ? tip : null, on: { onMouseOver: show, onFocus: show, onMouseLeave: hide, onBlur: hide, onClick: hide, onScroll: hide } }
}

export function Sidebar({ current }: { current: Route }) {
  const [theme, toggle] = useTheme()
  const { hidden, menu } = usePrefs()
  const { tip, on } = useIconNames(!menu)
  const groups = visibleGroups(hidden)
  const [open, toggleFamily] = useOpenFamilies(current)
  return (
    <aside className="sidebar" {...on}>
      <div className="side-top">
        <a className="side-brand" href={isLive ? '#/overview' : '#/'}>
          <img className="brand-mark" src={logoUrl} alt="" />
          <span>Hune</span>
        </a>
        <button type="button" className="icon-button menu-toggle" aria-label={menu ? 'Réduire le menu' : 'Agrandir le menu'} aria-expanded={menu} onClick={() => setPrefs({ menu: !menu })}>
          {menu ? <IconMenuHide /> : <IconMenuShow />}
        </button>
      </div>
      <button type="button" className="side-search" onClick={openSearch} aria-label="Demander ou chercher" aria-haspopup="dialog">
        <IconSearch />
        <span>Demander</span>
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
      {tip && <span className="menu-tip" style={{ top: tip.top }} aria-hidden>{tip.text}</span>}
    </aside>
  )
}

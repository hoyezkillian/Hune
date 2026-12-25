// Barre latérale de l'outil (inspirée d'Hermes), aux couleurs du portfolio.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import type { Route } from '../App'
import { isLive, logout, needsLogin } from '../core/api'
import { defaultFamilies, type Family } from '../core/menu'
import { overviewItem, visibleGroups } from '../core/modules'
import { setPrefs, usePrefs } from '../core/prefs'
import { IconChevron, IconGear, IconHome, IconLock, IconMenuHide, IconMenuShow, IconMoon, IconPencil, IconSearch, IconSliders, IconSun } from './icons'
import { MenuEdge, MenuEditor } from './MenuEditor'
import { editMenu, useMenuEditing } from './menuEditing'
import { useTheme } from './theme'
import './sidebar.css'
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
    // Avant, une famille était notée par son titre : on la retrouve par son identifiant.
    if (Array.isArray(data)) return data.filter((t): t is string => typeof t === 'string').map((t) => defaultFamilies.find((f) => f.title === t)?.id ?? t)
  } catch { /* rien d'enregistré, ou illisible */ }
  return [defaultFamilies[0].id]
}

/** Un groupe créé par la personne (« own-1 ») est ouvert d'office : le noter dans la liste le ferme. */
const isUnfolded = (list: string[], id: string) => list.includes(id) !== id.startsWith('own-')
const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((f) => f !== id) : [...list, id])

/**
 * Les familles dépliées du menu. Chacune s'ouvre et se ferme sans toucher aux autres, et le
 * choix est gardé. Changer de page ouvre aussi la famille du module affiché.
 */
function useOpenFamilies(current: Route, families: Family[]): [string[], (id: string) => void] {
  const withCurrent = (list: string[]) => {
    const family = families.find((f) => f.modules.some((m) => m === current))?.id
    return family && !isUnfolded(list, family) ? flip(list, family) : list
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
  return [open, (id) => setOpen(flip(open, id))]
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
  const prefs = usePrefs()
  const { menu, footHidden } = prefs
  const editing = useMenuEditing()
  const { tip, on } = useIconNames(!menu)
  const groups = visibleGroups(prefs)
  const [open, toggleFamily] = useOpenFamilies(current, prefs.families)
  const navRef = useRef<HTMLElement>(null)
  // Fenêtre basse : la liste défile, la page affichée reste visible dedans.
  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const show = () => {
      const item = nav.querySelector<HTMLElement>('[aria-current="page"]')
      if (!item) return
      const a = nav.getBoundingClientRect()
      const b = item.getBoundingClientRect()
      if (b.top < a.top) nav.scrollTop -= a.top - b.top + 12
      else if (b.bottom > a.bottom) nav.scrollTop += b.bottom - a.bottom + 12
    }
    show()
    // La version, affichée un instant après, prend de la place sous la liste.
    const size = new ResizeObserver(show)
    size.observe(nav)
    return () => size.disconnect()
  }, [current, editing])
  // Téléphone : le menu est une rangée qui défile sur le côté, liens du bas compris.
  const barRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const bar = barRef.current
    const item = bar?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!bar || !item || bar.scrollWidth <= bar.clientWidth) return
    const [a, b] = [bar.getBoundingClientRect(), item.getBoundingClientRect()]
    bar.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2)
  }, [current])
  return (
    <aside ref={barRef} className={`sidebar ${editing ? 'is-editing-menu' : ''}`} {...on}>
      <div className="side-top">
        <a className="side-brand" href={isLive ? '#/overview' : '#/'}>
          <img className="brand-mark" src={logoUrl} alt="" />
          <span>Hune</span>
        </a>
        {!editing && (
          <div className="side-tools">
            <button type="button" className="icon-button" title="Personnaliser le menu" aria-label="Personnaliser le menu" onClick={editMenu}><IconPencil /></button>
            <button type="button" className="icon-button menu-toggle" aria-label={menu ? 'Réduire le menu' : 'Agrandir le menu'} aria-expanded={menu} onClick={() => setPrefs({ menu: !menu })}>
              {menu ? <IconMenuHide /> : <IconMenuShow />}
            </button>
          </div>
        )}
      </div>
      <button type="button" className="side-search" onClick={openSearch} aria-label="Demander ou chercher" aria-haspopup="dialog">
        <IconSearch />
        <span>Demander</span>
        <span className="kbd">{shortcutLabel}</span>
      </button>
      {editing ? <MenuEditor /> : (
        <nav ref={navRef} aria-label="Modules">
          <ul><NavItem {...overviewItem} current={current} /></ul>
          {groups.map((g) => {
            const isOpen = isUnfolded(open, g.id)
            return (
              <div key={g.id} className={`side-family ${isOpen ? 'is-open' : ''}`} role="group" aria-label={g.title}>
                <button type="button" aria-expanded={isOpen} onClick={() => toggleFamily(g.id)}>
                  <span>{g.title}</span>
                  <IconChevron />
                </button>
                <ul>{g.modules.map((m) => <NavItem key={m.id} id={m.id} label={m.label} sub={m.sub} icon={m.icon} current={current} />)}</ul>
              </div>
            )
          })}
        </nav>
      )}

      <div className="side-foot">
        <UpdateButton />
        <div className="side-bottom">
          {!isLive && !footHidden.includes('site') && (
            <a className="side-link" href="#/">
              <IconHome />
              <span>Accueil</span>
            </a>
          )}
          <InstallButton />
          {!footHidden.includes('setup') && (
            <a className="side-link" href="#/setup" aria-current={current === 'setup' ? 'page' : undefined}>
              <IconSliders />
              <span>Premier lancement</span>
            </a>
          )}
          <a className="side-link" href="#/settings" aria-current={current === 'settings' ? 'page' : undefined}>
            <IconGear />
            <span>Réglages</span>
          </a>
          {!footHidden.includes('theme') && (
            <button className="side-link" type="button" onClick={toggle}>
              {theme === 'dark' ? <IconSun /> : <IconMoon />}
              <span>{theme === 'dark' ? 'Thème clair' : 'Thème sombre'}</span>
            </button>
          )}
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
      {menu && <MenuEdge />}
      {tip && <span className="menu-tip" style={{ top: tip.top }} aria-hidden>{tip.text}</span>}
    </aside>
  )
}

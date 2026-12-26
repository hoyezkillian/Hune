// Menu de gauche : les modules, et rien d'autre. Logo, demande et réglages sont dans TopBar.tsx.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import type { Route } from '../App'
import { defaultFamilies, type Family } from '../core/menu'
import { assistantItem, overviewItem, visibleGroups } from '../core/modules'
import { usePrefs } from '../core/prefs'
import { IconChevron, IconPencil } from './icons'
import { MenuEdge, MenuEditor } from './MenuEditor'
import { editMenu, useMenuEditing } from './menuEditing'
import './topbar.css' // .top-link
import './sidebar.css'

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
  const prefs = usePrefs()
  const { menu } = prefs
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
    // La liste change de hauteur avec la fenêtre.
    const size = new ResizeObserver(show)
    size.observe(nav)
    return () => size.disconnect()
  }, [current, editing])
  // Téléphone : le menu est une rangée qui défile sur le côté.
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
      {editing ? <MenuEditor /> : (
        <nav ref={navRef} aria-label="Modules">
          <ul><NavItem {...overviewItem} current={current} /><NavItem {...assistantItem} current={current} /></ul>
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

      {!editing && (
        <button type="button" className="top-link side-edit" onClick={editMenu}><IconPencil /><span>Personnaliser le menu</span></button>
      )}
      {menu && <MenuEdge />}
      {tip && <span className="menu-tip" style={{ top: tip.top }} aria-hidden>{tip.text}</span>}
    </aside>
  )
}

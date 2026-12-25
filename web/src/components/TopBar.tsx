// Barre du haut, sur toutes les pages de l'outil : le logo, la demande à Hune (Ctrl+K), l'état de
// Hune, puis Premier lancement, Réglages et le thème. Appli installée (« window-controls-overlay ») :
// Windows ne garde que ses trois boutons, et cette barre sert aussi de barre de titre.
import type { ReactNode } from 'react'
import type { Route } from '../App'
import { isLive, isTrial, logout, needsLogin } from '../core/api'
import { setPrefs, usePrefs } from '../core/prefs'
import { openSearch, shortcutLabel } from '../modules/search/openSearch'
import { HuneState } from './HuneState'
import { IconGear, IconHome, IconLock, IconMenuHide, IconMenuShow, IconMoon, IconSearch, IconSliders, IconSun } from './icons'
import { InstallButton } from './InstallButton'
import { logoUrl } from './logo'
import { useMenuEditing } from './menuEditing'
import { useTheme } from './theme'
import './topbar.css'

/** Une icône seule ; au survol ou au clavier, elle se déplie en glissant et montre son nom. */
function BarLink({ href, icon, label, current }: { href: string; icon: ReactNode; label: string; current?: boolean }) {
  return <a className="top-link" href={href} aria-current={current ? 'page' : undefined}>{icon}<span>{label}</span></a>
}

export function TopBar({ current }: { current: Route }) {
  const [theme, toggle] = useTheme()
  const { menu, footHidden } = usePrefs()
  const editing = useMenuEditing()
  const themeLabel = theme === 'dark' ? 'Thème clair' : 'Thème sombre'
  return (
    <header className="topbar">
      <div className="top-start">
        <button type="button" className="icon-button menu-toggle" title={menu ? 'Réduire le menu' : 'Agrandir le menu'} aria-label={menu ? 'Réduire le menu' : 'Agrandir le menu'} aria-expanded={menu} disabled={editing} onClick={() => setPrefs({ menu: !menu })}>
          {menu ? <IconMenuHide /> : <IconMenuShow />}
        </button>
        <a className="top-brand" href={isLive ? '#/overview' : '#/'}>
          <img className="brand-mark" src={logoUrl} alt="" />
          <span>Hune</span>
          {isTrial && <span className="trial-tag" title="Version d’essai : tes réglages sont une copie, ton Hune habituel ne change pas.">Essai</span>}
        </a>
      </div>
      <button type="button" className="top-ask" onClick={openSearch} aria-label="Demander ou chercher" aria-haspopup="dialog">
        <IconSearch />
        <span>Demande à Hune…</span>
        <span className="kbd">{shortcutLabel}</span>
      </button>
      <div className="top-end">
        <HuneState />
        <InstallButton />
        {!isLive && !footHidden.includes('site') && <BarLink href="#/" icon={<IconHome />} label="Accueil" />}
        {!footHidden.includes('setup') && <BarLink href="#/setup" icon={<IconSliders />} label="Premier lancement" current={current === 'setup'} />}
        <BarLink href="#/settings" icon={<IconGear />} label="Réglages" current={current === 'settings'} />
        {!footHidden.includes('theme') && (
          <button type="button" className="top-link" onClick={toggle}>{theme === 'dark' ? <IconSun /> : <IconMoon />}<span>{themeLabel}</span></button>
        )}
        {needsLogin && <button type="button" className="top-link" onClick={logout}><IconLock /><span>Se déconnecter</span></button>}
      </div>
    </header>
  )
}

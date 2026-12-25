// « Personnaliser le menu » : la liste du menu devient manipulable (glisser, renommer, changer
// l'icône, masquer), et un petit panneau à côté règle l'espace et la taille. Tout se voit en direct.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { isLive } from '../core/api'
import { addFamily, FAMILIES_MAX, menuIconIds, NAME_MAX, removeFamily, rowKey, stepRow, toRows, type Family, type FootId, type ModuleId } from '../core/menu'
import { menuIcons, modules, ownModule } from '../core/modules'
import { clampWidth, defaultMenu, getPrefs, menuWidth, setPrefs, usePrefs, type IconSize, type MenuSpace } from '../core/prefs'
import { IconClose, IconEye, IconEyeOff, IconGrip, IconPlus } from './icons'
import { iconSizes, menuSpaces } from './menuChoices'
import { closeMenuEditing } from './menuEditing'
import { Choice } from '../modules/settings/fields'
import { useMenuDrag } from './useMenuDrag'

/** Retire une clé d'un objet de réglages (nom ou icône d'origine). */
function without<T extends object>(o: T, key: keyof T): T {
  const copy = { ...o }
  delete copy[key]
  return copy
}

export function MenuEditor() {
  const prefs = usePrefs()
  const { families, names, moduleIcons, hidden } = prefs
  const commit = (next: Family[]) => setPrefs({ families: next })
  const { listRef, drag, startDrag } = useMenuDrag(families, commit)
  const [picking, setPicking] = useState<ModuleId | null>(null)
  const [said, setSaid] = useState('')

  // Pendant un glisser, les lignes gardent leur place dans le HTML et bougent avec la propriété CSS
  // « order » : le navigateur ne perd ni le doigt ni la souris en route.
  const rows = toRows(drag?.base ?? families)
  const places = drag && toRows(drag.live).map(rowKey)
  const row = (key: string) => ({ 'data-row': key, style: places ? { order: places.indexOf(key) } : undefined })

  const grip = (key: string, name: string) => (
    <button
      type="button" className="menu-grip" aria-label={`Déplacer ${name} (flèches haut et bas)`}
      onPointerDown={(e: PointerEvent<HTMLElement>) => { setPicking(null); startDrag(e, key) }}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        const next = stepRow(families, key, e.key === 'ArrowUp' ? -1 : 1)
        commit(next)
        const family = next.find((f) => `f:${f.id}` === key || f.modules.some((m) => `m:${m}` === key))
        const at = key.startsWith('f:') ? next.findIndex((f) => f === family) : family?.modules.indexOf(key.slice(2) as ModuleId) ?? 0
        setSaid(`${name} : place ${at + 1}${key.startsWith('m:') && family ? `, groupe ${family.title}` : ''}`)
        // La ligne a changé de place dans la page : lui rendre le clavier.
        requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-row="${key}"] .menu-grip`)?.focus())
      }}
    ><IconGrip /></button>
  )

  return (
    <>
      <div className="menu-edit">
        <ul ref={listRef}>
          {rows.map((r) => {
            const key = rowKey(r)
            const dragged = drag?.key === key ? 'is-dragged' : ''
            if ('family' in r) {
              const f = families.find((x) => x.id === r.family)!
              const name = f.title || 'Groupe'
              return (
                <li key={key} {...row(key)} className={`menu-row menu-row-family ${dragged}`}>
                  {grip(key, `le groupe ${name}`)}
                  <input
                    value={f.title} maxLength={NAME_MAX} placeholder="Nom du groupe" aria-label={`Nom du groupe ${name}`} spellCheck={false}
                    onChange={(e) => commit(families.map((x) => (x.id === f.id ? { ...x, title: e.target.value } : x)))}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                  />
                  {families.length > 1 && (
                    <button type="button" className="icon-button" title="Supprimer ce groupe (ses modules restent)" aria-label={`Supprimer le groupe ${name}, ses modules restent`} onClick={() => commit(removeFamily(families, f.id))}><IconClose /></button>
                  )}
                </li>
              )
            }
            const id = r.module
            const m = ownModule(id, prefs)
            const off = hidden.includes(id)
            return (
              <li key={key} {...row(key)} className={`menu-row ${off ? 'is-off' : ''} ${dragged}`}>
                {grip(key, m.label)}
                <button type="button" className="nav-icon" title="Changer l’icône" aria-label={`Changer l’icône de ${m.label}`} aria-expanded={picking === id} onClick={() => setPicking(picking === id ? null : id)}>{m.icon}</button>
                <input
                  value={names[id] ?? modules[id].label} maxLength={NAME_MAX} placeholder={modules[id].label} aria-label={`Nom de ${modules[id].label}`} spellCheck={false}
                  onChange={(e) => setPrefs({ names: e.target.value === modules[id].label ? without(names, id) : { ...names, [id]: e.target.value } })}
                  onBlur={() => { if (!names[id]?.trim()) setPrefs({ names: without(names, id) }) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                />
                <button type="button" className="icon-button" title={off ? 'Remettre dans le menu' : 'Masquer du menu'} aria-label={`Afficher ${m.label} dans le menu`} aria-pressed={!off} onClick={() => setPrefs({ hidden: off ? hidden.filter((h) => h !== id) : [...hidden, id] })}>
                  {off ? <IconEyeOff /> : <IconEye />}
                </button>
                {picking === id && (
                  <div className="menu-icons" role="group" aria-label={`Icône de ${m.label}`}>
                    {menuIconIds.map((i) => (
                      <button key={i} type="button" title={menuIcons[i].name} aria-label={menuIcons[i].name} aria-pressed={moduleIcons[id] === i} onClick={() => { setPrefs({ moduleIcons: { ...moduleIcons, [id]: i } }); setPicking(null) }}>{menuIcons[i].icon}</button>
                    ))}
                    {moduleIcons[id] && <button type="button" className="linklike" onClick={() => { setPrefs({ moduleIcons: without(moduleIcons, id) }); setPicking(null) }}>Icône d’origine</button>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {families.length < FAMILIES_MAX && (
          <button type="button" className="menu-add" onClick={() => {
            const next = addFamily(families)
            commit(next)
            requestAnimationFrame(() => listRef.current?.querySelector<HTMLInputElement>(`[data-row="f:${next[next.length - 1].id}"] input`)?.select())
          }}><IconPlus /> Ajouter un groupe</button>
        )}
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
      <MenuOptions />
    </>
  )
}

const footNames: Record<FootId, string> = { site: 'Accueil', setup: 'Premier lancement', theme: 'Thème clair ou sombre' }

function MenuOptions() {
  const { footHidden } = usePrefs()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus({ preventScroll: true }), []) // le clavier et la lecture à voix haute partent d'ici
  return (
    <section className="menu-options" aria-labelledby="menu-options-title">
      <h2 id="menu-options-title" ref={title} tabIndex={-1}>Ton menu</h2>
      <p className="muted small">Attrape une ligne par ses points pour la déplacer. Clique sur un nom ou une icône pour les changer.</p>
      <MenuLook />
      <fieldset>
        <legend>Dans la barre du haut</legend>
        {(Object.keys(footNames) as FootId[]).filter((id) => id !== 'site' || !isLive).map((id) => (
          <label key={id} className="check small">
            <input type="checkbox" checked={!footHidden.includes(id)} onChange={(e) => setPrefs({ footHidden: e.target.checked ? footHidden.filter((f) => f !== id) : [...footHidden, id] })} />
            {footNames[id]}
          </label>
        ))}
      </fieldset>
      <div className="menu-options-end">
        <button type="button" className="linklike small" onClick={() => setPrefs(defaultMenu)}>Tout remettre par défaut</button>
        <button type="button" className="button button-sm" onClick={() => closeMenuEditing(false)}>Annuler</button>
        <button type="button" className="button button-sm button-primary" onClick={() => closeMenuEditing(true)}>Terminé</button>
      </div>
    </section>
  )
}

const line = (label: string, choice: ReactNode) => <div className="menu-look"><span>{label}</span>{choice}</div>

/** L'allure du menu : espace, icônes, explications. */
function MenuLook() {
  const prefs = usePrefs()
  const yesNo = [{ value: true, text: 'Oui' }, { value: false, text: 'Non' }]
  return (
    <>
      {line('Espace', <Choice<MenuSpace> label="Espace entre les lignes" value={prefs.menuSpace} options={menuSpaces} onChange={(menuSpace) => setPrefs({ menuSpace })} />)}
      {line('Icônes', <Choice<IconSize> label="Taille des icônes" value={prefs.icons} options={iconSizes} onChange={(icons) => setPrefs({ icons })} />)}
      {line('Cadre des icônes', <Choice label="Cadre des icônes" value={prefs.iconFrames} options={yesNo} onChange={(iconFrames) => setPrefs({ iconFrames })} />)}
      {line('Explications', <Choice label="Explications dans le menu" value={prefs.menuHints} options={yesNo} onChange={(menuHints) => setPrefs({ menuHints })} />)}
      <p className="muted small menu-look-width">Tire le bord droit du menu pour l’élargir.</p>
    </>
  )
}

/** Bord droit du menu : on le tire pour l'élargir ; double clic pour la largeur d'origine. */
export function MenuEdge() {
  const { menuWidth: width } = usePrefs()
  const from = useRef<{ x: number; width: number; zoom: number } | null>(null)
  const at = (x: number) => clampWidth(from.current!.width + (x - from.current!.x) / from.current!.zoom)
  const end = () => {
    from.current = null
    document.documentElement.classList.remove('is-sizing-menu')
  }
  return (
    <div
      className="menu-edge" role="separator" aria-orientation="vertical" aria-label="Largeur du menu" tabIndex={0}
      aria-valuemin={menuWidth.min} aria-valuemax={menuWidth.max} aria-valuenow={width}
      onDoubleClick={() => setPrefs({ menuWidth: menuWidth.normal })}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' ? 10 : e.key === 'ArrowLeft' ? -10 : 0
        if (by) { e.preventDefault(); setPrefs({ menuWidth: clampWidth(getPrefs().menuWidth + by) }) }
      }}
      onMouseDown={(e) => e.preventDefault()} // sinon le navigateur croit qu'on glisse du contenu et arrête le geste
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const shown = e.currentTarget.parentElement!.getBoundingClientRect().width
        from.current = { x: e.clientX, width, zoom: shown / width }
        document.documentElement.classList.add('is-sizing-menu')
      }}
      onPointerMove={(e) => { if (from.current) document.body.style.setProperty('--menu-width', `${at(e.clientX)}px`) }}
      onPointerUp={(e) => { if (from.current) { setPrefs({ menuWidth: at(e.clientX) }); end() } }}
      onPointerCancel={() => { if (from.current) { setPrefs({ menuWidth: width }); end() } }}
    />
  )
}

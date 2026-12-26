// Aller droit à un endroit de l'outil : ouvre la page, attend que la carte soit affichée,
// la fait défiler à l'écran et l'entoure un instant. Sert à la recherche (Ctrl+K).
//
// Deux repères posés dans le HTML des pages :
//  - data-anchor="x" : l'endroit à montrer (prop `anchor` de <Card>) ;
//  - data-opens="x"  : le bouton qui le fait apparaître, s'il est replié (« Réglages »…) ;
//  - data-press="x"  : le bouton à cliquer une fois arrivé (demande « mon PC rame »). Jamais un
//    bouton qui ferme ou supprime.
import { useSyncExternalStore } from 'react'
import { openHune } from './api'

const STEP_MS = 60
const MAX_MS = 6000 // l'agent peut mettre un moment à répondre
let timer: ReturnType<typeof setTimeout> | undefined

// `~=` : un bouton peut faire apparaître plusieurs endroits (data-opens="phone alerts", menu des Réglages).
const find = (attr: string, id: string) => document.querySelector<HTMLElement>(`#contenu [data-${attr}~="${id}"]`)

function show(el: HTMLElement, press?: string) {
  // Carte dans un autre onglet : l'ouvrir, puis attendre que React l'ait affiché.
  const panel = el.closest<HTMLElement>('[role="tabpanel"][hidden]')
  if (panel) {
    document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.click()
    timer = setTimeout(() => show(el, press), STEP_MS)
    return
  }
  // Partie repliée (« Détails techniques »…) : la déplier d'abord.
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
  el.scrollIntoView({ block: 'start' })
  // Le clavier et les lecteurs d'écran repartent de la carte trouvée.
  el.tabIndex = -1
  el.focus({ preventScroll: true })
  el.dataset.found = ''
  setTimeout(() => delete el.dataset.found, 1800)
  if (press) find('press', press)?.click() // sans effet si le bouton est grisé (déjà en cours)
}

/**
 * @param anchors du plus précis au plus général : on montre le premier qui existe
 * @param press bouton à cliquer une fois la carte affichée
 */
export function goTo(route: string, anchors: string[] = [], press?: string) {
  // Le panneau par-dessus le jeu n'a qu'une page : ce qui mène ailleurs ouvre Hune.
  if (document.documentElement.dataset.page === 'panel') return void openHune().catch(() => {})
  clearTimeout(timer)
  document.querySelectorAll<HTMLElement>('[data-found]').forEach((el) => delete el.dataset.found)
  if (window.location.hash !== `#/${route}`) window.location.hash = `#/${route}`
  else if (anchors.length === 0) window.scrollTo(0, 0)
  if (anchors.length === 0) return

  const clicked = new Set<string>()
  const started = Date.now()
  const look = () => {
    if (document.getElementById('contenu')?.dataset.route === route) {
      for (const id of anchors) {
        const el = find('anchor', id)
        if (el) return show(el, press)
        if (clicked.has(id)) break // le bouton vient d'être cliqué : la carte arrive
        const opener = find('opens', id)
        if (opener) {
          clicked.add(id)
          opener.click()
          break
        }
      }
      // Une vidéo est ouverte dans l'éditeur : revenir d'abord à la liste (le montage est gardé).
      if (!clicked.has('back')) {
        const back = find('opens', 'back')
        if (back) {
          clicked.add('back')
          back.click()
        }
      }
    }
    if (Date.now() - started < MAX_MS) timer = setTimeout(look, STEP_MS)
  }
  timer = setTimeout(look, STEP_MS)
}

// ── Jeu affiché par la page Gaming, choisi là-bas ou dans la recherche ──
let selectedGame: number | null = null
const listeners = new Set<() => void>()

export function selectGame(appId: number | null) {
  selectedGame = appId
  listeners.forEach((l) => l())
}

export const useSelectedGame = () =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => selectedGame)

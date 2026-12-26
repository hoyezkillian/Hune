import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { moduleIds, type ModuleId } from '../../core/menu'
import { homeOverview } from '../../core/mock'
import { gamingOverview } from '../../core/mockGaming'
import { liveOverview } from '../../core/mockLive'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoObs } from '../../core/mockObs'
import { demoPanel } from '../../core/mockPanel'
import { demoTidy } from '../../core/mockTidy'
import { defaultPrefs } from '../../core/prefs'
import { asksFact } from '../assistant/facts'
import { applyProfileLayout, defaultBoard, defaultLayout, STORAGE_KEY } from '../overview/layout'
import { understand, type AskContext } from '../search/asks'
import { chain } from '../search/chain'
import { toFrench, understandEnglish } from '../search/english'
import { assistantSteps } from './assistantTour'
import { placeBubble, visible } from './place'
import { hiddenFor, layoutFor, profileOf, profileIds, profiles, savedProfile, saveProfile } from './profiles'
import { scenes } from './scenes'
import { allSteps, stepsFor } from './tourSteps'

const sources = Object.values(import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true })).join('\n')

const context: AskContext = {
  modes: modesOverview, choices: modeChoices, obs: demoObs.state, live: liveOverview, backups: homeOverview.backups, games: gamingOverview.library, now: demoPanel.now, panel: true,
  tidy: demoTidy.state, look: { prefs: { ...defaultPrefs }, theme: 'dark', board: defaultBoard() },
}

const store = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('profils', () => {
  it('ne masque rien pour « Un peu de tout »', () => {
    expect(hiddenFor(profileOf('all'))).toEqual([])
    expect(hiddenFor(profileOf('games'))).toEqual(['home', 'stream', 'editor'])
  })

  it('retient la réponse et ignore une valeur inconnue', () => {
    const s = store()
    expect(savedProfile(s)).toBeNull()
    saveProfile('work', s)
    expect(savedProfile(s)).toBe('work')
    s.setItem('hune-profile', 'autre')
    expect(savedProfile(s)).toBeNull()
  })

  it('ne répète aucun bloc de la vue d’ensemble', () => {
    for (const p of profiles) expect(new Set(p.widgets).size).toBe(p.widgets.length)
  })

  it('range la vue d’ensemble, sauf si la personne l’a déjà fait', () => {
    const s = store()
    const games = layoutFor(profileOf('games'))
    expect(applyProfileLayout(games, s)).toBe(true)
    expect(applyProfileLayout(layoutFor(profileOf('work')), s)).toBe(true) // elle a changé d'avis
    const mine = JSON.stringify(defaultLayout().slice(0, 2))
    s.setItem(STORAGE_KEY, mine)
    expect(applyProfileLayout(games, s)).toBe(false)
    expect(s.getItem(STORAGE_KEY)).toBe(mine)
  })
})

describe('visite guidée', () => {
  it('ne montre que des modules gardés dans le menu', () => {
    for (const id of profileIds) {
      const hidden = hiddenFor(profileOf(id))
      for (const s of stepsFor(id)) {
        if (s.route && (moduleIds as readonly string[]).includes(s.route)) expect(hidden).not.toContain(s.route as ModuleId)
      }
    }
  })

  it('saute une page retirée du menu', () => {
    expect(stepsFor('games', ['gaming']).map((s) => s.id)).toEqual(['menu', 'assistant', 'gameMode', 'yours', 'settings'])
  })

  it('présente l’Assistant dans chaque visite, en 7 étapes au plus', () => {
    for (const id of profileIds) {
      const steps = stepsFor(id)
      expect(steps.length).toBeLessThanOrEqual(7)
      expect(steps[1].id).toBe('assistant')
      for (const s of steps.slice(1)) expect(s.say, s.id).toBeTruthy()
    }
  })

  it('montre à l’Assistant une demande par étape, sans dépasser 9 étapes', () => {
    expect(assistantSteps.length).toBeLessThanOrEqual(9)
    // Le micro n'a pas de phrase : son étape montre le bouton
    for (const s of assistantSteps.filter((x) => x.id !== 'ask-voice')) expect(Boolean(s.say) !== Boolean(s.says), s.id).toBe(true)
  })

  it('ne souffle à la personne que des phrases que l’Assistant comprend, dans les deux langues', () => {
    const en: Record<string, string> = Object.assign({}, ...Object.values(import.meta.glob('../../i18n/en/*.json', { import: 'default', eager: true })))
    for (const say of new Set([...profileIds.flatMap((p) => stepsFor(p)), ...assistantSteps].flatMap((s) => [...(s.say ? [s.say] : []), ...(s.says ?? [])]))) {
      expect(chain(say, context, understand).asks.length === 1 || asksFact(say, 'fr'), say).toBe(true)
      expect(en[say], say).toBeTruthy()
      expect(chain(en[say], context, understandEnglish, toFrench).asks.length === 1 || asksFact(en[say], 'en'), en[say]).toBe(true)
    }
  })

  it('vise des cartes qui existent encore', () => {
    for (const area of allSteps.flatMap((s) => [s.area, ...(s.setup ? [s.setup.area] : [])])) {
      const id = /data-anchor="([^"]+)"/.exec(area)?.[1]
      if (!id) continue
      // « mode-game » est construit à partir de l'identifiant du mode
      const known = sources.includes(`anchor="${id}"`) || sources.includes(`'data-anchor': '${id}'`) || (id.startsWith('mode-') && sources.includes('mode-${'))
      expect(known, id).toBe(true)
    }
  })

  it('dessine chaque instant de chaque petite scène', () => {
    for (const { id } of allSteps) {
      const images = Array.from({ length: scenes[id].steps }, (_, s) => renderToStaticMarkup(createElement('svg', null, scenes[id].draw(s))))
      expect(images.length, id).toBeGreaterThan(2)
      expect(images.join(), id).not.toMatch(/NaN|undefined/)
      expect(new Set(images).size, id).toBe(images.length) // chaque instant montre quelque chose de nouveau
    }
  })
})

describe('place de la bulle', () => {
  const screen = { w: 1280, h: 800 }
  const bubble = { w: 360, h: 300 }

  it('se met à droite du menu', () => {
    expect(placeBubble({ x: 0, y: 0, w: 240, h: 800 }, null, bubble, screen).side).toBe('right')
  })

  it('évite le bouton quand la carte prend tout l’écran', () => {
    const button = { x: 900, y: 600, w: 160, h: 40 }
    const p = placeBubble({ x: 200, y: 10, w: 1070, h: 780 }, button, bubble, screen)
    expect(p.y + bubble.h).toBeLessThan(button.y)
  })

  it('reste dans l’écran d’un téléphone et laisse voir le bouton', () => {
    const phone = { w: 390, h: 660 }
    for (const y of [40, 300, 600]) {
      const p = placeBubble(null, { x: 20, y, w: 120, h: 40 }, { w: 358, h: 290 }, phone)
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x + 358).toBeLessThanOrEqual(390)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y + 290).toBeLessThanOrEqual(660)
    }
  })

  it('va au centre quand la carte manque', () => {
    expect(placeBubble(null, null, bubble, screen)).toEqual({ x: 460, y: 250, side: 'over' })
  })

  it('coupe ce qui dépasse de l’écran', () => {
    expect(visible({ x: 0, y: 900, w: 100, h: 100 }, screen, 8)).toBeNull()
    expect(visible({ x: 100, y: 700, w: 100, h: 400 }, screen, 0)).toEqual({ x: 100, y: 700, w: 100, h: 96 })
  })
})

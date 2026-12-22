import { describe, expect, it } from 'vitest'
import type { Game } from '../../core/types'
import { dealEnd, euros, roundMinutes, suggest } from './tonight'

const now = new Date('2026-12-22T20:00:00')
const game = (appId: number, over: Partial<Game> = {}): Game => ({
  appId, name: `G${appId}`, installed: true, sizeBytes: 0, playtimeMinutes: 600, playtime2WeeksMinutes: 0,
  lastPlayed: new Date(now.getTime() - 30 * 86_400_000).toISOString(), headerUrl: '', typicalMinutes: 60, typicalFrom: 'genre', notAGame: false, ...over,
})
const ids = (list: { game: Game }[]) => list.map((s) => s.game.appId)

describe('suggest', () => {
  it('propose un jeu qui tient dans le temps disponible', () => {
    const lib = [game(1, { typicalMinutes: 120 }), game(2, { typicalMinutes: 25 })]
    expect(ids(suggest(lib, [], 30, now))[0]).toBe(2)
  })
  it('quand rien ne tient dans le temps, préfère le jeu le moins long, même face à un objectif', () => {
    const goal = [{ id: 'g', appId: 1, title: 'x', targetHours: 0, done: false, doneAt: null, createdAt: '' }]
    expect(ids(suggest([game(1, { typicalMinutes: 180 }), game(2, { typicalMinutes: 55 })], goal, 30, now))[0]).toBe(2)
  })
  it('écarte logiciels, jeux sans nom, raccourcis et jeux masqués', () => {
    const lib = [game(1, { notAGame: true }), game(2, { name: 'Jeu 2' }), game(-5), game(3), game(4)]
    expect(ids(suggest(lib, [], 60, now, new Set([3])))).toEqual([4])
  })
  it('ne propose un jeu à installer que s’il reste du temps', () => {
    const lib = [game(1, { installed: false })]
    expect(suggest(lib, [], 60, now)).toEqual([])
    expect(suggest(lib, [], 240, now)[0].reasons).toContain('À installer avant de jouer')
  })
  it('met en avant un objectif en cours, pas un objectif atteint', () => {
    const goal = (done: boolean) => [{ id: 'g', appId: 1, title: 'Finir le jeu', targetHours: 0, done, doneAt: null, createdAt: '' }]
    expect(suggest([game(1)], goal(false), 60, now)[0].reasons[0]).toBe('Ton objectif : Finir le jeu')
    expect(suggest([game(1)], goal(true), 60, now)[0].reasons.join()).not.toContain('objectif')
  })
  it('garde le même ordre toute la journée', () => {
    const lib = Array.from({ length: 20 }, (_, i) => game(i + 1))
    expect(ids(suggest(lib, [], 60, now))).toEqual(ids(suggest(lib, [], 60, new Date('2026-12-22T23:00:00'))))
    expect(ids(suggest(lib, [], 60, now))).not.toEqual(ids(suggest(lib, [], 60, new Date('2026-12-23T20:00:00'))))
  })
  it('explique le choix', () => {
    expect(suggest([game(1, { playtimeMinutes: 0, lastPlayed: null })], [], 60, now)[0].reasons).toContain('Tu ne l’as jamais lancé')
    expect(suggest([game(1, { lastPlayed: '2026-08-01T00:00:00Z' })], [], 60, now)[0].reasons).toContain('Pas lancé depuis 4 mois')
  })
})

describe('affichage', () => {
  it('arrondit les durées', () => {
    expect([roundMinutes(47), roundMinutes(98), roundMinutes(120), roundMinutes(1), roundMinutes(58)]).toEqual(['45 min', '1 h 40', '2 h', '5 min', '1 h'])
  })
  it('écrit les prix et la fin des promos', () => {
    expect(euros(2249).replace(/\s/g, ' ')).toBe('22,49 €')
    expect(euros(0)).toBe('Gratuit')
    expect(dealEnd('2026-12-23T10:00:00', now)).toBe('dernier jour')
    expect(dealEnd('2026-12-25T10:00:00', now)).toBe('encore 3 jours')
    expect(dealEnd('2026-12-20T10:00:00', now)).toBe('')
    expect(dealEnd(null, now)).toBe('')
  })
})

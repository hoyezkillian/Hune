import { describe, expect, it } from 'vitest'
import { bestCategory, firstScene, missingScenes } from './planChoices'

describe('préparer un live', () => {
  it('commence par la scène d’attente', () => {
    expect(firstScene(['En jeu', 'Ça commence', 'Pause'])).toBe('Ça commence')
    expect(firstScene(['En jeu', 'Pause'])).toBe('En jeu')
    expect(firstScene([])).toBe('')
  })
  it('propose seulement les scènes qui manquent', () => {
    expect(missingScenes(['Ça commence', 'En jeu', 'Mon écran', 'Discussion', 'Pause']).map((t) => t.id)).toEqual(['end'])
    expect(missingScenes(['Scène']).map((t) => t.id)).toEqual(['game', 'chat', 'soon', 'pause', 'end'])
    expect(missingScenes(['Starting soon', 'Game', 'BRB', 'Just chatting', 'The end'])).toEqual([])
  })
  it('retrouve la catégorie demandée', () => {
    const list = ['ELDEN RING NIGHTREIGN', 'ELDEN RING'].map((name) => ({ id: name, name, boxArtUrl: '' }))
    expect(bestCategory('elden ring', list)?.name).toBe('ELDEN RING')
    expect(bestCategory('nightreign', list)?.name).toBe('ELDEN RING NIGHTREIGN')
    expect(bestCategory('minecraft', list)).toBeNull()
  })
})

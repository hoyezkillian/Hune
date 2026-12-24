import { describe, expect, it } from 'vitest'
import type { ClipIdea, EditorText } from '../../core/types'
import { addSegment, adjust, clipName, clipView, clipWhy, defaultName, estimateSize, fmtTime, montageLength, move, sorted, textShown, total } from './segments'

describe('éditeur', () => {
  it('compte le chevauchement des transitions', () => {
    const l = [{ start: 0, end: 4 }, { start: 10, end: 13 }, { start: 20, end: 25 }]
    expect(montageLength(l, 'black', 1)).toBe(10)
    expect(montageLength(l, 'none', 1)).toBe(12)
    expect(montageLength([{ start: 0, end: 4 }, { start: 10, end: 11 }], 'fade', 1)).toBeCloseTo(4.6)
  })
  it('sait si un texte tombe dans les morceaux gardés', () => {
    const t = { start: 10, end: 14, always: false } as EditorText
    expect(textShown(t, [{ start: 12, end: 20 }])).toBe(true)
    expect(textShown(t, [{ start: 14, end: 20 }])).toBe(false)
    expect(textShown({ ...t, always: true }, [])).toBe(true)
  })
  it('estime la taille d’un téléchargement', () => {
    expect(estimateSize(3600, 6)).toBe('≈ 2,6 Go')
    expect(estimateSize(1200, 3)).toBe('≈ 450 Mo')
  })
  it('affiche les temps', () => {
    expect(fmtTime(65)).toBe('1:05')
    expect(fmtTime(3723.9)).toBe('1:02:03')
    expect(fmtTime(-3)).toBe('0:00')
  })
  it('ajoute les morceaux dans le bon sens et refuse les trop courts', () => {
    let l = addSegment([], 20, 10)
    expect(l).toEqual([{ start: 10, end: 20 }])
    l = addSegment(l, 5, 5.1)
    expect(l).toHaveLength(1)
    l = addSegment(l, 1, 3.456)
    expect(total(l)).toBeCloseTo(12.46)
    expect(sorted(l)[0].start).toBe(1)
  })
  it('change l’ordre du montage', () => {
    const l = [{ start: 1, end: 2 }, { start: 5, end: 6 }]
    expect(move(l, 0, 1)[0].start).toBe(5)
    expect(move(l, 0, -1)).toBe(l)
  })
  it('propose un nom', () => {
    expect(defaultName('  Malenia ')).toBe('Malenia (montage)')
    expect(defaultName('')).toBe('Montage (montage)')
  })
})

describe('clips proposés', () => {
  const clip: ClipIdea = { id: '1', start: 9725, end: 9778, peak: 9750, kind: 'hype', messages: 38, ratio: 7 }
  it('cadre la barre de temps autour du clip, sans sortir de la vidéo', () => {
    expect(clipView(clip, 9800)).toEqual({ from: 9665, to: 9800 })
    expect(clipView({ ...clip, start: 20, end: 60 }, 0)).toEqual({ from: 0, to: 120 })
  })
  it('déplace un bord sans retourner le morceau', () => {
    expect(adjust({ start: 10, end: 20 }, 'start', -2, 100)).toEqual({ start: 8, end: 20 })
    expect(adjust({ start: 1, end: 20 }, 'start', -2, 100).start).toBe(0)
    expect(adjust({ start: 10, end: 11.5 }, 'end', -2, 100).end).toBe(11)
    expect(adjust({ start: 10, end: 99 }, 'end', 2, 100).end).toBe(100)
  })
  it('nomme le fichier et explique le choix', () => {
    expect(clipName('Malenia', 9725)).toBe('Clip 2-42-05 - Malenia')
    expect(clipWhy(clip)).toBe('38 messages en 20 s, 7 fois plus que d’habitude')
    expect(clipWhy({ ...clip, ratio: 0 })).toBe('38 messages en 20 s')
  })
})

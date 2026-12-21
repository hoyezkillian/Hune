import { describe, expect, it } from 'vitest'
import { alignScript } from './captions'

const heard = [{ start: 1, end: 3, text: 'salut les gars on', words: [
  { start: 1, end: 1.4, text: 'salut' }, { start: 1.5, end: 1.8, text: 'les' }, { start: 1.9, end: 2.3, text: 'gars' }, { start: 2.4, end: 3, text: 'on' },
] }, { start: 3.1, end: 4, text: 'va sur malénia', words: [
  { start: 3.1, end: 3.3, text: 'va' }, { start: 3.4, end: 3.6, text: 'sur' }, { start: 3.6, end: 4, text: 'malénia' },
] }]

describe('alignScript', () => {
  it('garde le texte écrit et prend les heures de Whisper', () => {
    const out = alignScript(heard, 'Salut les gars !\nOn attaque Malenia.')
    expect(out.map((c) => c.text)).toEqual(['Salut les gars !', 'On attaque Malenia.'])
    const w = out[1].words
    expect(w[0]).toMatchObject({ text: 'On', start: 2.4 })
    expect(w[2]).toMatchObject({ text: 'Malenia.', start: 3.6, end: 4 })
    // « attaque » n'a pas été entendu : il prend place entre « On » et « Malenia ».
    expect(w[1].start).toBeGreaterThanOrEqual(3)
    expect(w[1].end).toBeLessThanOrEqual(3.6)
  })
})

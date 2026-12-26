import { describe, expect, it } from 'vitest'
import type { Ask } from '../search/asks'
import { fromHere } from './place'
import { fixSpoken, yesNo } from './spoken'

describe('une phrase dite', () => {
  it('perd son point, mais garde son point d’interrogation', () => {
    expect(fixSpoken(' Range tout. ')).toBe('Range tout')
    expect(fixSpoken('Il me reste combien de place ?')).toBe('Il me reste combien de place ?')
  })
  it.each([
    ['Mais un fond bleu et violet.', 'Mets un fond bleu et violet'],
    ['Met le son à 30 %.', 'Mets le son à 30 %'],
    ['Mais Discord à 30 %.', 'Mets Discord à 30 %'],
    ['Ferme Chrome et mais le thème sombre.', 'Ferme Chrome et mets le thème sombre'],
    ['Lance mon livre.', 'Lance mon live'],
    ['Prépare mon livre avec mes scènes favorites.', 'Prépare mon live avec mes scènes favorites'],
    ['Monte le son de Spotefell.', 'Monte le son de Spotify'],
    ['Best Spotify.', 'Baisse Spotify'],
    ['Mets Discorde à 30%.', 'Mets Discord à 30%'],
    ['Cherche une recette de crêpes sur brève.', 'Cherche une recette de crêpes sur Brave'],
    ['mon PCRAM.', 'mon PC rame'],
    ['Mets-toi mon PC.', 'Nettoie mon PC'],
    ['Éteint le PC.', 'Éteins le PC'],
    ['A grandi le texte.', 'Agrandis le texte'],
    ['Montre la saine pause.', 'Montre la scène pause'],
    ['Pas sur la scène gameplay.', 'Passe sur la scène gameplay'],
  ])('remet « %s » d’aplomb', (said, meant) => expect(fixSpoken(said)).toBe(meant))
  it.each(['Mes scènes favorites sont lesquelles ?', 'Note que je lis un livre ce soir', 'Il marche, mais il rame', 'Mon PC a 16 Go de RAM', 'Sois bref', 'Un spot de pub', 'Note que la réunion sera brève'])('ne touche pas à « %s »', (t) => expect(fixSpoken(t)).toBe(t))
})

describe('oui ou non', () => {
  it.each(['Oui.', 'Oui, vas-y !', 'Vas-y.', 'OK', 'D’accord.', 'Oui, confirme.', 'Yes, do it.', 'Oui merci', 'Oui, vas-y, grec.'])('« %s » accepte', (t) => expect(yesNo(t)).toBe(true))
  it.each(['Non.', 'Non, annule.', 'Annule.', 'Anule', 'Laisse tomber.', 'Stop !', 'No, cancel.', 'Non merci'])('« %s » refuse', (t) => expect(yesNo(t)).toBe(false))
  it.each(['Oui mais pas Chrome.', 'Non, ferme Discord', 'Oui non', 'Annule le raccourci', 'Vas-y ferme Chrome', 'Ouvre Spotify', '', 'Confirme pas', 'Allez-y.', 'Oui vas-y pas', 'Oui, vas-y mais sans Chrome'])('« %s » n’est ni l’un ni l’autre', (t) => expect(yesNo(t)).toBeNull())
})

describe('dans le panneau', () => {
  const ask = (job: unknown): Ask => ({ id: 'x', title: 'X', sub: '', icon: 'grid', job }) as unknown as Ask
  it('fait ce qui touche au PC, pas ce qui ne changerait que sa propre fenêtre', () => {
    expect(fromHere(ask({ kind: 'volume' }), true)).not.toBeNull()
    expect(fromHere(ask({ kind: 'look' }), true)).toBeNull()
    expect(fromHere(ask({ kind: 'deed', deed: { do: 'memo' } }), true)).toBeNull()
    expect(fromHere(ask({ kind: 'deed', deed: { do: 'remind' } }), true)).not.toBeNull()
    expect(fromHere(ask({ kind: 'look' }), false)).not.toBeNull()
  })
  it('annonce la partie laissée de côté', () => {
    const got = fromHere(ask({ kind: 'chain', asks: [ask({ kind: 'volume' }), ask({ kind: 'look' })], missed: [] }), true)
    expect(got?.job).toMatchObject({ asks: [{ job: { kind: 'volume' } }], missed: [expect.stringContaining('X')] })
    expect(got?.confirm).toBeDefined()
  })
})

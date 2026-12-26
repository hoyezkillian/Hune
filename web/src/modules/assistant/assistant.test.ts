import { beforeEach, describe, expect, it, vi } from 'vitest'
import { homeOverview, machines, securityReports, tickMetrics } from '../../core/mock'
import { gamingOverview } from '../../core/mockGaming'
import { liveOverview } from '../../core/mockLive'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoObs } from '../../core/mockObs'
import { demoTidy } from '../../core/mockTidy'
import type { AskContext } from '../search/asks'
import { staticCommands } from '../search/commands'
import { decide } from './decide'
import { asksFact, tellFact, type PcFacts } from './facts'

const context: AskContext = { modes: modesOverview, choices: modeChoices, obs: demoObs.state, live: liveOverview, backups: homeOverview.backups, games: gamingOverview.library, now: null, panel: true, tidy: demoTidy.state }
const facts: PcFacts = { machine: machines[1], metrics: tickMetrics()['pc-gaming'], home: homeOverview, security: securityReports['pc-gaming'], now: new Date(2026, 11, 25, 18, 5) }
const answer = (text: string, aiReady = true) => decide(text, { entries: staticCommands, context, facts, aiReady })

describe('decide', () => {
  it.each(['ferme Discord', 'vide la corbeille', 'range tout', 'mon pc rame'])('agit sans IA : %s', (q) => expect(answer(q).kind).toBe('do'))
  it.each(['salut', 'Merci !', 'tu sais faire quoi ?', 'qui es-tu ?', 'il me reste combien de place ?', 'mon pc va bien ?', 'change les couleurs'])('répond seul : %s', (q) => expect(answer(q).kind).toBe('say'))
  it.each(['c’est quoi les fps ?', 'écris un message pour mon prof', 'comment fermer Chrome ?', 'raconte une blague'])('passe la main à l’IA : %s', (q) => expect(answer(q).kind).toBe('ai'))
  it('demande un oui avant de fermer', () => {
    const d = answer('ferme Discord')
    expect(d.kind === 'do' && d.ask.confirm).toBeTruthy()
  })
  it('sans IA, montre toujours une suite', () => {
    const d = answer('raconte une blague', false)
    expect(d.kind === 'say' && d.entries.length).toBeGreaterThan(0)
  })
  it('laisse choisir quand il y a plusieurs actions', () => {
    const d = answer('lance mon live')
    expect(d.kind === 'say' && d.entries.every((e) => e.ask)).toBe(true)
  })
})

describe('facts', () => {
  it.each([
    ['Il me reste combien de place ?', 'How much space do I have left?'],
    ['Mon PC va bien ?', 'How is my PC doing?'],
    ['Qu’est-ce qui prend toute la mémoire ?', 'What is using my memory?'],
    ['Depuis quand mon PC est allumé ?', 'How long has my PC been on?'],
    ['Est-ce que je suis protégé ?', 'Am I protected?'],
    ['Quand est ma dernière sauvegarde ?', 'When was my last backup?'],
    ['Quelle heure est-il ?', 'What time is it?'],
  ])('%s', (fr, en) => {
    const said = tellFact(fr, facts, 'fr')?.text
    expect(said).toBeTruthy()
    expect(tellFact(en, facts, 'en')?.text).toBe(said)
  })
  it.each(['fais de la place', 'ouvre Chrome', 'c’est quoi les fps ?', 'sauvegarde mes photos'])('ne se mêle pas de : %s', (q) => expect(asksFact(q, 'fr')).toBe(false))
  it.each(['make some space', 'open Chrome', 'what is a frame rate?', 'back up my photos'])('ni de : %s', (q) => expect(asksFact(q, 'en')).toBe(false))
  it('ne devine pas ce qui n’a pas été lu', () => expect(tellFact('Il me reste combien de place ?', { ...facts, metrics: null }, 'fr')).toBeNull())
  it('renvoie vers des endroits qui existent', () => {
    for (const q of ['Il me reste combien de place ?', 'Mon PC va bien ?', 'Est-ce que je suis protégé ?', 'Quand est ma dernière sauvegarde ?', 'Qu’est-ce qui prend toute la mémoire ?'])
      for (const id of tellFact(q, facts, 'fr')!.see) expect(staticCommands.map((c) => c.id)).toContain(id)
  })
})

describe('conversation avec une IA', () => {
  const sent = vi.fn(async (turns: { mine: boolean; text: string }[]) => ({ text: `Réponse ${turns.length}`, picks: [] }))
  beforeEach(() => {
    vi.resetModules()
    sent.mockClear()
    vi.doMock('../../core/api', () => ({ isLive: false, chatAi: sent }))
    vi.doMock('../search/AskPanel', () => ({ attempt: vi.fn() }))
  })
  it('n’envoie rien en ligne sans accord, et jamais les réponses de Hune', async () => {
    const c = await import('./conversation')
    c.say('Il te reste 598 Go sur C:.')
    c.consult('une question', 'Mistral', () => [])
    expect(sent).not.toHaveBeenCalled()
    c.consent(2, true)
    await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(1))
    expect(sent.mock.calls[0][0]).toEqual([{ mine: true, text: 'une question' }])
    // Autre service : l'accord est redemandé.
    await new Promise((r) => setTimeout(r))
    c.consult('encore', 'OpenRouter', () => [])
    expect(sent).toHaveBeenCalledTimes(1)
  })
  it('montre où régler l’IA quand elle refuse', async () => {
    const c = await import('./conversation')
    const resolve = vi.fn(() => [])
    sent.mockRejectedValueOnce(new Error('clé refusée'))
    c.consult('une question', null, resolve)
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledWith([{ command: 'gaming-setup' }]))
  })
})

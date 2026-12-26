import { describe, expect, it } from 'vitest'
import { gamingOverview } from '../../core/mockGaming'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoTidy } from '../../core/mockTidy'
import { twitchOverview } from '../../core/mockTwitch'
import { understand, type AskContext } from './asks'
import { chain } from './chain'
import { toFrench, understandEnglish } from './english'
import { momentOf, writeEvening, writtenSteps } from './evening'

const ctx: AskContext = {
  modes: modesOverview, choices: modeChoices, obs: null, live: null, backups: [], games: gamingOverview.library, now: null, panel: true, tidy: demoTidy.state,
  twitch: { ...twitchOverview, plans: [] }, goals: gamingOverview.goals, ai: { ready: true, to: 'OpenRouter' }, today: new Date(2026, 11, 26, 18, 0),
}
const fr = (q: string, c = ctx) => chain(q, c, understand)
const en = (q: string, c = ctx) => chain(q, c, understandEnglish, toFrench)
const job = (q: string, c = ctx, read = fr) => { const { asks } = read(q, c); return asks.length === 1 ? asks[0].job : null }

describe('chercher sur Internet', () => {
  it.each([
    ['cherche une recette de crêpes sur Brave', 'Brave', 'une recette de crêpes'], ['ouvre Brave et cherche une recette de crêpes', 'Brave', 'une recette de crêpes'], ['recherche sur brave : météo Nantes', 'Brave', 'météo Nantes'],
    ['cherche comment faire une ratatouille sur google stp', 'Google', 'comment faire une ratatouille'], ['tu peux me chercher « pas à pas crochet » sur youtube ?', 'YouTube', 'pas à pas crochet'], ['fais une recherche sur internet sur les volcans', 'Internet', 'sur les volcans'],
    ['cherche comment ouvrir et fermer un volet sur Chrome', 'Chrome', 'comment ouvrir et fermer un volet'], ['trouve-moi un resto sur google maps', 'Google Maps', 'un resto'],
    ['search for cheap flights on Brave', 'Brave', 'cheap flights'], ['open brave and search for pasta recipes', 'Brave', 'pasta recipes'], ['look up how to tie a tie on YouTube', 'YouTube', 'how to tie a tie'],
  ])('%s', (q, name, query) => {
    for (const read of [fr, en]) {
      const j = job(q, ctx, read)
      expect(j?.kind === 'web' && [j.name, j.query]).toEqual([name, query])
      expect(j?.kind === 'web' && j.url).toMatch(/^https:\/\//)
    }
  })
  it('protège ce qui est tapé', () => {
    const j = job('cherche a&b=c#d sur brave')
    expect(j?.kind === 'web' && j.url).toBe('https://search.brave.com/search?q=a%26b%3Dc%23d')
  })
  it.each(['ne cherche pas de crêpes sur Brave', 'cherche mes clips', 'cherche pas ça sur google', 'cherche', 'ouvre Brave', 'comment chercher sur Google ?', 'cherche les promos steam', 'don’t search for pasta on Google', 'ferme Brave'])('ne cherche rien : %s', (q) => {
    for (const read of [fr, en]) expect(read(q, ctx).asks.some((a) => a.job.kind === 'web')).toBe(false)
  })
  it('demande quoi chercher', () => expect(fr('cherche sur Brave').note).toBeTruthy())
  it('s’enchaîne avec le reste', () => {
    const j = job('ouvre Spotify et cherche une recette de crêpes sur Brave')
    expect(j?.kind === 'chain' && j.asks.map((a) => a.id)).toEqual(['ask-apps', 'ask-web'])
    const k = job('cherche comment faire des crêpes sur Brave et range tout')
    expect(k?.kind === 'chain' && k.asks.map((a) => a.id)).toEqual(['ask-web', 'ask-tidy'])
  })
})

describe('un tuto', () => {
  it.each([
    ['fais-moi un tuto pour battre Malenia sur Elden Ring', 'battre Malenia'], ['crée un tuto sur Elden Ring : battre Malenia', 'battre Malenia'], ['tuto battre Malenia elden ring', null], ['un guide pour finir une run sur Hades 2', 'finir une run'],
    ['make me a tutorial to beat Malenia in Elden Ring', 'beat Malenia'], ['write a guide on how to beat Malenia in Elden Ring', 'beat Malenia'],
  ])('%s', (q, question) => {
    const j = job(q, ctx, /^(make|write)/.test(q) ? en : fr)
    if (question) expect(j?.kind === 'tuto' && j.question).toBe(question)
    else expect(j?.kind).toBe('web')
  })
  it('dit ce qui part vers une IA en ligne, et attend un oui', () => {
    const [ask] = fr('tuto pour battre Malenia sur Elden Ring').asks
    expect(ask.confirm?.steps.join()).toContain('OpenRouter')
    expect(fr('tuto pour battre Malenia sur Elden Ring', { ...ctx, ai: { ready: true, to: null } }).asks[0].confirm?.steps.join()).toContain('L’IA de ton PC')
  })
  it('sans IA, montre seulement les sources', () => {
    const [ask] = fr('tuto pour battre Malenia sur Elden Ring', { ...ctx, ai: { ready: false, to: null } }).asks
    expect(ask.confirm).toBeUndefined()
    expect(ask.job.kind === 'tuto' && ask.job.write).toBe(false)
  })
  it('sans jeu connu, propose YouTube', () => {
    const j = job('fais-moi un tuto pour changer une roue')
    expect(j?.kind === 'web' && [j.name, j.query]).toEqual(['YouTube', 'tuto changer une roue'])
  })
  it('demande quoi faire dans le jeu', () => expect(fr('fais-moi un tuto sur Elden Ring').note).toContain('ELDEN RING'))
  it.each(['ne fais pas de tuto', 'refais le tutoriel de Hune', 'tuto de l’assistant', 'je déteste les tutos'])('pas un tuto de jeu : %s', (q) => expect(fr(q).asks.some((a) => ['tuto', 'web'].includes(a.job.kind))).toBe(false))
})

const steps = (q: string, c = ctx, read = fr) => { const j = job(q, c, read); return j?.kind === 'evening' ? j.steps.map((s) => `${s.at} ${s.text}`) : null }
describe('le planning de la soirée', () => {
  it('propose des jeux et des pauses', () => {
    for (const q of ['fais mon planning de la soirée', 'fais-moi un planning pour ce soir', 'organise ma soirée', 'planning de la soirée']) expect(steps(q)?.[0], q).toMatch(/^20:00 /)
    for (const q of ['plan my evening', 'make a schedule for tonight', 'make my evening plan']) expect(steps(q, ctx, en)?.at(-1), q).toMatch(/^23:30 /)
    const all = steps('organise ma soirée')!
    expect(all).toContain('20:00 ELDEN RING : Battre Malenia sans invocation')
    expect(all.map((s) => s.slice(0, 5))).toEqual([...all.map((s) => s.slice(0, 5))].sort())
  })
  it('part du live prévu', () => {
    const c = { ...ctx, twitch: { ...twitchOverview, plans: [{ ...twitchOverview.plans[0], start: new Date(2026, 11, 26, 21, 30).toISOString(), title: 'Soirée boss' }] } }
    expect(steps('fais mon planning de la soirée', c)?.slice(1)).toEqual(['21:00 Préparer mon live', '21:30 Live : Soirée boss', '00:30 Regarder les clips proposés'])
    expect(steps('fais mon planning de la soirée sans live', c)?.join()).not.toContain('Live')
  })
  it('suit ce qui est dit', () => {
    expect(steps('fais mon planning de la soirée : manger à 20h, lancer le live à 21 h 30 et film à minuit')).toEqual(['20:00 Manger', '21:30 Lancer le live', '00:00 Film'])
    expect(steps('organise ma soirée avec Elden Ring et un film')).toEqual(['20:00 Elden Ring', '21:45 Film'])
    expect(steps('plan my evening: dinner at 7pm, stream at 9pm', ctx, en)).toEqual(['19:00 Dinner', '21:00 Stream'])
    expect(steps('organise ma soirée de 19h à 22h')?.at(0)).toMatch(/^19:00/)
    expect(steps('organise ma soirée de 19h à 22h')?.at(-1)).toMatch(/^22:00/)
    expect(steps('fais mon planning de la soirée jusqu’à 1h')?.at(-1)).toMatch(/^01:00/)
  })
  it('n’est pas proposé dans le passé', () => {
    expect(steps('organise ma soirée', { ...ctx, today: new Date(2026, 11, 26, 21, 50) })?.[0]).toMatch(/^22:00/)
    expect(steps('organise ma soirée', { ...ctx, today: new Date(2026, 11, 27, 0, 40) })?.[0]).toMatch(/^00:45/)
  })
  it.each(['ne fais pas mon planning de la soirée', 'lance le mode soirée', 'prévois un live ce soir à 21h', 'comment organiser ma soirée ?', 'montre mon planning'])('rien : %s', (q) => expect(steps(q)).toBeNull())
  it('remplace celui du même soir, sans toucher au reste', () => {
    const day = new Date(2026, 11, 26)
    expect(momentOf(day, '21:00')).toEqual(new Date(2026, 11, 26, 21))
    expect(momentOf(day, '00:30')).toEqual(new Date(2026, 11, 27, 0, 30))
    const plan = [{ at: '20:00', text: 'Jeu' }, { at: '00:30', text: 'Dodo' }]
    expect(writtenSteps(writeEvening('Acheter du pain', 'Soirée du samedi', plan), 'Soirée du samedi')).toEqual(plan)
    expect(writtenSteps('Acheter du pain', 'Soirée du samedi')).toEqual([])
    const one = writeEvening('Acheter du pain', 'Soirée du samedi', [{ at: '20:00', text: 'Jeu' }])
    expect(one).toBe('Acheter du pain\n\nSoirée du samedi\n20:00  Jeu')
    expect(writeEvening(`${one}\n\nAppeler Léa`, 'Soirée du samedi', [{ at: '00:30', text: 'Dodo' }, { at: '21:00', text: 'Film' }])).toBe('Acheter du pain\n\nSoirée du samedi\n21:00  Film\n00:30  Dodo\n\nAppeler Léa')
  })
})

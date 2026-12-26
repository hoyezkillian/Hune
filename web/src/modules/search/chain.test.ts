import { describe, expect, it } from 'vitest'
import { homeOverview } from '../../core/mock'
import { gamingOverview } from '../../core/mockGaming'
import { liveOverview } from '../../core/mockLive'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoObs } from '../../core/mockObs'
import { demoPanel } from '../../core/mockPanel'
import { demoTidy } from '../../core/mockTidy'
import { defaultPrefs } from '../../core/prefs'
import { defaultBoard } from '../overview/layout'
import { livePlan, moreLive, understand, type Ask, type AskContext, type LiveJob } from './asks'
import { chain, split } from './chain'
import { toFrench, understandEnglish } from './english'

const ctx: AskContext = { modes: modesOverview, choices: modeChoices, obs: demoObs.state, live: liveOverview, backups: homeOverview.backups, games: gamingOverview.library, now: demoPanel.now, panel: true, tidy: demoTidy.state }
const fr = (q: string) => chain(q, ctx, understand).asks
const en = (q: string) => chain(q, ctx, understandEnglish, toFrench).asks
const inside = (asks: Ask[]) => (asks[0]?.job.kind === 'chain' ? asks[0].job.asks.map((a) => a.id) : asks.map((a) => a.id))
const missed = (asks: Ask[]) => (asks[0]?.job.kind === 'chain' ? asks[0].job.missed.length : 0)
const plan = (q: string, c = ctx) => livePlan(q, c)?.asks[0]?.job as LiveJob | undefined

describe('plusieurs demandes', () => {
  it('mêle l’allure de Hune et le reste', () => {
    const c: AskContext = { ...ctx, look: { prefs: { ...defaultPrefs }, theme: 'dark', board: defaultBoard() } }
    const looks = chain('mets un fond vert et coupe les animations', c, understand).asks
    expect(inside(looks)).toEqual(['ask-look-colors', 'ask-look-motion'])
    expect(looks[0].confirm).toBeUndefined() // se défait d'un mot : pas d'accord à demander
    const mixed = chain('range tout et mets un fond bleu', c, understand).asks
    expect(inside(mixed)).toEqual(['ask-tidy', 'ask-look-colors'])
    expect(mixed[0].confirm).toBeTruthy()
    expect(inside(chain('hide my webcam and set a green background', c, understandEnglish, toFrench).asks)).toEqual(['ask-item-show', 'ask-look-colors'])
    expect(inside(chain('note que je dois appeler Léa et ferme Chrome', c, understand).asks)).toEqual(['ask-memo'])
    // Un rappel aussi, sauf si un ordre suit.
    expect(inside(chain('rappelle-moi à 20 h de fermer Chrome et lancer OBS', c, understand).asks)).toEqual(['ask-remind'])
    expect(inside(chain('rappelle-moi de lancer le live à 20 h et ferme Chrome', c, understand).asks)).toEqual(['ask-remind', 'ask-apps'])
  })


  it.each([
    ['ferme discord et coupe mon micro', ['ask-apps', 'ask-sound-Micro']],
    ['ferme discord, ouvre spotify et coupe mon micro', ['ask-apps', 'ask-sound-Micro']],
    ['vide la corbeille puis éteins mon pc', ['ask-empty-bin', 'ask-shutdown']],
    ['éteins mon pc et vide la corbeille', ['ask-empty-bin', 'ask-shutdown']],
    ['ferme discord et prépare mon live avec mes scènes favorites et le titre On coupe et on ferme', ['ask-apps', 'ask-prepare-live']],
    ['prépare mon live, mets le titre "Go" et ouvre spotify', ['ask-prepare-live', 'ask-apps']],
  ])('%s', (q, ids) => expect(inside(fr(q))).toEqual(ids))

  it.each([
    ['close discord and mute my mic', ['ask-apps', 'ask-sound-Micro']],
    ['empty the trash then shut down my pc', ['ask-empty-bin', 'ask-shutdown']],
    ['prepare my stream with the title "Go" and open spotify', ['ask-prepare-live', 'ask-apps']],
  ])('%s', (q, ids) => expect(inside(en(q))).toEqual(ids))

  it('une seule demande reste une seule demande', () => {
    for (const q of ['ferme discord, teams et chrome', 'ferme chrome et ouvre spotify', 'change le titre du live en On finit Malenia et on ferme Chrome', 'prépare mon live et lance-le', 'note une idée de stream : soirée horreur et ouvre la porte']) expect(fr(q)[0].id, q).not.toBe('ask-chain')
  })
  it('dit ce qui est laissé de côté', () => {
    expect(missed(fr('coupe mon micro et ouvre machintruc'))).toBe(1)
    expect(missed(fr('coupe mon micro et nettoie mon pc'))).toBe(1)
  })
  // Le plus important : ne jamais agir à contresens.
  it.each(['ne ferme pas chrome et coupe mon micro', 'ferme tout sauf discord et coupe mon micro', 'comment fermer chrome et couper mon micro', 'coupe mon micro mais ne ferme pas discord'])('« %s » n’enchaîne rien', (q) =>
    expect(fr(q).map((a) => a.id)).not.toContain('ask-chain'))
  it('ne coupe pas un titre', () => {
    expect(split('prépare mon live avec le titre On ouvre des packs et ferme les yeux')).toHaveLength(1)
    expect(split('prépare mon live avec le titre « On ouvre, coupe et range » et ferme discord')).toHaveLength(2)
  })
  it('demande un oui, et prévient quand ça ne se rattrape pas', () => {
    const [ask] = fr('vide la corbeille puis éteins mon pc')
    expect(ask.confirm?.danger).toBe(true)
  })
})

describe('préparer un live en une phrase', () => {
  it('garde le titre, la description et la scène', () => {
    expect(plan('prépare mon live twitch avec mes scènes favorites, le titre On ne lâche pas et la description Soirée tranquille')).toMatchObject({ only: false, details: { favorites: true, title: 'On ne lâche pas', description: 'Soirée tranquille' } })
    expect(plan('prépare mon live et commence sur pause')?.details.scene).toBe('Pause')
    expect(plan('prépare mon live avec la scène Licorne')?.details.scene).toBe('Licorne')
  })
  it('sans « prépare », ne touche ni à OBS ni aux programmes', () => {
    const job = plan('je veux le titre Test et la description Salut pour mon live', { ...ctx, obs: { ...demoObs.state, connected: false, running: false } })
    expect(job).toMatchObject({ only: true, launchObs: false, close: [], details: { title: 'Test', description: 'Salut' } })
  })
  it('laisse les demandes simples à leurs règles', () => {
    for (const q of ['change le titre en Test', 'mets la scène pause', 'lance mon live', 'change le titre', 'c’est quoi la catégorie de mon live']) expect(livePlan(q, ctx), q).toBeNull()
  })
  it('en live, ne prépare rien', () => expect(livePlan('prépare mon live', { ...ctx, obs: { ...demoObs.state, streaming: true } })?.note).toContain('déjà en live'))
  it('complète la même préparation', () => {
    const job = plan('prépare mon live avec mes scènes favorites')!
    expect(moreLive('titre : Go', job, ctx)?.job).toMatchObject({ details: { favorites: true, title: 'Go' } })
    expect(moreLive('et commence sur Discussion', job, ctx)?.job).toMatchObject({ details: { scene: 'Discussion' } })
    expect(moreLive('il me reste combien de place ?', job, ctx)).toBeNull()
  })
  it('garde de quoi deviner le jeu', () => {
    expect(understand('change le titre du live en live warthunder', ctx).asks[0].job).toMatchObject({ kind: 'prepare-live', only: true, details: { title: 'live warthunder' } })
    expect(plan('prépare mon live warthunder')?.details.hint).toContain('warthunder')
    expect(plan('prépare mon live avec le titre live warthunder')?.details).toEqual({ title: 'live warthunder' })
  })
  it('prend « la description » seule pour le titre', () => {
    const job = plan('prépare mon live avec la description Live warthunder')!
    expect(job.details).toMatchObject({ title: 'Live warthunder' })
    expect(job.details.description).toBeUndefined()
    expect(moreLive('description : Salut', job, ctx)?.job).toMatchObject({ details: { title: 'Live warthunder', description: 'Salut' } })
  })
  it('range une scène dans les favorites', () => {
    expect(understand('ajoute la scène Discussion à mes favorites', ctx).asks[0].job).toEqual({ kind: 'favorite', name: 'Discussion', on: true })
    expect(understandEnglish('remove the Pause scene from my favorites', ctx).asks[0].job).toEqual({ kind: 'favorite', name: 'Pause', on: false })
  })
})

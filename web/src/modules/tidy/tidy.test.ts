import { describe, expect, it } from 'vitest'
import type { TidyOverview } from '../../core/types'
import { appNote, buildRequest, count, requestSize, reopenSummary, tidySummary } from './tidy'

const data: TidyOverview = {
  available: true, live: false, browsers: [], stashes: [], pairing: [],
  apps: [
    { name: 'word', label: 'Word', selected: true, reason: '', lastUsed: null },
    { name: 'code', label: 'Code', selected: false, reason: 'recent', lastUsed: null },
    { name: 'jeu', label: 'Jeu', selected: false, reason: 'game', lastUsed: null },
  ],
  tabs: [{ client: 'a', label: 'Chrome', tabs: [
    { id: 1, window: 1, url: 'https://a.fr', title: 'A', pinned: true, audible: false, selected: false },
    { id: 2, window: 1, url: 'https://b.fr', title: 'B', pinned: false, audible: false, selected: true },
  ] }],
}

describe('buildRequest', () => {
  it('follows the proposal when nothing was touched', () => {
    expect(buildRequest(data, {})).toEqual({ apps: ['word'], tabs: [{ client: 'a', ids: [2] }], choices: {} })
  })
  it('applies and remembers what the user picked', () => {
    const r = buildRequest(data, { 'app:word': false, 'app:code': true, 'app:jeu': true, 'tab:a:2': false })
    expect(r).toEqual({ apps: ['code', 'jeu'], tabs: [], choices: { word: false, code: true } }) // un jeu : pour cette fois seulement
    expect(requestSize(r)).toEqual({ apps: 2, tabs: 0 })
  })
})

describe('texts', () => {
  it('counts in plain words', () => {
    expect(count(4, 12)).toBe('4 applis et 12 onglets')
    expect(count(0, 1)).toBe('1 onglet')
    expect(count(0, 0)).toBe('')
  })
  it('says what stayed open', () => {
    const s = tidySummary({ stash: 'x', apps: 1, tabs: 0, waiting: ['Word'], refused: [], tabsLeft: 2 })
    expect(s.ok).toBe(false)
    expect(s.lines).toHaveLength(3)
    expect(s.lines[1]).toContain('Word')
    expect(tidySummary({ stash: '', apps: 0, tabs: 0, waiting: [], refused: [], tabsLeft: 0 }).lines).toEqual(['Rien n’a été fermé.'])
  })
  it('reports what could not be reopened', () => {
    expect(reopenSummary({ apps: 1, tabs: 3, failed: ['Teams'] })).toEqual({ ok: false, lines: ['Rouvert : 1 appli et 3 onglets.', 'Impossible de rouvrir Teams.'] })
  })
  it('explains why an app is left alone', () => {
    expect(appNote(data.apps[1])).toBe('Tu viens de l’utiliser')
    expect(appNote(data.apps[0])).toContain('Pas utilisée')
  })
})

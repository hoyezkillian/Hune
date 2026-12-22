import { describe, expect, it } from 'vitest'
import { parseSite, summary } from './modes'

describe('summary', () => {
  it('groups results into plain sentences', () => {
    const s = summary([
      { name: 'Steam', action: 'opened' }, { name: 'Discord', action: 'opened' }, { name: 'Spotify', action: 'opened' },
      { name: 'Teams', action: 'closed' },
    ])
    expect(s).toEqual({ ok: true, lines: ['Ouvert : Steam, Discord et Spotify.', 'Fermé : Teams.'] })
  })
  it('flags programs that are still open', () => {
    const s = summary([{ name: 'Word', action: 'waiting' }])
    expect(s.ok).toBe(false)
    expect(s.lines[0]).toContain('Word')
  })
  it('says so when there was nothing to do', () => {
    expect(summary([])).toEqual({ ok: true, lines: ['Rien à faire : tout était déjà en place.'] })
  })
})

describe('parseSite', () => {
  it('accepts a bare domain or a full address', () => {
    expect(parseSite('netflix.com')).toEqual({ id: 'https://netflix.com/', name: 'netflix.com' })
    expect(parseSite('https://www.youtube.com/feed')).toEqual({ id: 'https://www.youtube.com/feed', name: 'youtube.com' })
  })
  it('refuses anything that is not a website', () => {
    for (const bad of ['', 'netflix', 'mon site.fr', 'file:///C:/x.exe', 'javascript:alert(1)']) expect(parseSite(bad)).toBeNull()
  })
})

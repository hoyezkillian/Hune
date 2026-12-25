import { describe, expect, it } from 'vitest'
import { parseLinks, siteAddress, siteName } from './siteLinks'

describe('siteAddress', () => {
  it('completes what people really type', () => {
    expect(siteAddress('youtube.com')).toBe('https://youtube.com/')
    expect(siteAddress(' https://www.twitch.tv/keywoz ')).toBe('https://www.twitch.tv/keywoz')
    expect(siteAddress('http://192.168.1.20:8080')).toBe('http://192.168.1.20:8080/')
    expect(siteAddress('localhost:3000')).toBe('https://localhost:3000/')
  })

  it('refuses anything that is not a website', () => {
    for (const bad of ['', 'youtube', 'mon site', 'javascript:alert(1)', 'JavaScript://x.fr/%0aalert(1)', 'file:///C:/x', 'data:text/html,x', 'ftp://a.fr', 'https://']) {
      expect(siteAddress(bad)).toBeNull()
    }
  })
})

describe('parseLinks', () => {
  it('keeps good links once, and drops the rest', () => {
    const raw = JSON.stringify([{ name: 'YT', url: 'https://youtube.com' }, { url: 'https://youtube.com/' }, { name: '', url: 'https://www.twitch.tv' }, { name: 'x', url: 'javascript:alert(1)' }, null, 4])
    expect(parseLinks(raw)).toEqual([{ name: 'YT', url: 'https://youtube.com/' }, { name: 'twitch.tv', url: 'https://www.twitch.tv/' }])
    expect(parseLinks(null)).toEqual([])
    expect(parseLinks('nope')).toEqual([])
    expect(siteName('https://www.twitch.tv/')).toBe('twitch.tv')
  })
})

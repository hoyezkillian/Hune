import { describe, expect, it } from 'vitest'
import { phoneKind, phoneUrl, qrPath, topicFromHash } from './link'

describe('relier un téléphone', () => {
  const topic = 'hune-7k2m-x9qd-4hbt-w3nz'
  it('retrouve le code dans l’adresse du QR code', () => {
    expect(topicFromHash(new URL(phoneUrl(topic)).hash)).toBe(topic)
  })
  it('refuse ce qui n’est pas un code de Hune', () => {
    for (const h of ['', '#/phone/', '#/phone/annonces', `#/phone/${topic}?x=1`, `#/phone/${topic}/..`, `#/${topic}`]) expect(topicFromHash(h), h).toBeNull()
  })
  it('reconnaît le téléphone', () => {
    expect(phoneKind('Mozilla/5.0 (Linux; Android 16; Pixel 9)')).toBe('android')
    expect(phoneKind('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)')).toBe('iphone')
    expect(phoneKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other')
  })
  it('laisse un bord vide autour du QR code', () => {
    const { size, d } = qrPath(phoneUrl(topic))
    expect(size).toBeGreaterThan(28)
    expect(d.startsWith('M4 4h1')).toBe(true) // coin du premier repère
  })
})

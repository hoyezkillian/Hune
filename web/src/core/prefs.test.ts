import { describe, expect, it } from 'vitest'
import { defaultLook, defaultPrefs, menuWidth, parsePrefs } from './prefs'

describe('parsePrefs', () => {
  it('falls back to the defaults when nothing or garbage is saved', () => {
    expect(parsePrefs(null)).toEqual(defaultPrefs)
    expect(parsePrefs('oops')).toEqual(defaultPrefs)
    expect(parsePrefs('[1,2]')).toEqual(defaultPrefs)
  })

  it('keeps valid values and replaces invalid ones', () => {
    expect(parsePrefs(JSON.stringify({ icons: 12, text: 'large', menuHints: false, motion: 'no', ascii: false })))
      .toEqual({ ...defaultPrefs, icons: 12, text: 'large', menuHints: false, ascii: false })
    expect(parsePrefs(JSON.stringify({ text: 'small', menu: false }))).toEqual({ ...defaultPrefs, text: 'small', menu: false })
    expect(parsePrefs(JSON.stringify({ icons: 18, text: 'huge' }))).toEqual(defaultPrefs)
  })

  it('keeps a known color theme and two real colors', () => {
    const custom = { palette: 'custom', tint: ['#112233', '#AABBCC'], glow: 'vivid' }
    expect(parsePrefs(JSON.stringify(custom))).toMatchObject(custom)
    expect(parsePrefs(JSON.stringify({ palette: 'neon', tint: ['red;x', '#000000'], glow: 3 }))).toEqual(defaultPrefs)
  })

  it('keeps only known modules in the hidden list', () => {
    expect(parsePrefs(JSON.stringify({ hidden: ['stream', 'nope', 'stream', 3] })).hidden).toEqual(['stream'])
    expect(parsePrefs(JSON.stringify({ hidden: 'stream' })).hidden).toEqual([])
  })

  it('reads the menu choices and refuses impossible ones', () => {
    expect(parsePrefs(JSON.stringify({ menuSpace: 'airy', menuWidth: 9000, iconFrames: false, footHidden: ['theme', 'settings'] })))
      .toEqual({ ...defaultPrefs, menuSpace: 'airy', menuWidth: menuWidth.max, iconFrames: false, footHidden: ['theme'] })
    expect(parsePrefs(JSON.stringify({ menuSpace: 'huge', menuWidth: '300', footHidden: 'theme' }))).toEqual(defaultPrefs)
  })

  it('« Remettre l’affichage par défaut » ne touche ni au menu rangé ni aux notifications', () => {
    const mine = { popups: true, popupPlace: 'tr' as const, popupsOff: ['reminder' as const], names: { care: 'Mon ordi' } }
    expect(defaultLook({ ...defaultPrefs, ...mine, text: 'large', palette: 'ocean' as never })).toEqual({ ...defaultPrefs, ...mine })
  })
})

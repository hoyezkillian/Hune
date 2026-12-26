import { describe, expect, it } from 'vitest'
import { staticCommands } from '../search/commands'
import { keepSection, lastSection, sections } from './sections'

describe('sections des Réglages', () => {
  const opens: string[] = sections.flatMap((s) => [...s.opens])

  it('chaque recherche vers Réglages trouve sa section', () => {
    for (const c of staticCommands.filter((c) => c.route === 'settings' && c.anchors)) expect(c.anchors!.some((a) => opens.includes(a)), c.id).toBe(true)
  })

  it('un repère n’est que dans une section, et existe dans une page', () => {
    expect(new Set(opens).size).toBe(opens.length)
    const pages = Object.values(import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>).join('\n')
    for (const a of opens) expect(pages, a).toContain(`anchor="${a}"`)
  })

  it('retient la section ouverte, et repart de la première sinon', () => {
    const kept: Record<string, string> = {}
    const store = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v } }
    expect(lastSection(store)).toBe('general')
    keepSection('ai', store)
    expect(lastSection(store)).toBe('ai')
    kept['hune-settings-section'] = 'disparue'
    expect(lastSection(store)).toBe('general')
  })
})

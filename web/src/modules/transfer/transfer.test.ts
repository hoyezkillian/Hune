import { describe, expect, it } from 'vitest'
import files from '../../../../agent/internal/transfer/files.go?raw'
import tables from '../../../../agent/internal/transfer/tables.go?raw'
import { readBrowser, writeBrowser } from './browser'
import { itemName } from './items'

function store(data: Record<string, string>) {
  const m = new Map(Object.entries(data))
  return { get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('réglages de la page', () => {
  it('reprend tout Hune, même un réglage inconnu, et rien d’autre', () => {
    const data = { theme: 'light', 'hune-prefs': '{}', 'hune.welcome.hidden': '1', 'hune-lang': 'en', 'hune-nouveau': 'x', 'hune-colors': 'a', 'hune-obs-video': 'on', autre: 'x' }
    expect(Object.keys(readBrowser(store(data))).sort()).toEqual(['hune-lang', 'hune-nouveau', 'hune-prefs', 'hune.welcome.hidden', 'theme'])
  })

  it('pose les réglages sans toucher à un montage commencé ici', () => {
    const s = store({ 'hune-prefs': 'ici', 'hune-editor-123': 'ici', 'hune-editor-format': 'ici' })
    writeBrowser({ 'hune-prefs': 'a', 'hune-editor-123': 'a', 'hune-editor-456': 'a', 'hune-editor-format': 'a', 'hune-colors': 'a', autre: 'a', 'hune-x': 5 }, s)
    expect(['hune-prefs', 'hune-editor-123', 'hune-editor-456', 'hune-editor-format', 'hune-colors', 'autre', 'hune-x'].map(s.getItem)).toEqual(['a', 'ici', 'a', 'a', null, null, null])
  })

  it('supporte un fichier sans réglages de page', () => {
    for (const x of [null, undefined, 'texte', []]) expect(() => writeBrowser(x, store({}))).not.toThrow()
  })
})

it('chaque partie d’une sauvegarde a un nom lisible', () => {
  const ids = [...files.matchAll(/\{name: "([^"]+)"/g)].map((m) => m[1])
  ids.push(...[...tables.matchAll(/\{"(\w+\.db)", "(\w+)"\}/g)].map((m) => `${m[1]}/${m[2]}`))
  expect(ids.length).toBeGreaterThan(15)
  for (const id of ids) expect(itemName(id), id).not.toBe(id)
})

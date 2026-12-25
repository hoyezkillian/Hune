import { describe, expect, it } from 'vitest'

// Une accolade oubliée dans un @media ne casse rien sur grand écran, mais enlève tous les styles
// qui suivent sur les petites fenêtres : ni la compilation ni l'œil ne le voient.
const files = import.meta.glob<string>('./**/*.css', { query: '?raw', import: 'default', eager: true })

describe('feuilles de style', () => {
  it.each(Object.entries(files))('%s ferme toutes ses accolades', (_, source) => {
    const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css.length).toBeGreaterThan(100)
    expect(css.split('{').length).toBe(css.split('}').length)
  })
})

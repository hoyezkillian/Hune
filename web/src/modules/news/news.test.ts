import { describe, expect, it } from 'vitest'
import { news } from './news'

const rank = (v: string) => v.slice(1).split('.').reduce((sum, n) => sum * 1000 + Number(n), 0)

describe('nouveautés', () => {
  it('va de la plus récente à la plus ancienne, sans doublon', () => {
    const ranks = news.map((n) => rank(n.version))
    expect(ranks).toEqual([...new Set(ranks)].sort((a, b) => b - a))
  })

  it('dit la même chose en français et en anglais', () => {
    for (const n of news) {
      expect(n.version).toMatch(/^v\d+\.\d+\.\d+$/)
      expect(new Date(n.date).getTime(), n.version).not.toBeNaN()
      expect(n.fr.length, n.version).toBeGreaterThan(0)
      expect(n.en.length, n.version).toBe(n.fr.length)
      // Hune n'affiche que 12 lignes de 300 caractères avant une mise à jour (agent/internal/update/news.go)
      expect(n.fr.length, n.version).toBeLessThanOrEqual(12)
      for (const line of [...n.fr, ...n.en]) {
        expect(line.trim()).not.toBe('')
        expect(line.length, line).toBeLessThanOrEqual(300)
      }
    }
  })
})

import { expect, it } from 'vitest'

// La police « Hune ASCII » (src/fonts/hune-ascii.woff2) ne contient que ces caractères. Un autre
// viendrait d'une police du PC, pas toujours de la même largeur : le dessin se décalerait.
const known = /[ -~\n -ÿŒœ‘’“”…€←↑→↓─-▟▶▸◀○●]/gu
const files = import.meta.glob<string>(['../**/*rt.ts', '../**/*.tsx'], { query: '?raw', import: 'default', eager: true })

it('n’utilise dans les dessins que des caractères de la police livrée', () => {
  let seen = 0
  for (const [path, source] of Object.entries(files)) {
    const drawings = path.endsWith('.tsx')
      ? [...source.matchAll(/<pre aria-hidden>\{String\.raw`([^`]*)`|\bart(?:Calm)? ?= ?\{?(?:String\.raw`([^`]*)`|'([^'\n]*)')/g)].map((m) => m[1] ?? m[2] ?? m[3])
      : [source.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')]
    for (const d of drawings) {
      seen++
      expect(d.replace(known, ''), path).toBe('')
    }
  }
  expect(seen).toBeGreaterThan(20)
})

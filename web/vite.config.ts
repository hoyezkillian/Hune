import { execSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { i18n } from './i18n/plugin.ts'

// Dernière version publiée (tag git v*), affichée dans la barre latérale du site de démo.
// Dans le .exe, c'est l'agent qui donne sa propre version via /api/update.
function lastTag(): string {
  try {
    return execSync('git describe --tags --abbrev=0 --match "v*"', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}

// `base: './'` : chemins relatifs, le site marche aussi bien en local
// que sur GitHub Pages (servi sous /hune/) ou sur un sous-domaine.
export default defineConfig({
  plugins: [i18n(), react()],
  base: './',
  server: { fs: { allow: ['..'] } }, // le dessin du défi est partagé avec l'agent (agent/internal/challenge/draw.js)
  test: { css: true }, // css.test.ts relit les feuilles de style
  define: { __APP_VERSION__: JSON.stringify(lastTag()) },
})

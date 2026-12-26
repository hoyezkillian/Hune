// Écrit le texte d'une release GitHub à partir de web/src/modules/news/news.json, la même liste que
// celle affichée dans Hune. S'arrête en erreur si la version n'y est pas : pas de release sans nouveautés.
// Usage : node scripts/release-notes.mjs v1.0.1
// L'anglais va dans un commentaire, invisible sur GitHub : Hune le lit pour l'afficher avant la
// mise à jour (agent/internal/update/news.go).
import { readFileSync } from 'node:fs'

const version = process.argv[2]
const news = JSON.parse(readFileSync(new URL('../web/src/modules/news/news.json', import.meta.url), 'utf8'))
const entry = news.find((n) => n.version === version)
if (!entry) {
  console.error(`Pas de nouveautés pour ${version} : les ajouter en haut de web/src/modules/news/news.json`)
  process.exit(1)
}
const list = (items) => items.map((i) => `- ${i}`).join('\n')

console.log(`## Nouveautés

${list(entry.fr)}

<!-- What's new
${list(entry.en)}
-->

## Télécharger

Télécharge le fichier de ton système, puis double-clique dessus : le dashboard s'ouvre dans ton navigateur.

- **Windows** : Hune.exe
- **Linux** (PC, serveur) : hune-linux-amd64
- **Raspberry Pi / ARM** : hune-linux-arm64
- **Mac (Apple Silicon)** : hune-darwin-arm64`)

// `npm run build:site` : la version publique (khoyez.me/hune), en plus du build normal.
// Hune s'affiche avec du JavaScript : un moteur qui ne le lance pas verrait une page vide.
// On écrit donc la page d'accueil en français dans dist/index.html, avec son titre et son adresse.
// Le .exe ne passe jamais par ici : son index.html reste celui de `npm run build`.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'vite'

const SITE = 'https://khoyez.me/hune/'
const root = join(import.meta.dirname, '..')
const file = join(root, 'dist/index.html')

// Node n'a pas de navigateur : juste ce que les fichiers de la page lisent en se chargeant.
const memory = new Map([['hune-lang', 'fr'], ['theme', 'dark']])
const localStorage = { getItem: (k: string) => memory.get(k) ?? null, setItem: () => {}, removeItem: () => {} }
Object.assign(globalThis, {
  localStorage,
  window: { localStorage, location: new URL(SITE), addEventListener: () => {}, removeEventListener: () => {} },
  document: { documentElement: { dataset: { theme: 'dark' }, style: {} } },
})

const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
let page: string
let title: string
try {
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { LandingScreen } = await vite.ssrLoadModule('/src/modules/landing/LandingScreen.tsx')
  const { landingTitle } = await vite.ssrLoadModule('/src/modules/landing/title.ts')
  page = renderToStaticMarkup(createElement(LandingScreen)).replaceAll(/(src|href)="\/(?!\/)/g, '$1="./')
  title = landingTitle
} finally {
  await vite.close()
}

const html = readFileSync(file, 'utf8')
const description = /<meta name="description" content="([^"]+)"/.exec(html)?.[1]
if (!description) throw new Error('description absente de dist/index.html')

/** Remplace un repère qui doit exister : sinon le site partirait sans ses textes, sans erreur. */
function put(text: string, mark: string, by: string): string {
  if (!text.includes(mark)) throw new Error(`repère absent de dist/index.html : ${mark}`)
  return text.replace(mark, () => by)
}

const head = `<title>${title}</title>
    <link rel="canonical" href="${SITE}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Hune" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:url" content="${SITE}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${SITE}captures/overview.jpg" />
    <meta name="twitter:card" content="summary_large_image" />`

// Avec JavaScript, le texte est vidé avant d'être dessiné : rien ne clignote à l'ouverture de la démo.
const body = `<div id="root">${page}</div>
    <script>document.getElementById('root').textContent=''</script>`

writeFileSync(file, put(put(html, '<title>Hune</title>', head), '<div id="root"></div>', body))
console.log(`dist/index.html : page d'accueil écrite (${Math.round(page.length / 1024)} Ko)`)

// Dessine les images du Store à partir du logo (web/public/favicon.svg), avec Playwright.
// À relancer seulement si le logo change : node store/images.mjs
import { mkdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const here = dirname(fileURLToPath(import.meta.url))
const svg = await readFile(join(here, '../web/public/favicon.svg'), 'utf8')
const logo = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

/** nom du fichier, largeur, hauteur, part de l'image prise par le logo */
const files = []
const tile = (name, w, h, part, scales) => { for (const s of scales) files.push([`${name}.scale-${s}`, Math.round(w * s / 100), Math.round(h * s / 100), part]) }
tile('StoreLogo', 50, 50, 1, [100, 200])
tile('Square44x44Logo', 44, 44, 1, [100, 200])
tile('Square71x71Logo', 71, 71, 0.66, [100, 200])
tile('Square150x150Logo', 150, 150, 0.6, [100, 200])
tile('Square310x310Logo', 310, 310, 0.5, [100])
tile('Wide310x150Logo', 310, 150, 0.6, [100, 200])
// Barre des tâches et menu Démarrer : tailles exactes, sans cadre de couleur autour.
for (const s of [16, 24, 32, 48, 256]) for (const form of ['', '_altform-unplated', '_altform-lightunplated']) files.push([`Square44x44Logo.targetsize-${s}${form}`, s, s, 1])

await mkdir(join(here, 'images'), { recursive: true })
await mkdir(join(here, 'extension'), { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
async function draw(path, w, h, part) {
  const size = Math.round(Math.min(w, h) * part)
  await page.setViewportSize({ width: w, height: h })
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center}</style><img src="${logo}" width="${size}" height="${size}">`)
  await page.locator('img').evaluate((i) => i.decode())
  await page.screenshot({ path, omitBackground: true })
}
for (const [name, w, h, part] of files) await draw(join(here, 'images', `${name}.png`), w, h, part)
await draw(join(here, 'extension', 'logo-300.png'), 300, 300, 1)
await browser.close()
console.log(`${files.length + 1} images`)

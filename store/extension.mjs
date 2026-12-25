// Prépare le .zip de l'extension « Tout ranger » pour la boutique d'Edge : dist/store/extension-edge.zip.
// Le code est celui embarqué dans Hune ; seule l'autorisation « localhost » est retirée, car cette
// version ne cherche Hune qu'à 127.0.0.1 et la boutique n'accepte que les autorisations utiles.
// Usage : node store/extension.mjs
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'dist/store')
const dir = join(out, 'extension')
const zip = join(out, 'extension-edge.zip')
await mkdir(out, { recursive: true })
await rm(dir, { recursive: true, force: true })
await rm(zip, { force: true })
await cp(join(root, 'agent/internal/tidy/extension'), dir, { recursive: true })
const file = join(dir, 'manifest.json')
const manifest = JSON.parse(await readFile(file, 'utf8'))
manifest.host_permissions = manifest.host_permissions.filter((h) => h.includes('127.0.0.1'))
await writeFile(file, JSON.stringify(manifest, null, 2) + '\n')
// Le manifeste doit être à la racine du .zip. tar est présent partout sous Windows 10 et plus.
if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', zip, '-C', dir, '.'])
else execFileSync('zip', ['-qr', zip, '.'], { cwd: dir })
console.log(`${zip} (version ${manifest.version})`)

// Conversion d'images dans la page elle-même (canvas) : rien à installer, et ça marche aussi
// dans la démo. Les photos d'iPhone (HEIC) passent par l'agent : les navigateurs ne les lisent pas.
import { fitsAlready, stem } from './files'

export type ImageFormat = 'jpg' | 'png' | 'webp'
const mime: Record<ImageFormat, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

function toBlob(canvas: HTMLCanvasElement, format: ImageFormat, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => {
    // Un navigateur qui ne sait pas écrire un format rend du PNG sans prévenir.
    if (b?.type === mime[format]) resolve(b)
    else reject(new Error(b ? 'Ton navigateur ne sait pas créer ce format. Choisis JPG ou PNG.' : 'Cette image est trop grande pour être convertie.'))
  }, mime[format], quality))
}

/** Dessine l'image à l'endroit (une photo de téléphone est souvent enregistrée couchée). */
async function draw(file: Blob, format: ImageFormat, scale = 1) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Cette image est illisible ou abîmée.') })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cette image est trop grande pour être convertie.')
  if (format === 'jpg') { // pas de transparence en JPG : fond blanc plutôt que noir
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return canvas
}

export async function convertImage(file: File, format: ImageFormat) {
  return { blob: await toBlob(await draw(file, format), format, 0.92), name: `${stem(file.name)}.${format}` }
}

/** Baisse la qualité, puis la taille de l'image, jusqu'à passer sous la limite. */
export async function shrinkImage(file: File, limitMb: number) {
  const name = `${stem(file.name)} (Discord).jpg`
  for (let scale = 1; scale > 0.1; scale *= 0.75) {
    const canvas = await draw(file, 'jpg', scale)
    for (const quality of [0.9, 0.8, 0.7]) {
      const blob = await toBlob(canvas, 'jpg', quality)
      if (fitsAlready(blob.size, limitMb)) return { blob, name }
    }
  }
  throw new Error(`Impossible de descendre sous ${limitMb} Mo.`)
}

/** Démo : le navigateur enregistre lui-même le fichier. */
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

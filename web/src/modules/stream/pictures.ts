// Les images choisies par la personne, réduites dans la page avant d'être gardées par Hune.

import type { ChangeEvent } from 'react'

const unreadable = () => new Error('Image illisible.')

async function open(file: File) {
  return createImageBitmap(file).catch(() => { throw unreadable() })
}

function paint(image: ImageBitmap, w: number, h: number, sx = 0, sy = 0, sw = image.width, sh = image.height) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  const ctx = c.getContext('2d')
  if (!ctx) throw unreadable()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, c.width, c.height)
  return { c, ctx }
}

const readAsUrl = (file: File) => new Promise<string>((ok, ko) => {
  const reader = new FileReader()
  reader.onload = () => ok(String(reader.result))
  reader.onerror = () => ko(unreadable())
  reader.readAsDataURL(file)
})

/** L'image d'un jeu, à la forme des vignettes de Steam. */
export async function gameCover(file: File): Promise<string> {
  const image = await open(file)
  const k = Math.min(image.width / 460, image.height / 215), w = 460 * k, h = 215 * k
  const { c } = paint(image, 460, 215, (image.width - w) / 2, (image.height - h) / 2, w, h)
  image.close()
  return c.toDataURL('image/jpeg', 0.85)
}

/**
 * Une image entière, dans son poids maximum (longueur du texte base64). La transparence est gardée ;
 * un GIF assez léger reste animé, sinon seule sa première image sert.
 */
export async function wholePicture(file: File, side: number, limit: number): Promise<{ image: string; ratio: number }> {
  const bitmap = await open(file)
  const ratio = bitmap.width / bitmap.height
  if (file.type === 'image/gif' && file.size * 1.37 < limit) { bitmap.close(); return { image: await readAsUrl(file), ratio } }
  for (let max = side; ; max *= 0.75) {
    const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const { c, ctx } = paint(bitmap, bitmap.width * k, bitmap.height * k)
    const pixels = ctx.getImageData(0, 0, c.width, c.height).data
    let clear = false
    for (let i = 3; i < pixels.length && !clear; i += 4) clear = pixels[i] < 250
    const image = clear ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9)
    if (image.length < limit || max < 100) { bitmap.close(); return { image, ratio } }
  }
}

/** Le fichier choisi, et le champ vidé : le même fichier peut être repris. */
export function pickFile(e: ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0]
  e.target.value = ''
  return file
}

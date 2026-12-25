// Ce que chaque fichier permet de faire, séparé de l'affichage pour être testé.
// Les listes de formats suivent celles de agent/internal/toolbox/module.go.

export type FileKind = 'video' | 'audio' | 'image' | 'heic' | 'pdf'
export type ToolId = 'discord' | 'mp4' | 'mp3' | 'gif' | 'jpg' | 'png' | 'webp' | 'pdf' | 'pages'

const extensions: Record<FileKind, string[]> = {
  video: ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', 'wmv', 'flv', 'ts', 'mts', '3gp'],
  audio: ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'opus', 'wma'],
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'],
  heic: ['heic', 'heif'],
  pdf: ['pdf'],
}

const ext = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase()
export const stem = (name: string) => (name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name)

export const kindOf = (name: string): FileKind | null =>
  (Object.keys(extensions) as FileKind[]).find((k) => name.includes('.') && extensions[k].includes(ext(name))) ?? null

export const accept = (...kinds: FileKind[]) => kinds.flatMap((k) => extensions[k].map((e) => `.${e}`)).join(',')
export const acceptAll = accept('video', 'audio', 'image', 'heic', 'pdf')

export const toolLabel: Record<ToolId, string> = {
  discord: 'Alléger pour Discord', mp4: 'Convertir en MP4', mp3: 'Garder le son (MP3)', gif: 'Faire un GIF',
  jpg: 'Convertir en JPG', png: 'Convertir en PNG', webp: 'Convertir en WebP', pdf: 'Faire un PDF', pages: 'Garder des pages',
}

/** Les outils qui vont avec TOUS les fichiers déposés ; vide si le mélange n'a pas de sens. */
export function toolsFor(names: string[]): ToolId[] {
  const kinds = new Set(names.map(kindOf))
  if (kinds.size === 0 || kinds.has(null)) return []
  const only = (...allowed: FileKind[]) => [...kinds].every((k) => allowed.includes(k!))
  if (only('video')) return ['discord', 'mp4', 'mp3', 'gif']
  if (only('audio')) return ['discord', 'mp3']
  if (only('video', 'audio')) return ['discord', 'mp3']
  if (only('image')) return ['jpg', 'png', 'webp', 'discord', 'pdf']
  if (only('image', 'heic')) return ['jpg', 'png', 'pdf']
  if (only('pdf')) return names.length === 1 ? ['pages'] : ['pdf']
  if (only('pdf', 'image', 'heic')) return ['pdf']
  return []
}

// Limites d'envoi de Discord (support.discord.com, relu le 25 déc. 2026), en Mo.
export const limits = [
  { mb: 20, label: 'Compte gratuit', hint: '20 Mo' },
  { mb: 50, label: 'Nitro Basic', hint: '50 Mo' },
  { mb: 500, label: 'Nitro', hint: '500 Mo' },
  { mb: 10, label: 'Plus petit', hint: '10 Mo' },
] as const

export const fitsAlready = (bytes: number, limitMb: number) => bytes < limitMb * 1_000_000

/** Déplace un élément de la liste (ordre des pages d'un PDF) */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || to < 0 || to >= list.length) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** 18,8 Mo : en Mo de 1 000 000 d'octets, comme les limites annoncées par Discord */
export function fileSize(bytes: number) {
  const n = (v: number, digits: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits })
  if (bytes >= 1e9) return `${n(bytes / 1e9, 1)} Go`
  if (bytes >= 1e6) return `${n(bytes / 1e6, 1)} Mo`
  return `${Math.max(1, Math.round(bytes / 1e3))} Ko`
}

// Le bloc « Mes liens » : lecture et contrôle des adresses, sans affichage (siteLinks.test.ts).
export interface SiteLink { name: string; url: string }

export const NOTE_KEY = 'hune-note'
export const NOTE_MAX = 5000
export const LINKS_KEY = 'hune-links'
export const LINKS_MAX = 24

/** « youtube.com » devient une vraie adresse. null si ce n'est pas un site web. */
export function siteAddress(typed: string): string | null {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return null
  // « localhost:3000 » ressemble à un protocole : seul « xxx:// » en est un, avec les pièges connus.
  if (/^(javascript|data|file|vbscript|blob):/i.test(text)) return null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
    return url.href
  } catch {
    return null
  }
}

/** Le nom du site, sans « www. » */
export const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, '')

export function parseLinks(raw: string | null): SiteLink[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(list)) return []
    const out: SiteLink[] = []
    for (const item of list) {
      const { name, url } = (item ?? {}) as Record<string, unknown>
      const clean = typeof url === 'string' ? siteAddress(url) : null
      if (!clean || out.some((l) => l.url === clean)) continue
      out.push({ url: clean, name: typeof name === 'string' && name.trim() ? name.slice(0, 40) : siteName(clean) })
    }
    return out.slice(0, LINKS_MAX)
  } catch {
    return []
  }
}

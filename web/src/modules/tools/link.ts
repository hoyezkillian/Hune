// Le lien à récupérer, gardé hors de la carte : Ctrl+K peut l'y poser avant que la page s'ouvre.
import { useSyncExternalStore } from 'react'

/** Premier lien YouTube ou TikTok d'une phrase. L'agent vérifie de nouveau l'adresse (link.go). */
export const videoLinkIn = (text: string): string | null =>
  /https?:\/\/(?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be|tiktok\.com)\/[^\s<>"«»]+/i.exec(text)?.[0] ?? null

let link = ''
const listeners = new Set<() => void>()

export function setVideoLink(url: string) {
  link = url
  listeners.forEach((l) => l())
}

export const useVideoLink = () =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => link)

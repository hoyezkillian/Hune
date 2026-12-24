import { useEffect, useState } from 'react'
import { isLive, obsShot } from '../../core/api'

// Page cachée ou autre onglet de HUNE Studio : OBS n'a pas à fabriquer d'images pour rien.
const onScreen = () => !document.hidden && !!document.querySelector('.scenes-panel')?.getClientRects().length

/**
 * Aperçu d'une scène, redemandé dès que le précédent est arrivé (au plus toutes les `everyMs`).
 * En pause quand la page est cachée, pour ne rien coûter pendant le jeu.
 * `version` : en démo, l'aperçu n'est redessiné que quand la scène change.
 */
export function useShot(scene: string, width: number, everyMs: number, version: unknown) {
  const [shot, setShot] = useState<{ scene: string; image: string } | null>(null)
  const redraw = isLive ? null : version
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    async function next() {
      const visible = onScreen()
      if (visible || !isLive) {
        try {
          const image = await obsShot(scene, width)
          if (!cancelled) setShot({ scene, image })
        } catch { /* scène renommée ou OBS fermé : la prochaine lecture de l'état le dira */ }
      }
      if (!cancelled && isLive) timer = setTimeout(next, visible ? everyMs : 500)
    }
    next()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [scene, width, everyMs, redraw])
  return shot?.scene === scene ? shot.image : ''
}

// La caméra et le chat de la vignette : quelle image demander à OBS, et quelle place pour chacun.
import type { ObsState, PanelSettings } from '../../core/types'

/** camName : ce que voient les spectateurs, à la place d'une caméra. Même mot dans settings.go. */
export const LIVE_SCENE = '@live'

/** Les caméras posées dans les scènes d'OBS, celles de la scène affichée d'abord */
export function webcams(obs: ObsState): string[] {
  const scenes = [...obs.scenes].sort((a, b) => Number(b.name === obs.current) - Number(a.name === obs.current))
  return [...new Set(scenes.flatMap((s) => s.items.filter((i) => i.kind === 'webcam').map((i) => i.name)))]
}

/** Ce qu'il faut demander à OBS ; '' s'il n'y a pas de caméra. Une caméra renommée laisse la place à la première. */
export function pictured(obs: ObsState, camName: PanelSettings['camName']): string {
  if (camName === LIVE_SCENE) return obs.current
  const all = webcams(obs)
  return all.includes(camName) ? camName : (all[0] ?? '')
}

/** Mêmes bornes que settings.go */
export const clampShare = (v: number) => Math.min(0.8, Math.max(0.2, v))

export const sideBySide = (l: PanelSettings['layout']) => l === 'left' || l === 'right'
const CAM = 16 / 9

/** Largeur sur hauteur des deux ensemble : tant qu'on n'a pas choisi de hauteur, la caméra garde sa forme et le chat prend sa part. */
export const duoRatio = (layout: PanelSettings['layout'], share: number) => (sideBySide(layout) ? CAM / (1 - share) : CAM * (1 - share))

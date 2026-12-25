// Affiche une petite scène de `scenes.tsx`, animée ou non.
import { useEffect, useState, type ReactNode } from 'react'
import { usePrefs } from '../../core/prefs'
import type { ProfileId } from './profiles'
import { profileDrawings, scenes } from './scenes'
import type { StopId } from './tourSteps'
import './scenes.css'

const STEP_MS = 1000
const HOLD = 2 // la dernière image reste plus longtemps : c'est elle qui explique

const Frame = ({ children }: { children: ReactNode }) => <svg className="scene" viewBox="0 0 300 116" aria-hidden>{children}</svg>

/** Rejoue la scène en boucle ; sans animation, on montre directement sa dernière image. */
export function SceneView({ id }: { id: StopId }) {
  const { steps, draw } = scenes[id]
  const { motion } = usePrefs()
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const moving = motion && !still
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!moving) return
    const timer = setInterval(() => setN((v) => v + 1), STEP_MS)
    return () => clearInterval(timer)
  }, [moving])
  const loop = steps + HOLD
  // Une clé par tour : la scène repart du début d'un coup, sans tout rembobiner à l'envers.
  return <Frame key={Math.floor(n / loop)}>{draw(moving ? Math.min(n % loop, steps - 1) : steps - 1)}</Frame>
}

/** Le dessin d'une réponse à « Tu fais quoi avec ton PC ? » */
export const ProfileDrawing = ({ id }: { id: ProfileId }) => <svg className="scene profile-scene" viewBox="0 0 100 72" aria-hidden>{profileDrawings[id]}</svg>

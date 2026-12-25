import { useEffect, useState } from 'react'
import { usePrefs } from '../core/prefs'
import { markSplashSeen, shouldPlaySplash, splashSeen } from './splashOnce'

// Écran d'entrée : les trois pièces du logo arrivent (la hune par la gauche, le haut du mât
// d'en haut, le bas d'en bas) et s'emboîtent, puis « HUNE » apparaît. Environ 1,6 s, puis
// fondu. Un clic ou une touche le passe. Les formes sont celles de public/favicon.svg.
const DURATION = 1600
const FADE = 300

export function Splash() {
  const { motion } = usePrefs()
  const [state, setState] = useState<'play' | 'leave' | 'done'>(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    return shouldPlaySplash(motion, reduced, splashSeen()) ? 'play' : 'done'
  })

  useEffect(() => {
    if (state === 'done') return
    markSplashSeen()
    const t = setTimeout(() => setState(state === 'play' ? 'leave' : 'done'), state === 'play' ? DURATION : FADE)
    return () => clearTimeout(t)
  }, [state])

  useEffect(() => {
    if (state !== 'play') return
    const skip = () => setState('leave')
    window.addEventListener('keydown', skip)
    return () => window.removeEventListener('keydown', skip)
  }, [state])

  if (state === 'done') return null
  return (
    <div className={`splash${state === 'leave' ? ' leave' : ''}`} onClick={() => setState('leave')} aria-hidden="true">
      <svg viewBox="0 0 256 256" className="splash-logo">
        <rect className="splash-top" x="116" y="36" width="24" height="34" rx="8" />
        <path className="splash-platform" d="M44 82H212L180 140H76Z" />
        <rect className="splash-bottom" x="116" y="152" width="24" height="68" rx="8" />
      </svg>
      <div className="splash-word">HUNE</div>
    </div>
  )
}

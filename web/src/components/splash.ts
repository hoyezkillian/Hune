// Animation d'entrée (le logo qui s'assemble) : jouée une seule fois par visite,
// sauf si l'utilisateur a coupé les animations (Réglages ou réglage du système).

const KEY = 'hune-splash-seen'

/** Décide s'il faut jouer l'animation. Logique pure, testée dans splash.test.ts. */
export function shouldPlaySplash(motion: boolean, reducedMotion: boolean, seen: boolean): boolean {
  return motion && !reducedMotion && !seen
}

/** Lit l'état du navigateur. Si sessionStorage est inaccessible (navigation privée stricte), retourne true :
 *  on préfère ne pas jouer l'animation plutôt que la rejouer à chaque rechargement. */
export function splashSeen(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return true
  }
}

export function markSplashSeen() {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    /* rien à garder */
  }
}

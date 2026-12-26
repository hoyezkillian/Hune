// Donne les couleurs de Hune au panneau par-dessus le jeu, à l'ouverture puis à chaque changement :
// il a son propre navigateur et ne voit pas ces réglages. Seulement depuis ce PC, pas un téléphone.
import { useEffect } from 'react'
import { isLive, savePanel } from '../../core/api'
import { useHuneTheme } from './useHuneTheme'

const here = isLive && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

export function PanelColors() {
  const now = JSON.stringify(useHuneTheme())
  useEffect(() => {
    if (!here) return
    const later = setTimeout(() => { savePanel({ theme: JSON.parse(now) }).catch(() => {}) }, 400) // une couleur tirée au curseur change sans arrêt
    return () => clearTimeout(later)
  }, [now])
  return null
}

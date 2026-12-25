// Compteur de la démo : une semaine normale. Les totaux sont calculés à partir des jours.
import type { Savings } from './types'

const perDay = [[2, 1], [1, 2], [3, 2], [0, 1], [2, 2], [4, 2], [2, 1]]
const day = (i: number) => {
  const d = new Date()
  d.setDate(d.getDate() - 6 + i)
  return d.toLocaleDateString('sv-SE') // 2026-12-25, à l'heure d'ici
}
const days = perDay.map(([apps, tabs], i) => ({ day: day(i), apps, tabs }))
const sum = (k: 'apps' | 'tabs') => days.reduce((n, d) => n + d[k], 0)

export const savingsOverview: Savings = {
  week: { apps: sum('apps'), tabs: sum('tabs'), closedApps: 8, closedTabs: 0 },
  total: { apps: 41, tabs: 37, closedApps: 23, closedTabs: 0 },
  since: day(-14),
  days,
  apps: [
    { name: 'OBS', days: 5, did: ['scènes, son, live'] },
    { name: 'Logiciel de sauvegarde', days: 4, did: ['dossier sauvegardé'] },
    { name: 'Gestionnaire des tâches', days: 3, did: ['cause d’un PC lent cherchée', 'programme fermé'] },
    { name: 'Logiciel de montage', days: 2, did: ['vidéo montée et exportée'] },
  ],
  tabs: [
    { name: 'Twitch', days: 4, did: ['titre et catégorie changés', 'chat suivi en live'] },
    { name: 'YouTube', days: 3, did: ['tuto cherché'] },
    { name: 'Vérificateur de liens', days: 2, did: ['lien louche vérifié'] },
    { name: 'YouTube Studio', days: 2, did: ['vidéo envoyée'] },
  ],
}

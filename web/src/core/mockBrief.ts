// Brief du matin de la démo : la version écrite par l'IA, avec la liste des points en dessous.
import type { BriefOverview } from './types'

const today = new Date()
today.setHours(8, 0, 0, 0)
const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

export const briefOverview: BriefOverview = {
  busy: false,
  settings: { hour: 8, discord: true, discordHint: '…x9Qa', aiReady: true, discordError: '' },
  brief: {
    date,
    generatedAt: today.toISOString(),
    greeting: 'Bonjour Keywoz',
    headline: 'Quelques points à surveiller, et live ce soir.',
    model: 'claude-opus-5-5',
    aiError: '',
    aiText: `**Grosse soirée en vue : Malenia t'attend à 20 h 🔥**

- **Sécurité** : 12 connexions ratées cette nuit, dont 9 depuis la même adresse (203.0.113.7). Jette un œil avant le live.
- **PC** : le disque D: est à 86 %, il te reste 290 Go. Assez pour enregistrer ce soir, pas pour toute la semaine.
- **Stream** : ton dernier live a tenu 2 h 14 avec un pic à 48 spectateurs.
- **Jeux** : 1 h 35 d'Elden Ring hier, 5 h 49 cette semaine, à 59 FPS de moyenne.

Objectif du jour : *battre Malenia sans invocation*. Tu as le build, il ne manque que le chat pour en profiter.`,
    items: [
      { module: 'security', level: 'warning', text: '12 échecs de connexion depuis hier, surtout depuis 203.0.113.7 (9)', href: '#/security' },
      { module: 'home', level: 'warning', text: 'Disque D: plein à 86 % (290 Go libres)', href: '#/home' },
      { module: 'stream', level: 'ok', text: 'Live prévu à 20 h 00 : Malenia sans invocation (ELDEN RING)', href: '#/stream' },
      { module: 'stream', level: 'ok', text: 'Dernier live : ELDEN RING de 2 h 14, pic à 48 spectateurs (31 en moyenne)', href: '#/stream' },
      { module: 'gaming', level: 'ok', text: 'Hier : 1 h 35 de jeu, 5 h 49 cette semaine', href: '#/gaming' },
      { module: 'gaming', level: 'ok', text: 'Objectif en cours : Battre Malenia sans invocation', href: '#/gaming' },
    ],
  },
}

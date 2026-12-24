# web : l'interface de Hune

React + TypeScript, construit avec Vite.

## Lancer en local

```bash
cd web
npm install      # une seule fois : installe les dépendances
npm run dev      # lance le site sur http://localhost:5173 (se recharge à chaque modification)
```

## Autres commandes

| Commande | Rôle |
|---|---|
| `npm run build` | Vérifie les types puis génère le site final dans `dist/` |
| `npm run preview` | Sert le contenu de `dist/` pour tester la version finale |
| `npm run lint` | Repère les erreurs courantes dans le code |

## Organisation

```
src/
├── core/          # le "cœur" partagé
│   ├── types.ts   # forme des données (le contrat avec l'agent Go)
│   ├── api.ts     # SEUL endroit où les pages récupèrent les données
│   ├── mock.ts    # données fictives (mode démo)
│   └── format.ts  # mise en forme : pourcentages, durées, tailles
├── components/    # briques d'interface réutilisables (cartes, jauges, graphiques)
├── modules/       # une page par module : overview, care, security, home, modes, gaming, stream, editor…
├── App.tsx        # navigation entre les modules (#/security, #/home…)
└── index.css      # thème et styles
```

**Règle d'or** : une page n'importe jamais `mock.ts` directement, elle passe par `api.ts`.

## Mode démo ou mode agent

- Sans fichier `.env.local` : **mode démo**, données fictives (c'est ce qui est publié sur GitHub Pages).
- Avec `.env.local` (copie de `.env.example` + ton jeton) : **mode agent**, vraies données lues sur l'agent Go. Voir [agent/README.md](../agent/README.md).

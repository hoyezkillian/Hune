# Hune dans les boutiques

Deux dépôts, tous les deux gratuits : l'appli sur le **Microsoft Store**, l'extension de « Tout ranger » sur la boutique d'**Edge**. La boutique de Chrome (celle de Brave, Chrome et Vivaldi) est payante pour celui qui publie : là-bas, l'extension reste à glisser à la main.

Rien ne part tout seul : la CI fabrique les fichiers, on les dépose à la main.

## Une seule fois : les comptes

1. Ouvrir <https://storedeveloper.microsoft.com>, puis *Get started for free* et *Individual developer*. Passer par cette adresse : ailleurs, l'ancien parcours payant peut encore s'afficher.
2. Se connecter avec un compte Microsoft personnel, puis montrer une pièce d'identité et faire un selfie depuis le téléphone.
3. Dans Partner Center, *Apps and games* > *New product* > *MSIX or PWA app* : réserver le nom « Hune ».
4. Dans *Product identity*, copier `Package/Identity/Name`, `Package/Identity/Publisher` et `PublisherDisplayName` dans `store/identity.json`. Ces valeurs sont publiques, ce ne sont pas des secrets.
5. Pour Edge : *Account settings* > *Programs* > *Microsoft Edge* > *Get started*.

## À chaque envoi

1. Sur GitHub, *Actions* > *Microsoft Store* > *Run workflow*, avec le numéro de version. Le Store refuse une version qui commence par 0 : le premier envoi est la v1.0.0.
2. En bas de la page de l'exécution, télécharger `a-deposer-sur-le-store` (`Hune.msix` et `extension-edge.zip`) et lire `rapport-essai`.
3. Déposer `Hune.msix`, non signé : le Store le signe. Textes dans [fiches/hune.md](fiches/hune.md).
4. Déposer `extension-edge.zip` dans *Microsoft Edge* > *Create new extension*. Textes dans [fiches/extension.md](fiches/extension.md).
5. La page `web/public/confidentialite.html` doit être en ligne avant l'envoi, et suivre tout changement de ce qui sort du PC.
6. Une fois l'extension en ligne, mettre son adresse dans `edgeExtension` (`web/src/core/edition.ts`) : Hune affiche alors « Ajouter à Edge ».

## Ce que la version du Store n'a pas

Le Store refuse les applis qui demandent les droits administrateur, et ses règles gênent le téléchargement de vidéos par lien. Il manque donc : les mots de passe ratés, les FPS, bloquer une adresse IP, réactiver le pare-feu, relancer un service, et « Récupérer ta vidéo avec son lien ». Windows fait les mises à jour. La version du site garde tout.

Cette version dit elle-même qu'une version complète existe (demande du propriétaire du 25 déc. 2026), avec `web/src/components/FullVersion.tsx`. Ce que Microsoft permet, relu ce jour-là :

- dire les limites de l'appli est même demandé ([règle 10.1.1](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)) ;
- proposer d'obtenir un autre de ses produits n'est permis que s'il est lui aussi dans le Store (règle 10.1.5), et d'anciens conseils de Microsoft interdisent un [lien vers un .exe](https://learn.microsoft.com/en-us/archive/blogs/appconsult/desktop-bridge-best-practices-and-common-issues) ;
- pas d'adresse dans la [description](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/add-and-edit-store-listing-info), mais un champ prévu pour le site.

Donc : du texte, **jamais de lien ni de bouton de téléchargement**. Si l'équipe de vérification refuse même la mention du site, retirer « proposée sur le site de Hune » suffit.

## Fichiers

| Fichier | Rôle |
|---|---|
| `AppxManifest.xml`, `identity.json` | carte d'identité du paquet |
| `build.ps1` | fabrique `dist/store/Hune.msix` |
| `essai.ps1` | l'installe avec une signature jetable, le lance, le vérifie, le retire |
| `verifier.ps1` | contrôles automatiques de Microsoft (WACK) |
| `extension.mjs` | fabrique `dist/store/extension-edge.zip` |
| `images.mjs` | redessine `images/` à partir du logo |

Voir l'interface de cette version sous Linux : `HUNE_STORE=1 go run ./cmd/hune` dans `agent/`.

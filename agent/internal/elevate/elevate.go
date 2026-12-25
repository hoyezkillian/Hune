// Package elevate relance l'agent en administrateur (Windows uniquement).
//
// Pourquoi : le journal de sécurité de Windows (échecs de connexion, ouvertures de session…)
// n'est lisible qu'en administrateur. Plutôt que de faire « clic droit › Exécuter en tant
// qu'administrateur », l'interface propose un bouton qui appelle POST /api/elevate.
//
// Comment : on demande à Windows de relancer notre propre .exe avec le verbe « runas »,
// ce qui affiche la fenêtre UAC (« Voulez-vous autoriser cette application… »).
// Si tu acceptes, la nouvelle copie démarre en admin et l'ancienne s'arrête pour lui
// laisser le port 8484. La page ouverte se reconnecte toute seule.
//
// Pas dans la version du Microsoft Store : ses règles interdisent toute fonction qui demande
// les droits administrateur.
package elevate

import "errors"

var (
	// ErrCancelled : tu as cliqué « Non » dans la fenêtre UAC.
	ErrCancelled = errors.New("elevation cancelled by user")
	// ErrUnsupported : pas de relance automatique sur ce système (sous Linux, on passe par systemd ou sudo).
	ErrUnsupported = errors.New("elevation not supported on this system")
)

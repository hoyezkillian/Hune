// Package winstore reconnaît la copie de Hune installée par le Microsoft Store.
//
// C'est le même Hune.exe, rangé dans un « paquet » MSIX que Windows installe, met à jour et
// retire lui-même. Trois choses changent, et le reste de l'agent les demande ici :
//   - le Store refuse toute fonction qui réclame les droits administrateur (package elevate) ;
//   - il fait lui-même les mises à jour (package update) ;
//   - ce qu'un paquet écrit dans %AppData% part dans une copie cachée, que les autres
//     programmes (navigateur, ffmpeg, Stream Deck) ne trouvent pas : Hune range donc ses
//     fichiers dans le dossier prévu pour ça, le même pour tout le monde (DataDir).
//
// Règles du Store : https://learn.microsoft.com/windows/apps/publish/store-policies
package winstore

import (
	"path/filepath"
	"strings"
)

// Active dit si ce Hune vient du Microsoft Store.
func Active() bool { return Family() != "" }

// DataDir : le dossier des réglages de la version du Store, "" pour les autres.
func DataDir() string {
	return dataDir(localAppData(), Family())
}

func dataDir(local, family string) string {
	if local == "" || family == "" {
		return ""
	}
	return filepath.Join(local, "Packages", family, "LocalState", "hune")
}

// familyFromPath retrouve le nom du paquet dans le chemin du .exe. Un paquet est toujours rangé
// dans …\WindowsApps\<nom>_<version>_<processeur>_<langue>_<éditeur>\ ; son nom de famille est
// <nom>_<éditeur>. Sert à une copie que Hune relance lui-même, à qui Windows ne redonne pas
// toujours l'identité du paquet.
func familyFromPath(exe string) string {
	parts := strings.Split(exe, `\`)
	for i, p := range parts[:len(parts)-1] {
		if i == 0 || !strings.EqualFold(parts[i-1], "WindowsApps") {
			continue
		}
		f := strings.Split(p, "_")
		if len(f) == 5 && f[0] != "" && f[4] != "" {
			return f[0] + "_" + f[4]
		}
	}
	return ""
}

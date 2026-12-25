package i18n

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func inEnglish(t *testing.T) {
	Set(English)
	t.Cleanup(func() { Set(French) })
}

func TestT(t *testing.T) {
	if s := "Quitter"; T(s) != s {
		t.Fatal("rien ne change en français")
	}
	inEnglish(t)
	for fr, want := range map[string]string{
		"Quitter": "Quit",
		"annulé":  "canceled", "Annulé.": "Canceled.", "compression…": "compressing…",
		"Vidéo envoyée sur TikTok":                                                                         "Video uploaded to TikTok",
		"\nOuvre Hune sur ton PC pour voir pourquoi.":                                                      "\nOpen Hune on your PC to see why.",
		"2 menaces actives non traitées":                                                                   "2 active threats not dealt with",
		"1 menace active non traitée par l’antivirus":                                                      "1 active threat not dealt with by the antivirus",
		"0 onglet de Chrome":                                                                               "0 tabs from Chrome",
		"Disque C: presque plein : 96 % (12,5 Go libres)":                                                  "Drive C: almost full: 96% (12.5 GB free)",
		"chrome.exe : connexion entrante depuis Internet sur le port 22 (SSH)":                             "chrome.exe: incoming connection from the Internet on port 22 (SSH)",
		"Sauvegarde « Photos » échouée : le dossier à sauvegarder est introuvable":                         "Backup “Photos” failed: the folder to back up was not found",
		"Google Chrome utilise à lui seul 45 % de sa puissance. Ferme les onglets que tu n’utilises plus.": "Google Chrome alone is using 45% of its power. Close the tabs you no longer use.",
		"obs64 utilise à lui seul 45 % de sa puissance.":                                                   "obs64 alone is using 45% of its power.",
		"La mémoire est remplie à 91 %, alors ton PC doit sans cesse ranger et ressortir des choses. Le plus gros est Word (1,2 Go).": "Memory is 91% full, so your PC keeps putting things away and taking them out again. The biggest one is Word (1.2 GB).",
		"Live prévu à 21 h 00 : Soirée Elden Ring":                                                             "Stream planned at 21:00: Soirée Elden Ring",
		"Adresse 1.2.3.4 bloquée. Attention : ton pare-feu est coupé, réactive-le pour que le blocage marche.": "Address 1.2.3.4 blocked. Careful: your firewall is off, turn it back on for the block to work.",
		"Échec d’ouverture de session · bureau à distance · rafale d’au moins 5 échecs en 10 min":              "Failed sign-in · remote desktop · burst of at least 5 failures in 10 min",
		"Profil Steam : clé refusée (vérifie-la dans les réglages)":                                            "Steam profile: key refused (check it in the settings)",
		"PC en forme : RAM à 41 %, disques OK, dernière sauvegarde il y a 5 h":                                 "PC in good shape: RAM at 41%, drives OK, last backup 5 h ago",
		"Écran de droite 2": "Screen on the right 2",
		"Elden Ring":        "Elden Ring",
	} {
		if got := T(fr); got != want {
			t.Errorf("T(%q)\n    = %q\nattendu %q", fr, got, want)
		}
	}
}

// Ce que l'utilisateur a écrit ne change jamais, même si c'est un texte que Hune connaît.
func TestJSONKeepsYours(t *testing.T) {
	inEnglish(t)
	in := `{"error":"Mot de passe incorrect.","detail":"le jeu en plein écran","reports":[{"title":"Ma soirée 2,5 Go"}],"scenes":[{"name":"En jeu"}],` +
		`"messages":[{"notice":"s’abonne","parts":[{"text":"annulé"}]}],"size":12345678901234567890,"source":{"color":"#fff","text":"Je reviens tout de suite"}}`
	out := string(JSON([]byte(in)))
	for _, want := range []string{`"error":"Wrong password."`, `"detail":"the full-screen game"`, `"title":"Ma soirée 2,5 Go"`, `"name":"En jeu"`,
		`"notice":"subscribes"`, `"text":"annulé"`, `12345678901234567890`, `"text":"Je reviens tout de suite"`} {
		if !strings.Contains(out, want) {
			t.Errorf("%s absent de %s", want, out)
		}
	}
}

func TestLanguageIsKept(t *testing.T) {
	t.Cleanup(func() { Set(French) })
	dir := t.TempDir()
	mux := http.NewServeMux()
	Module{Dir: dir}.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	put := func(body string) int {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("PUT", "/api/language", strings.NewReader(body)))
		return w.Code
	}
	if c := put(`{"language":"de"}`); c != http.StatusBadRequest || Lang() != French {
		t.Errorf("langue inconnue acceptée (%d)", c)
	}
	if c := put(`{"language":"en"}`); c != http.StatusOK || Lang() != English {
		t.Errorf("anglais refusé (%d)", c)
	}
	Set(French)
	if Load(dir); Lang() != English {
		t.Error("le choix n'a pas été gardé")
	}
}

func TestFromSystem(t *testing.T) {
	for tag, want := range map[string]string{"": French, "fr-FR": French, "fr_CA.UTF-8": French, "C.UTF-8": French, "en-US": English, "de-DE": English} {
		if got := fromSystem(tag); got != want {
			t.Errorf("fromSystem(%q) = %q", tag, got)
		}
	}
}

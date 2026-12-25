// Package httpx regroupe de petites aides HTTP partagées par les modules
// (réponse JSON, lecture d'un corps JSON limité, message d'erreur).
package httpx

import (
	"encoding/json"
	"log"
	"net/http"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// JSON écrit v en JSON avec le bon en-tête.
// Les textes de Hune partent dans la langue choisie (package i18n).
func JSON(w http.ResponseWriter, v any) { write(w, v, i18n.JSON) }

// Raw : comme JSON, sans rien traduire (ce que l'utilisateur a dit ou écrit).
func Raw(w http.ResponseWriter, v any) { write(w, v, func(b []byte) []byte { return b }) }

func write(w http.ResponseWriter, v any, translate func([]byte) []byte) {
	// charset explicite : sinon certains clients (PowerShell 5) lisent les accents de travers.
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	b, err := json.Marshal(v)
	if err != nil {
		log.Printf("encode json: %v", err)
		return
	}
	_, _ = w.Write(append(translate(b), '\n'))
}

// Error renvoie {"error": i18n.T(msg)} avec le code HTTP donné.
func Error(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": i18n.T(msg)})
}

// Decode lit un corps JSON d'au plus maxBytes octets (protège contre les envois énormes).
func Decode(w http.ResponseWriter, r *http.Request, maxBytes int64, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes)).Decode(v); err != nil {
		Error(w, http.StatusBadRequest, "invalid json")
		return false
	}
	return true
}

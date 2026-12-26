//go:build hune_ear

package voice

import (
	"path/filepath"

	"github.com/ebitengine/purego"
)

// openLibrary, pour essayer le vrai moteur sous Linux : go test -tags hune_ear ./internal/voice. Hors de
// la version publiée, car purego y ajouterait une dépendance à la libc du système.
func openLibrary(dir string) (uintptr, error) {
	if _, err := purego.Dlopen(filepath.Join(dir, "libonnxruntime.so"), purego.RTLD_NOW|purego.RTLD_GLOBAL); err != nil {
		return 0, err
	}
	return purego.Dlopen(filepath.Join(dir, "libsherpa-onnx-c-api.so"), purego.RTLD_NOW|purego.RTLD_GLOBAL)
}

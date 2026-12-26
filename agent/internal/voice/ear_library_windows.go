package voice

import (
	"fmt"
	"path/filepath"

	"golang.org/x/sys/windows"
)

// openLibrary charge les deux .dll par leur chemin complet, onnxruntime en premier : Windows en a
// parfois une autre, plus ancienne, dans son propre dossier.
func openLibrary(dir string) (uintptr, error) {
	var h windows.Handle
	for _, name := range []string{"onnxruntime.dll", "sherpa-onnx-c-api.dll"} {
		var err error
		if h, err = windows.LoadLibraryEx(filepath.Join(dir, name), 0, windows.LOAD_WITH_ALTERED_SEARCH_PATH); err != nil {
			return 0, fmt.Errorf("%s : %w", name, err)
		}
	}
	return uintptr(h), nil
}

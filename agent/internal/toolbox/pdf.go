package toolbox

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Les PDF sont traités par pdfcpu (Go pur, licence Apache 2.0) : rien à installer.
// « disable » : pdfcpu ne crée pas son propre dossier de réglages sur le PC.
func init() { model.ConfigPath = "disable" }

const maxPDFFiles = 100

// parsePages lit « 1-3, 5 » et renvoie les numéros dans l'ordre demandé.
func parsePages(s string, count int) ([]string, error) {
	out := []string{}
	for part := range strings.FieldsFuncSeq(s, func(r rune) bool { return r == ',' || r == ';' || r == ' ' }) {
		a, b, dash := strings.Cut(part, "-")
		first, err1 := strconv.Atoi(a)
		last, err2 := first, error(nil)
		if dash {
			last, err2 = strconv.Atoi(b)
		}
		if err1 != nil || err2 != nil {
			return nil, errors.New("écris les pages comme ceci : 1-3, 5")
		}
		if first < 1 || last < first || last > count {
			return nil, fmt.Errorf("« %s » n’existe pas : ce PDF a %d page%s", part, count, plural(count))
		}
		for p := first; p <= last; p++ {
			out = append(out, strconv.Itoa(p))
		}
		if len(out) > 10000 {
			return nil, errors.New("trop de pages demandées")
		}
	}
	if len(out) == 0 {
		return nil, errors.New("écris les pages comme ceci : 1-3, 5")
	}
	return out, nil
}

func plural(n int) string {
	if n > 1 {
		return "s"
	}
	return ""
}

func pdfError(name string, err error) error {
	if errors.Is(err, context.Canceled) {
		return err
	}
	if errors.Is(err, pdfcpu.ErrWrongPassword) || strings.Contains(strings.ToLower(err.Error()), "password") {
		return fmt.Errorf("« %s » est protégé par un mot de passe", name)
	}
	return fmt.Errorf("« %s » est illisible ou abîmé", name)
}

// imagePage met une image seule sur une page A4, couchée si l'image est plus large que haute.
func imagePage(ctx context.Context, path string) ([]byte, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	a4 := *types.PaperSize["A4"]
	if cfg.Width > cfg.Height {
		a4.Width, a4.Height = a4.Height, a4.Width
	}
	imp := pdfcpu.DefaultImportConfig()
	imp.PageDim, imp.UserDim, imp.Pos, imp.Scale = &a4, true, types.Center, 0.94
	var out bytes.Buffer
	err = api.ImportImages(ctx, nil, &out, []io.Reader{bytes.NewReader(raw)}, imp, model.NewDefaultConfiguration())
	return out.Bytes(), err
}

func (m *Module) pdf(files []string, pages string) (Job, error) {
	if len(files) == 0 || len(files) > maxPDFFiles {
		return Job{}, fmt.Errorf("dépose entre 1 et %d fichiers", maxPDFFiles)
	}
	allowed := [][]string{pdfExt, plainExt, heicExt}
	pages = strings.TrimSpace(pages)
	if pages != "" {
		if len(files) != 1 {
			return Job{}, errors.New("choisis un seul PDF")
		}
		allowed = allowed[:1]
	}
	ins, err := m.take(files, allowed...)
	if err != nil {
		return Job{}, err
	}
	name := stem(ins[0].name)
	switch {
	case pages != "":
		name += i18n.T(" (pages choisies)")
	case len(ins) > 1:
		name += i18n.T(" (assemblé)")
	}
	return m.start("pdf", name+".pdf", ins, false, func(ctx context.Context, j *Job, dir string) (result, error) {
		out := filepath.Join(dir, "out.pdf")
		res := result{path: out, name: name + ".pdf"}
		if pages != "" {
			count, err := api.PageCountFile(ctx, ins[0].path)
			if err != nil {
				return res, pdfError(ins[0].name, err)
			}
			list, err := parsePages(pages, count)
			if err != nil {
				return res, err
			}
			if err := api.CollectFile(ctx, ins[0].path, out, list, model.NewDefaultConfiguration()); err != nil {
				return res, pdfError(ins[0].name, err)
			}
			res.note = fmt.Sprintf("%d page%s.", len(list), plural(len(list)))
			return res, nil
		}
		return res, m.merge(ctx, j, dir, ins, out)
	}), nil
}

func (m *Module) merge(ctx context.Context, j *Job, dir string, ins []upload, out string) error {
	parts := make([]string, len(ins))
	for i, in := range ins {
		m.update(j, fmt.Sprintf("fichier %d sur %d…", i+1, len(ins)), float64(i)/float64(len(ins)+1))
		if is(in.name, pdfExt) {
			// Lu une première fois seul : l'erreur peut alors dire quel fichier pose problème.
			if _, err := api.PageCountFile(ctx, in.path); err != nil {
				return pdfError(in.name, err)
			}
			parts[i] = in.path
			continue
		}
		img := in.path
		if is(in.name, heicExt) {
			ffmpeg, err := m.tool(ctx, j, "ffmpeg")
			if err != nil {
				return err
			}
			img = filepath.Join(dir, fmt.Sprintf("%d.jpg", i))
			if err := heic(ctx, ffmpeg, in.path, img); err != nil {
				return err
			}
		}
		b, err := imagePage(ctx, img)
		if err != nil {
			return pdfError(in.name, err)
		}
		parts[i] = filepath.Join(dir, fmt.Sprintf("%d.pdf", i))
		if err := os.WriteFile(parts[i], b, 0o600); err != nil {
			return err
		}
	}
	m.update(j, "assemblage…", 0.95)
	if len(parts) == 1 {
		return os.Rename(parts[0], out)
	}
	return api.MergeCreateFile(ctx, parts, out, false, model.NewDefaultConfiguration())
}

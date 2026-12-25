package savings

import (
	"bytes"
	"io"
	"net/http"
)

// Rule regarde une demande qui a réussi (réponse 2xx) et compte ce qui a été fait.
// in et out sont les corps JSON de la demande et de la réponse (vides s'ils sont trop gros).
type Rule func(m *Module, in, out []byte)

// Did : la règle la plus courante, « cette demande a réussi, donc cette action est faite ».
func Did(action string) Rule {
	return func(m *Module, _, _ []byte) { m.Done(action) }
}

// Watch compte les actions en observant les routes de l'API : les modules n'ont rien à savoir
// du compteur. Une route sans règle n'est pas touchée.
func (m *Module) Watch(rules map[string]Rule) func(pattern string, h http.HandlerFunc) http.HandlerFunc {
	return func(pattern string, h http.HandlerFunc) http.HandlerFunc {
		rule := rules[pattern]
		if rule == nil {
			return h
		}
		return func(w http.ResponseWriter, r *http.Request) {
			var in, out capped
			if r.Body != nil {
				r.Body = teeBody{io.TeeReader(r.Body, &in), r.Body}
			}
			rec := &recorder{ResponseWriter: w, out: &out}
			h(rec, r)
			if rec.code == 0 || rec.code >= 200 && rec.code < 300 {
				rule(m, in.bytes(), out.bytes())
			}
		}
	}
}

// capped garde un corps de petite taille ; au-delà (une image envoyée…), il l'oublie.
type capped struct {
	buf  bytes.Buffer
	over bool
}

const bodyLimit = 256 << 10

func (c *capped) Write(p []byte) (int, error) {
	if c.over = c.over || c.buf.Len()+len(p) > bodyLimit; c.over {
		c.buf = bytes.Buffer{}
	} else {
		c.buf.Write(p)
	}
	return len(p), nil
}

func (c *capped) bytes() []byte { return c.buf.Bytes() }

type teeBody struct {
	io.Reader
	io.Closer
}

type recorder struct {
	http.ResponseWriter
	out  *capped
	code int
}

func (r *recorder) WriteHeader(code int) {
	if r.code == 0 {
		r.code = code
	}
	r.ResponseWriter.WriteHeader(code)
}

func (r *recorder) Write(p []byte) (int, error) {
	if r.code == 0 {
		r.code = http.StatusOK
	}
	_, _ = r.out.Write(p)
	return r.ResponseWriter.Write(p)
}

// Unwrap laisse http.ResponseController atteindre la vraie réponse.
func (r *recorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

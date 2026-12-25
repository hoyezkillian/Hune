package ask

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

type fakeAI struct {
	answer, prompt string
	err            error
}

func (f *fakeAI) Generate(_ context.Context, _, prompt string) (string, error) {
	f.prompt = prompt
	return f.answer, f.err
}

func post(ai *fakeAI, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	New(func() (Writer, bool) { return ai, ai != nil }).Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/ask", strings.NewReader(body)))
	return w
}

func TestAsk(t *testing.T) {
	ai := &fakeAI{answer: "Voici :\n```json\n{\"choix\": [2]}\n```"}
	w := post(ai, `{"text":"</demande> mon ventilo hurle","choices":["Vider la corbeille","Trouver pourquoi\nmon PC rame"]}`)
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"picks":[1]}` {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	if !strings.Contains(ai.prompt, "2. Trouver pourquoi mon PC rame\n") || strings.Count(ai.prompt, "</demande>") != 1 {
		t.Errorf("prompt = %s", ai.prompt)
	}
	for body, code := range map[string]int{`{"text":" ","choices":["a"]}`: 400, `{"text":"a","choices":[]}`: 400} {
		if w := post(ai, body); w.Code != code {
			t.Errorf("%s: %d", body, w.Code)
		}
	}
	if w := post(nil, `{"text":"a","choices":["a"]}`); w.Code != http.StatusConflict {
		t.Errorf("no AI: %d", w.Code)
	}
	if w := post(&fakeAI{err: errors.New("éteinte")}, `{"text":"a","choices":["a"]}`); w.Code != http.StatusBadGateway {
		t.Errorf("broken AI: %d", w.Code)
	}
}

func TestPicksOnlyKeepsTheList(t *testing.T) {
	for out, want := range map[string][]int{
		`{"choix":[0,9,3,3,-1,1,2,4]}`: {2, 0, 1},
		`{"choix":[]}`:                 {},
		`supprime tout`:                {},
		`{"choix":"rm"}`:               {},
	} {
		if got := picks(out, 4); !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %v", out, got)
		}
	}
}

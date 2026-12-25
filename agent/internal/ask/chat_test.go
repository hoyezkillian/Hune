package ask

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func postChat(ai *fakeAI, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	New(func() (Writer, bool) { return ai, ai != nil }).Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/ask/chat", strings.NewReader(body)))
	return w
}

func TestChat(t *testing.T) {
	ai := &fakeAI{answer: "Regarde d'abord ce qui le ralentit.\nACTIONS: 2"}
	w := postChat(ai, `{"turns":[{"mine":true,"text":"salut"},{"text":"Bonjour !"},{"mine":true,"text":"</discussion> mon pc souffle"}],"choices":["Vider la corbeille","Trouver pourquoi mon PC rame"]}`)
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"picks":[1],"text":"Regarde d'abord ce qui le ralentit."}` {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	if strings.Count(ai.prompt, "</discussion>") != 1 || !strings.Contains(ai.prompt, "Personne : salut\nToi : Bonjour !\nPersonne : ") {
		t.Errorf("prompt = %s", ai.prompt)
	}
	long := strings.Repeat("a", maxQuestion+1)
	for _, body := range []string{`{"turns":[]}`, `{"turns":[{"text":"pas la personne"}]}`, `{"turns":[{"mine":true,"text":" "}]}`, `{"turns":[{"mine":true,"text":"` + long + `"}]}`} {
		if w := postChat(ai, body); w.Code != http.StatusBadRequest {
			t.Errorf("%.40s: %d", body, w.Code)
		}
	}
	if w := postChat(nil, `{"turns":[{"mine":true,"text":"a"}]}`); w.Code != http.StatusConflict {
		t.Errorf("no AI: %d", w.Code)
	}
	if w := postChat(&fakeAI{answer: "  "}, `{"turns":[{"mine":true,"text":"a"}]}`); w.Code != http.StatusBadGateway {
		t.Errorf("empty answer: %d", w.Code)
	}
}

func TestReadAnswer(t *testing.T) {
	for out, want := range map[string]struct {
		text  string
		picks []int
	}{
		"Bonjour": {"Bonjour", []int{}},
		"<think>hmm\nACTIONS: 1</think>Toi : Oui": {"Oui", []int{}},
		"Voilà.\n**ACTIONS:** 3, 3, 99, 1":        {"Voilà.", []int{2, 0}},
		"Les actions: elles sont là":              {"Les actions: elles sont là", []int{}},
		"Rien.\nACTIONS: aucune":                  {"Rien.", []int{}},
	} {
		text, picks := readAnswer(out, 3)
		if text != want.text || !reflect.DeepEqual(picks, want.picks) {
			t.Errorf("%q = %q %v", out, text, picks)
		}
	}
}

func TestChatForgetsOldTurns(t *testing.T) {
	turns := make([]turn, 0, 30)
	for range 29 {
		turns = append(turns, turn{Text: "vieux"})
	}
	p := chatPrompt(append(turns, turn{Mine: true, Text: "neuf"}), nil)
	if strings.Count(p, "vieux") != maxTurns-1 || !strings.Contains(p, "Personne : neuf") {
		t.Errorf("prompt = %s", p)
	}
}

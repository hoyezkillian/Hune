// Package clips : des clips proposés après chaque live. Pendant le live, il compte les
// messages du chat Twitch par tranches de 5 s ; ensuite, il compare ces comptes à la durée
// de la rediffusion (ou de l'enregistrement OBS) pour retrouver les moments où le chat
// s'emballe. HUNE Editor les affiche, prêts à découper.
//
// Vie privée : ni le texte des messages ni les pseudos ne sont gardés, seulement des nombres.
package clips

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/sqlitedb"
)

// Source : une vidéo dont on connaît l'heure de début (rediffusion ou enregistrement OBS).
type Source struct {
	ID           string    `json:"source"` // id pour l'éditeur : "twitch/123", "vod/123.mp4", "rec/….mkv"
	Title        string    `json:"title"`
	ThumbnailURL string    `json:"thumbnailUrl"`
	Start        time.Time `json:"startedAt"`
	Duration     int       `json:"durationSeconds"`
}

func (s Source) end() time.Time { return s.Start.Add(time.Duration(s.Duration) * time.Second) }

// Live : une vidéo et ses clips proposés, du plus fort au moins fort.
type Live struct {
	Source
	Clips []Clip `json:"clips"`
}

// Overview : ce que renvoie GET /api/clips.
type Overview struct {
	Lives   []Live `json:"lives"`
	Heard   bool   `json:"heard"`   // Hune a déjà lu le chat au moins une fois
	OnAir   bool   `json:"onAir"`   // live en cours : ses clips arrivent à la fin
	Checked int    `json:"checked"` // vidéos dont Hune a suivi le chat
}

type Deps struct {
	Sources func(context.Context) []Source // les plus fiables d'abord (rediffusions, puis enregistrements)
	OnAir   func() bool
}

const (
	keepDays   = 60 // Twitch ne garde pas les rediffusions plus longtemps
	flushEvery = 10 * time.Second
	voiceAgain = 20 * time.Second
	maxLives   = 10
)

const schema = `
CREATE TABLE IF NOT EXISTS chat (
	at INTEGER PRIMARY KEY, messages INTEGER NOT NULL, voices INTEGER NOT NULL,
	laugh INTEGER NOT NULL, hype INTEGER NOT NULL, surprise INTEGER NOT NULL, clip INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dismissed (id TEXT PRIMARY KEY);
`

type Module struct {
	deps Deps
	db   *sql.DB // nil si la base ne s'ouvre pas : rien n'est proposé

	mu      sync.Mutex
	pending map[int64]counts     // tranches pas encore écrites
	seen    map[string]time.Time // dernier message de chacun, en mémoire seulement
}

func New(dbPath string, deps Deps) (*Module, error) {
	m := &Module{deps: deps, pending: map[int64]counts{}, seen: map[string]time.Time{}}
	db, err := sqlitedb.Open(dbPath, schema)
	if err != nil {
		return m, err
	}
	m.db = db
	return m, nil
}

// Record compte un message du chat. Appelé pour chaque message, il ne touche pas au disque.
func (m *Module) Record(at time.Time, user, text string) {
	md, ok := read(user, text)
	if !ok || m.db == nil {
		return
	}
	one := func(b bool) int {
		if b {
			return 1
		}
		return 0
	}
	user = strings.ToLower(user)
	m.mu.Lock()
	defer m.mu.Unlock()
	last, spoke := m.seen[user]
	c := counts{Messages: 1, Voices: one(!spoke || at.Sub(last) > voiceAgain),
		Laugh: one(md.laugh), Hype: one(md.hype), Surprise: one(md.surprise), Clip: one(md.clip)}
	m.seen[user] = at
	key := at.Unix() / bucketSec * bucketSec
	p := m.pending[key]
	p.add(c)
	m.pending[key] = p
}

// Run écrit les comptes toutes les 10 s et oublie ce qui est trop vieux.
func (m *Module) Run(ctx context.Context) {
	if m.db == nil {
		return
	}
	t := time.NewTicker(flushEvery)
	defer t.Stop()
	var pruned time.Time
	for {
		if time.Since(pruned) > 24*time.Hour {
			pruned = time.Now()
			if _, err := m.db.ExecContext(ctx, `DELETE FROM chat WHERE at < ?`, pruned.AddDate(0, 0, -keepDays).Unix()); err != nil {
				log.Printf("clips : %v", err)
			}
		}
		select {
		case <-ctx.Done():
			m.flush(context.Background())
			return
		case <-t.C:
			m.flush(ctx)
		}
	}
}

func (m *Module) flush(ctx context.Context) {
	m.mu.Lock()
	todo := m.pending
	m.pending = map[int64]counts{}
	for u, at := range m.seen {
		if time.Since(at) > time.Minute {
			delete(m.seen, u)
		}
	}
	m.mu.Unlock()
	if len(todo) == 0 {
		return
	}
	if err := m.write(ctx, todo); err != nil {
		log.Printf("clips : %v", err)
		m.mu.Lock() // on réessaiera au prochain passage
		for k, c := range todo {
			p := m.pending[k]
			p.add(c)
			m.pending[k] = p
		}
		m.mu.Unlock()
	}
}

func (m *Module) write(ctx context.Context, todo map[int64]counts) error {
	tx, err := m.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for at, c := range todo {
		if _, err := tx.ExecContext(ctx, `INSERT INTO chat (at, messages, voices, laugh, hype, surprise, clip) VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(at) DO UPDATE SET messages = messages + excluded.messages, voices = voices + excluded.voices,
				laugh = laugh + excluded.laugh, hype = hype + excluded.hype, surprise = surprise + excluded.surprise, clip = clip + excluded.clip`,
			at, c.Messages, c.Voices, c.Laugh, c.Hype, c.Surprise, c.Clip); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (m *Module) read(ctx context.Context, from, to time.Time) (map[int64]counts, error) {
	rows, err := m.db.QueryContext(ctx, `SELECT at, messages, voices, laugh, hype, surprise, clip FROM chat WHERE at >= ? AND at < ?`, from.Unix()-bucketSec, to.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]counts{}
	for rows.Next() {
		var at int64
		var c counts
		if err := rows.Scan(&at, &c.Messages, &c.Voices, &c.Laugh, &c.Hype, &c.Surprise, &c.Clip); err != nil {
			return nil, err
		}
		out[at] = c
	}
	return out, rows.Err()
}

func (m *Module) dismissed(ctx context.Context) (map[string]bool, error) {
	rows, err := m.db.QueryContext(ctx, `SELECT id FROM dismissed`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

func (m *Module) Overview(ctx context.Context) (Overview, error) {
	ov := Overview{Lives: []Live{}}
	if m.db == nil {
		return ov, errors.New("la base des clips ne s'ouvre pas")
	}
	m.flush(ctx)
	if err := m.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM chat)`).Scan(&ov.Heard); err != nil {
		return ov, err
	}
	gone, err := m.dismissed(ctx)
	if err != nil {
		return ov, err
	}
	ov.OnAir = m.deps.OnAir != nil && m.deps.OnAir()
	var done []Source
	for _, s := range m.deps.Sources(ctx) {
		// Même live en rediffusion et en enregistrement : la première source suffit.
		if s.Duration <= 0 || slices.ContainsFunc(done, func(o Source) bool { return s.Start.Before(o.end()) && o.Start.Before(s.end()) }) {
			continue
		}
		done = append(done, s)
		if ov.OnAir && time.Since(s.end()) < 10*time.Minute {
			continue // la rediffusion du live en cours grandit encore
		}
		b, err := m.read(ctx, s.Start, s.end())
		if err != nil {
			return ov, err
		}
		if len(b) == 0 {
			continue
		}
		ov.Checked++
		l := Live{Source: s, Clips: []Clip{}}
		for _, c := range detect(b, s.Start, s.Duration) {
			if !gone[c.ID] {
				l.Clips = append(l.Clips, c)
			}
		}
		if len(l.Clips) > 0 {
			ov.Lives = append(ov.Lives, l)
		}
	}
	slices.SortFunc(ov.Lives, func(a, b Live) int { return b.Start.Compare(a.Start) })
	if len(ov.Lives) > maxLives {
		ov.Lives = ov.Lives[:maxLives]
	}
	return ov, nil
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/clips", func(w http.ResponseWriter, r *http.Request) {
		ov, err := m.Overview(r.Context())
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		httpx.JSON(w, ov)
	})
	// Écarter une proposition, ou la remettre (« Annuler »).
	add("PUT /api/clips/{id}", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Dismissed bool `json:"dismissed"`
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		id := r.PathValue("id")
		if m.db == nil || len(id) > 20 || strings.Trim(id, "0123456789") != "" {
			httpx.Error(w, http.StatusBadRequest, "clip inconnu")
			return
		}
		q := `DELETE FROM dismissed WHERE id = ?`
		if in.Dismissed {
			q = `INSERT OR IGNORE INTO dismissed (id) VALUES (?)`
		}
		if _, err := m.db.ExecContext(r.Context(), q, id); err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

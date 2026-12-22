package gaming

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/sqlitedb"
)

// Goal : un objectif sur un jeu (« battre Malenia », « 100 h sur Elden Ring »).
type Goal struct {
	ID          string     `json:"id"`
	AppID       int        `json:"appId"`
	Title       string     `json:"title"`
	TargetHours int        `json:"targetHours"` // 0 = objectif sans durée
	Done        bool       `json:"done"`
	DoneAt      *time.Time `json:"doneAt"`
	CreatedAt   time.Time  `json:"createdAt"`
}

// Note : un build, une stratégie, un mémo sur un jeu. L'IA les reçoit toutes pour ses tutos.
type Note struct {
	ID        string    `json:"id"`
	AppID     int       `json:"appId"`
	Kind      string    `json:"kind"` // toujours "note" (les anciens « build » sont convertis à l'ouverture)
	Title     string    `json:"title"`
	Content   string    `json:"content"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// Tutorial : un tuto généré par l'IA, gardé pour le relire.
type Tutorial struct {
	ID        string    `json:"id"`
	AppID     int       `json:"appId"`
	Question  string    `json:"question"`
	Content   string    `json:"content"`
	Sources   []Source  `json:"sources"`
	Model     string    `json:"model"`
	CreatedAt time.Time `json:"createdAt"`
}

const schema = `
CREATE TABLE IF NOT EXISTS goals (
	id TEXT PRIMARY KEY, app_id INTEGER NOT NULL, title TEXT NOT NULL, target_hours INTEGER NOT NULL DEFAULT 0,
	done_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
	id TEXT PRIMARY KEY, app_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tutorials (
	id TEXT PRIMARY KEY, app_id INTEGER NOT NULL, question TEXT NOT NULL, content TEXT NOT NULL,
	sources TEXT NOT NULL DEFAULT '[]', model TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS app_names (app_id INTEGER PRIMARY KEY, name TEXT NOT NULL);
UPDATE notes SET kind = 'note' WHERE kind <> 'note';
`

type Store struct{ db *sql.DB }

func OpenStore(path string) (*Store, error) {
	db, err := sqlitedb.Open(path, schema+sessionsSchema+infoSchema)
	if err != nil {
		return nil, err
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func unixPtr(v sql.NullInt64) *time.Time {
	if !v.Valid {
		return nil
	}
	t := time.Unix(v.Int64, 0).UTC()
	return &t
}

func (s *Store) Goals(ctx context.Context) ([]Goal, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, app_id, title, target_hours, done_at, created_at FROM goals ORDER BY done_at IS NOT NULL, created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Goal{}
	for rows.Next() {
		var g Goal
		var done sql.NullInt64
		var created int64
		if err := rows.Scan(&g.ID, &g.AppID, &g.Title, &g.TargetHours, &done, &created); err != nil {
			return nil, err
		}
		g.DoneAt, g.Done, g.CreatedAt = unixPtr(done), done.Valid, time.Unix(created, 0).UTC()
		out = append(out, g)
	}
	return out, rows.Err()
}

func (s *Store) AddGoal(ctx context.Context, g Goal) (Goal, error) {
	g.ID, g.CreatedAt = newID(), time.Now().UTC()
	_, err := s.db.ExecContext(ctx, `INSERT INTO goals (id, app_id, title, target_hours, created_at) VALUES (?, ?, ?, ?, ?)`, g.ID, g.AppID, g.Title, g.TargetHours, g.CreatedAt.Unix())
	return g, err
}

func (s *Store) SetGoalDone(ctx context.Context, id string, done bool) (bool, error) {
	var v any
	if done {
		v = time.Now().Unix()
	}
	res, err := s.db.ExecContext(ctx, `UPDATE goals SET done_at = ? WHERE id = ?`, v, id)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n == 1, nil
}

func (s *Store) Notes(ctx context.Context) ([]Note, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, app_id, kind, title, content, updated_at FROM notes ORDER BY updated_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Note{}
	for rows.Next() {
		var n Note
		var up int64
		if err := rows.Scan(&n.ID, &n.AppID, &n.Kind, &n.Title, &n.Content, &up); err != nil {
			return nil, err
		}
		n.UpdatedAt = time.Unix(up, 0).UTC()
		out = append(out, n)
	}
	return out, rows.Err()
}

// SaveNote crée la note (ID vide) ou la remplace.
func (s *Store) SaveNote(ctx context.Context, n Note) (Note, bool, error) {
	n.UpdatedAt = time.Now().UTC()
	if n.ID == "" {
		n.ID = newID()
		_, err := s.db.ExecContext(ctx, `INSERT INTO notes (id, app_id, kind, title, content, updated_at) VALUES (?, ?, ?, ?, ?, ?)`, n.ID, n.AppID, n.Kind, n.Title, n.Content, n.UpdatedAt.Unix())
		return n, true, err
	}
	res, err := s.db.ExecContext(ctx, `UPDATE notes SET kind = ?, title = ?, content = ?, updated_at = ? WHERE id = ?`, n.Kind, n.Title, n.Content, n.UpdatedAt.Unix(), n.ID)
	if err != nil {
		return n, false, err
	}
	c, _ := res.RowsAffected()
	return n, c == 1, nil
}

func (s *Store) Tutorials(ctx context.Context) ([]Tutorial, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, app_id, question, content, sources, model, created_at FROM tutorials ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Tutorial{}
	for rows.Next() {
		var t Tutorial
		var src string
		var created int64
		if err := rows.Scan(&t.ID, &t.AppID, &t.Question, &t.Content, &src, &t.Model, &created); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(src), &t.Sources)
		if t.Sources == nil {
			t.Sources = []Source{}
		}
		t.CreatedAt = time.Unix(created, 0).UTC()
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Store) AddTutorial(ctx context.Context, t Tutorial) (Tutorial, error) {
	t.ID, t.CreatedAt = newID(), time.Now().UTC()
	src, _ := json.Marshal(t.Sources)
	_, err := s.db.ExecContext(ctx, `INSERT INTO tutorials (id, app_id, question, content, sources, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		t.ID, t.AppID, t.Question, t.Content, string(src), t.Model, t.CreatedAt.Unix())
	return t, err
}

// Delete efface une ligne de goals, notes ou tutorials (table choisie par le code).
func (s *Store) Delete(ctx context.Context, table, id string) (bool, error) {
	q := map[string]string{
		"goals": `DELETE FROM goals WHERE id = ?`, "notes": `DELETE FROM notes WHERE id = ?`, "tutorials": `DELETE FROM tutorials WHERE id = ?`,
	}[table]
	res, err := s.db.ExecContext(ctx, q, id)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n == 1, nil
}

func (s *Store) Names(ctx context.Context) map[int]string {
	out := map[int]string{}
	rows, err := s.db.QueryContext(ctx, `SELECT app_id, name FROM app_names`)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var id int
		var n string
		if rows.Scan(&id, &n) == nil {
			out[id] = n
		}
	}
	return out
}

func (s *Store) SetName(ctx context.Context, id int, name string) {
	_, _ = s.db.ExecContext(ctx, `INSERT OR REPLACE INTO app_names (app_id, name) VALUES (?, ?)`, id, name)
}

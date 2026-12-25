package transfer

// Ce que l'utilisateur a écrit ou vécu dans Hune : idées de live, objectifs, notes, parties…
// Au retour, on ajoute ce qui manque ; ce qui est déjà sur ce PC n'est ni remplacé ni effacé.

import (
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/sqlitedb"
)

type table struct{ db, name, label string }

var tables = []table{
	{"twitch.db", "plans", "Planning des lives"},
	{"twitch.db", "ideas", "Idées de live"},
	{"twitch.db", "sessions", "Historique des lives"},
	{"gaming.db", "goals", "Objectifs de jeu"},
	{"gaming.db", "notes", "Notes de jeu"},
	{"gaming.db", "tutorials", "Tutos de jeu"},
	{"gaming.db", "sessions", "Parties jouées"},
}

func (t table) key() string { return t.db + "/" + t.name }

type row map[string]any

// openDB n'ouvre qu'une base qui existe déjà.
func openDB(dir, name string) (*sql.DB, error) {
	path := filepath.Join(dir, name)
	if _, err := os.Stat(path); err != nil {
		return nil, err
	}
	return sqlitedb.Open(path, "SELECT 1")
}

func readTable(db *sql.DB, name string) ([]row, error) {
	var n int
	if err := db.QueryRow("SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = ?", name).Scan(&n); err != nil || n == 0 {
		return nil, err // table d'un Hune plus récent
	}
	rows, err := db.Query("SELECT * FROM " + name) // nom pris dans `tables`, jamais dans le fichier
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		return nil, err
	}
	out := []row{}
	for rows.Next() {
		vals, ptrs := make([]any, len(cols)), make([]any, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			return nil, err
		}
		r := row{}
		for i, c := range cols {
			if b, ok := vals[i].([]byte); ok {
				vals[i] = string(b)
			}
			r[c] = vals[i]
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// addRows ajoute les lignes absentes. Les colonnes inconnues de ce Hune sont ignorées.
func addRows(db *sql.DB, name string, list []row) error {
	info, err := db.Query("SELECT name FROM pragma_table_info('" + name + "')")
	if err != nil {
		return err
	}
	var known []string
	for info.Next() {
		var c string
		if err := info.Scan(&c); err != nil {
			info.Close()
			return err
		}
		known = append(known, c)
	}
	info.Close()

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, r := range list {
		var cols []string
		var vals []any
		for c, v := range r {
			if !slices.Contains(known, c) {
				continue
			}
			switch x := v.(type) {
			case json.Number:
				if n, err := x.Int64(); err == nil {
					v = n
				} else if v, err = x.Float64(); err != nil {
					return err
				}
			case string, nil:
			default:
				return ErrFile
			}
			cols, vals = append(cols, `"`+c+`"`), append(vals, v)
		}
		if len(cols) == 0 {
			continue
		}
		marks := strings.TrimSuffix(strings.Repeat("?,", len(cols)), ",")
		if _, err := tx.Exec("INSERT OR IGNORE INTO "+name+" ("+strings.Join(cols, ",")+") VALUES ("+marks+")", vals...); err != nil {
			return err
		}
	}
	return tx.Commit()
}

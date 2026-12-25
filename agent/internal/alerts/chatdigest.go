package alerts

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Le chat sur le téléphone : tout de suite quand il est calme, regroupé quand il s'anime.
//
// Le premier message part après quelques secondes. Ceux qui arrivent ensuite attendent la
// prochaine notification, de plus en plus espacée tant que ça parle (1, 2, 5 puis 10 min).
// Une pause sans aucun message suffit pour revenir au début.
//
// ntfy.sh accepte 250 notifications par jour. Le chat s'arrête à chatPerDay pour ne jamais
// empêcher une alerte de sécurité de partir.
const (
	chatPerDay = 100
	chatShown  = 3   // messages écrits en entier dans un regroupement
	chatLength = 200 // caractères gardés par message
)

type ChatDigest struct {
	ctx   context.Context
	n     *Notifier
	first time.Duration   // attente avant la première notification
	gaps  []time.Duration // attentes suivantes, raccourcies dans les tests

	mu      sync.Mutex
	last    []string // les derniers messages, chatShown au plus
	count   int      // messages en attente
	running bool     // une goroutine s'en occupe
	day     string
	sent    int // notifications du chat envoyées ce jour-là
}

func NewChatDigest(ctx context.Context, n *Notifier) *ChatDigest {
	return &ChatDigest{ctx: ctx, n: n, first: 3 * time.Second, gaps: []time.Duration{time.Minute, 2 * time.Minute, 5 * time.Minute, 10 * time.Minute}}
}

// Add reçoit un message du chat. Ne bloque jamais.
func (d *ChatDigest) Add(name, text string) {
	if !d.n.PhoneOn(KindChat) {
		return
	}
	if r := []rune(text); len(r) > chatLength {
		text = string(r[:chatLength]) + "…"
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.count++
	d.last = append(d.last, name+" : "+text)
	if len(d.last) > chatShown {
		d.last = d.last[1:]
	}
	if !d.running {
		d.running = true
		go d.run()
	}
}

func (d *ChatDigest) run() {
	wait := d.first
	for i := 0; ; i++ {
		select {
		case <-d.ctx.Done():
			return
		case <-time.After(wait):
		}
		m, ok := d.take(time.Now())
		if !ok {
			return // plus rien depuis la dernière notification : le chat est redevenu calme
		}
		if m.Title != "" {
			d.n.SendPhone(d.ctx, KindChat, m)
		}
		wait = d.gaps[min(i, len(d.gaps)-1)]
	}
}

// take vide la file. ok = false s'il n'y avait rien ; titre vide si le quota du jour est atteint.
func (d *ChatDigest) take(now time.Time) (m Message, ok bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.count == 0 {
		d.running = false
		return m, false
	}
	count, last := d.count, d.last
	d.count, d.last = 0, nil
	if day := now.Format(time.DateOnly); day != d.day {
		d.day, d.sent = day, 0
	}
	if d.sent >= chatPerDay {
		return m, true
	}
	d.sent++
	m = Message{Title: i18n.T("Nouveau message dans ton chat"), Text: strings.Join(last, "\n"), Tag: "speech_balloon"}
	if count > 1 {
		m.Title = i18n.T(fmt.Sprintf("%d nouveaux messages dans ton chat", count))
	}
	if count > len(last) {
		m.Text = i18n.T("Les derniers :\n") + m.Text
	}
	if d.sent == chatPerDay {
		m.Text += i18n.T("\nLe chat s’arrête ici pour aujourd’hui sur ton téléphone.")
	}
	return m, true
}

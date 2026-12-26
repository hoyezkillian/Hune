package live

// Client minimal pour obs-websocket v5, intégré à OBS Studio depuis la version 28
// (Outils › Paramètres du serveur WebSocket). Protocole :
// https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// OBS garde une connexion ouverte et la refait au besoin.
type OBS struct {
	mu       sync.Mutex
	addr     string // ex. localhost:4455
	password string
	conn     *websocket.Conn
	nextID   int
	rest     time.Time // pas de nouvelle connexion avant

	chatPage      string // adresse de la page de chat servie par Hune, clé comprise (chat.go)
	challengePage string // celle du défi
	decorDir      string // images des contours et des fondus (decor.go)
}

func NewOBS(addr, password string) *OBS { return &OBS{addr: addr, password: password} }

// Configure change l'adresse ou le mot de passe (la connexion est refaite).
func (o *OBS) Configure(addr, password string) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.addr, o.password, o.rest = addr, password, time.Time{}
	o.closeLocked()
}

// Rest coupe la connexion et n'en refait pas pendant d : OBS attend que tout le monde soit
// parti pour se fermer, et resterait sinon ouvert une vingtaine de secondes sans fenêtre.
func (o *OBS) Rest(d time.Duration) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.rest = time.Now().Add(d)
	o.closeLocked()
}

func (o *OBS) closeLocked() {
	if o.conn != nil {
		_ = o.conn.Close(websocket.StatusNormalClosure, "")
		o.conn = nil
	}
}

func (o *OBS) Close() {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.closeLocked()
}

type obsMsg struct {
	Op int             `json:"op"`
	D  json.RawMessage `json:"d"`
}

// AuthString : réponse au défi d'OBS, base64(sha256(base64(sha256(mdp + sel)) + défi)).
func AuthString(password, salt, challenge string) string {
	s := sha256.Sum256([]byte(password + salt))
	secret := base64.StdEncoding.EncodeToString(s[:])
	a := sha256.Sum256([]byte(secret + challenge))
	return base64.StdEncoding.EncodeToString(a[:])
}

var ErrOBSPassword = errors.New("mot de passe OBS refusé (Outils › Paramètres du serveur WebSocket)")

func (o *OBS) connectLocked(ctx context.Context) error {
	if o.conn != nil {
		return nil
	}
	if o.addr == "" {
		return errors.New("OBS non réglé")
	}
	if time.Now().Before(o.rest) {
		return errors.New("OBS se ferme")
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, "ws://"+o.addr, &websocket.DialOptions{Subprotocols: []string{"obswebsocket.json"}})
	if err != nil {
		return errors.New("OBS injoignable : lance OBS et active son serveur WebSocket (Outils › Paramètres du serveur WebSocket)")
	}
	c.SetReadLimit(8 << 20) // les aperçus des scènes sont des images
	var hello struct {
		Auth *struct {
			Challenge string `json:"challenge"`
			Salt      string `json:"salt"`
		} `json:"authentication"`
	}
	if err := readOp(ctx, c, 0, &hello); err != nil {
		c.CloseNow()
		return err
	}
	identify := map[string]any{"rpcVersion": 1, "eventSubscriptions": 0}
	if hello.Auth != nil {
		if o.password == "" {
			c.CloseNow()
			return errors.New("OBS demande un mot de passe : colle-le dans les réglages du Mode Live")
		}
		identify["authentication"] = AuthString(o.password, hello.Auth.Salt, hello.Auth.Challenge)
	}
	if err := writeOp(ctx, c, 1, identify); err != nil {
		c.CloseNow()
		return err
	}
	if err := readOp(ctx, c, 2, nil); err != nil {
		c.CloseNow()
		if websocket.CloseStatus(err) == 4009 { // AuthenticationFailed
			return ErrOBSPassword
		}
		return err
	}
	o.conn = c
	return nil
}

func writeOp(ctx context.Context, c *websocket.Conn, op int, d any) error {
	b, _ := json.Marshal(map[string]any{"op": op, "d": d})
	return c.Write(ctx, websocket.MessageText, b)
}

// readOp lit les messages jusqu'à celui de code op (les événements sont ignorés).
func readOp(ctx context.Context, c *websocket.Conn, op int, out any) error {
	for {
		_, b, err := c.Read(ctx)
		if err != nil {
			return err
		}
		var m obsMsg
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		if m.Op == op {
			if out != nil {
				return json.Unmarshal(m.D, out)
			}
			return nil
		}
	}
}

// OBSError : OBS a compris la demande mais la refuse.
type OBSError struct {
	Request string
	Code    int
	Comment string
}

func (e *OBSError) Error() string {
	switch {
	case e.Code == obsNotFound:
		return "cet élément n’existe plus dans OBS"
	case e.Code == obsTaken:
		return "ce nom est déjà pris dans OBS"
	case e.Code == 207: // NotReady
		return "OBS est occupé (il démarre ou change de collection) : réessaie dans un instant"
	case e.Comment != "":
		return "OBS : " + e.Comment
	}
	return fmt.Sprintf("OBS a refusé %s (code %d)", e.Request, e.Code)
}

const (
	obsNotFound = 600 // ResourceNotFound
	obsTaken    = 601 // ResourceAlreadyExists
)

func hasCode(err error, code int) bool {
	var e *OBSError
	return errors.As(err, &e) && e.Code == code
}
func isTaken(err error) bool { return hasCode(err, obsTaken) }
func isGone(err error) bool  { return hasCode(err, obsNotFound) }

// Request envoie une requête OBS et décode responseData dans out.
func (o *OBS) Request(ctx context.Context, typ string, data, out any) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	// Une page quittée en pleine demande ne doit pas couper la connexion partagée.
	ctx = context.WithoutCancel(ctx)
	if err := o.connectLocked(ctx); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	o.nextID++
	id := strconv.Itoa(o.nextID)
	req := map[string]any{"requestType": typ, "requestId": id}
	if data != nil {
		req["requestData"] = data
	}
	if err := writeOp(ctx, o.conn, 6, req); err != nil {
		o.closeLocked()
		return errors.New("connexion à OBS perdue")
	}
	for {
		var resp struct {
			RequestID string `json:"requestId"`
			Status    struct {
				Result  bool   `json:"result"`
				Code    int    `json:"code"`
				Comment string `json:"comment"`
			} `json:"requestStatus"`
			Data json.RawMessage `json:"responseData"`
		}
		if err := readOp(ctx, o.conn, 7, &resp); err != nil {
			o.closeLocked()
			return errors.New("connexion à OBS perdue")
		}
		if resp.RequestID != id {
			continue
		}
		if !resp.Status.Result {
			return &OBSError{Request: typ, Code: resp.Status.Code, Comment: resp.Status.Comment}
		}
		if out != nil && len(resp.Data) > 0 {
			return json.Unmarshal(resp.Data, out)
		}
		return nil
	}
}

// OBSStats : ce qu'on suit pendant le live.
type OBSStats struct {
	Streaming     bool    `json:"streaming"`
	Reconnecting  bool    `json:"reconnecting"`
	DurationMs    int64   `json:"durationMs"`
	Bytes         int64   `json:"bytes"`
	Congestion    float64 `json:"congestion"`
	DroppedFrames int     `json:"droppedFrames"` // images perdues côté réseau
	TotalFrames   int     `json:"totalFrames"`
	RenderSkipped int     `json:"renderSkipped"` // images ratées au rendu (carte graphique saturée)
	RenderTotal   int     `json:"renderTotal"`
	EncodeSkipped int     `json:"encodeSkipped"` // images ratées à l'encodage (encodeur saturé)
	EncodeTotal   int     `json:"encodeTotal"`
	FPS           float64 `json:"fps"`
	CPU           float64 `json:"cpu"` // CPU utilisé par OBS
}

// Stats lit l'état du stream et les statistiques d'OBS.
func (o *OBS) Stats(ctx context.Context) (OBSStats, error) {
	var st struct {
		Active       bool    `json:"outputActive"`
		Reconnecting bool    `json:"outputReconnecting"`
		Duration     int64   `json:"outputDuration"`
		Congestion   float64 `json:"outputCongestion"`
		Bytes        int64   `json:"outputBytes"`
		Skipped      int     `json:"outputSkippedFrames"`
		Total        int     `json:"outputTotalFrames"`
	}
	if err := o.Request(ctx, "GetStreamStatus", nil, &st); err != nil {
		return OBSStats{}, err
	}
	var gs struct {
		CPU           float64 `json:"cpuUsage"`
		FPS           float64 `json:"activeFps"`
		RenderSkipped int     `json:"renderSkippedFrames"`
		RenderTotal   int     `json:"renderTotalFrames"`
		OutputSkipped int     `json:"outputSkippedFrames"`
		OutputTotal   int     `json:"outputTotalFrames"`
	}
	if err := o.Request(ctx, "GetStats", nil, &gs); err != nil {
		return OBSStats{}, err
	}
	return OBSStats{
		Streaming: st.Active, Reconnecting: st.Reconnecting, DurationMs: st.Duration, Bytes: st.Bytes, Congestion: st.Congestion,
		DroppedFrames: st.Skipped, TotalFrames: st.Total, RenderSkipped: gs.RenderSkipped, RenderTotal: gs.RenderTotal,
		EncodeSkipped: gs.OutputSkipped, EncodeTotal: gs.OutputTotal, FPS: gs.FPS, CPU: gs.CPU,
	}, nil
}

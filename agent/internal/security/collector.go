package security

import (
	"context"
	"log"
	"os"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/elevate"
)

// Collector met à jour le rapport en tâche de fond :
// les connexions toutes les `fast` (elles bougent vite), le reste toutes les `slow`
// (antivirus, services et journal sont plus lents à lire).
type Collector struct {
	fast, slow time.Duration

	mu     sync.RWMutex
	report Report
	ports  portWatch
	// blocked dit si une adresse a été bloquée depuis Hune (nil = aucune)
	blocked func(ip string) bool
}

// SetBlocked branche la liste des adresses bloquées (package actions).
func (c *Collector) SetBlocked(f func(ip string) bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.blocked = f
}

// Refresh relit tout, tout de suite (après une action : pare-feu réactivé, service relancé…).
func (c *Collector) Refresh(ctx context.Context) { c.update(ctx, true) }

func NewCollector(fast, slow time.Duration) *Collector {
	host, _ := os.Hostname()
	return &Collector{fast: fast, slow: slow, report: Report{
		MachineID:   host,
		Listening:   []Listener{},
		Connections: []Conn{},
		Protection:  Protection{Antivirus: []string{}, AntivirusLeftovers: []string{}, Firewall: []Firewall{}, QuickScanAgeDays: -1, ThreatsDetected: -1, ThreatsActive: -1},
		Services:    ServiceList{Items: []Service{}},
		Events:      EventLog{Items: []Event{}, Reason: "lecture en cours…", Hours: eventHours},
		Detection:   Detection{Risk: Risk{Level: "low", Factors: []RiskFactor{}}, Attackers: []Attacker{}, NewPorts: []NewPort{}, Suspicious: []Suspicious{}},
	}}
}

// Report renvoie une copie du dernier rapport.
func (c *Collector) Report() Report {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.report
}

func (c *Collector) Run(ctx context.Context) {
	c.update(ctx, true)
	fast := time.NewTicker(c.fast)
	slow := time.NewTicker(c.slow)
	defer fast.Stop()
	defer slow.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-fast.C:
			c.update(ctx, false)
		case <-slow.C:
			c.update(ctx, true)
		}
	}
}

func (c *Collector) update(ctx context.Context, full bool) {
	listening, conns, err := readConnections(ctx)
	if err != nil {
		log.Printf("connexions : %v", err)
	}
	var (
		prot   Protection
		svc    ServiceList
		events EventLog
	)
	elevated := isElevated()
	if full {
		prot = readProtection(ctx)
		svc = readServices(ctx)
		events = readEvents(ctx, elevated)
		for i := range events.Items {
			events.Items[i].MachineID = c.report.MachineID
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	c.report.UpdatedAt = time.Now().UTC()
	c.report.Elevated = elevated
	c.report.CanElevate = !elevated && elevate.Supported()
	if err == nil {
		c.report.Listening, c.report.Connections = listening, conns
	}
	if full {
		if old := c.report.Protection; prot.defenderUnknown && old.Available && !old.defenderUnknown {
			// Windows tarde à répondre (démarrage, mise à jour) : on garde le dernier état connu.
			prot.DefenderEnabled, prot.RealTime, prot.defenderUnknown = old.DefenderEnabled, old.RealTime, false
			prot.SignatureVersion, prot.SignatureUpdated, prot.QuickScanAgeDays = old.SignatureVersion, old.SignatureUpdated, old.QuickScanAgeDays
		}
		c.report.Protection, c.report.Services, c.report.Events = prot, svc, events
	}
	c.detect(err == nil)
}

// detect met à jour la partie Détection (appelée avec le verrou pris).
// seen : les connexions ont bien été lues ; sinon, tous les ports paraîtraient fermés puis nouveaux.
func (c *Collector) detect(seen bool) {
	r := &c.report
	attackers := FindAttackers(r.Events.Items)
	if c.blocked != nil {
		for i := range attackers {
			attackers[i].Blocked = c.blocked(attackers[i].Source)
		}
	}
	newPorts := r.Detection.NewPorts
	if seen {
		newPorts = c.ports.update(r.Listening, r.UpdatedAt)
	}
	r.Detection = Detection{
		Attackers:  attackers,
		NewPorts:   newPorts,
		Suspicious: FindSuspicious(r.Connections, r.Listening, attackers),
	}
	r.Detection.Risk = ScoreRisk(*r)
}

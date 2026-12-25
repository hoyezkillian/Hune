package home

import (
	"fmt"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/system"
	"github.com/hoyezkillian/hune/agent/internal/text"
)

// Seuils des alertes de ressources. Volontairement fixes et prudents :
// un pic de CPU pendant un jeu ou une compilation n'est pas un problème,
// une machine bloquée à fond pendant 5 minutes, si.
const (
	CPUThreshold = 90.0 // %
	RAMThreshold = 90.0 // %
	DiskWarning  = 90.0 // %
	DiskCritical = 97.0 // %
	SustainedFor = 5 * time.Minute
)

// Thresholds est renvoyé à l'interface pour qu'elle affiche les mêmes seuils.
type Thresholds struct {
	CPU              float64 `json:"cpu"`
	RAM              float64 `json:"ram"`
	DiskWarning      float64 `json:"diskWarning"`
	DiskCritical     float64 `json:"diskCritical"`
	SustainedMinutes int     `json:"sustainedMinutes"`
}

func DefaultThresholds() Thresholds {
	return Thresholds{CPU: CPUThreshold, RAM: RAMThreshold, DiskWarning: DiskWarning, DiskCritical: DiskCritical, SustainedMinutes: int(SustainedFor / time.Minute)}
}

// Watcher transforme les mesures en événements (rangés dans l'historique et
// envoyés sur Discord comme ceux du module HUNE Security).
// Un même incident garde le même identifiant : il n'est enregistré et alerté qu'une fois.
type Watcher struct {
	cpuSince, ramSince time.Time // début de la surcharge en cours (zéro = pas de surcharge)
}

// Check renvoie les événements à enregistrer pour la mesure m.
func (w *Watcher) Check(m system.Metrics, now time.Time) []security.Event {
	if m.MachineID == "" {
		return nil
	}
	var out []security.Event
	ev := func(id, sev, msg string) security.Event {
		return security.Event{ID: id, Time: now.UTC(), Kind: "resource", Severity: sev, MachineID: m.MachineID, Message: msg}
	}

	sustained := func(since *time.Time, high bool, key, msg string) {
		if !high {
			*since = time.Time{}
			return
		}
		if since.IsZero() {
			*since = now
		}
		if now.Sub(*since) >= SustainedFor {
			out = append(out, ev(fmt.Sprintf("res-%s-%d", key, since.Unix()), "warning", msg))
		}
	}
	sustained(&w.cpuSince, m.CPUPercent >= CPUThreshold, "cpu",
		fmt.Sprintf("Processeur à plus de %.0f %% depuis %d minutes", CPUThreshold, int(SustainedFor/time.Minute)))
	ramPct := 0.0
	if m.RAMTotalGB > 0 {
		ramPct = m.RAMUsedGB / m.RAMTotalGB * 100
	}
	sustained(&w.ramSince, ramPct >= RAMThreshold, "ram",
		fmt.Sprintf("Mémoire pleine à %.0f %% depuis %d minutes", ramPct, int(SustainedFor/time.Minute)))

	// Disques : une alerte par jour au plus et par niveau, tant que le disque reste plein.
	day := now.UTC().Format("2006-01-02")
	for _, d := range m.Disks {
		if d.TotalGB <= 0 {
			continue
		}
		p := d.UsedGB / d.TotalGB * 100
		switch {
		case p >= DiskCritical:
			out = append(out, ev("res-disk-crit-"+d.Mount+"-"+day, "critical",
				fmt.Sprintf("Disque %s presque plein : %.0f %% (%s Go libres)", d.Mount, p, text.Dec(d.TotalGB-d.UsedGB))))
		case p >= DiskWarning:
			out = append(out, ev("res-disk-warn-"+d.Mount+"-"+day, "warning",
				fmt.Sprintf("Disque %s rempli à %.0f %% (%s Go libres)", d.Mount, p, text.Dec(d.TotalGB-d.UsedGB))))
		}
	}
	return out
}

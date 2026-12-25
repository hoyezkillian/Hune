package system

import (
	"context"
	"math"
	"strings"
	"time"
)

// Température du processeur, sans pilote ni droits admin. Sous Windows, elle vient des « zones
// thermiques » que certains PC (surtout des portables) déclarent : elle suit la charge avec du
// retard, donc bonne pour une tendance, jamais pour une alerte. La plupart des PC fixes n'en ont
// pas : la vraie sonde demanderait un pilote, que Hune n'installe pas.

const (
	tempEvery = 10 * time.Second
	tempTries = 3 // essais sans résultat avant d'abandonner : inutile de réveiller Windows pour rien
)

// zone : une zone thermique donnée par le système, en °C.
type zone struct {
	name    string
	celsius float64
}

// cpuZone garde la plus chaude des zones qui portent le nom du processeur (« \_TZ.CPUZ »,
// « coretemp_package_id_0 »). Une zone au nom vague (TZ00, THRM) peut mesurer autre chose, ou
// rester figée : mieux vaut ne rien dire.
func cpuZone(zones []zone) (float64, bool) {
	best, ok := 0.0, false
	for _, z := range zones {
		name := strings.ToLower(z.name)
		named := false
		for _, n := range []string{"cpu", "coretemp", "k10temp", "zenpower"} {
			named = named || strings.Contains(name, n)
		}
		if named && z.celsius >= 10 && z.celsius <= 120 && z.celsius > best {
			best, ok = z.celsius, true
		}
	}
	return math.Round(best), ok
}

// watchTemp relit la température de temps en temps, à part des autres mesures : Windows peut
// mettre plus d'une seconde à répondre.
func (c *Collector) watchTemp(ctx context.Context, read func(context.Context) []zone, every time.Duration) {
	seen, misses := false, 0
	for {
		t, ok := cpuZone(read(ctx))
		c.mu.Lock()
		c.cpuTemp = nil
		if ok {
			c.cpuTemp = &t
		}
		c.mu.Unlock()
		if ok {
			seen = true
		} else if misses++; !seen && misses >= tempTries {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(every):
		}
	}
}

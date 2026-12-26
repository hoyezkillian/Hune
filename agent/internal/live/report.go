package live

// Rapport après le live : ce qui s'est passé, minute par minute, en croisant le PC,
// OBS et Twitch. Logique pure (sans réseau ni système), testée dans live_test.go.

import (
	"fmt"
	"sort"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/text"
)

// Sample : une mesure pendant le live (toutes les 5 s). Les compteurs d'images sont cumulés.
type Sample struct {
	T       time.Time `json:"t"`
	Viewers int       `json:"viewers"`
	CPU     float64   `json:"cpu"` // PC entier, en %
	RAM     float64   `json:"ram"`
	OBSCPU  float64   `json:"obsCpu"`
	FPS     float64   `json:"fps"` // images par seconde produites par OBS
	Kbps    float64   `json:"kbps"`

	Dropped       int `json:"dropped"` // images perdues côté réseau
	Total         int `json:"total"`
	RenderSkipped int `json:"renderSkipped"`
	RenderTotal   int `json:"renderTotal"`
	EncodeSkipped int `json:"encodeSkipped"`
	EncodeTotal   int `json:"encodeTotal"`

	Game    string   `json:"game,omitempty"` // jeu détecté sur le PC
	GameFPS *float64 `json:"gameFps,omitempty"`
	GPUTemp *float64 `json:"gpuTemp,omitempty"`
}

// Moment : un passage à retenir (saccade, pic de spectateurs…).
type Moment struct {
	At      time.Time `json:"at"`
	Offset  int       `json:"offsetMinutes"` // minutes depuis le début du live
	Kind    string    `json:"kind"`          // network, render, encode, cpu, peak
	Level   string    `json:"level"`         // ok, warning, critical
	Text    string    `json:"text"`
	Viewers int       `json:"viewers"`
}

// Report : un live terminé.
type Report struct {
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Game        string     `json:"game"`
	Start       time.Time  `json:"start"`
	End         time.Time  `json:"end"`
	Minutes     int        `json:"minutes"`
	PeakViewers int        `json:"peakViewers"`
	PeakAt      *time.Time `json:"peakAt"`
	AvgViewers  int        `json:"avgViewers"`
	DroppedPct  float64    `json:"droppedPct"` // réseau
	RenderPct   float64    `json:"renderPct"`  // carte graphique
	EncodePct   float64    `json:"encodePct"`  // encodeur
	CPUAvg      float64    `json:"cpuAvg"`
	CPUMax      float64    `json:"cpuMax"`
	AvgKbps     float64    `json:"avgKbps"`
	GameFPSAvg  *float64   `json:"gameFpsAvg"`
	GPUTempMax  *float64   `json:"gpuTempMax"`
	HasOBS      bool       `json:"hasObs"`
	Verdict     string     `json:"verdict"`
	Level       string     `json:"level"` // ok, warning, critical
	Moments     []Moment   `json:"moments"`
	Samples     []Sample   `json:"samples"` // une mesure par minute, pour le graphique
}

const maxMoments = 8

func pct(part, total int) float64 {
	if total <= 0 {
		return 0
	}
	return round1(float64(part) / float64(total) * 100)
}

func round1(v float64) float64 { return float64(int(v*10+0.5)) / 10 }

// window : les mesures regroupées par minute, pour juger des saccades sur une durée.
type window struct {
	at                                  time.Time
	viewers                             int
	cpuMax                              float64
	drop, tot, rSkip, rTot, eSkip, eTot int
}

func minutes(s []Sample) []window {
	var out []window
	for i := 1; i < len(s); i++ {
		a, b := s[i-1], s[i]
		at := b.T.Truncate(time.Minute)
		if len(out) == 0 || !out[len(out)-1].at.Equal(at) {
			out = append(out, window{at: at})
		}
		w := &out[len(out)-1]
		w.viewers = max(w.viewers, b.Viewers)
		w.cpuMax = max(w.cpuMax, b.CPU)
		// compteurs remis à zéro (OBS relancé) : on ignore cette marche
		if b.Total >= a.Total && b.Dropped >= a.Dropped {
			w.drop += b.Dropped - a.Dropped
			w.tot += b.Total - a.Total
		}
		if b.RenderTotal >= a.RenderTotal && b.RenderSkipped >= a.RenderSkipped {
			w.rSkip += b.RenderSkipped - a.RenderSkipped
			w.rTot += b.RenderTotal - a.RenderTotal
		}
		if b.EncodeTotal >= a.EncodeTotal && b.EncodeSkipped >= a.EncodeSkipped {
			w.eSkip += b.EncodeSkipped - a.EncodeSkipped
			w.eTot += b.EncodeTotal - a.EncodeTotal
		}
	}
	return out
}

// BuildReport résume le live. hasOBS = OBS était branché (sinon, pas de chiffres d'images).
func BuildReport(id, title, game string, s []Sample, hasOBS bool) Report {
	r := Report{ID: id, Title: title, Game: game, HasOBS: hasOBS, Moments: []Moment{}, Samples: []Sample{}, Level: "ok"}
	if len(s) == 0 {
		return r
	}
	r.Start, r.End = s[0].T, s[len(s)-1].T
	r.Minutes = int(r.End.Sub(r.Start) / time.Minute)

	var cpuSum, kbpsSum, fpsSum float64
	var viewerSum, viewerN, kbpsN, fpsN int
	for i := range s {
		x := &s[i]
		cpuSum += x.CPU
		r.CPUMax = max(r.CPUMax, x.CPU)
		if x.Viewers > 0 {
			viewerSum += x.Viewers
			viewerN++
		}
		if x.Viewers > r.PeakViewers {
			r.PeakViewers = x.Viewers
			t := x.T
			r.PeakAt = &t
		}
		if x.Kbps > 0 {
			kbpsSum += x.Kbps
			kbpsN++
		}
		if x.GameFPS != nil {
			fpsSum += *x.GameFPS
			fpsN++
		}
		if x.GPUTemp != nil && (r.GPUTempMax == nil || *x.GPUTemp > *r.GPUTempMax) {
			v := *x.GPUTemp
			r.GPUTempMax = &v
		}
	}
	r.CPUAvg, r.CPUMax = round1(cpuSum/float64(len(s))), round1(r.CPUMax)
	if viewerN > 0 {
		r.AvgViewers = (viewerSum + viewerN/2) / viewerN
	}
	if kbpsN > 0 {
		r.AvgKbps = float64(int(kbpsSum / float64(kbpsN)))
	}
	if fpsN > 0 {
		v := round1(fpsSum / float64(fpsN))
		r.GameFPSAvg = &v
	}

	// Totaux d'images : somme des écarts minute par minute (résiste à un OBS relancé).
	ws := minutes(s)
	var drop, tot, rs, rt, es, et int
	for _, w := range ws {
		drop, tot, rs, rt, es, et = drop+w.drop, tot+w.tot, rs+w.rSkip, rt+w.rTot, es+w.eSkip, et+w.eTot
	}
	r.DroppedPct, r.RenderPct, r.EncodePct = pct(drop, tot), pct(rs, rt), pct(es, et)

	// Moments : minutes où ça a coincé, avec les spectateurs présents à ce moment.
	last := map[string]time.Time{} // dernière minute gênée, par sorte
	add := func(w window, kind, level, text string) {
		// une même gêne sur des minutes qui se suivent ne compte qu'une fois
		before, had := last[kind]
		last[kind] = w.at
		if had && w.at.Sub(before) <= 2*time.Minute {
			for i := len(r.Moments) - 1; i >= 0; i-- { // elle a empiré : garder le pire
				if m := &r.Moments[i]; m.Kind == kind {
					if level == "critical" && m.Level != "critical" {
						m.Level, m.Text = level, text
					}
					return
				}
			}
		}
		r.Moments = append(r.Moments, Moment{At: w.at, Offset: int(w.at.Sub(r.Start.Truncate(time.Minute)) / time.Minute), Kind: kind, Level: level, Text: text, Viewers: w.viewers})
	}
	for _, w := range ws {
		if p := pct(w.drop, w.tot); w.drop >= 10 && p >= 2 {
			add(w, "network", levelFor(p, 10), fmt.Sprintf("Connexion : %.0f %% d'images perdues pendant cette minute", p))
		}
		if p := pct(w.rSkip, w.rTot); w.rSkip >= 10 && p >= 5 {
			add(w, "render", levelFor(p, 20), fmt.Sprintf("Carte graphique saturée : %.0f %% d'images ratées par OBS", p))
		}
		if p := pct(w.eSkip, w.eTot); w.eSkip >= 10 && p >= 5 {
			add(w, "encode", levelFor(p, 20), fmt.Sprintf("Encodeur saturé : %.0f %% d'images ratées", p))
		}
		if w.cpuMax >= 90 {
			add(w, "cpu", "warning", fmt.Sprintf("Processeur à %.0f %%", w.cpuMax))
		}
	}
	if r.PeakAt != nil && r.PeakViewers > 0 {
		at := r.PeakAt.Truncate(time.Minute)
		r.Moments = append(r.Moments, Moment{At: at, Offset: int(at.Sub(r.Start.Truncate(time.Minute)) / time.Minute), Kind: "peak", Level: "ok",
			Text: fmt.Sprintf("Pic à %d spectateurs", r.PeakViewers), Viewers: r.PeakViewers})
	}
	sort.SliceStable(r.Moments, func(i, j int) bool { return r.Moments[i].At.Before(r.Moments[j].At) })
	for i := len(r.Moments) - 1; i >= 0 && len(r.Moments) > maxMoments; i-- { // les plus graves et le pic restent
		if r.Moments[i].Level == "warning" {
			r.Moments = append(r.Moments[:i], r.Moments[i+1:]...)
		}
	}
	if len(r.Moments) > maxMoments {
		r.Moments = r.Moments[:maxMoments]
	}

	r.Verdict, r.Level = verdict(r)

	// Graphique : une mesure par minute (la dernière de chaque minute).
	for i, x := range s {
		if i == len(s)-1 || !s[i+1].T.Truncate(time.Minute).Equal(x.T.Truncate(time.Minute)) {
			r.Samples = append(r.Samples, x)
		}
	}
	return r
}

func levelFor(p, critical float64) string {
	if p >= critical {
		return "critical"
	}
	return "warning"
}

// verdict : une phrase, et un conseil quand quelque chose a coincé.
func verdict(r Report) (string, string) {
	had := func(kind string) bool {
		for _, m := range r.Moments {
			if m.Kind == kind {
				return true
			}
		}
		return false
	}
	switch {
	case !r.HasOBS && r.CPUMax < 90:
		return "Live sans souci côté PC. Branche OBS dans les réglages pour suivre aussi les images perdues.", "ok"
	case r.DroppedPct >= 1:
		return fmt.Sprintf("%s %% d'images perdues à cause de la connexion : baisse le débit vidéo dans OBS (Paramètres › Sortie) ou passe en câble.", text.Dec(r.DroppedPct)), levelFor(r.DroppedPct, 5)
	case r.RenderPct >= 1:
		return fmt.Sprintf("OBS a raté %s %% des images au rendu : la carte graphique sature. Limite les FPS du jeu (par exemple à 60) pour lui laisser de la marge.", text.Dec(r.RenderPct)), levelFor(r.RenderPct, 5)
	case r.EncodePct >= 1:
		return fmt.Sprintf("L'encodeur a raté %s %% des images : passe sur l'encodeur NVENC de ta carte graphique ou un préréglage plus rapide.", text.Dec(r.EncodePct)), levelFor(r.EncodePct, 5)
	// Une ou deux mauvaises minutes, presque rien sur tout le live : le dire sans alarmer.
	case had("network"):
		return fmt.Sprintf("Courte coupure de connexion pendant le live, %s %% d'images perdues en tout. Si ça revient, passe en câble.", text.Dec(r.DroppedPct)), "warning"
	case had("render"):
		return "La carte graphique a saturé un court moment. Limite les FPS du jeu (par exemple à 60) pour laisser de la marge à OBS.", "warning"
	case had("encode"):
		return "L'encodeur a saturé un court moment. Si ça revient, choisis un préréglage plus rapide dans OBS.", "warning"
	case r.CPUMax >= 90 || had("cpu"):
		return "Le processeur a touché 90 % : ferme les programmes gourmands avant le prochain live.", "warning"
	}
	return "Live propre : pas d'images perdues ni de saccade notable.", "ok"
}

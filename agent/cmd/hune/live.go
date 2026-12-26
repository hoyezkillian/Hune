package main

import (
	"context"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/challenge"
	"github.com/hoyezkillian/hune/agent/internal/gaming"
	"github.com/hoyezkillian/hune/agent/internal/home"
	"github.com/hoyezkillian/hune/agent/internal/live"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/system"
	"github.com/hoyezkillian/hune/agent/internal/twitch"
)

// twitchForLive adapte HUNE Studio à ce qu'attend le Mode Live.
type twitchForLive struct{ *twitch.Module }

func (t twitchForLive) LiveNow() (bool, string, string, int) {
	l := t.Module.LiveNow()
	if l == nil {
		return false, "", "", 0
	}
	return true, l.Title, l.GameName, l.ViewerCount
}

// liveDeps branche le Mode Live sur les autres modules.
func liveDeps(collector *system.Collector, sec *security.Collector, homeMod *home.Module, tw *twitch.Module, gm *gaming.Module, ch *challenge.Module) live.Deps {
	return live.Deps{
		Procs: func() []live.ProcInfo {
			top := homeMod.Procs.Top()
			var out []live.ProcInfo
			for _, list := range [][]home.Proc{top.ByCPU, top.ByRAM} {
				for _, p := range list {
					out = append(out, live.ProcInfo{Name: p.Name, Count: p.Count, CPUPercent: p.CPUPercent, RAMMB: p.RAMMB})
				}
			}
			return out
		},
		Metrics: func() (float64, float64) {
			m := collector.Metrics()
			ram := 0.0
			if m.RAMTotalGB > 0 {
				ram = m.RAMUsedGB / m.RAMTotalGB * 100
			}
			return m.CPUPercent, ram
		},
		Game: func(ctx context.Context) *live.Game {
			s := gm.CurrentSession()
			if s == nil {
				return nil
			}
			var temp *float64
			if s.GPUTempMax != nil {
				temp = s.GPUTempMax
			}
			return &live.Game{Name: s.Name, FPS: s.FPSNow, GPUTemp: temp, Exes: gm.CurrentExes(ctx)}
		},
		Risk:     func() string { return sec.Report().Detection.Risk.Level },
		Twitch:   twitchForLive{tw},
		PageOpen: func(id string) bool { return tw.ChatOpen(id) || ch.Open(id) },
		LiveSince: func() time.Time {
			if l := tw.LiveNow(); l != nil {
				return l.StartedAt
			}
			return time.Time{}
		},
	}
}

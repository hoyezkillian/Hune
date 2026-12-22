package main

import (
	"context"

	"github.com/shirou/gopsutil/v4/host"

	"github.com/hoyezkillian/hune/agent/internal/care"
	"github.com/hoyezkillian/hune/agent/internal/gaming"
	"github.com/hoyezkillian/hune/agent/internal/home"
	"github.com/hoyezkillian/hune/agent/internal/live"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// careDeps branche la page « Mon PC » sur les autres modules.
func careDeps(collector *system.Collector, homeMod *home.Module, gm *gaming.Module) care.Deps {
	return care.Deps{
		Metrics:  collector.Metrics,
		Hardware: collector.Hardware,
		Uptime:   func() uint64 { s, _ := host.Uptime(); return s },
		Apps: func() []care.App {
			top := homeMod.Procs.Top()
			var out []care.App
			for _, list := range [][]home.Proc{top.ByCPU, top.ByRAM} {
				for _, p := range list {
					out = append(out, care.App{Name: p.Name, CPUPercent: p.CPUPercent, RAMMB: p.RAMMB})
				}
			}
			return out
		},
		Protected: live.Protected,
		Game: func(ctx context.Context) (string, []string) {
			s := gm.CurrentSession()
			if s == nil {
				return "", nil
			}
			return s.Name, gm.CurrentExes(ctx)
		},
		ForceStop: live.Close,
	}
}

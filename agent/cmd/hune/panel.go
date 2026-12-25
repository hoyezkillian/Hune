package main

import (
	"context"

	"github.com/hoyezkillian/hune/agent/internal/gaming"
	"github.com/hoyezkillian/hune/agent/internal/panel"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// panelStats : les performances montrées par le panneau, prises là où elles sont déjà mesurées.
func panelStats(collector *system.Collector, g *gaming.Module) func(context.Context) panel.Stats {
	return func(ctx context.Context) panel.Stats {
		mt := collector.Metrics()
		st := panel.Stats{CPU: mt.CPUPercent, CPUTemp: mt.CPUTemp}
		if mt.RAMTotalGB > 0 {
			st.RAM = mt.RAMUsedGB / mt.RAMTotalGB * 100
		}
		n := g.Now(ctx)
		st.GPU, st.GPUTemp, st.FPS, st.Game, st.NeedsAdmin = n.GPU, n.GPUTemp, n.FPS, n.Game, n.NeedsAdmin
		return st
	}
}

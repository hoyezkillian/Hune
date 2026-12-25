//go:build !windows

package system

import (
	"context"

	"github.com/shirou/gopsutil/v4/sensors"
)

func readZones(ctx context.Context) []zone {
	list, _ := sensors.TemperaturesWithContext(ctx) // une erreur peut accompagner des sondes lisibles
	var out []zone
	for _, s := range list {
		out = append(out, zone{s.SensorKey, s.Temperature})
	}
	return out
}

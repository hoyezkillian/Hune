package system

import (
	"context"

	"github.com/hoyezkillian/hune/agent/internal/winwmi"
)

// Compteur de performance « Informations sur la zone thermique », lisible sans droits admin
// (MSAcpi_ThermalZoneTemperature, elle, les exige).
type thermalZone struct {
	Name                     string
	HighPrecisionTemperature uint32 // en dixièmes de kelvin
}

func readZones(context.Context) []zone {
	list, err := winwmi.Query[thermalZone]("Win32_PerfFormattedData_Counters_ThermalZoneInformation", "")
	if err != nil {
		return nil // compteur absent sur ce PC : rien d'anormal
	}
	var out []zone
	for _, z := range list {
		out = append(out, zone{z.Name, float64(z.HighPrecisionTemperature)/10 - 273.15})
	}
	return out
}

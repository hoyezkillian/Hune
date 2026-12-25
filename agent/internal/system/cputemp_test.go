package system

import (
	"context"
	"sync/atomic"
	"testing"
	"time"
)

func TestCPUZone(t *testing.T) {
	cases := []struct {
		name  string
		zones []zone
		want  float64
		ok    bool
	}{
		// Relevé sur un vrai HP ProBook : la zone vide (0 °C) et les voisines sont ignorées.
		{"laptop", []zone{{`\_TZ.PCHZ`, 0.05}, {`\_TZ.LOCZ`, 49}, {`\_TZ.GFXZ`, 25}, {`\_TZ.CPUZ`, 58.05}}, 58, true},
		{"linux", []zone{{"acpitz", 27.8}, {"coretemp_core_0", 51}, {"coretemp_package_id_0", 54}}, 54, true},
		{"vague name", []zone{{`\_TZ.TZ00`, 27.8}, {`\_TZ.THRM`, 60}}, 0, false},
		{"absurd values", []zone{{`\_TZ.CPUZ`, -273.15}, {`\_TZ.CPU0`, 900}}, 0, false},
		{"none", nil, 0, false},
	}
	for _, c := range cases {
		if got, ok := cpuZone(c.zones); got != c.want || ok != c.ok {
			t.Errorf("%s: %v %v", c.name, got, ok)
		}
	}
}

func TestWatchTempGivesUpWithoutSensor(t *testing.T) {
	c := NewCollector(time.Second, 10)
	var reads atomic.Int32
	done := make(chan struct{})
	go func() {
		c.watchTemp(context.Background(), func(context.Context) []zone { reads.Add(1); return nil }, time.Millisecond)
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("still reading")
	}
	if n := reads.Load(); n != tempTries || c.Metrics().CPUTemp != nil {
		t.Errorf("%d reads, temp %v", n, c.Metrics().CPUTemp)
	}
}

func TestWatchTempForgetsLostSensor(t *testing.T) {
	c := NewCollector(time.Second, 10)
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	answers := make(chan []zone)
	go c.watchTemp(ctx, func(context.Context) []zone { return <-answers }, time.Millisecond)
	answers <- []zone{{"CPUZ", 61}}
	answers <- nil // servi une fois la première valeur rangée
	answers <- nil
	if got := c.Metrics().CPUTemp; got != nil {
		t.Errorf("an old value must not stay: %v", *got)
	}
}

// Sur la machine d'essai : la lecture ne doit pas planter, qu'il y ait une sonde ou non.
func TestReadZones(t *testing.T) {
	zones := readZones(context.Background())
	temp, ok := cpuZone(zones)
	t.Logf("%d zones %v : %v %v", len(zones), zones, temp, ok)
}

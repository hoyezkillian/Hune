package system

import (
	"context"
	"log"
	"math"
	"net"
	"strings"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
	psnet "github.com/shirou/gopsutil/v4/net"
	"github.com/shirou/gopsutil/v4/process"
)

const gb = 1024 * 1024 * 1024

// Collector mesure la machine à intervalle régulier et garde la dernière mesure en mémoire.
// L'API lit cette mesure au lieu d'interroger le système à chaque requête.
type Collector struct {
	interval time.Duration

	mu       sync.RWMutex // protège les champs ci-dessous : lus par l'API, écrits par la boucle
	machine  Machine
	metrics  Metrics
	hardware Hardware
	cpuTemp  *float64            // nil : ce PC ne la donne pas
	hist     map[string]*History // un historique par mesure ("cpu", "ram", "netRx"…)

	// Compteurs de la mesure précédente, pour calculer des débits (octets/s).
	prevAt                     time.Time
	prevRx, prevTx             uint64
	prevDiskRead, prevDiskWrit uint64
}

// NewCollector : interval = temps entre deux mesures, historySize = nombre de points gardés.
func NewCollector(interval time.Duration, historySize int) *Collector {
	hist := map[string]*History{}
	for _, k := range []string{"cpu", "ram", "netRx", "netTx", "diskRead", "diskWrite"} {
		hist[k] = NewHistory(historySize)
	}
	return &Collector{interval: interval, hist: hist}
}

// Run mesure en boucle jusqu'à ce que ctx soit annulé (Ctrl + C).
func (c *Collector) Run(ctx context.Context) {
	// Les composants ne changent pas : on les lit une fois, en parallèle de la suite
	// (sous Windows la lecture passe par WMI et peut prendre une seconde ou deux).
	go func() {
		hw := ReadHardware(ctx)
		c.mu.Lock()
		c.hardware = hw
		c.mu.Unlock()
	}()

	go c.watchTemp(ctx, readZones, tempEvery)

	// Le CPU se mesure par différence entre deux lectures : on fait une première
	// lecture "à blanc", sinon la toute première valeur serait fausse (souvent 100 %).
	_, _ = cpu.PercentWithContext(ctx, 0, false)
	_, _ = cpu.PercentWithContext(ctx, 0, true)
	time.Sleep(500 * time.Millisecond)

	ticker := time.NewTicker(c.interval)
	defer ticker.Stop()
	for {
		c.sample(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (c *Collector) sample(ctx context.Context) {
	info, err := host.InfoWithContext(ctx)
	if err != nil {
		log.Printf("host info: %v", err)
		return
	}

	// cpu.Percent avec une durée de 0 compare avec l'appel précédent : pas d'attente.
	cpuPct := 0.0
	if p, err := cpu.PercentWithContext(ctx, 0, false); err == nil && len(p) > 0 {
		cpuPct = p[0]
	}
	perCore, _ := cpu.PercentWithContext(ctx, 0, true)
	for i, v := range perCore {
		perCore[i] = round(v, 0)
	}

	vm, err := mem.VirtualMemoryWithContext(ctx)
	if err != nil {
		log.Printf("memory: %v", err)
		return
	}
	swap, _ := mem.SwapMemoryWithContext(ctx)
	pids, _ := process.PidsWithContext(ctx)

	// Compteurs cumulés depuis le démarrage du PC : le débit = différence / temps écoulé.
	now := time.Now()
	var rx, tx uint64
	if n, err := psnet.IOCountersWithContext(ctx, false); err == nil && len(n) > 0 {
		rx, tx = n[0].BytesRecv, n[0].BytesSent
	}
	var dRead, dWrite uint64
	if d, err := disk.IOCountersWithContext(ctx); err == nil {
		for _, s := range d {
			dRead += s.ReadBytes
			dWrite += s.WriteBytes
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	dt := now.Sub(c.prevAt).Seconds()
	first := c.prevAt.IsZero()
	rxBps, txBps := Rate(c.prevRx, rx, dt), Rate(c.prevTx, tx, dt)
	readBps, writeBps := Rate(c.prevDiskRead, dRead, dt), Rate(c.prevDiskWrit, dWrite, dt)
	c.prevAt, c.prevRx, c.prevTx, c.prevDiskRead, c.prevDiskWrit = now, rx, tx, dRead, dWrite

	c.hist["cpu"].Add(round(cpuPct, 1))
	c.hist["ram"].Add(round(vm.UsedPercent, 1))
	if !first { // la première mesure n'a pas de "précédente" : pas de débit
		c.hist["netRx"].Add(round(rxBps, 0))
		c.hist["netTx"].Add(round(txBps, 0))
		c.hist["diskRead"].Add(round(readBps, 0))
		c.hist["diskWrite"].Add(round(writeBps, 0))
	}

	c.machine = Machine{
		ID:            info.Hostname,
		Name:          info.Hostname,
		OS:            osLabel(info),
		IP:            localIP(),
		Online:        true,
		UptimeSeconds: info.Uptime,
	}
	m := Metrics{
		MachineID:        info.Hostname,
		CPUPercent:       round(cpuPct, 0),
		RAMUsedGB:        round(float64(vm.Used)/gb, 1),
		RAMTotalGB:       round(float64(vm.Total)/gb, 1),
		Disks:            readDisks(ctx),
		CPUHistory:       c.hist["cpu"].Values(),
		RAMHistory:       c.hist["ram"].Values(),
		CPUPerCore:       perCore,
		Processes:        len(pids),
		NetRxBps:         round(rxBps, 0),
		NetTxBps:         round(txBps, 0),
		DiskReadBps:      round(readBps, 0),
		DiskWriteBps:     round(writeBps, 0),
		NetRxHistory:     c.hist["netRx"].Values(),
		NetTxHistory:     c.hist["netTx"].Values(),
		DiskReadHistory:  c.hist["diskRead"].Values(),
		DiskWriteHistory: c.hist["diskWrite"].Values(),
		IntervalSeconds:  c.interval.Seconds(),
	}
	if swap != nil {
		m.SwapUsedGB = round(float64(swap.Used)/gb, 1)
		m.SwapTotalGB = round(float64(swap.Total)/gb, 1)
	}
	if m.CPUPerCore == nil {
		m.CPUPerCore = []float64{}
	}
	c.metrics = m
	if c.hardware.MachineID == "" {
		c.hardware.MachineID = info.Hostname
	}
}

// Rate calcule un débit (unités par seconde) entre deux valeurs d'un compteur cumulé.
// Si le compteur a été remis à zéro (redémarrage d'une carte réseau…), on renvoie 0
// plutôt qu'un chiffre absurde.
func Rate(prev, cur uint64, seconds float64) float64 {
	if seconds <= 0 || cur < prev || prev == 0 {
		return 0
	}
	return float64(cur-prev) / seconds
}

// Machine, Metrics et Hardware renvoient la dernière mesure (lecture protégée par le verrou).
func (c *Collector) Machine() Machine {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.machine
}

func (c *Collector) Metrics() Metrics {
	c.mu.RLock()
	defer c.mu.RUnlock()
	m := c.metrics
	m.CPUTemp = c.cpuTemp
	return m
}

func (c *Collector) Hardware() Hardware {
	c.mu.RLock()
	defer c.mu.RUnlock()
	hw := c.hardware
	hw.MachineID = c.machine.ID
	return hw
}

// readOnlyImage : CD, DVD, image .iso montée ou paquet snap. Toujours pleins à 100 % par
// nature : les compter ferait une fausse alerte « disque plein ».
var readOnlyImage = map[string]bool{"cdfs": true, "udf": true, "iso9660": true, "squashfs": true, "erofs": true}

func readDisks(ctx context.Context) []Disk {
	parts, err := disk.PartitionsWithContext(ctx, false) // false = disques physiques seulement
	if err != nil {
		log.Printf("disk partitions: %v", err)
		return nil
	}
	disks := []Disk{}
	for _, p := range parts {
		if readOnlyImage[strings.ToLower(p.Fstype)] {
			continue
		}
		u, err := disk.UsageWithContext(ctx, p.Mountpoint)
		if err != nil || u.Total < gb {
			continue // lecteur vide ou minuscule (CD, partition système…)
		}
		disks = append(disks, Disk{
			Mount:   p.Mountpoint,
			FS:      p.Fstype,
			UsedGB:  round(float64(u.Used)/gb, 1),
			TotalGB: round(float64(u.Total)/gb, 1),
		})
	}
	return disks
}

func osLabel(info *host.InfoStat) string {
	if info.Platform == "" {
		return info.OS
	}
	if info.PlatformVersion == "" {
		return info.Platform
	}
	return info.Platform + " " + info.PlatformVersion
}

// localIP trouve l'IP locale utilisée pour sortir sur le réseau.
// Avec UDP, Dial n'envoie aucun paquet : il choisit juste l'interface.
func localIP() string {
	conn, err := net.Dial("udp", "192.0.2.1:80") // adresse réservée à la documentation
	if err != nil {
		return ""
	}
	defer conn.Close()
	return conn.LocalAddr().(*net.UDPAddr).IP.String()
}

func round(v float64, decimals int) float64 {
	p := math.Pow(10, float64(decimals))
	return math.Round(v*p) / p
}

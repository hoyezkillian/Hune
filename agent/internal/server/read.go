package server

import (
	"math"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/system"
)

// every : temps entre deux mesures (sleep de read.sh) ; keep : 150 points, un peu plus de 12 min.
const (
	every = 5 * time.Second
	keep  = 150
	gb    = 1024 * 1024 * 1024
)

type counters struct{ busy, total uint64 }

// reader transforme les relevés de read.sh en mesures, avec leur historique.
type reader struct {
	machine system.Machine
	metrics system.Metrics
	hist    map[string]*system.History

	// Compteurs du relevé précédent : le CPU et les débits sont des différences.
	cpu         map[string]counters
	at          time.Time
	rx, tx      uint64
	read, write uint64
}

func newReader() *reader {
	r := &reader{hist: map[string]*system.History{}}
	for _, k := range []string{"cpu", "ram", "rx", "tx", "read", "write"} {
		r.hist[k] = system.NewHistory(keep)
	}
	return r
}

// add lit un relevé : ses lignes, rangées par partie (« @cpu », « @mem »…).
// false : rien à montrer (relevé incomplet, ou premier relevé, qui n'a rien à quoi se comparer).
func (r *reader) add(parts map[string][]string, now time.Time) bool {
	mem := memory(parts["mem"])
	if mem["MemTotal"] == 0 || len(parts["cpu"]) == 0 {
		return false
	}
	m := &r.metrics
	m.MachineID, m.IntervalSeconds = machineID, every.Seconds()

	total, cores, next := r.load(parts["cpu"])
	first := r.cpu == nil
	r.cpu = next
	m.CPUPercent, m.CPUPerCore = math.Round(total), cores
	m.CPUTemp = temperature(parts["temp"])

	used := mem["MemTotal"] - min(mem["MemAvailable"], mem["MemTotal"])
	m.RAMTotalGB, m.RAMUsedGB = round1(mem["MemTotal"]/gb), round1(used/gb)
	m.SwapTotalGB, m.SwapUsedGB = round1(mem["SwapTotal"]/gb), round1((mem["SwapTotal"]-min(mem["SwapFree"], mem["SwapTotal"]))/gb)
	if p := firstLine(parts["procs"]); p != "" {
		m.Processes, _ = strconv.Atoi(p)
	}
	if up, _, _ := strings.Cut(firstLine(parts["up"]), " "); up != "" {
		s, _ := strconv.ParseFloat(up, 64)
		r.machine.UptimeSeconds = uint64(max(0, s))
	}

	rx, tx := network(parts["net"])
	read, write := diskIO(parts["io"])
	if !first {
		dt := now.Sub(r.at).Seconds()
		m.NetRxBps, m.NetTxBps = math.Round(system.Rate(r.rx, rx, dt)), math.Round(system.Rate(r.tx, tx, dt))
		m.DiskReadBps, m.DiskWriteBps = math.Round(system.Rate(r.read, read, dt)), math.Round(system.Rate(r.write, write, dt))
		r.hist["cpu"].Add(total)
		r.hist["rx"].Add(m.NetRxBps)
		r.hist["tx"].Add(m.NetTxBps)
		r.hist["read"].Add(m.DiskReadBps)
		r.hist["write"].Add(m.DiskWriteBps)
	}
	r.at, r.rx, r.tx, r.read, r.write = now, rx, tx, read, write
	r.hist["ram"].Add(round1(used / mem["MemTotal"] * 100))

	m.CPUHistory, m.RAMHistory = r.hist["cpu"].Values(), r.hist["ram"].Values()
	m.NetRxHistory, m.NetTxHistory = r.hist["rx"].Values(), r.hist["tx"].Values()
	m.DiskReadHistory, m.DiskWriteHistory = r.hist["read"].Values(), r.hist["write"].Values()

	// Ces parties n'arrivent qu'une fois par minute.
	if name := firstLine(parts["name"]); name != "" {
		r.machine.Name = name
	}
	if lines, ok := parts["os"]; ok {
		r.machine.OS = osName(lines)
	}
	if lines, ok := parts["df"]; ok {
		m.Disks = disks(lines)
	}
	if lines, ok := parts["failed"]; ok {
		r.machine.Server = &system.ServerInfo{Failed: failedUnits(lines), Reboot: len(parts["reboot"]) > 0}
	}
	return !first
}

// restart oublie les compteurs après une coupure : le serveur a pu redémarrer entre-temps.
func (r *reader) restart() { r.cpu = nil }

// load : pourcentage du processeur, en tout et par cœur, depuis le relevé précédent.
func (r *reader) load(lines []string) (total float64, cores []float64, next map[string]counters) {
	next, cores = map[string]counters{}, []float64{}
	for _, l := range lines {
		f := strings.Fields(l)
		if len(f) < 5 {
			continue
		}
		var c counters
		// user nice system idle iowait irq softirq steal ; la suite (guest) est déjà dans user.
		for i, v := range f[1:min(len(f), 9)] {
			n, _ := strconv.ParseUint(v, 10, 64)
			c.total += n
			if i != 3 && i != 4 {
				c.busy += n
			}
		}
		next[f[0]] = c
		p := 0.0
		if old, ok := r.cpu[f[0]]; ok && c.total > old.total && c.busy >= old.busy {
			p = min(100, float64(c.busy-old.busy)/float64(c.total-old.total)*100)
		}
		if f[0] == "cpu" {
			total = round1(p)
		} else {
			cores = append(cores, math.Round(p))
		}
	}
	return total, cores, next
}

// memory lit /proc/meminfo, en octets.
func memory(lines []string) map[string]float64 {
	out := map[string]float64{}
	for _, l := range lines {
		k, v, _ := strings.Cut(l, ":")
		if f := strings.Fields(v); len(f) > 0 {
			n, _ := strconv.ParseFloat(f[0], 64)
			out[k] = n * 1024
		}
	}
	return out
}

// network additionne les cartes réseau, sans les réseaux internes (Docker, VPN) : ce qui y passe
// repasse par la vraie carte et serait compté deux fois.
func network(lines []string) (rx, tx uint64) {
	for _, l := range lines {
		name, v, ok := strings.Cut(strings.TrimSpace(l), ":")
		f := strings.Fields(v)
		if !ok || len(f) < 9 {
			continue
		}
		if name == "lo" || slices.ContainsFunc([]string{"docker", "br-", "veth", "virbr", "tailscale", "tun", "wg"}, func(p string) bool { return strings.HasPrefix(name, p) }) {
			continue
		}
		r, _ := strconv.ParseUint(f[0], 10, 64)
		t, _ := strconv.ParseUint(f[8], 10, 64)
		rx, tx = rx+r, tx+t
	}
	return rx, tx
}

// diskIO additionne les disques entiers (sda, nvme0n1, mmcblk0), pas leurs partitions.
func diskIO(lines []string) (read, write uint64) {
	for _, l := range lines {
		f := strings.Fields(l)
		if len(f) < 10 || !wholeDisk(f[2]) {
			continue
		}
		r, _ := strconv.ParseUint(f[5], 10, 64)
		w, _ := strconv.ParseUint(f[9], 10, 64)
		read, write = read+r*512, write+w*512 // toujours en secteurs de 512 octets
	}
	return read, write
}

func wholeDisk(name string) bool {
	switch {
	case strings.HasPrefix(name, "sd"), strings.HasPrefix(name, "vd"), strings.HasPrefix(name, "hd"):
		return !strings.ContainsAny(name, "0123456789")
	case strings.HasPrefix(name, "nvme"), strings.HasPrefix(name, "mmcblk"):
		return !strings.Contains(strings.TrimPrefix(name, "nvme"), "p") && !strings.Contains(name, "boot")
	}
	return false
}

// disks lit « df -PkTl » : les vrais disques seulement, une fois chacun.
func disks(lines []string) []system.Disk {
	out, seen := []system.Disk{}, map[string]bool{}
	for _, l := range lines {
		f := strings.Fields(l)
		if len(f) < 7 {
			continue
		}
		dev, fs, mount := f[0], f[1], strings.Join(f[6:], " ")
		// ZFS et Btrfs peuvent ne pas commencer par /dev/ ; loop : les paquets snap, toujours pleins.
		if !strings.HasPrefix(dev, "/dev/") && fs != "zfs" || strings.HasPrefix(dev, "/dev/loop") || seen[dev] ||
			mount == "/boot" || strings.HasPrefix(mount, "/boot/") {
			continue
		}
		used, _ := strconv.ParseFloat(f[3], 64)
		free, _ := strconv.ParseFloat(f[4], 64)
		if used+free < 1<<20 { // moins de 1 Go : une partition de service, pas de la place à toi
			continue
		}
		seen[dev] = true
		// utilisé + disponible : la part réservée à root n'est pas de la place libre
		out = append(out, system.Disk{Mount: mount, FS: fs, UsedGB: round1(used * 1024 / gb), TotalGB: round1((used + free) * 1024 / gb)})
	}
	return out
}

// temperature : celle du processeur, si une zone le dit par son nom. nil sinon.
func temperature(lines []string) *float64 {
	best, rank := 0.0, 0
	for _, l := range lines {
		kind, v, _ := strings.Cut(l, " ")
		n, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
		if err != nil || n < 5000 || n > 120000 {
			continue
		}
		k := 0
		switch kind = strings.ToLower(kind); {
		case kind == "x86_pkg_temp":
			k = 2
		case strings.Contains(kind, "cpu"), strings.Contains(kind, "coretemp"), kind == "k10temp":
			k = 1
		}
		if k > rank {
			best, rank = math.Round(n/1000), k
		}
	}
	if rank == 0 {
		return nil
	}
	return &best
}

func osName(lines []string) string {
	for _, l := range lines {
		if v, ok := strings.CutPrefix(l, "PRETTY_NAME="); ok {
			return strings.Trim(v, `"'`)
		}
	}
	return "Linux"
}

// failedUnits : les services en panne, sans « .service » ; dix au plus.
func failedUnits(lines []string) []string {
	out := []string{}
	for _, l := range lines {
		f := strings.Fields(strings.TrimLeft(l, "●* "))
		if len(f) == 0 || len(out) == 10 {
			continue
		}
		if path.Ext(f[0]) == ".service" {
			out = append(out, strings.TrimSuffix(f[0], ".service"))
		}
	}
	return out
}

func firstLine(lines []string) string {
	if len(lines) == 0 {
		return ""
	}
	return strings.TrimSpace(lines[0])
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }

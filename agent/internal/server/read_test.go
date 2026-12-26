package server

import (
	"slices"
	"strings"
	"testing"
	"time"
)

func parts(raw string) map[string][]string {
	out, part := map[string][]string{}, ""
	for _, l := range strings.Split(strings.TrimSpace(raw), "\n") {
		if p, ok := strings.CutPrefix(l, "@"); ok {
			part = p
			out[part] = []string{}
			continue
		}
		out[part] = append(out[part], l)
	}
	return out
}

const firstRead = `
@cpu
cpu  1000 0 1000 8000 0 0 0 0 500 0
cpu0 500 0 500 4000 0 0 0 0 0 0
cpu1 500 0 500 4000 0 0 0 0 0 0
@mem
MemTotal:        4000000 kB
MemAvailable:    3000000 kB
SwapTotal:       2000000 kB
SwapFree:        1000000 kB
@up
93784.12 300000.00
@net
Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 900000 1 0 0 0 0 0 0 900000 1 0 0 0 0 0 0
enp2s0f1: 1000 1 0 0 0 0 0 0 2000 1 0 0 0 0 0 0
docker0: 77777 1 0 0 0 0 0 0 77777 1 0 0 0 0 0 0
@io
   8       0 sda 100 0 10 0 50 0 20 0 0 0 0
   8       1 sda1 100 0 10 0 50 0 20 0 0 0 0
@procs
187
@temp
acpitz 41000
x86_pkg_temp 53000
@name
acer-serveur
@os
NAME="Linux Mint"
PRETTY_NAME="Linux Mint 22.3"
@df
Filesystem     Type  1024-blocks     Used Available Capacity Mounted on
tmpfs          tmpfs      400000     2000    398000       1% /run
/dev/sda2      ext4    100000000 40000000  55000000      43% /
/dev/sda1      vfat       500000     6000    494000       2% /boot/efi
/dev/sdb1      ext4    209715200 104857600 104857600     50% /mnt/mes sauvegardes
/dev/loop3     squashfs   100000   100000         0     100% /snap/core/1
/dev/sda2      ext4    100000000 40000000  55000000      43% /var/lib/docker
@failed
● nginx.service loaded failed failed A web server
backup.timer loaded failed failed A timer
@reboot
yes
`

const secondRead = `
@cpu
cpu  1300 0 1100 8600 0 0 0 0 500 0
cpu0 800 0 600 4100 0 0 0 0 0 0
cpu1 500 0 500 4500 0 0 0 0 0 0
@mem
MemTotal:        4000000 kB
MemAvailable:    2000000 kB
@net
    lo: 990000 1 0 0 0 0 0 0 990000 1 0 0 0 0 0 0
enp2s0f1: 6000 1 0 0 0 0 0 0 12000 1 0 0 0 0 0 0
@io
   8       0 sda 100 0 20 0 50 0 120 0 0 0 0
`

func TestReader(t *testing.T) {
	r, now := newReader(), time.Now()
	if r.add(parts(firstRead), now) {
		t.Error("le premier relevé n'a rien à quoi se comparer")
	}
	if !r.add(parts(secondRead), now.Add(5*time.Second)) {
		t.Fatal("deuxième relevé refusé")
	}
	m, mc := r.metrics, r.machine
	if m.CPUPercent != 40 || !slices.Equal(m.CPUPerCore, []float64{80, 0}) {
		t.Errorf("processeur : %v %v", m.CPUPercent, m.CPUPerCore)
	}
	if m.RAMTotalGB != 3.8 || m.RAMUsedGB != 1.9 || m.RAMHistory[1] != 50 {
		t.Errorf("mémoire : %v / %v, %v", m.RAMUsedGB, m.RAMTotalGB, m.RAMHistory)
	}
	if m.NetRxBps != 1000 || m.NetTxBps != 2000 || m.DiskReadBps != 1024 || m.DiskWriteBps != 10240 {
		t.Errorf("débits : %v %v %v %v", m.NetRxBps, m.NetTxBps, m.DiskReadBps, m.DiskWriteBps)
	}
	if len(m.Disks) != 2 || m.Disks[0].Mount != "/" || m.Disks[1].Mount != "/mnt/mes sauvegardes" || m.Disks[1].TotalGB != 200 {
		t.Errorf("disques : %+v", m.Disks)
	}
	if mc.Name != "acer-serveur" || mc.OS != "Linux Mint 22.3" || mc.UptimeSeconds != 93784 {
		t.Errorf("machine : %+v", mc)
	}
	if mc.Server == nil || !slices.Equal(mc.Server.Failed, []string{"nginx"}) || !mc.Server.Reboot {
		t.Errorf("à surveiller : %+v", mc.Server)
	}
	// Coupure, puis redémarrage du serveur : compteurs repartis de zéro, aucune valeur folle.
	r.restart()
	r.add(parts(firstRead), now.Add(time.Minute))
	if last := r.metrics.NetRxHistory; len(last) != 1 {
		t.Errorf("un débit a été calculé à travers la coupure : %v", last)
	}
	if r.add(parts("@cpu\ncpu 1 1 1 1"), now) {
		t.Error("relevé sans mémoire accepté")
	}
}

func TestTemperature(t *testing.T) {
	if temperature([]string{"acpitz 27800", "iwlwifi_1 45000"}) != nil {
		t.Error("une zone qui n'est pas le processeur a été prise")
	}
	if v := temperature([]string{"cpu-thermal 48312"}); v == nil || *v != 48 {
		t.Errorf("Raspberry Pi : %v", v)
	}
}

func TestWholeDisk(t *testing.T) {
	for name, want := range map[string]bool{"sda": true, "sda1": false, "nvme0n1": true, "nvme0n1p2": false, "mmcblk0": true, "mmcblk0p1": false, "loop0": false, "dm-0": false} {
		if wholeDisk(name) != want {
			t.Errorf("%s : attendu %v", name, want)
		}
	}
}

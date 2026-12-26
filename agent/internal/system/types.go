// Package system lit les informations de la machine (CPU, RAM, disques, uptime).
// Ces données alimentent les modules HUNE Network et Sécurité de l'interface.
package system

// Les noms JSON (camelCase) correspondent exactement aux types TypeScript
// de web/src/core/types.ts : c'est le contrat entre l'agent et l'interface.

type Machine struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	OS            string `json:"os"`
	IP            string `json:"ip"`
	Online        bool   `json:"online"`
	UptimeSeconds uint64 `json:"uptimeSeconds"`
	// Server : ton serveur, lu à distance (package server) ; nil pour ce PC.
	Server *ServerInfo `json:"server,omitempty"`
}

// ServerInfo : ce qui demande ton attention sur le serveur.
type ServerInfo struct {
	Failed []string `json:"failed"` // services en panne
	Reboot bool     `json:"reboot"` // redémarrage demandé par une mise à jour
}

type Disk struct {
	Mount   string  `json:"mount"`
	FS      string  `json:"fs"` // système de fichiers : NTFS, ext4…
	UsedGB  float64 `json:"usedGb"`
	TotalGB float64 `json:"totalGb"`
}

type Metrics struct {
	MachineID  string    `json:"machineId"`
	CPUPercent float64   `json:"cpuPercent"`
	RAMUsedGB  float64   `json:"ramUsedGb"`
	RAMTotalGB float64   `json:"ramTotalGb"`
	Disks      []Disk    `json:"disks"`
	CPUHistory []float64 `json:"cpuHistory"`
	RAMHistory []float64 `json:"ramHistory"`

	// Mesures détaillées (ajoutées en v0.4)
	CPUPerCore  []float64 `json:"cpuPerCore"` // % par cœur logique
	CPUTemp     *float64  `json:"cpuTemp"`    // en °C, approchée ; null si ce PC ne la donne pas
	SwapUsedGB  float64   `json:"swapUsedGb"`
	SwapTotalGB float64   `json:"swapTotalGb"`
	Processes   int       `json:"processes"`
	// Débits en octets par seconde, avec leur historique
	NetRxBps         float64   `json:"netRxBps"`
	NetTxBps         float64   `json:"netTxBps"`
	DiskReadBps      float64   `json:"diskReadBps"`
	DiskWriteBps     float64   `json:"diskWriteBps"`
	NetRxHistory     []float64 `json:"netRxHistory"`
	NetTxHistory     []float64 `json:"netTxHistory"`
	DiskReadHistory  []float64 `json:"diskReadHistory"`
	DiskWriteHistory []float64 `json:"diskWriteHistory"`
	// Intervalle entre deux points d'historique, en secondes
	IntervalSeconds float64 `json:"intervalSeconds"`
}

// Hardware décrit les composants de la machine. Lu une seule fois au démarrage :
// ces informations ne changent pas pendant que l'agent tourne.
// Un champ vide veut dire "inconnu sur ce système" (l'interface affiche alors un tiret).
type Hardware struct {
	MachineID string      `json:"machineId"`
	System    Board       `json:"system"` // fabricant et modèle du PC (ex. "ASUS", "ROG Strix…")
	Board     Board       `json:"board"`  // carte mère
	BIOS      string      `json:"bios"`
	CPU       CPUInfo     `json:"cpu"`
	GPUs      []GPU       `json:"gpus"`
	Memory    MemoryInfo  `json:"memory"`
	Storage   []DriveInfo `json:"storage"`
	OS        OSInfo      `json:"os"`
}

type Board struct {
	Manufacturer string `json:"manufacturer"`
	Product      string `json:"product"`
}

type CPUInfo struct {
	Model   string  `json:"model"`
	Vendor  string  `json:"vendor"`
	Cores   int     `json:"cores"`   // cœurs physiques
	Threads int     `json:"threads"` // cœurs logiques (avec l'hyper-threading)
	BaseMHz float64 `json:"baseMhz"`
}

type GPU struct {
	Name          string  `json:"name"`
	VRAMGB        float64 `json:"vramGb"`
	DriverVersion string  `json:"driverVersion"`
}

type MemoryInfo struct {
	TotalGB    float64        `json:"totalGb"`
	SlotsTotal int            `json:"slotsTotal"` // 0 = inconnu
	Modules    []MemoryModule `json:"modules"`
}

type MemoryModule struct {
	Slot         string  `json:"slot"`
	Manufacturer string  `json:"manufacturer"`
	PartNumber   string  `json:"partNumber"`
	CapacityGB   float64 `json:"capacityGb"`
	SpeedMHz     int     `json:"speedMhz"`
	Type         string  `json:"type"` // DDR4, DDR5…
}

type DriveInfo struct {
	Model  string  `json:"model"`
	SizeGB float64 `json:"sizeGb"`
	Media  string  `json:"media"` // SSD, HDD ou vide
	Bus    string  `json:"bus"`   // NVMe, SATA, USB…
}

type OSInfo struct {
	Name   string `json:"name"`
	Kernel string `json:"kernel"`
	Arch   string `json:"arch"`
}

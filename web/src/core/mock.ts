// Données fictives pour l'étape 1.
// À l'étape 2, on remplacera ce fichier par des appels à l'API de l'agent Go,
// sans toucher aux pages : elles ne connaissent que les fonctions de api.ts.

import type { ActionsState, HomeOverview, Hardware, Machine, Metrics, SecurityEvent, SecurityReport, ServerState, Service } from './types'

export const machines: Machine[] = [
  { id: 'srv-home', name: 'srv-home', os: 'Debian 13', ip: '192.168.1.10', online: true, uptimeSeconds: 1_296_000, server: { failed: [], reboot: true } },
  { id: 'pc-gaming', name: 'pc-gaming', os: 'Windows 11', ip: '192.168.1.20', online: true, uptimeSeconds: 28_800 },
  { id: 'rpi-dns', name: 'rpi-dns', os: 'Raspberry Pi OS', ip: '192.168.1.5', online: false, uptimeSeconds: 0, server: { failed: [], reboot: false } },
]

export const serverState: ServerState = { linked: true, enabled: true, address: '192.168.1.10', user: 'moi', name: 'srv-home', status: 'online', error: '' }

/** 150 points × 2 s = 5 minutes d'historique, comme l'agent */
const HISTORY = 150
const MB = 1024 * 1024

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
/** Petite marche aléatoire pour que les courbes aient l'air vivantes */
const walk = (prev: number, step: number, min: number, max: number) =>
  clamp(prev + (Math.random() - 0.5) * step, min, max)

function seedHistory(start: number, step: number, min: number, max: number, n = HISTORY) {
  const out = [start]
  for (let i = 1; i < n; i++) out.push(walk(out[i - 1], step, min, max))
  return out
}

const metricsState: Record<string, Metrics> = {
  'srv-home': {
    machineId: 'srv-home',
    cpuPercent: 23,
    ramUsedGb: 5.4,
    ramTotalGb: 16,
    disks: [
      { mount: '/', fs: 'ext4', usedGb: 41, totalGb: 120 },
      { mount: '/srv/backup', fs: 'ext4', usedGb: 812, totalGb: 1000 },
    ],
    cpuHistory: seedHistory(23, 12, 3, 95),
    ramHistory: seedHistory(34, 4, 20, 90),
    cpuPerCore: [21, 34, 12, 25, 18, 29],
    cpuTemp: 54,
    swapUsedGb: 0.2,
    swapTotalGb: 2,
    processes: 214,
    netRxBps: 0, netTxBps: 0, diskReadBps: 0, diskWriteBps: 0,
    netRxHistory: seedHistory(2 * MB, MB, 0, 12 * MB),
    netTxHistory: seedHistory(0.6 * MB, 0.5 * MB, 0, 6 * MB),
    diskReadHistory: seedHistory(4 * MB, 3 * MB, 0, 40 * MB),
    diskWriteHistory: seedHistory(1.5 * MB, 2 * MB, 0, 30 * MB),
    intervalSeconds: 2,
  },
  'pc-gaming': {
    machineId: 'pc-gaming',
    cpuPercent: 61,
    ramUsedGb: 19.2,
    ramTotalGb: 32,
    disks: [
      { mount: 'C:', fs: 'NTFS', usedGb: 402, totalGb: 1000 },
      { mount: 'D:', fs: 'NTFS', usedGb: 1710, totalGb: 2000 },
    ],
    cpuHistory: seedHistory(61, 15, 10, 99),
    ramHistory: seedHistory(60, 4, 30, 95),
    cpuPerCore: Array.from({ length: 16 }, (_, i) => 30 + ((i * 37) % 60)),
    cpuTemp: 54,
    swapUsedGb: 1.1,
    swapTotalGb: 4.8,
    processes: 312,
    netRxBps: 0, netTxBps: 0, diskReadBps: 0, diskWriteBps: 0,
    netRxHistory: seedHistory(8 * MB, 4 * MB, 0, 60 * MB),
    netTxHistory: seedHistory(1 * MB, 1 * MB, 0, 10 * MB),
    diskReadHistory: seedHistory(20 * MB, 15 * MB, 0, 300 * MB),
    diskWriteHistory: seedHistory(8 * MB, 8 * MB, 0, 200 * MB),
    intervalSeconds: 2,
  },
}

const next = (hist: number[], step: number, min: number, max: number): [number[], number] => {
  const v = walk(hist.at(-1) ?? min, step, min, max)
  return [[...hist.slice(1), v], v]
}

/** Fait avancer les métriques d'un "tick", comme si l'agent envoyait une nouvelle mesure */
export function tickMetrics(): Record<string, Metrics> {
  for (const m of Object.values(metricsState)) {
    const big = m.machineId === 'pc-gaming' ? 5 : 1
    const cpu = walk(m.cpuHistory.at(-1) ?? m.cpuPercent, 14, 2, 99)
    const ramPct = walk(m.ramHistory.at(-1) ?? 50, 3, 15, 95)
    m.cpuPercent = Math.round(cpu)
    m.ramUsedGb = +((ramPct / 100) * m.ramTotalGb).toFixed(1)
    m.cpuHistory = [...m.cpuHistory.slice(1), cpu]
    m.ramHistory = [...m.ramHistory.slice(1), ramPct]
    m.cpuPerCore = m.cpuPerCore.map((c) => Math.round(walk((c + cpu) / 2, 30, 0, 100)))
    ;[m.netRxHistory, m.netRxBps] = next(m.netRxHistory, 3 * MB * big, 0, 12 * MB * big)
    ;[m.netTxHistory, m.netTxBps] = next(m.netTxHistory, MB * big, 0, 4 * MB * big)
    ;[m.diskReadHistory, m.diskReadBps] = next(m.diskReadHistory, 6 * MB * big, 0, 40 * MB * big)
    ;[m.diskWriteHistory, m.diskWriteBps] = next(m.diskWriteHistory, 4 * MB * big, 0, 30 * MB * big)
    m.processes += Math.round((Math.random() - 0.5) * 4)
  }
  return structuredClone(metricsState)
}

/** Fiches matérielles fictives (les composants d'un PC gamer et d'un petit serveur) */
export const hardware: Record<string, Hardware> = {
  'pc-gaming': {
    machineId: 'pc-gaming',
    system: { manufacturer: 'Assemblé', product: 'PC fixe' },
    board: { manufacturer: 'ASUSTeK COMPUTER INC.', product: 'ROG STRIX B650-A GAMING WIFI' },
    bios: 'American Megatrends 3024',
    cpu: { model: 'AMD Ryzen 7 7800X3D 8-Core Processor', vendor: 'AMD', cores: 8, threads: 16, baseMhz: 4200 },
    gpus: [{ name: 'NVIDIA GeForce RTX 4070 SUPER', vramGb: 12, driverVersion: '32.0.15.6614' }],
    memory: {
      totalGb: 32,
      slotsTotal: 4,
      modules: [
        { slot: 'DIMM_A2', manufacturer: 'Corsair', partNumber: 'CMK32GX5M2B6000C30', capacityGb: 16, speedMhz: 6000, type: 'DDR5' },
        { slot: 'DIMM_B2', manufacturer: 'Corsair', partNumber: 'CMK32GX5M2B6000C30', capacityGb: 16, speedMhz: 6000, type: 'DDR5' },
      ],
    },
    storage: [
      { model: 'Samsung SSD 990 PRO 1TB', sizeGb: 932, media: 'SSD', bus: 'NVMe' },
      { model: 'ST2000DM008-2UB102', sizeGb: 1863, media: 'HDD', bus: 'SATA' },
    ],
    os: { name: 'Microsoft Windows 11 Famille', kernel: '10.0.26100', arch: 'x86_64' },
  },
  'srv-home': {
    machineId: 'srv-home',
    system: { manufacturer: 'Lenovo', product: 'ThinkCentre M720q' },
    board: { manufacturer: 'LENOVO', product: '3136' },
    bios: 'LENOVO M1UKT4BA',
    cpu: { model: 'Intel(R) Core(TM) i5-8500T CPU @ 2.10GHz', vendor: 'Intel', cores: 6, threads: 6, baseMhz: 2100 },
    gpus: [{ name: 'Intel Corporation CoffeeLake-S GT2 [UHD Graphics 630]', vramGb: 0, driverVersion: '' }],
    memory: { totalGb: 16, slotsTotal: 0, modules: [] },
    storage: [
      { model: 'WDC WDS120G2G0B', sizeGb: 112, media: 'SSD', bus: 'SATA/SCSI' },
      { model: 'WD10EZEX-08WN4A0', sizeGb: 932, media: 'HDD', bus: 'USB' },
    ],
    os: { name: 'debian 13', kernel: '6.12.48-amd64', arch: 'x86_64' },
  },
}

export const services: Service[] = [
  { name: 'sshd', description: 'Accès SSH', status: 'running', machineId: 'srv-home' },
  { name: 'docker', description: 'Conteneurs', status: 'running', machineId: 'srv-home' },
  { name: 'nginx', description: 'Reverse proxy', status: 'running', machineId: 'srv-home' },
  { name: 'fail2ban', description: 'Blocage des IP suspectes', status: 'running', machineId: 'srv-home' },
  { name: 'restic-backup', description: 'Sauvegarde nocturne', status: 'failed', machineId: 'srv-home' },
  { name: 'jellyfin', description: 'Serveur multimédia', status: 'stopped', machineId: 'srv-home' },
  { name: 'pihole-FTL', description: 'DNS / bloqueur de pubs', status: 'failed', machineId: 'rpi-dns' },
]

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

export const securityEvents: SecurityEvent[] = [
  { id: 'e1', time: minutesAgo(3), kind: 'login_failed', severity: 'critical', machineId: 'srv-home', sourceIp: '185.220.101.47', user: 'root', message: '14 échecs de connexion SSH en 2 min' },
  { id: 'e2', time: minutesAgo(4), kind: 'port_scan', severity: 'warning', machineId: 'srv-home', sourceIp: '185.220.101.47', message: 'Scan de ports détecté (22, 80, 443, 8080)' },
  { id: 'e3', time: minutesAgo(18), kind: 'login_success', severity: 'ok', machineId: 'srv-home', sourceIp: '192.168.1.20', user: 'killian', message: 'Connexion SSH par clé' },
  { id: 'e4', time: minutesAgo(19), kind: 'sudo', severity: 'ok', machineId: 'srv-home', user: 'killian', message: 'sudo apt upgrade' },
  { id: 'e5', time: minutesAgo(47), kind: 'service_down', severity: 'critical', machineId: 'rpi-dns', message: 'pihole-FTL ne répond plus' },
  { id: 'e6', time: minutesAgo(130), kind: 'service_down', severity: 'warning', machineId: 'srv-home', message: 'restic-backup a échoué (code 1)' },
  { id: 'e7', time: minutesAgo(240), kind: 'login_failed', severity: 'warning', machineId: 'srv-home', sourceIp: '45.95.147.12', user: 'admin', message: '3 échecs de connexion SSH' },
  { id: 'e8', time: minutesAgo(600), kind: 'login_success', severity: 'ok', machineId: 'pc-gaming', user: 'killian', message: 'Ouverture de session Windows' },
]

const hoursAgo = (h: number) => minutesAgo(h * 60)
const job = (id: string, name: string, source: string, destination: string, everyHours: number, lastH: number, status: 'success' | 'failed', sizeGb: number, error = '') => ({
  id, name, source, destination, everyHours, keep: 7,
  lastRun: hoursAgo(lastH), lastStatus: status, lastError: error, lastSizeBytes: sizeGb * 1024 ** 3,
  lastFile: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id}-20261208-030000.zip`, lastSkipped: 0,
  nextRun: everyHours ? new Date(Date.now() - lastH * 3_600_000 + everyHours * 3_600_000).toISOString() : null,
})

/** Vue HUNE Network fictive (processus, seuils, sauvegardes) */
export const homeOverview: HomeOverview = {
  processes: {
    machineId: 'srv-home',
    updatedAt: new Date().toISOString(),
    byCpu: [
      { name: 'jellyfin', count: 1, cpuPercent: 23.4, ramMb: 812 },
      { name: 'dockerd', count: 1, cpuPercent: 4.1, ramMb: 96 },
      { name: 'hune', count: 1, cpuPercent: 0.8, ramMb: 31 },
      { name: 'sshd', count: 3, cpuPercent: 0.2, ramMb: 14 },
      { name: 'systemd', count: 4, cpuPercent: 0.1, ramMb: 22 },
    ],
    byRam: [
      { name: 'jellyfin', count: 1, cpuPercent: 23.4, ramMb: 812 },
      { name: 'postgres', count: 6, cpuPercent: 0.1, ramMb: 402 },
      { name: 'dockerd', count: 1, cpuPercent: 4.1, ramMb: 96 },
      { name: 'containerd', count: 1, cpuPercent: 0.1, ramMb: 54 },
      { name: 'hune', count: 1, cpuPercent: 0.8, ramMb: 31 },
    ],
  },
  thresholds: { cpu: 90, ram: 90, diskWarning: 90, diskCritical: 97, sustainedMinutes: 5 },
  backups: [
    job('a1b2c3', 'Configs Docker', '/srv/docker', '/mnt/usb/backups', 24, 5, 'success', 0.4),
    job('d4e5f6', 'Photos', '/home/killian/Photos', '/mnt/nas/backups', 168, 46, 'success', 21.2),
    job('0a9b8c', 'Base Nextcloud', '/srv/nextcloud/db', '/mnt/usb/backups', 6, 2, 'failed', 0, 'destination inaccessible : disque USB débranché'),
  ],
}

/** Actions depuis les alertes, en démo : rien n'est fait pour de vrai */
export const actionsState: ActionsState = { blocked: [], rights: 'full', protected: ['system', 'svchost', 'sshd', 'systemd', 'explorer', 'hune'] }

/** Rapports de sécurité fictifs, construits à partir des données ci-dessus */
const conn = (process: string, remoteIp: string, remotePort: number, scope: 'lan' | 'internet', localPort = 50000) =>
  ({ process, pid: 1000 + process.length, localPort, remoteIp, remotePort, scope })

export const securityReports: Record<string, SecurityReport> = {
  'srv-home': {
    machineId: 'srv-home',
    updatedAt: new Date().toISOString(),
    elevated: true,
    canElevate: false,
    listening: [
      { port: 22, address: '0.0.0.0', process: 'sshd', pid: 812, exposed: true },
      { port: 80, address: '0.0.0.0', process: 'nginx', pid: 990, exposed: true },
      { port: 443, address: '0.0.0.0', process: 'nginx', pid: 990, exposed: true },
      { port: 8096, address: '127.0.0.1', process: 'jellyfin', pid: 1402, exposed: false },
      { port: 8484, address: '127.0.0.1', process: 'hune', pid: 1500, exposed: false },
    ],
    connections: [
      conn('sshd', '192.168.1.20', 50022, 'lan', 22),
      conn('nginx', '86.247.12.9', 61544, 'internet', 443),
      conn('restic', '51.159.62.10', 443, 'internet'),
      conn('apt', '151.101.2.132', 443, 'internet'),
    ],
    protection: {
      available: true, antivirus: [], antivirusLeftovers: [], defenderEnabled: false, realTime: false, signatureVersion: '', signatureUpdated: null,
      quickScanAgeDays: -1, threatsDetected: -1, threatsActive: -1, firewallAvailable: true,
      firewall: [{ profile: 'ufw', enabled: true }, { profile: 'fail2ban', enabled: true }],
    },
    services: {
      available: true, running: 31, stopped: 12, total: 43,
      items: services.filter((s) => s.machineId === 'srv-home').map((s) => ({
        name: s.name, displayName: s.description, state: s.status === 'running' ? 'running' : s.status === 'failed' ? 'failed' : 'stopped',
        startMode: 'auto', important: true, expected: 'running',
      })),
    },
    events: { available: true, reason: '', hours: 24, items: securityEvents.filter((e) => e.machineId !== 'pc-gaming') },
    detection: {
      risk: {
        score: 34, level: 'medium',
        factors: [
          { points: 20, text: '1 attaque par essais de mots de passe' },
          { points: 8, text: '1 connexion inhabituelle' },
          { points: 6, text: 'Ports sensibles ouverts au réseau : SSH' },
        ],
      },
      attackers: [
        { source: '185.220.101.47', scope: 'internet', method: 'ssh', failures: 14, users: ['root', 'admin', 'ubuntu'], first: minutesAgo(5), last: minutesAgo(3), bruteForce: true, succeeded: false },
        { source: '45.95.147.12', scope: 'internet', method: 'ssh', failures: 3, users: ['admin'], first: minutesAgo(250), last: minutesAgo(240), bruteForce: false, succeeded: false },
      ],
      newPorts: [],
      suspicious: [
        { process: 'nginx', remoteIp: '86.247.12.9', remotePort: 61544, localPort: 443, severity: 'warning', reason: 'connexion entrante depuis Internet sur le port 443' },
      ],
    },
  },
  'pc-gaming': {
    machineId: 'pc-gaming',
    updatedAt: new Date().toISOString(),
    elevated: false,
    canElevate: true,
    listening: [
      { port: 135, address: '0.0.0.0', process: 'svchost.exe', pid: 1188, exposed: true },
      { port: 445, address: '0.0.0.0', process: 'System', pid: 4, exposed: true },
      { port: 27036, address: '0.0.0.0', process: 'steam.exe', pid: 7420, exposed: true },
      { port: 6463, address: '127.0.0.1', process: 'Discord.exe', pid: 9012, exposed: false },
    ],
    connections: [
      conn('Discord.exe', '162.159.135.234', 443, 'internet'),
      conn('Discord.exe', '35.186.224.39', 443, 'internet'),
      conn('steam.exe', '23.47.204.36', 443, 'internet'),
      conn('Spotify.exe', '192.168.1.93', 8009, 'lan'),
      conn('msedge.exe', '142.250.201.174', 443, 'internet'),
    ],
    protection: {
      available: true, antivirus: ['Windows Defender'], antivirusLeftovers: [], defenderEnabled: true, realTime: true, signatureVersion: '1.463.648.0',
      signatureUpdated: minutesAgo(60 * 11), quickScanAgeDays: 1, threatsDetected: 0, threatsActive: 0, firewallAvailable: true,
      firewall: [{ profile: 'Domain', enabled: true }, { profile: 'Private', enabled: true }, { profile: 'Public', enabled: true }],
    },
    services: {
      available: true, running: 123, stopped: 181, total: 304,
      items: [
        { name: 'WinDefend', displayName: 'Service Antivirus Microsoft Defender', state: 'running', startMode: 'auto', important: true, expected: 'running' },
        { name: 'mpssvc', displayName: 'Pare-feu Windows Defender', state: 'running', startMode: 'auto', important: true, expected: 'running' },
        { name: 'wuauserv', displayName: 'Windows Update', state: 'running', startMode: 'manual', important: true, expected: 'running' },
        { name: 'TermService', displayName: 'Services Bureau à distance', state: 'stopped', startMode: 'manual', important: true, expected: 'stopped' },
        { name: 'RemoteRegistry', displayName: 'Registre à distance', state: 'stopped', startMode: 'disabled', important: true, expected: 'stopped' },
      ],
    },
    events: { available: false, reason: 'Windows réserve ces informations à l’administrateur : clique sur « Relancer en admin » dans HUNE Security.', hours: 24, items: [] },
    detection: {
      risk: { score: 8, level: 'low', factors: [{ points: 5, text: '1 nouveau port ouvert au réseau' }, { points: 3, text: 'Ports sensibles ouverts au réseau : partage Windows (SMB)' }] },
      attackers: [],
      newPorts: [{ port: 27036, process: 'steam.exe', since: minutesAgo(12) }],
      suspicious: [],
    },
  },
}

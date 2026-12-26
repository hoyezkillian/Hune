import { describe, expect, it } from 'vitest'
import { homeOverview, machines } from '../../core/mock'
import type { Metrics, TwitchOverview } from '../../core/types'
import { findAttention, type AttentionInput } from './attention'

const now = new Date('2026-12-08T15:00:00Z')
const metrics = (usedGb: number): Record<string, Metrics> => ({
  pc: { machineId: 'pc', ramUsedGb: 4, ramTotalGb: 32, disks: [{ mount: 'C:', fs: 'NTFS', usedGb, totalGb: 100 }] } as Metrics,
})
const base = (): AttentionInput => ({
  machines: [{ ...machines[1], id: 'pc', name: 'keywoz_pc', online: true }],
  metrics: metrics(40),
  issues: [],
  home: structuredClone(homeOverview),
  twitch: null,
  update: null,
  now,
})

describe('findAttention', () => {
  it('ne signale rien quand tout va bien', () => {
    const i = base()
    i.home!.backups = []
    expect(findAttention(i)).toEqual([])
  })

  it('signale un disque presque plein, critique en premier', () => {
    const i = base()
    i.home!.backups = []
    i.metrics = metrics(97)
    i.issues = [{ level: 'warning', text: 'Service X arrêté', machine: 'keywoz_pc' }]
    const out = findAttention(i)
    expect(out[0]).toMatchObject({ level: 'critical', where: 'keywoz_pc' })
    expect(out[0].text).toContain('Disque C: plein à 97 %')
    expect(out[1].text).toBe('Service X arrêté')
  })

  it('annonce un live prévu dans les 24 h, pas ceux de la semaine prochaine', () => {
    const i = base()
    i.home!.backups = []
    i.twitch = {
      live: null, error: '',
      plans: [
        { id: '1', start: '2026-12-08T19:00:00Z', durationMinutes: 120, title: 'Elden Ring', game: '', notes: '' },
        { id: '2', start: '2026-12-15T19:00:00Z', durationMinutes: 120, title: 'Plus tard', game: '', notes: '' },
      ],
    } as unknown as TwitchOverview
    const texts = findAttention(i).map((a) => a.text)
    expect(texts.some((t) => t.includes('Elden Ring'))).toBe(true)
    expect(texts.some((t) => t.includes('Plus tard'))).toBe(false)
  })

  it('signale une sauvegarde en échec', () => {
    const i = base()
    i.home!.backups = [{ ...i.home!.backups[0], name: 'Docs', lastStatus: 'failed', lastError: 'disque absent' }]
    expect(findAttention(i)[0].text).toBe('Sauvegarde « Docs » en échec : disque absent')
  })

  it('parle du serveur sans crier au feu, et sans envoyer vers « Mon PC »', () => {
    const i = base()
    i.home!.backups = []
    const server = { ...machines[0], id: 'server', name: 'acer', server: { failed: ['nginx'], reboot: false } }
    i.machines.push(server)
    i.metrics.server = { ...metrics(97).pc, machineId: 'server' }
    const about = findAttention(i).filter((a) => a.where === 'acer')
    expect(about.map((a) => a.href)).toEqual(['#/home', '#/home'])
    expect(about.some((a) => a.text === 'Service en panne : nginx')).toBe(true)
    // PC emmené hors de la maison : le serveur ne répond pas, ce n'est pas une urgence.
    i.machines[1] = { ...server, online: false, server: { failed: [], reboot: false } }
    delete i.metrics.server
    expect(findAttention(i).find((a) => a.where === 'acer')).toMatchObject({ level: 'warning', text: 'Machine hors ligne' })
  })
})

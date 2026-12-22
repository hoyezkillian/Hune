import { describe, expect, it } from 'vitest'
import { securityReports } from '../../core/mock'
import type { SecurityReport } from '../../core/types'
import { findIssues, groupConnections } from './issues'

const pc = (): SecurityReport => structuredClone(securityReports['pc-gaming'])

describe('findIssues', () => {
  it('ne signale rien sur un PC bien protégé', () => {
    expect(findIssues(pc())).toEqual([])
  })
  it('signale un pare-feu coupé et le temps réel désactivé', () => {
    const r = pc()
    r.protection.firewall[2].enabled = false
    r.protection.realTime = false
    const texts = findIssues(r).map((i) => i.text)
    expect(texts).toContain('Pare-feu désactivé (Public)')
    expect(texts).toContain('La protection permanente est coupée')
  })
  it('signale le bureau à distance actif', () => {
    const r = pc()
    r.services.items.find((s) => s.name === 'TermService')!.state = 'running'
    expect(findIssues(r)).toEqual([{
      level: 'warning', text: 'Services Bureau à distance est actif',
      action: { kind: 'stop-service', target: 'TermService', name: 'Services Bureau à distance' },
    }])
  })
})

describe('findIssues : antivirus', () => {
  it('ignore l’historique mais signale les menaces actives et un 2e antivirus', () => {
    const r = pc()
    r.protection.threatsDetected = 20
    expect(findIssues(r)).toEqual([])
    r.protection.threatsActive = 1
    r.protection.antivirus.push('360 Total Security')
    const texts = findIssues(r).map((i) => i.text)
    expect(texts).toContain('1 menace(s) trouvée(s) et pas encore supprimée(s)')
    expect(texts.some((t) => t.startsWith('Plusieurs antivirus'))).toBe(true)
  })
})

describe('findIssues : restes d’antivirus', () => {
  it('ne compte pas un antivirus désinstallé comme un 2e antivirus', () => {
    const r = pc()
    r.protection.antivirusLeftovers = ['360 Total Security']
    expect(findIssues(r)).toEqual([])
  })
})

describe('groupConnections', () => {
  it('regroupe par programme et compte les connexions Internet', () => {
    const groups = groupConnections(pc())
    expect(groups[0]).toMatchObject({ process: 'Discord.exe', total: 2, internet: 2 })
    expect(groups.find((g) => g.process === 'Spotify.exe')).toMatchObject({ total: 1, internet: 0 })
  })
})

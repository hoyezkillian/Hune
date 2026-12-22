import { describe as group, expect, it } from 'vitest'
import type { ActionsState, SecurityEvent } from '../../core/types'
import { closeAction, describe, eventActions, ipAction, isIp, rightsNote } from './actions'

const state: ActionsState = { blocked: [{ ip: '45.95.147.12', since: '2026-12-22T10:00:00Z' }], rights: 'ask', protected: ['svchost', 'hune'] }
const ev = (id: string, over: Partial<SecurityEvent>): SecurityEvent => ({ id, time: '', kind: 'login_failed', severity: 'warning', machineId: 'pc', message: '', ...over })

group('actions depuis une alerte', () => {
  it('propose de bloquer une adresse, ou de la débloquer', () => {
    expect(ipAction(state, '185.220.101.47')).toEqual({ kind: 'block', target: '185.220.101.47' })
    expect(ipAction(state, '::ffff:45.95.147.12')?.kind).toBe('unblock')
    expect(ipAction(state, 'compte root')).toBeNull()
    expect(isIp('2001:db8::1')).toBe(true)
  })

  it('ne propose jamais de fermer un programme du système', () => {
    expect(closeAction(state, 'SvcHost.exe')).toBeNull()
    expect(closeAction(state, 'pid 812')).toBeNull()
    expect(closeAction(state, 'steam.exe')).toEqual({ kind: 'close', target: 'steam.exe', name: 'steam' })
  })

  it('met un seul bouton par adresse et retrouve la sauvegarde en échec', () => {
    const m = eventActions(state, [
      ev('a', { sourceIp: '1.2.3.4' }),
      ev('b', { sourceIp: '1.2.3.4' }),
      ev('c', { sourceIp: '5.6.7.8', severity: 'ok', kind: 'login_success' }),
      ev('backup-a1b2c3-1766390000', { kind: 'backup', severity: 'critical' }),
    ])
    expect([...m.keys()]).toEqual(['a', 'backup-a1b2c3-1766390000'])
    expect(m.get('backup-a1b2c3-1766390000')).toEqual({ kind: 'backup', target: 'a1b2c3' })
  })

  it('prévient pour un appareil de la maison et pour l’accord de Windows', () => {
    expect(describe({ kind: 'block', target: '192.168.1.20' }).warning).toContain('chez toi')
    expect(describe({ kind: 'block', target: '185.220.101.47' }).warning).toBeUndefined()
    expect(rightsNote({ kind: 'block', target: '1.2.3.4' }, state)).toContain('réponds Oui')
    expect(rightsNote({ kind: 'close', target: 'x' }, state)).toBeNull()
  })
})

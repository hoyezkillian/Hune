import { describe, expect, it } from 'vitest'
import { closedText, countText, totalText } from './text'

const t = (apps: number, tabs: number, closedApps = 0, closedTabs = 0) => ({ apps, tabs, closedApps, closedTabs })

describe('savings texts', () => {
  it('counts without writing zeros', () => {
    expect(countText(12, 9)).toBe('12 applis et 9 onglets')
    expect(countText(1, 0)).toBe('1 appli')
    expect(countText(0, 1)).toBe('1 onglet')
  })

  it('agrees what was closed', () => {
    expect(closedText(t(0, 0))).toBe('')
    expect(closedText(t(0, 0, 1))).toBe('1 appli fermée')
    expect(closedText(t(0, 0, 4))).toBe('4 applis fermées')
    expect(closedText(t(0, 0, 0, 1))).toBe('1 onglet fermé')
    expect(closedText(t(0, 0, 3, 5))).toBe('3 applis et 5 onglets fermés')
  })

  it('shows the total only when it says more than the week', () => {
    const base = { days: [], apps: [], tabs: [], since: '2026-12-01' }
    expect(totalText({ ...base, week: t(2, 1), total: t(2, 1) })).toBe('')
    expect(totalText({ ...base, week: t(2, 1), total: t(8, 5) })).toBe('Depuis le 1er décembre 2026 : 8 applis et 5 onglets.')
  })
})

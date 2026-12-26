import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPrefs, parsePrefs, type Prefs } from '../../core/prefs'
import { allowed, closePopup, popup, shownPopups, staysFor } from './popups'

const ids = () => shownPopups().map((p) => p.id)

// Sans navigateur : les préférences restent dans ce test.
let prefs: Prefs
vi.mock('../../core/prefs', async (original) => ({ ...(await original<object>()), getPrefs: () => prefs }))
const setPrefs = (patch: Partial<Prefs>) => { prefs = { ...prefs, ...patch } }

beforeEach(() => {
  prefs = { ...defaultPrefs, popups: true }
  for (const id of ids()) closePopup(id)
})

describe('petites notifications', () => {
  it('se remplacent quand elles parlent de la même chose', () => {
    popup({ id: 'a', kind: 'task', title: '1' })
    popup({ id: 'a', kind: 'task', title: '2' })
    expect(shownPopups().map((p) => p.title)).toEqual(['2'])
  })
  it('ne sont jamais plus de trois, et gardent celles qui attendent', () => {
    popup({ id: 'stay', kind: 'news', title: '', stay: true })
    for (const id of ['a', 'b', 'c']) popup({ id, kind: 'task', title: '' })
    expect(ids()).toEqual(['stay', 'b', 'c'])
  })
  it('respectent les réglages', () => {
    setPrefs({ popupsOff: ['alert'] })
    expect(popup({ id: 'a', kind: 'alert', title: '' })).toBe(false)
    expect(popup({ id: 'b', kind: 'task', title: '' })).toBe(true)
    setPrefs({ popups: false })
    expect(allowed('task')).toBe(false)
  })
  it('sont coupées au départ, sauf un rappel demandé', () => {
    for (const kind of ['alert', 'task', 'news'] as const) expect(allowed(kind, defaultPrefs)).toBe(false)
    expect(allowed('reminder', defaultPrefs)).toBe(true)
    expect(allowed('reminder', { ...defaultPrefs, popupsOff: ['reminder'] })).toBe(false)
  })
  it('laissent plus de temps pour un problème', () => {
    const p = { id: 'a', kind: 'alert', title: '' } as const
    expect(staysFor({ ...p, tone: 'critical' })).toBeGreaterThan(staysFor(p))
  })
  it('gardent des réglages valables', () => {
    expect(parsePrefs('{"popupPlace":"milieu","popupsOff":["task","rien"]}')).toMatchObject({ popups: false, popupPlace: defaultPrefs.popupPlace, popupsOff: ['task'] })
  })
})

import { expect, it } from 'vitest'
import { readHost, type HostState } from './host'

it('suit l’état annoncé par la fenêtre, et ignore le reste', () => {
  const before: HostState = { state: 'open', minimized: true }
  expect(readHost({ state: 'kept', minimized: false }, before)).toEqual({ state: 'kept', minimized: false })
  expect(readHost({ state: 'voice' }, before).state).toBe('voice')
  expect(readHost({ state: 'closed' }, before)).toEqual({ state: 'closed', minimized: false })
  for (const odd of [null, undefined, 'open', {}, { state: 'autre' }]) expect(readHost(odd, before)).toBe(before)
})

import { expect, it } from 'vitest'
import { readHost, type HostState } from './host'

it('suit l’état annoncé par la fenêtre, et ignore le reste', () => {
  const before: HostState = { state: 'open', minimized: true, sized: false }
  expect(readHost({ state: 'kept', minimized: false }, before)).toEqual({ state: 'kept', minimized: false, sized: false })
  expect(readHost({ state: 'voice' }, before).state).toBe('voice')
  expect(readHost({ state: 'arrange', sized: true }, before)).toEqual({ state: 'arrange', minimized: false, sized: true })
  expect(readHost({ state: 'closed' }, before)).toEqual({ state: 'closed', minimized: false, sized: false })
  for (const odd of [null, undefined, 'open', {}, { state: 'autre' }]) expect(readHost(odd, before)).toBe(before)
})

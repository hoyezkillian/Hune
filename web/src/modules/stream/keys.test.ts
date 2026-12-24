import { expect, test } from 'vitest'
import type { ShortcutAction } from '../../core/types'
import { readKeys, showKeys, suggestKeys } from './keys'

const press = (keyCode: number, code: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) =>
  readKeys({ keyCode, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods })

test('reads the keys the way Windows names them', () => {
  expect(press(17, 'ControlLeft', { ctrlKey: true })).toBeNull()
  // clavier français : la touche « A » est à la place du Q américain, « & » écrit 1 avec Maj
  expect(press(65, 'KeyQ', { ctrlKey: true, altKey: true })).toBe('Ctrl+Alt+A')
  expect(press(49, 'Digit1', { ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+1')
  expect(press(124, 'F13')).toBe('F13')
  expect(press(97, 'Numpad1')).toBe('Num1')
  expect(press(35, 'Numpad1', { shiftKey: true })).toBe('Shift+Num1') // refusé ensuite par l'agent, avec la raison
  expect(press(13, 'Enter', { ctrlKey: true })).toBe('')
  expect(press(65, 'KeyQ', { metaKey: true })).toBe('')
})

test('shows keys in French', () => {
  expect(showKeys('Ctrl+Shift+PageUp')).toEqual(['Ctrl', 'Maj', 'Page haut'])
  expect(showKeys('Num4')).toEqual(['Pavé 4'])
})

test('suggests free keys only', () => {
  const a = (id: string, keys = '', mic = false) => ({ id, group: id.split(':')[0], label: id, on: false, mic, keys, error: '', missing: false }) as ShortcutAction
  expect(suggestKeys([a('scene:A'), a('scene:B', 'F13'), a('scene:C'), a('sound:PC'), a('sound:Micro', '', true), a('live:record', 'Ctrl+Shift+3')]))
    .toEqual({ 'scene:A': 'Ctrl+Shift+1', 'sound:Micro': 'Ctrl+Alt+M' })
})

import { describe, expect, it } from 'vitest'
import { addFamily, defaultFamilies, moduleIds, parseFamilies, parseIcons, parseNames, placeFamily, placeModule, removeFamily, stepRow } from './menu'

const all = (f: { modules: string[] }[]) => f.flatMap((x) => x.modules)
const ids = (f: { id: string }[]) => f.map((x) => x.id)

describe('parseFamilies', () => {
  it('falls back to the default groups', () => {
    for (const bad of [undefined, 'x', [], [3], [{ id: 1 }]]) expect(parseFamilies(bad)).toEqual(defaultFamilies)
    expect(all(defaultFamilies).sort()).toEqual([...moduleIds].sort())
  })

  it('keeps every module exactly once', () => {
    const f = parseFamilies([{ id: 'media', title: 'Moi', modules: ['editor', 'nope', 'editor', 'care'] }, { id: 'media', title: 'twice', modules: [] }])
    expect(ids(f)).toEqual(['media'])
    expect(f[0].modules.slice(0, 2)).toEqual(['editor', 'care'])
    expect(all(f).sort()).toEqual([...moduleIds].sort())
  })

  it('puts a module missing from an older save next to its usual neighbour', () => {
    const saved = defaultFamilies.map((f) => ({ ...f, modules: f.modules.filter((m) => m !== 'care') }))
    expect(parseFamilies(saved)).toEqual(defaultFamilies)
  })

  it('never changes the default groups', () => {
    const before = JSON.stringify(defaultFamilies)
    parseFamilies([{ id: 'computer', title: 'a', modules: [] }])
    placeModule(defaultFamilies, 'care', 9)
    removeFamily(defaultFamilies, 'media')
    expect(JSON.stringify(defaultFamilies)).toBe(before)
  })
})

describe('names and icons', () => {
  it('keeps only known modules and icons', () => {
    expect(parseNames({ care: 'Ma machine', home: '  ', nope: 'x', tidy: 3 })).toEqual({ care: 'Ma machine' })
    expect(parseIcons({ care: 'heart', home: 'nope', nope: 'star' })).toEqual({ care: 'heart' })
    expect(parseNames(null)).toEqual({})
  })
})

describe('moving rows', () => {
  it('moves a module inside its group and to another one', () => {
    // autres lignes : [titre, tidy, security, home, modes, tools, titre, gaming, stream, editor]
    expect(placeModule(defaultFamilies, 'care', 1)[0].modules.slice(0, 2)).toEqual(['care', 'tidy'])
    expect(placeModule(defaultFamilies, 'care', 7)[1].modules[0]).toBe('care')
    expect(placeModule(defaultFamilies, 'care', 0)[0].modules[0]).toBe('care')
    expect(placeModule(defaultFamilies, 'care', 99)[1].modules.at(-1)).toBe('care')
  })

  it('steps with the arrow keys, across groups', () => {
    expect(stepRow(defaultFamilies, 'm:tools', 1)[1].modules[0]).toBe('tools')
    expect(stepRow(defaultFamilies, 'm:gaming', -1)[0].modules.at(-1)).toBe('gaming')
    expect(stepRow(defaultFamilies, 'm:tidy', -1)).toEqual(defaultFamilies)
    expect(ids(stepRow(defaultFamilies, 'f:media', -1))).toEqual(['media', 'computer'])
    expect(ids(stepRow(defaultFamilies, 'f:media', 1))).toEqual(['computer', 'media'])
  })

  it('adds, moves and removes groups without losing a module', () => {
    const three = addFamily(defaultFamilies)
    expect(three).toHaveLength(3)
    expect(new Set(ids(addFamily(three))).size).toBe(4)
    expect(ids(placeFamily(three, 'own-1', 0))).toEqual(['own-1', 'computer', 'media'])
    const one = removeFamily(removeFamily(three, 'own-1'), 'computer')
    expect(all(one)).toEqual(all(defaultFamilies))
    expect(removeFamily(one, 'media')).toEqual(one)
  })
})

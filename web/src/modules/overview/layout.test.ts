import { describe, expect, it } from 'vitest'
import { defaultLayout, dropWidget, moveWidget, packWidgets, parseLayout, placeWidget, resizeWidget, toggleWidget, type Placed } from './layout'

describe('parseLayout', () => {
  it('uses the default layout when nothing is saved or the data is broken', () => {
    expect(parseLayout(null)).toEqual(defaultLayout())
    expect(parseLayout('not json')).toEqual(defaultLayout())
    expect(parseLayout('{"a":1}')).toEqual(defaultLayout())
  })

  it('keeps an empty layout (everything hidden on purpose)', () => {
    expect(parseLayout('[]')).toEqual([])
  })

  it('drops unknown and duplicated widgets and fixes bad sizes', () => {
    const raw = JSON.stringify([{ id: 'alerts', size: 'full' }, { id: 'nope' }, { id: 'alerts' }, { id: 'disks', size: 'huge' }, 3, null])
    expect(parseLayout(raw)).toEqual([{ id: 'alerts', size: 'full' }, { id: 'disks', size: 'half' }])
  })
})

describe('layout edits', () => {
  const base = [{ id: 'alerts', size: 'half' }, { id: 'todo', size: 'half' }] as const

  it('toggles a widget on (at the end, default size) and off', () => {
    const on = toggleWidget([...base], 'brief')
    expect(on.at(-1)).toEqual({ id: 'brief', size: 'full' })
    expect(toggleWidget(on, 'brief')).toEqual(base)
  })

  it('moves a widget and ignores moves past the edges', () => {
    expect(moveWidget([...base], 'todo', -1).map((w) => w.id)).toEqual(['todo', 'alerts'])
    expect(moveWidget([...base], 'alerts', -1)).toEqual(base)
    expect(moveWidget([...base], 'todo', 1)).toEqual(base)
  })

  it('resizes one widget only', () => {
    expect(resizeWidget([...base], 'todo', 'full')).toEqual([{ id: 'alerts', size: 'half' }, { id: 'todo', size: 'full' }])
  })
})

describe('drag and drop', () => {
  const layout: Placed[] = [
    { id: 'brief', size: 'full' },
    { id: 'risk', size: 'half' },
    { id: 'disks', size: 'half' },
    { id: 'scam', size: 'full' },
  ]
  const grid = { cols: 2, colWidth: 100, rowHeight: 100, gap: 10 }
  const ids = (l: Placed[]) => l.map((w) => w.id)

  it('packs blocks like the dense CSS grid, filling holes', () => {
    const holes: Placed[] = [{ id: 'risk', size: 'half' }, { id: 'brief', size: 'full' }, { id: 'disks', size: 'half' }]
    expect(packWidgets(holes, 2).map((s) => [s.row, s.col])).toEqual([[0, 0], [1, 0], [0, 1]])
    expect(packWidgets(holes, 1).map((s) => [s.row, s.col])).toEqual([[0, 0], [1, 0], [2, 0]])
  })

  it('places a widget at an index, adding it when it was hidden', () => {
    expect(ids(placeWidget(layout, layout[3], 0))).toEqual(['scam', 'brief', 'risk', 'disks'])
    expect(ids(placeWidget(layout, { id: 'live', size: 'half' }, 1))).toEqual(['brief', 'live', 'risk', 'disks', 'scam'])
  })

  it('drops a block where the pointer is', () => {
    expect(ids(dropWidget(layout, layout[3], 50, 50, grid))).toEqual(['scam', 'brief', 'risk', 'disks'])
    expect(ids(dropWidget(layout, layout[2], 50, 150, grid))).toEqual(['brief', 'disks', 'risk', 'scam'])
    expect(ids(dropWidget(layout, layout[0], 50, 999, grid)).at(-1)).toBe('brief')
  })

  it('is stable: the same pointer position never moves the block twice', () => {
    for (const widget of layout) {
      for (let x = 5; x < 210; x += 20) {
        for (let y = 5; y < 400; y += 20) {
          const once = dropWidget(layout, widget, x, y, grid)
          expect(dropWidget(once, widget, x, y, grid)).toEqual(once)
        }
      }
    }
  })
})

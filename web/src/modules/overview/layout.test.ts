import { describe, expect, it } from 'vitest'
import { defaultBoard, defaultLayout, dropWidget, moveWidget, packWidgets, parseBoard, placeWidget, pulledSize, resizeWidget, toggleWidget, writeBoard, writeLayout, type Board, type Placed } from './layout'

const parseLayout = (raw: string | null) => parseBoard(raw).widgets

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
    expect(parseLayout(raw)).toEqual([{ id: 'alerts', w: 2, h: 1 }, { id: 'disks', w: 1, h: 1 }])
  })
})

describe('compact overview', () => {
  const v1 = (ids: string, full: string) => JSON.stringify(ids.split(',').map((id) => ({ id, size: full.split(',').includes(id) ? 'full' : 'half' })))

  it('reads back exactly what it wrote', () => {
    const mine: Placed[] = [{ id: 'scam', w: 2, h: 1 }, { id: 'brief', w: 1, h: 1 }]
    expect(parseLayout(writeLayout(mine))).toEqual(mine)
    expect(parseLayout(writeLayout([]))).toEqual([])
  })

  it('gives the new default to someone who never changed the old one', () => {
    const old = v1('start,brief,tidy,modes,savings,machines,risk,disks,alerts,todo,scam', 'start,brief,tidy,modes,savings,machines,scam')
    expect(parseLayout(old)).toEqual(defaultLayout())
  })

  it('keeps an old custom order, but slims the blocks that were wide by default', () => {
    expect(parseLayout(v1('modes,brief,alerts', 'modes,brief,alerts'))).toEqual([{ id: 'modes', w: 1, h: 1 }, { id: 'brief', w: 2, h: 1 }, { id: 'alerts', w: 2, h: 1 }])
  })

  it('packs three or four columns: wide blocks take two, the guide a whole row', () => {
    const l: Placed[] = [{ id: 'start', w: 5, h: 1 }, { id: 'brief', w: 2, h: 1 }, { id: 'todo', w: 1, h: 1 }, { id: 'machines', w: 2, h: 1 }, { id: 'risk', w: 1, h: 1 }]
    expect(packWidgets(l, 4).map((s) => [s.row, s.col, s.span])).toEqual([[0, 0, 4], [1, 0, 2], [1, 2, 1], [2, 0, 2], [1, 3, 1]])
    expect(packWidgets(l, 3).map((s) => [s.row, s.col, s.span])).toEqual([[0, 0, 3], [1, 0, 2], [1, 2, 1], [2, 0, 2], [2, 2, 1]])
  })
})

describe('free sizes and options', () => {
  const mine: Board = {
    widgets: [{ id: 'todo', w: 3, h: 2 }, { id: 'note', w: 1, h: 3 }],
    options: { todo: { title: 'Mes soucis', tint: 'blue', count: 8, hide: ['stream'], flip: ['where'] } },
    space: 'airy', cols: 5,
  }

  it('reads back exactly what it wrote', () => {
    expect(parseBoard(writeBoard(mine))).toEqual(mine)
  })

  it('reads the two sizes of the previous version', () => {
    const v2 = JSON.stringify({ version: 2, widgets: [{ id: 'start', size: 'full' }, { id: 'brief', size: 'half' }, { id: 'todo', size: 'full' }] })
    expect(parseBoard(v2)).toEqual({ ...defaultBoard(), widgets: [{ id: 'start', w: 5, h: 1 }, { id: 'brief', w: 1, h: 1 }, { id: 'todo', w: 2, h: 1 }] })
  })

  it('ignores broken values without losing the page', () => {
    const raw = JSON.stringify({ version: 3, widgets: [{ id: 'todo', w: 99, h: -1 }], space: 'huge', cols: 40, options: { nope: { title: 'x' }, todo: { title: 4, tint: 'red', count: 7, hide: 'a', flip: [1, 'where'] } } })
    expect(parseBoard(raw)).toEqual({ ...defaultBoard(), widgets: [{ id: 'todo', w: 1, h: 1 }], options: { todo: { flip: ['where'] } } })
  })

  it('packs a tall block next to two small ones', () => {
    const l: Placed[] = [{ id: 'todo', w: 1, h: 2 }, { id: 'risk', w: 1, h: 1 }, { id: 'disks', w: 1, h: 1 }, { id: 'scam', w: 2, h: 1 }]
    expect(packWidgets(l, 2).map((x) => [x.row, x.col, x.rows])).toEqual([[0, 0, 2], [0, 1, 1], [1, 1, 1], [2, 0, 1]])
  })

  it('snaps a pulled corner to whole columns and rows', () => {
    const grid = { cols: 4, colWidth: 300, rowHeight: 120, gap: 12 }
    expect(pulledSize(300, 120, grid)).toEqual({ w: 1, h: 1 })
    expect(pulledSize(520, 230, grid)).toEqual({ w: 2, h: 2 })
    expect(pulledSize(9000, 9000, grid)).toEqual({ w: 4, h: 3 })
    expect(pulledSize(-50, 0, grid)).toEqual({ w: 1, h: 1 })
  })
})

describe('layout edits', () => {
  const base = [{ id: 'alerts', w: 1, h: 1 }, { id: 'todo', w: 1, h: 1 }] as const

  it('toggles a widget on (at the end, default size) and off', () => {
    const on = toggleWidget([...base], 'brief')
    expect(on.at(-1)).toEqual({ id: 'brief', w: 2, h: 1 })
    expect(toggleWidget(on, 'brief')).toEqual(base)
  })

  it('moves a widget and ignores moves past the edges', () => {
    expect(moveWidget([...base], 'todo', -1).map((w) => w.id)).toEqual(['todo', 'alerts'])
    expect(moveWidget([...base], 'alerts', -1)).toEqual(base)
    expect(moveWidget([...base], 'todo', 1)).toEqual(base)
  })

  it('resizes one widget only', () => {
    expect(resizeWidget([...base], 'todo', { w: 2, h: 1 })).toEqual([{ id: 'alerts', w: 1, h: 1 }, { id: 'todo', w: 2, h: 1 }])
  })
})

describe('drag and drop', () => {
  const layout: Placed[] = [
    { id: 'brief', w: 2, h: 1 },
    { id: 'risk', w: 1, h: 1 },
    { id: 'disks', w: 1, h: 1 },
    { id: 'scam', w: 2, h: 2 },
  ]
  const grid = { cols: 2, colWidth: 100, rowHeight: 100, gap: 10 }
  const ids = (l: Placed[]) => l.map((w) => w.id)

  it('packs blocks like the dense CSS grid, filling holes', () => {
    const holes: Placed[] = [{ id: 'risk', w: 1, h: 1 }, { id: 'brief', w: 2, h: 1 }, { id: 'disks', w: 1, h: 1 }]
    expect(packWidgets(holes, 2).map((s) => [s.row, s.col])).toEqual([[0, 0], [1, 0], [0, 1]])
    expect(packWidgets(holes, 1).map((s) => [s.row, s.col])).toEqual([[0, 0], [1, 0], [2, 0]])
  })

  it('places a widget at an index, adding it when it was hidden', () => {
    expect(ids(placeWidget(layout, layout[3], 0))).toEqual(['scam', 'brief', 'risk', 'disks'])
    expect(ids(placeWidget(layout, { id: 'live', w: 1, h: 1 }, 1))).toEqual(['brief', 'live', 'risk', 'disks', 'scam'])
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

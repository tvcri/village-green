import { describe, it, expect } from 'vitest'
import { matrixColumns, matrixCells, matrixFooter, metaCsvFilename, metaPdfFilename, dotZeros, ZERO_MARK } from './matrixTable.js'
import { STATUS_SERIES } from './reduceCells.js'

const ROWS = [
  { villageId: '1', villageName: 'Barrington',     completed: 624, cancelled: 291, unmatched: 4,  total: 919 },
  { villageId: '2', villageName: 'East Greenwich', completed: 88,  cancelled: 61,  unmatched: 44, total: 193 },
  { villageId: '3', villageName: 'Empty Harbor',   completed: 0,   cancelled: 0,   unmatched: 0,  total: 0 },
]

describe('matrixColumns', () => {
  it('is Village, the series, then Total in counts view', () => {
    expect(matrixColumns(STATUS_SERIES, 'counts').map(c => c.header))
      .toEqual(['Village', 'Completed', 'Cancelled', 'Unmatched', 'Total'])
  })

  it('names the last column Requests in share view', () => {
    expect(matrixColumns(STATUS_SERIES, 'percent').map(c => c.header))
      .toEqual(['Village', 'Completed', 'Cancelled', 'Unmatched', 'Requests'])
  })
})

describe('matrixCells', () => {
  it('emits integers in counts view', () => {
    const [first] = matrixCells(ROWS, STATUS_SERIES, 'counts')
    expect(first).toMatchObject({ villageName: 'Barrington', completed: 624, total: 919 })
  })

  it('emits one-decimal percentages in share view', () => {
    const cells = matrixCells(ROWS, STATUS_SERIES, 'percent')
    expect(cells[1]).toMatchObject({ villageName: 'East Greenwich', unmatched: '22.8%' })
  })

  it('keeps the absolute request count as the last column in share view', () => {
    const cells = matrixCells(ROWS, STATUS_SERIES, 'percent')
    expect(cells[1].total).toBe(193)
  })

  it('renders a zero-total village as 0.0% rather than NaN', () => {
    const cells = matrixCells(ROWS, STATUS_SERIES, 'percent')
    expect(cells[2].completed).toBe('0.0%')
  })
})

describe('matrixFooter', () => {
  it('sums each series in counts view', () => {
    const foot = matrixFooter(ROWS, STATUS_SERIES, 'counts')
    expect(foot).toMatchObject({ villageName: 'All Villages', completed: 712, unmatched: 48, total: 1112 })
  })

  it('is a hub-wide rate in share view', () => {
    const foot = matrixFooter(ROWS, STATUS_SERIES, 'percent')
    // 712 / 1112 = 64.0%
    expect(foot).toMatchObject({ villageName: 'All Villages', completed: '64.0%', total: 1112 })
  })

  // The label names the SCOPE of the line, not its arithmetic, so unlike every
  // other value in the row it does not change with the view.
  it('labels the line All Villages in both views', () => {
    expect(matrixFooter(ROWS, STATUS_SERIES, 'counts').villageName)
      .toBe(matrixFooter(ROWS, STATUS_SERIES, 'percent').villageName)
  })
})

describe('dotZeros', () => {
  const row = { villageId: '3', villageName: 'Empty Harbor', completed: 0, cancelled: 1, unmatched: 0, total: 1 }
  it('marks a true zero with a middle dot, in counts', () => {
    const [cell] = matrixCells([row], STATUS_SERIES, 'counts')
    expect(dotZeros(cell, row, STATUS_SERIES)).toMatchObject({ completed: ZERO_MARK, cancelled: 1, unmatched: ZERO_MARK, total: 1 })
    expect(ZERO_MARK).toBe('·')
  })
  it('marks a true zero in percent, but keeps a share that only rounds to 0.0%', () => {
    const tiny = { villageId: '4', villageName: 'Big', completed: 9999, cancelled: 1, unmatched: 0, total: 10000 }
    const [cell] = matrixCells([tiny], STATUS_SERIES, 'percent')
    expect(dotZeros(cell, tiny, STATUS_SERIES)).toMatchObject({ cancelled: '0.0%', unmatched: ZERO_MARK })
  })
  it('marks a zero total and leaves the village name alone', () => {
    const none = { villageId: '5', villageName: 'South', completed: 0, cancelled: 0, unmatched: 0, total: 0 }
    const [cell] = matrixCells([none], STATUS_SERIES, 'counts')
    expect(dotZeros(cell, none, STATUS_SERIES)).toEqual({ villageId: '5', villageName: 'South', completed: '·', cancelled: '·', unmatched: '·', total: '·' })
  })
})

describe('metaCsvFilename', () => {
  it('carries tab, view and range', () => {
    expect(metaCsvFilename({ tab: 'outcomes', view: 'percent', start: '2026-01-01', end: '2026-08-21' }))
      .toBe('tvcri-outcomes-percent-2026-01-01-2026-08-21.csv')
  })
})

describe('metaPdfFilename', () => {
  it('carries view and range', () => {
    expect(metaPdfFilename({ view: 'percent', start: '2026-01-01', end: '2026-08-21' }))
      .toBe('tvcri-metrics-percent-2026-01-01-2026-08-21.pdf')
  })

  // The document always holds all three tabs, so the tab it was launched from
  // must not reach the name — otherwise two byte-identical files download under
  // different names.
  it('does not vary with the tab it was exported from', () => {
    const args = { view: 'counts', start: '2026-01-01', end: '2026-08-21' }
    expect(metaPdfFilename({ ...args, tab: 'detail-rides' }))
      .toBe(metaPdfFilename({ ...args, tab: 'categories' }))
  })

  // counts and share ARE different documents, so they must not collide.
  it('separates counts from share', () => {
    const range = { start: '2026-01-01', end: '2026-08-21' }
    expect(metaPdfFilename({ ...range, view: 'counts' }))
      .not.toBe(metaPdfFilename({ ...range, view: 'percent' }))
  })
})

// The Categories columns are wide enough to wrap their headers onto two lines,
// which makes the header row taller than the others need. A series may carry a
// shortLabel for the header only — the full label still names the bar segment
// and the CSV column, where there is room for it.
describe('shortLabel', () => {
  const SERIES = [
    { key: 'Rides', label: 'Rides' },
    { key: 'Home Help', label: 'Home Help', shortLabel: 'Home' },
  ]

  it('uses the short label for a column header when one is given', () => {
    expect(matrixColumns(SERIES, 'counts').map(c => c.header))
      .toEqual(['Village', 'Rides', 'Home', 'Total'])
  })

  it('falls back to the full label when there is no short one', () => {
    expect(matrixColumns([{ key: 'Rides', label: 'Rides' }], 'counts')[1].header).toBe('Rides')
  })

  it('keeps the full label as the CSV header, where width is not a constraint', () => {
    expect(matrixColumns(SERIES, 'counts', { full: true }).map(c => c.header))
      .toEqual(['Village', 'Rides', 'Home Help', 'Total'])
  })
})

describe('matrix options for the Friendly Calls & Visits tables', () => {
  const SERIES = [
    { key: 'reports', label: 'Reports' },
    { key: 'timeSpentMinutes', label: 'Time spent', csvLabel: 'Time spent (minutes)', format: m => `${m} min` },
  ]
  const ROWS2 = [
    { villageId: '1', villageName: 'Quahog', reports: 2, timeSpentMinutes: 120, total: 2 },
    { villageId: '2', villageName: 'Innsmouth', reports: 3, timeSpentMinutes: 140, total: 3 },
  ]

  it('drops the total column and renames it on request', () => {
    expect(matrixColumns(SERIES, 'counts', { showTotal: false }).map(c => c.header))
      .toEqual(['Village', 'Reports', 'Time spent'])
    expect(matrixColumns(SERIES, 'percent', { totalHeader: 'Time spent' }).at(-1).header).toBe('Time spent')
  })

  it('uses the CSV label for full headers', () => {
    expect(matrixColumns(SERIES, 'counts', { full: true, showTotal: false }).map(c => c.header))
      .toEqual(['Village', 'Reports', 'Time spent (minutes)'])
  })

  it('formats with the series formatter, then the table formatter', () => {
    const [first] = matrixCells(ROWS2, SERIES, 'counts', { format: n => `#${n}` })
    expect(first).toMatchObject({ reports: '#2', timeSpentMinutes: '120 min', total: '#2' })
  })

  it('leaves numbers raw for the CSV', () => {
    const [first] = matrixCells(ROWS2, SERIES, 'counts', { format: n => `#${n}`, raw: true })
    expect(first.total).toBe(2)
    expect(first.timeSpentMinutes).toBe(120)
  })

  it('takes the totals line from a supplied row rather than summing', () => {
    const hub = { reports: 4, timeSpentMinutes: 200, total: 4 }
    expect(matrixFooter(ROWS2, SERIES, 'counts', { totalsRow: hub }))
      .toMatchObject({ villageName: 'All Villages', reports: 4, timeSpentMinutes: '200 min', total: 4 })
    expect(matrixFooter(ROWS2, SERIES, 'percent', { totalsRow: hub }))
      .toMatchObject({ reports: '100.0%', total: 4 })
  })
})

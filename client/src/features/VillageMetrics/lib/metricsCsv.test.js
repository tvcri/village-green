import { describe, it, expect } from 'vitest'
import { CHART_COLUMNS, peopleColumns, chartCsvRows, csvFilename } from './metricsCsv.js'
import { toCsv } from '../../../shared/lib/csvUtils.js'

describe('metricsCsv', () => {
  it('exposes label/value/pct columns for legend tables', () => {
    expect(CHART_COLUMNS.map(c => c.key)).toEqual(['label', 'value', 'pct'])
  })

  it('gives the member table one column per number, time in minutes', () => {
    expect(peopleColumns('member').map(c => c.header))
      .toEqual(['Member', 'Completed', 'Contacts', 'Time spent (minutes)', 'Volunteers'])
  })

  it('gives the volunteer table reports and members', () => {
    expect(peopleColumns('volunteer').map(c => c.header))
      .toEqual(['Volunteer', 'Completed', 'Reports', 'Time spent (minutes)', 'Members'])
  })

  it('drops the columns of a program the page does not have', () => {
    expect(peopleColumns('member', { serviceRequests: false }).map(c => c.header))
      .toEqual(['Member', 'Contacts', 'Time spent (minutes)', 'Volunteers'])
    expect(peopleColumns('volunteer', { friends: false }).map(c => c.header))
      .toEqual(['Volunteer', 'Completed'])
  })

  it("leaves a program's cells blank for a person with no activity in it", () => {
    const csv = toCsv(
      [{ fullName: 'Arden, Ann', completed: 4, friendsCount: null, timeSpentMinutes: null, othersCount: null }],
      peopleColumns('member'))
    expect(csv.split('\n')[1]).toBe('"Arden, Ann",4,,,')
  })

  it('renders pct as a whole-number percent', () => {
    const rows = chartCsvRows([{ label: 'Rides', value: 704, pct: 0.8009 }])
    expect(rows[0].pct).toBe('80%')
  })

  it('renders a zero pct without NaN', () => {
    expect(chartCsvRows([{ label: 'None', value: 0, pct: 0 }])[0].pct).toBe('0%')
  })

  // The whole reason CSV quoting matters here: table names are "Last, First".
  it('quotes names containing commas', () => {
    const csv = toCsv([{ fullName: 'Anderson, Alice', completed: 5 }], peopleColumns('member', { friends: false }))
    expect(csv).toContain('"Anderson, Alice",5')
  })

  it('builds a filename carrying village, table, state and range', () => {
    expect(csvFilename({
      villageName: 'Sample Village', table: 'categories',
      state: 'completed', start: '2026-01-01', end: '2026-07-30',
    })).toBe('sample-village-categories-completed-2026-01-01-2026-07-30.csv')
  })

  it('omits the state segment when there is none', () => {
    expect(csvFilename({
      villageName: 'Sample Village', table: 'members',
      state: '', start: '2026-01-01', end: '2026-07-30',
    })).toBe('sample-village-members-2026-01-01-2026-07-30.csv')
  })

  it('slugs punctuation and spaces out of the village name', () => {
    expect(csvFilename({
      villageName: "St. Mary's Village", table: 'outcomes',
      state: '', start: '2026-01-01', end: '2026-07-30',
    })).toBe('st-marys-village-outcomes-2026-01-01-2026-07-30.csv')
  })
})

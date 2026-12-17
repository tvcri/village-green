// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/vue'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'
import MetricsPeopleTable from './MetricsPeopleTable.vue'
import * as csvUtils from '../../../shared/lib/csvUtils.js'

// Both programs; Birch has no service requests, Cole no Friendly Calls & Visits.
const ROWS = [
  { personId: '1', fullName: 'Arden, Ann', completed: 5, friendsCount: 3, timeSpentMinutes: 90 },
  { personId: '2', fullName: 'Birch, Bo', completed: null, friendsCount: 6, timeSpentMinutes: 2490 },
  { personId: '3', fullName: 'Cole, Cy', completed: 12, friendsCount: null, timeSpentMinutes: null },
  { personId: '4', fullName: 'Dale, Di', completed: 3, friendsCount: 1, timeSpentMinutes: 0 },
]

function mountTable (props = {}) {
  return render(MetricsPeopleTable, {
    props: {
      kind: 'member',
      rows: ROWS,
      showServiceRequests: true,
      showFriends: true,
      csvFilename: 'testville-members-2026-01-01-2026-12-31.csv',
      ...props,
    },
    global: { plugins: [PrimeVue], directives: { tooltip: Tooltip } },
  })
}

const column = (container, cls) => [...container.querySelectorAll(`tbody tr td.${cls}`)]
  .map(td => td.textContent.trim())

describe('MetricsPeopleTable', () => {
  beforeEach(() => {
    window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  })

  afterEach(() => {
    cleanup()
  })

  it('heads the member columns with the program names', () => {
    const { container } = mountTable()
    const headerRows = container.querySelectorAll('thead tr')
    expect(headerRows).toHaveLength(2)
    const top = [...headerRows[0].querySelectorAll('th')].map(th => th.textContent.trim())
    expect(top).toContain('Service Requests')
    expect(top).toContain('Friendly Calls & Visits')
    expect(top).toContain('Member')
    const leaves = [...headerRows[1].querySelectorAll('th')].map(th => th.textContent.trim())
    expect(leaves).toEqual(['Completed', 'Contacts', 'Time spent'])
  })

  it('names the volunteer count column Reports', () => {
    const { container } = mountTable({ kind: 'volunteer' })
    const leaves = [...container.querySelectorAll('thead tr')[1].querySelectorAll('th')].map(th => th.textContent.trim())
    expect(leaves).toEqual(['Completed', 'Reports', 'Time spent'])
    expect(screen.getByText('Volunteer')).toBeTruthy()
  })

  it('hides a program the page does not have, header and cells', () => {
    const { container, unmount } = mountTable({ showServiceRequests: false })
    expect(screen.queryByText('Service Requests')).toBeNull()
    expect(screen.queryByText('Completed')).toBeNull()
    expect(column(container, 'col-completed')).toEqual([])
    unmount()

    const second = mountTable({ showFriends: false })
    expect(screen.queryByText('Friendly Calls & Visits')).toBeNull()
    expect(screen.queryByText('Contacts')).toBeNull()
    expect(column(second.container, 'col-time')).toEqual([])
  })

  it('shows · for a program the person has no activity in, and time as h and m', () => {
    const { container } = mountTable()
    expect(column(container, 'col-completed')).toEqual(['5', '·', '12', '3'])
    expect(column(container, 'col-friends')).toEqual(['3', '6', '·', '1'])
    expect(column(container, 'col-time')).toEqual(['1 h 30 m', '41 h 30 m', '·', '0 m'])
  })

  it('keeps · rows last when Completed sorts ascending and descending', async () => {
    const { container } = mountTable()
    await fireEvent.click(screen.getByText('Completed'))
    await waitFor(() => expect(column(container, 'col-completed')).toEqual(['3', '5', '12', '·']))
    await fireEvent.click(screen.getByText('Completed'))
    await waitFor(() => expect(column(container, 'col-completed')).toEqual(['12', '5', '3', '·']))
  })

  it('keeps · rows last when Time spent sorts either way', async () => {
    const { container } = mountTable()
    await fireEvent.click(screen.getByText('Time spent'))
    await waitFor(() => expect(column(container, 'col-time')).toEqual(['0 m', '1 h 30 m', '41 h 30 m', '·']))
    await fireEvent.click(screen.getByText('Time spent'))
    await waitFor(() => expect(column(container, 'col-time')).toEqual(['41 h 30 m', '1 h 30 m', '0 m', '·']))
  })

  it('emits the sort it shows, so the parent can print the same order', async () => {
    const { emitted } = mountTable()
    await fireEvent.click(screen.getByText('Time spent'))
    await fireEvent.click(screen.getByText('Time spent'))
    expect(emitted()['update:sortField']).toEqual([['timeSpentMinutes']]) // unchanged on the second click
    expect(emitted()['update:sortOrder']).toEqual([[1], [-1]])
  })

  it('shows a sort the parent sets, header icon included', async () => {
    const { container } = mountTable({ sortField: 'completed', sortOrder: -1 })
    expect(column(container, 'col-completed')).toEqual(['12', '5', '3', '·'])
    const th = screen.getByText('Completed').closest('th')
    expect(th.getAttribute('aria-sort')).toBe('descending')
  })

  it('shows nobody from the other side: no expander, no count', () => {
    const { container } = mountTable()
    expect(container.querySelector('.p-datatable-row-toggle-button, .p-datatable-row-expansion')).toBeNull()
    expect(screen.queryByRole('button', { name: /^(Show|Hide) / })).toBeNull()
    expect(screen.queryByText('Volunteers')).toBeNull()
  })

  it('shows no download button without a csvFilename', () => {
    mountTable({ csvFilename: '' })
    expect(screen.queryByRole('button', { name: /download csv/i })).toBeNull()
  })

  it('exports one column per number, blank for ·, time in minutes', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountTable()
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    const [csv, filename] = spy.mock.calls[0]
    expect(filename).toBe('testville-members-2026-01-01-2026-12-31.csv')
    expect(csv.split('\n')).toEqual([
      'Member,Completed,Contacts,Time spent (minutes)',
      '"Arden, Ann",5,3,90',
      '"Birch, Bo",,6,2490',
      '"Cole, Cy",12,,',
      '"Dale, Di",3,1,0',
    ])
    spy.mockRestore()
  })

  it('exports rows in the order the table is sorted, · rows last', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountTable({ sortField: 'timeSpentMinutes', sortOrder: -1 })
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    expect(spy.mock.calls[0][0].split('\n').slice(1).map(line => line.split('",')[0])).toEqual([
      '"Birch, Bo', '"Arden, Ann', '"Dale, Di', '"Cole, Cy',
    ])
    spy.mockRestore()
  })

  it('exports only the columns of the programs shown', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountTable({ kind: 'volunteer', showServiceRequests: false })
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    expect(spy.mock.calls[0][0].split('\n')[0]).toBe('Volunteer,Reports,Time spent (minutes)')
    spy.mockRestore()
  })

  it('says when nobody has activity in the range', () => {
    mountTable({ rows: [] })
    expect(screen.getByText('No activity in this range.')).toBeTruthy()
  })
})

// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/vue'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'
import MetricsPeopleTable from './MetricsPeopleTable.vue'
import * as csvUtils from '../../../shared/lib/csvUtils.js'

const KINGSPORT = { personId: '7', fullName: 'Kingsport, Kay', villageId: '3', villageName: 'Kingsport' }
const LOCAL = { personId: '8', fullName: 'Local, Lou', villageId: '1', villageName: 'Testville' }

// Both programs; Birch has no service requests, Cole no Friendly Calls & Visits.
const ROWS = [
  { personId: '1', fullName: 'Arden, Ann', completed: 5, friendsCount: 3, timeSpentMinutes: 90, othersCount: 2, others: [KINGSPORT, LOCAL] },
  { personId: '2', fullName: 'Birch, Bo', completed: null, friendsCount: 6, timeSpentMinutes: 2490, othersCount: 1, others: [LOCAL] },
  { personId: '3', fullName: 'Cole, Cy', completed: 12, friendsCount: null, timeSpentMinutes: null, othersCount: null, others: [] },
  { personId: '4', fullName: 'Dale, Di', completed: 3, friendsCount: 1, timeSpentMinutes: 0, othersCount: 0, others: [] },
]

function mountTable (props = {}) {
  return render(MetricsPeopleTable, {
    props: {
      kind: 'member',
      rows: ROWS,
      showServiceRequests: true,
      showFriends: true,
      contextVillageId: '1',
      csvFilename: 'testville-members-2026-01-01-2026-12-31.csv',
      ...props,
    },
    global: { plugins: [PrimeVue], directives: { tooltip: Tooltip } },
  })
}

const column = (container, cls) => [...container.querySelectorAll(`tbody tr:not(.p-datatable-row-expansion) td.${cls}`)]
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
    expect(leaves).toEqual(['Completed', 'Contacts', 'Time spent', 'Volunteers'])
  })

  it('names the volunteer columns Reports and Members', () => {
    const { container } = mountTable({ kind: 'volunteer' })
    const leaves = [...container.querySelectorAll('thead tr')[1].querySelectorAll('th')].map(th => th.textContent.trim())
    expect(leaves).toEqual(['Completed', 'Reports', 'Time spent', 'Members'])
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
    expect(second.container.querySelector('.p-datatable-row-toggle-button, .others-toggle')).toBeNull()
  })

  it('shows — for a program the person has no activity in, and time as h and m', () => {
    const { container } = mountTable()
    expect(column(container, 'col-completed')).toEqual(['5', '—', '12', '3'])
    expect(column(container, 'col-friends')).toEqual(['3', '6', '—', '1'])
    expect(column(container, 'col-time')).toEqual(['1 h 30 m', '41 h 30 m', '—', '0 m'])
    expect(column(container, 'col-others')).toEqual(['2', '1', '—', '0'])
  })

  it('keeps — rows last when Completed sorts ascending and descending', async () => {
    const { container } = mountTable()
    await fireEvent.click(screen.getByText('Completed'))
    await waitFor(() => expect(column(container, 'col-completed')).toEqual(['3', '5', '12', '—']))
    await fireEvent.click(screen.getByText('Completed'))
    await waitFor(() => expect(column(container, 'col-completed')).toEqual(['12', '5', '3', '—']))
  })

  it('keeps — rows last when Time spent sorts either way', async () => {
    const { container } = mountTable()
    await fireEvent.click(screen.getByText('Time spent'))
    await waitFor(() => expect(column(container, 'col-time')).toEqual(['0 m', '1 h 30 m', '41 h 30 m', '—']))
    await fireEvent.click(screen.getByText('Time spent'))
    await waitFor(() => expect(column(container, 'col-time')).toEqual(['41 h 30 m', '1 h 30 m', '0 m', '—']))
  })

  it('sorts by the Volunteers count', async () => {
    const { container } = mountTable()
    await fireEvent.click(screen.getByText('Volunteers'))
    await waitFor(() => expect(column(container, 'col-others')).toEqual(['0', '1', '2', '—']))
  })

  it('expands a row to list the other side, tagging only people from another village', async () => {
    const { container } = mountTable()
    expect(screen.queryByText('Kingsport, Kay')).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: 'Show volunteers for Arden, Ann' }))
    const expansion = await waitFor(() => {
      const el = container.querySelector('.p-datatable-row-expansion')
      expect(el).toBeTruthy()
      return el
    })
    expect(within(expansion).getByText('Kingsport, Kay')).toBeTruthy()
    expect(within(expansion).getByText('Local, Lou')).toBeTruthy()
    const tags = [...expansion.querySelectorAll('.village-tag')].map(t => t.textContent.trim())
    expect(tags).toEqual(['Kingsport'])
  })

  it('offers no expander for a person with nobody to list', () => {
    mountTable()
    expect(screen.queryByRole('button', { name: /for Cole, Cy/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /for Dale, Di/ })).toBeNull()
  })

  it('shows no download button without a csvFilename', () => {
    mountTable({ csvFilename: '' })
    expect(screen.queryByRole('button', { name: /download csv/i })).toBeNull()
  })

  it('exports one column per number, blank for —, time in minutes', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountTable()
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    const [csv, filename] = spy.mock.calls[0]
    expect(filename).toBe('testville-members-2026-01-01-2026-12-31.csv')
    expect(csv.split('\n')).toEqual([
      'Member,Completed,Contacts,Time spent (minutes),Volunteers',
      '"Arden, Ann",5,3,90,2',
      '"Birch, Bo",,6,2490,1',
      '"Cole, Cy",12,,,',
      '"Dale, Di",3,1,0,0',
    ])
    spy.mockRestore()
  })

  it('exports only the columns of the programs shown', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountTable({ kind: 'volunteer', showServiceRequests: false })
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    expect(spy.mock.calls[0][0].split('\n')[0]).toBe('Volunteer,Reports,Time spent (minutes),Members')
    spy.mockRestore()
  })

  it('says when nobody has activity in the range', () => {
    mountTable({ rows: [] })
    expect(screen.getByText('No activity in this range.')).toBeTruthy()
  })
})

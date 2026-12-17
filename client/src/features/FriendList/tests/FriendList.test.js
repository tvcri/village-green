// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { reactive } from 'vue'
import PrimeVue from 'primevue/config'
import FriendList from '../components/FriendList.vue'
import { getFriends } from '../api/friendApi.js'
import { toCsv } from '../../../shared/lib/csvUtils.js'
import { createSheet } from '../../../shared/services/googleSheetsService.js'

const routeParams = reactive({ villageId: '1' })
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), afterEach: () => () => {} }),
  useRoute: () => ({ params: routeParams })
}))
vi.mock('../../../shared/lib/csvUtils.js', () => ({ toCsv: vi.fn(() => ''), downloadCsv: vi.fn() }))
vi.mock('../../../shared/services/googleSheetsService.js', () => ({ createSheet: vi.fn().mockResolvedValue({ url: 'x' }) }))
vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: vi.fn() }) }))
vi.mock('../../VillageList/api/villageApi.js', () => ({
  getVillages: vi.fn().mockResolvedValue([{ villageId: '1', name: 'Quahog' }, { villageId: '2', name: 'Innsmouth' }])
}))
vi.mock('../api/friendApi.js', () => {
  const quahog = { villageId: '1', villageName: 'Quahog' }
  const rows = [
    { friendId: 'a', submissionId: 's1', visitDate: '2026-11-20', contactType: 'Phone', activityTypes: ['companionship'], timeSpentMinutes: 30,
      member: { personId: '10', fullName: 'Griffin, Peter', ...quahog }, volunteer: { personId: '20', fullName: 'Swanson, Joe', ...quahog } },
    { friendId: 'b', submissionId: 's2', visitDate: '2026-11-21', contactType: 'In-Person', activityTypes: ['outing'], timeSpentMinutes: 60,
      member: { personId: '11', fullName: 'Griffin, Lois', ...quahog }, volunteer: { personId: '20', fullName: 'Swanson, Joe', ...quahog } }
  ]
  return { getFriends: vi.fn().mockResolvedValue(rows) }
})

const mount = () => render(FriendList, { global: { plugins: [PrimeVue], directives: { tooltip: {} } } })

const daysAgo = (n) => {
  const d = new Date(); d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

beforeEach(() => {
  getFriends.mockClear()
  routeParams.villageId = '1'
  // jsdom has no matchMedia; PrimeVue Select uses it on mount
  window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
})
afterEach(() => cleanup())

describe('FriendList — village list', () => {
  it('loads the last 30 days for the village on open, with a page title', async () => {
    mount()
    expect(screen.getByRole('heading', { level: 1, name: 'Friends' })).toBeInTheDocument()
    await waitFor(() => expect(getFriends).toHaveBeenCalledTimes(1))
    expect(getFriends).toHaveBeenCalledWith({ villageId: '1', dateStart: daysAgo(30), dateEnd: undefined })
    expect(await screen.findByText('Showing 2 of 2')).toBeInTheDocument()
  })

  it('has no Search button: filters apply as they are chosen', async () => {
    mount()
    await screen.findByText('Showing 2 of 2')
    expect(screen.queryByRole('button', { name: /search/i })).toBeNull()
  })

  it('moving the From date refetches the window', async () => {
    const { container } = mount()
    await screen.findByText('Showing 2 of 2')
    const from = container.querySelector('.date-range input[type="date"]')
    from.value = '2026-01-01'
    await fireEvent.change(from)
    await waitFor(() => expect(getFriends).toHaveBeenCalledTimes(2))
    expect(getFriends).toHaveBeenLastCalledWith({ villageId: '1', dateStart: '2026-01-01', dateEnd: undefined })
  })
})

describe('FriendList — Hub list', () => {
  it('loads the last 30 days for every village on open, no filter required', async () => {
    routeParams.villageId = undefined
    mount()
    await waitFor(() => expect(getFriends).toHaveBeenCalledTimes(1))
    expect(getFriends).toHaveBeenCalledWith({ villageId: undefined, dateStart: daysAgo(30), dateEnd: undefined })
    expect(await screen.findByText('2 of 2 records')).toBeInTheDocument()
    expect(screen.queryByText(/Enter at least one filter/)).toBeNull()
  })
})

// The API leaves `notes` out of a report whose notes the viewer may not read.
describe('FriendList — notes', () => {
  const withNotes = async (...notes) => {
    const rows = await getFriends()
    getFriends.mockClear()
    getFriends.mockResolvedValueOnce(rows.map((r, i) => (notes[i] === undefined ? r : { ...r, notes: notes[i] })))
  }
  const csvArgs = async (container) => {
    toCsv.mockClear()
    await fireEvent.click(container.querySelector('.export-button button'))
    expect(toCsv).toHaveBeenCalledTimes(1)
    return toCsv.mock.calls[0]
  }
  const sheetColumns = async (container) => {
    createSheet.mockClear()
    await fireEvent.click(container.querySelectorAll('.export-button button')[1])
    await fireEvent.click(await screen.findByText('Create Google Sheet'))
    await waitFor(() => expect(createSheet).toHaveBeenCalledTimes(1))
    return createSheet.mock.calls[0][1].map(c => c.header)
  }

  it('no report carries notes: no column, no mobile row, no download column', async () => {
    const { container } = mount()
    await screen.findByText('Showing 2 of 2')
    expect(screen.queryByRole('columnheader', { name: 'Notes' })).toBeNull()
    expect(screen.queryByText('Notes:')).toBeNull()
    const [rows, columns] = await csvArgs(container)
    expect(columns.map(c => c.header)).not.toContain('Notes')
    expect(rows.every(r => !('notes' in r))).toBe(true)
    expect(await sheetColumns(container)).not.toContain('Notes')
  })

  it('a report carries notes: column, mobile row and download column', async () => {
    await withNotes('Enjoyed the visit')
    const { container } = mount()
    await screen.findByText('Showing 2 of 2')
    expect(screen.getByRole('columnheader', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.getAllByText('Notes:')).toHaveLength(1)
    const [rows, columns] = await csvArgs(container)
    expect(columns.map(c => c.header)).toContain('Notes')
    expect(rows.map(r => r.notes).sort()).toEqual(['', 'Enjoyed the visit'])
    expect(await sheetColumns(container)).toContain('Notes')
  })

  it('a readable but empty note still shows the column', async () => {
    await withNotes(null, null)
    mount()
    await screen.findByText('Showing 2 of 2')
    expect(screen.getByRole('columnheader', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.queryByText('Notes:')).toBeNull()
  })
})

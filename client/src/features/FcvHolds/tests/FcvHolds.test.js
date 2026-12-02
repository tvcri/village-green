// @vitest-environment jsdom
import { render, cleanup, fireEvent, waitFor } from '@testing-library/vue'
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import PrimeVue from 'primevue/config'
import FcvHolds from '../components/FcvHolds.vue'
import { getFcvHolds, getFcvSubmissions } from '../api/fcvHoldApi.js'

const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: toastAdd }) }))
vi.mock('../../../shared/composables/useCurrentUser.js', () => ({
  useCurrentUser: () => ({ hasPermission: () => true }),
}))
vi.mock('../api/fcvHoldApi.js', () => ({
  getFcvHolds: vi.fn(),
  getFcvSubmissions: vi.fn(async () => []),
  getFcvNameMatches: vi.fn(async () => []),
  resolveFcvHold: vi.fn(),
}))
vi.mock('../../PersonList/api/personApi.js', () => ({ getPersons: vi.fn(async () => []), getPerson: vi.fn(async () => null) }))
import { getPersons, getPerson } from '../../PersonList/api/personApi.js'

const name = (id, rawName) => ({
  holdId: id, kind: 'name', role: 'member', nameKey: rawName.toLowerCase(), villageId: null, rawName,
  submissionId: null, state: 'open', detail: { candidates: [], reportCount: 1, submissionIds: [] },
})
const date = (id) => ({
  holdId: id, kind: 'date', role: null, nameKey: null, villageId: null, rawName: null, submissionId: `9${id}`,
  state: 'open', detail: { visitDate: '2026-03-14', submittedAt: '2026-06-20 09:15:00' },
})

const tab = (getByRole, label) => getByRole('tab', { name: new RegExp(`^${label}`) })
const listed = (container) => [...container.querySelectorAll('.pick-title')].map(e => e.textContent)

// Node 24's global localStorage is undefined without --localstorage-file;
// give the page a plain in-memory one.
const store = new Map()
const localStorageStub = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
  clear: () => { store.clear() },
}
Object.defineProperty(window, 'localStorage', { value: localStorageStub, configurable: true })
Object.defineProperty(globalThis, 'localStorage', { value: localStorageStub, configurable: true })

beforeEach(() => {
  localStorage.clear()
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener () {}, removeEventListener () {} }))
  // jsdom has no ResizeObserver; PrimeVue's TabList observes its ink bar.
  window.ResizeObserver = class { observe () {} unobserve () {} disconnect () {} }
})
afterEach(() => cleanup())

describe('FcvHolds tabs', () => {
  it('lists names and dates on their own tabs, with counts', async () => {
    vi.mocked(getFcvHolds).mockResolvedValue([name('1', 'Mary Major'), name('2', 'Jon Doe'), date('3')])
    const { getByRole, container } = render(FcvHolds, { global: { plugins: [PrimeVue] } })
    await waitFor(() => expect(tab(getByRole, 'Names')).toHaveTextContent('Names 2'))
    expect(tab(getByRole, 'Dates')).toHaveTextContent('Dates 1')
    expect(listed(container)).toEqual(['Mary Major', 'Jon Doe'])
    await fireEvent.click(tab(getByRole, 'Dates'))
    await waitFor(() => expect(listed(container)).toEqual(['Visit Mar 14, 2026']))
    expect(localStorage.getItem('vg.fcvHolds.tab')).toBe('date')
  })

  it('counts filter matches on both tabs', async () => {
    vi.mocked(getFcvHolds).mockResolvedValue([name('1', 'Mary Major'), name('2', 'Jon Doe'), date('3')])
    const { getByRole, getByLabelText } = render(FcvHolds, { global: { plugins: [PrimeVue] } })
    await waitFor(() => expect(tab(getByRole, 'Names')).toHaveTextContent('Names 2'))
    await fireEvent.update(getByLabelText('Filter by name, email or village'), 'major')
    expect(tab(getByRole, 'Names')).toHaveTextContent('Names 1')
    expect(tab(getByRole, 'Dates')).toHaveTextContent('Dates 0')
  })

  it('opens on Dates when no names are waiting', async () => {
    vi.mocked(getFcvHolds).mockResolvedValue([date('3')])
    const { getByRole, container } = render(FcvHolds, { global: { plugins: [PrimeVue] } })
    await waitFor(() => expect(listed(container)).toEqual(['Visit Mar 14, 2026']))
    expect(tab(getByRole, 'Dates')).toHaveAttribute('aria-selected', 'true')
  })
})

describe('FcvHolds answers', () => {
  it('names the matched person First Last, from the person record, not the search row', async () => {
    const hold = name('1', 'Bob Currie')
    vi.mocked(getFcvHolds).mockResolvedValue([hold])
    vi.mocked(getPersons).mockResolvedValue([{ personId: '42', fullName: 'Currie, Robert, Jr.', memberStatus: 'Active' }])
    vi.mocked(getPerson).mockResolvedValue({ personId: '42', fullName: 'Currie, Robert, Jr.', displayName: 'Robert Currie Jr.' })
    const { findByRole } = render(FcvHolds, { global: { plugins: [PrimeVue] } })
    await fireEvent.click(await findByRole('button', { name: /^Currie, Robert, Jr\./ }))
    await waitFor(() => expect(toastAdd).toHaveBeenCalled())
    expect(toastAdd.mock.calls.at(-1)[0].detail).toMatch(/will match Robert Currie Jr\./)
    expect(getPerson).toHaveBeenCalledWith('42')
  })
})

describe('FcvHolds all-ignored names', () => {
  it('neither counts nor opens on a name whose every report is ignored', async () => {
    const done = { ...name('1', 'Ann Gone'), detail: { candidates: [], reportCount: 0, ignoredCount: 2, submissionIds: ['71', '72'] } }
    vi.mocked(getFcvHolds).mockResolvedValue([done, name('2', 'Jon Doe')])
    vi.mocked(getFcvSubmissions).mockResolvedValue([{ id: '71', decision: 'ignore' }, { id: '72', decision: 'ignore' }])
    const { getByText, findByText, container } = render(FcvHolds, { global: { plugins: [PrimeVue] } })
    expect(await findByText('1 waiting for an answer')).toBeTruthy()
    expect(container.querySelector('.pick-item[aria-current="true"] .pick-title').textContent).toBe('Jon Doe')
    expect(getByText('All reports ignored', { selector: '.pick-badge' })).toBeTruthy()
    expect(getByText(/2 ignored/, { selector: '.pick-sub' })).toBeTruthy()
  })
})


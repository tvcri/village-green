// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue'
import '@testing-library/jest-dom/vitest'
import PrimeVue from 'primevue/config'
import FcvPersonSearch from '../components/FcvPersonSearch.vue'
import { getPerson, getPersons } from '../../PersonList/api/personApi.js'

vi.mock('../../PersonList/api/personApi.js', () => ({ getPersons: vi.fn(), getPerson: vi.fn() }))

const hold = (holdId, role, rawName) => ({
  holdId, kind: 'name', role, nameKey: rawName.toLowerCase(), villageId: null, rawName,
  submissionId: null, state: 'open', detail: { candidates: [], reportCount: 1, submissionIds: [] },
})
const people = [
  { personId: '1', fullName: 'Smith, Mary', memberStatus: 'Active', volunteerStatus: null },
  { personId: '2', fullName: 'Smith, Jane', memberStatus: 'Active', volunteerStatus: 'Active' },
]
const display = { 1: 'Mary Smith', 2: 'Jane Smith' }
const listed = (container) => [...container.querySelectorAll('.results .name')].map(e => e.textContent)

afterEach(() => cleanup())

describe('FcvPersonSearch', () => {
  it('searches again for a new hold whose starting text is the same, with the new role', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    const { container, rerender } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Mary Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toEqual(['Smith, Mary', 'Smith, Jane']))
    const calls = vi.mocked(getPersons).mock.calls.length
    await rerender({ hold: hold('2', 'volunteer', 'Jane Smith') })
    await waitFor(() => expect(listed(container)).toEqual(['Smith, Jane']))
    expect(vi.mocked(getPersons).mock.calls.length).toBeGreaterThan(calls)
  })

  it('on a member hold, adds two results and emits both', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    vi.mocked(getPerson).mockImplementation(async (id) => ({ personId: id, displayName: display[id] }))
    const { container, getByRole, getAllByRole, queryByRole, emitted } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(2))
    expect(queryByRole('button', { name: /Match to these/ })).toBeNull()
    const adds = getAllByRole('button', { name: /^Add / })
    await fireEvent.click(adds[0])
    await waitFor(() => expect(container.textContent).toContain('Visited together: Mary Smith'))
    expect(queryByRole('button', { name: /Match to these/ })).toBeNull()
    expect(getByRole('button', { name: 'Added Smith, Mary' })).toBeTruthy()
    await fireEvent.click(getAllByRole('button', { name: /^Add / })[0])
    await waitFor(() => expect(container.textContent).toContain('Visited together: Mary Smith, Jane Smith'))
    await fireEvent.click(getByRole('button', { name: 'Match to these 2 members' }))
    expect(emitted().chooseSeveral[0][0].map(p => p.personId)).toEqual(['1', '2'])
    expect(emitted().choose).toBeUndefined()
  })

  it('on a member hold, one click on a name still matches one person', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    const { container, emitted } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(2))
    await fireEvent.click(container.querySelector('.results .name'))
    expect(emitted().choose[0][0].personId).toBe('1')
  })

  it('while members are added, a click on a name toggles Add instead of matching', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    vi.mocked(getPerson).mockImplementation(async (id) => ({ personId: id, displayName: display[id] }))
    const { container, getByRole, emitted } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(2))
    await fireEvent.click(getByRole('button', { name: 'Add Smith, Mary' }))
    const names = container.querySelectorAll('.results .name')
    await fireEvent.click(names[1])
    await waitFor(() => expect(container.textContent).toContain('Visited together: Mary Smith, Jane Smith'))
    expect(emitted().choose).toBeUndefined()
    await fireEvent.click(names[1])
    await waitFor(() => expect(container.textContent).not.toContain('Jane Smith'))
    expect(emitted().choose).toBeUndefined()
  })

  it('on a volunteer hold, offers no Add', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    const { container, queryByRole } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'volunteer', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(1))
    expect(queryByRole('button', { name: /^Add / })).toBeNull()
    expect(container.textContent).not.toContain('Visited together')
  })

  it('removes an added member from the Visited together line after a new search drops them from the results', async () => {
    const three = [...people, { personId: '3', fullName: 'Jones, Bob', memberStatus: 'Active', volunteerStatus: null }]
    vi.mocked(getPersons).mockImplementation(async (q) => (JSON.stringify(q).includes('Jones') ? [three[2]] : people))
    vi.mocked(getPerson).mockImplementation(async (id) => ({ personId: id, displayName: { 1: 'Mary Smith', 2: 'Jane Smith', 3: 'Bob Jones' }[id] }))
    const { container, getByRole, getAllByRole, queryByRole, emitted } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(2))
    await fireEvent.click(getAllByRole('button', { name: /^Add / })[0])
    await fireEvent.click(getAllByRole('button', { name: /^Add / })[0])
    await waitFor(() => expect(container.textContent).toContain('Visited together: Mary Smith, Jane Smith'))
    await fireEvent.update(container.querySelector('input'), 'Jones')
    await waitFor(() => expect(listed(container)).toEqual(['Jones, Bob']))
    await fireEvent.click(getByRole('button', { name: /^Add / }))
    await waitFor(() => expect(container.textContent).toContain('Bob Jones'))
    await fireEvent.click(getByRole('button', { name: 'Remove Mary Smith' }))
    expect(queryByRole('button', { name: 'Remove Mary Smith' })).toBeNull()
    await fireEvent.click(getByRole('button', { name: 'Match to these 2 members' }))
    expect(emitted().chooseSeveral[0][0].map(p => p.personId)).toEqual(['2', '3'])
  })

  it('clears the added members when the card moves to another hold', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    vi.mocked(getPerson).mockResolvedValue({ displayName: 'X' })
    const { container, getAllByRole, rerender } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(2))
    await fireEvent.click(getAllByRole('button', { name: /^Add / })[0])
    await waitFor(() => expect(container.textContent).toContain('Visited together'))
    await rerender({ hold: hold('2', 'member', 'Jones') })
    await waitFor(() => expect(container.textContent).not.toContain('Visited together'))
  })

  it('never puts the "Last, First" name in the Visited together line, even when the name lookup fails', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    vi.mocked(getPerson).mockRejectedValue(new Error('offline'))
    const { container, getAllByRole, getByRole } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(2))
    await fireEvent.click(getAllByRole('button', { name: /^Add / })[0])
    await waitFor(() => expect(container.querySelector('.visited').textContent).toBe('Visited together: a member (name unavailable)'))
    expect(getByRole('button', { name: 'Remove a member (name unavailable)' })).toBeTruthy()
  })

  it('at 10 members, says so and blocks anyone not on the list', async () => {
    const many = Array.from({ length: 11 }, (_, i) => ({
      personId: String(i + 1), fullName: `Person, No${i + 1}`, memberStatus: 'Active', volunteerStatus: null,
    }))
    vi.mocked(getPersons).mockResolvedValue(many)
    vi.mocked(getPerson).mockImplementation(async (id) => ({ personId: id, displayName: `No${id} Person` }))
    const { container, getAllByRole, queryByText, emitted } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Person') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toHaveLength(11))
    for (let i = 0; i < 10; i++) await fireEvent.click(getAllByRole('button', { name: /^Add / })[0])
    await waitFor(() => expect(queryByText('A report can name at most 10 members.')).toBeTruthy())
    const picks = container.querySelectorAll('.results .pick')
    expect(picks[10]).toBeDisabled()
    expect(getAllByRole('button', { name: /^Add / })[0]).toBeDisabled()
    await fireEvent.click(picks[10])
    expect(emitted().choose).toBeUndefined()
  })
})

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/vue'
import '@testing-library/jest-dom/vitest'
import PrimeVue from 'primevue/config'
import FcvPersonSearch from '../components/FcvPersonSearch.vue'
import { getPersons } from '../../PersonList/api/personApi.js'

vi.mock('../../PersonList/api/personApi.js', () => ({ getPersons: vi.fn() }))

const hold = (holdId, role, rawName) => ({
  holdId, kind: 'name', role, nameKey: rawName.toLowerCase(), villageId: null, rawName,
  submissionId: null, state: 'open', detail: { candidates: [], reportCount: 1, submissionIds: [] },
})
const people = [
  { personId: '1', fullName: 'Smith, Mary', memberStatus: 'Active', volunteerStatus: null },
  { personId: '2', fullName: 'Smith, Jane', memberStatus: null, volunteerStatus: 'Active' },
]
const listed = (container) => [...container.querySelectorAll('.results .name')].map(e => e.textContent)

afterEach(() => cleanup())

describe('FcvPersonSearch', () => {
  it('searches again for a new hold whose starting text is the same, with the new role', async () => {
    vi.mocked(getPersons).mockResolvedValue(people)
    const { container, rerender } = render(FcvPersonSearch, {
      props: { hold: hold('1', 'member', 'Mary Smith') }, global: { plugins: [PrimeVue] },
    })
    await waitFor(() => expect(listed(container)).toEqual(['Smith, Mary']))
    const calls = vi.mocked(getPersons).mock.calls.length
    await rerender({ hold: hold('2', 'volunteer', 'Jane Smith') })
    await waitFor(() => expect(listed(container)).toEqual(['Smith, Jane']))
    expect(vi.mocked(getPersons).mock.calls.length).toBeGreaterThan(calls)
  })
})

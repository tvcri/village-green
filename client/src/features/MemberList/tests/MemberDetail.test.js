// @vitest-environment jsdom
import { render, cleanup, waitFor } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import MemberDetail from '../components/MemberDetail.vue'
import { getPerson } from '../../PersonList/api/personApi.js'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { villageId: '1', personId: '5' } }) }))
vi.mock('../../PersonList/api/personApi.js', () => ({ getPerson: vi.fn() }))

const history = vi.fn()
const PersonHistory = { inheritAttrs: false, setup: (_, { attrs }) => { history({ ...attrs }); return () => null } }
const person = (activeAs) => ({ personId: '5', fullName: 'Griffin, Peter', village: { villageId: '1', name: 'Quahog' }, activeAs, member: {} })
const mount = () => render(MemberDetail, { global: { stubs: { PersonDetailCard: true, PersonHistory } } })

beforeEach(() => { history.mockClear(); getPerson.mockReset() })
afterEach(() => cleanup())

// VG-202612-566: this page shows only the member side of a person, so its
// History does too.
describe('MemberDetail history', () => {
  it('shows only the member history of someone who is both', async () => {
    getPerson.mockResolvedValue(person(['member', 'volunteer']))
    mount()
    await waitFor(() => expect(history).toHaveBeenCalledOnce())
    expect(history).toHaveBeenCalledWith({ 'person-id': '5', 'village-id': '1', 'has-member': true, 'village-page': '' })
  })

  it('shows none when the member role is not active', async () => {
    getPerson.mockResolvedValue(person(['volunteer']))
    mount()
    await waitFor(() => expect(history).toHaveBeenCalledOnce())
    expect(history.mock.calls[0][0]['has-member']).toBe(false)
  })
})

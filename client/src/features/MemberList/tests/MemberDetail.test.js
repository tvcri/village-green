// @vitest-environment jsdom
import { render, cleanup, waitFor, within, screen } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import MemberDetail from '../components/MemberDetail.vue'
import { h } from 'vue'
import { getPerson } from '../../PersonList/api/personApi.js'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { villageId: '1', personId: '5' } }) }))
vi.mock('../../PersonList/api/personApi.js', () => ({ getPerson: vi.fn() }))

const history = vi.fn()
// The card, reduced to the slot History goes in.
const PersonDetailCard = { setup: (_, { slots }) => () => h('div', { 'data-testid': 'card' }, slots.history?.()) }
const PersonHistory = { inheritAttrs: false, setup: (_, { attrs }) => { history({ ...attrs }); return () => h('i', { 'data-testid': 'history' }) } }
const person = (activeAs) => ({ personId: '5', fullName: 'Griffin, Peter', village: { villageId: '1', name: 'Quahog' }, activeAs, member: {} })
const mount = () => render(MemberDetail, { global: { stubs: { PersonDetailCard, PersonHistory } } })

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

  it('sits inside the person card', async () => {
    getPerson.mockResolvedValue(person(['member', 'volunteer']))
    mount()
    expect(within(await screen.findByTestId('card')).getByTestId('history')).toBeTruthy()
  })

  it('shows none when the member role is not active', async () => {
    getPerson.mockResolvedValue(person(['volunteer']))
    mount()
    await waitFor(() => expect(history).toHaveBeenCalledOnce())
    expect(history.mock.calls[0][0]['has-member']).toBe(false)
  })
})

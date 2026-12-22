// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import PrimeVue from 'primevue/config'
import PersonHistory from '../components/PersonHistory.vue'
import { apiCall } from '../../../shared/api/apiClient.js'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('../../../shared/api/apiClient.js', () => ({ apiCall: vi.fn() }))
vi.mock('../../../shared/composables/useAnalytics.js', () => ({ useAnalytics: () => ({ trackEvent: vi.fn() }) }))

// federation: permission keys held everywhere; byVillage: { villageId: [keys] }
let federation = []
let byVillage = {}
vi.mock('../../../shared/composables/useCurrentUser.js', () => ({
  useCurrentUser: () => ({
    hasPermission: (p, v) => federation.includes(p) || (v != null && (byVillage[v] ?? []).includes(p))
  })
}))

const sr = (id, status, over = {}) => ({
  serviceRequestId: id, villageId: '1', serviceDate: '2026-12-01', status, serviceName: 'Ride: Medical Appnt',
  memberFullName: 'Griffin, Peter', volunteerFullName: 'Swanson, Joe', destinations: [], ...over
})
const fr = (submissionId, over = {}) => ({
  friendId: submissionId, submissionId, visitDate: '2026-11-02', timeSpentMinutes: 60, contactType: 'Phone',
  activityTypes: ['companionship'], member: { personId: '1', fullName: 'Griffin, Peter' },
  volunteer: { personId: '2', fullName: 'Swanson, Joe' }, ...over
})

// Answers by operation and person filter, so each block gets its own rows.
let answers
beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  federation = ['sr:read', 'friend:read']
  byVillage = {}
  answers = { srMember: [], srVolunteer: [], friendMember: [], friendVolunteer: [] }
  apiCall.mockReset()
  apiCall.mockImplementation((op, params) => {
    if (op === 'getServiceRequests') return Promise.resolve(params.memberPersonId ? answers.srMember : answers.srVolunteer)
    if (op === 'getFriends') return Promise.resolve(params.memberPersonId ? answers.friendMember : answers.friendVolunteer)
    return Promise.reject(new Error(`unexpected ${op}`))
  })
  push.mockClear()
})
afterEach(() => cleanup())

const mount = (props) => render(PersonHistory, {
  props: { personId: '5', villageId: '1', hasMember: false, hasVolunteer: false, ...props },
  global: { plugins: [PrimeVue], directives: { tooltip: {} } }
})
const calls = () => apiCall.mock.calls.map(([op, params]) => [op, params])

describe('PersonHistory', () => {
  it('is hidden, and asks nothing, for someone who is neither member nor volunteer', () => {
    mount()
    expect(screen.queryByTestId('person-history')).toBeNull()
    expect(apiCall).not.toHaveBeenCalled()
  })

  it('a member gets the two member blocks and no volunteer calls', async () => {
    mount({ hasMember: true })
    expect(await screen.findByText('Service requests (as member)')).toBeInTheDocument()
    expect(screen.getByText('Friendly calls & visits (as member)')).toBeInTheDocument()
    expect(screen.queryByText('Service requests (as volunteer)')).toBeNull()
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['History'])
    expect(calls()).toEqual([
      ['getServiceRequests', { memberPersonId: '5', serviceDateStart: '2000-01-01' }],
      ['getFriends', { memberPersonId: '5' }]
    ])
  })

  it('someone who is both gets all four blocks, titled without "driven"', async () => {
    mount({ hasMember: true, hasVolunteer: true })
    await screen.findByTestId('person-history')
    const titles = screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)
    expect(titles).toEqual([
      'Service requests (as member)', 'Service requests (as volunteer)',
      'Friendly calls & visits (as member)', 'Friendly calls & visits (as volunteer)'
    ])
  })

  it('without friend:read only the service request blocks show', async () => {
    federation = ['sr:read']
    mount({ hasMember: true, hasVolunteer: true })
    await screen.findByText('Service requests (as member)')
    expect(screen.queryByText(/Friendly calls/)).toBeNull()
    expect(calls().every(([op]) => op === 'getServiceRequests')).toBe(true)
  })

  it('a village grant reads through the person\'s village', async () => {
    federation = []
    byVillage = { 1: ['sr:read', 'friend:read'] }
    mount({ hasMember: true })
    await screen.findByText('Service requests (as member)')
    expect(calls()).toEqual([
      ['getServiceRequests', { memberPersonId: '5', villageId: ['1'], serviceDateStart: '2000-01-01' }],
      ['getFriends', { memberPersonId: '5', villageId: ['1'] }]
    ])
  })

  it('a grant in another village shows nothing', () => {
    federation = []
    byVillage = { 2: ['sr:read', 'friend:read'] }
    mount({ hasMember: true, hasVolunteer: true })
    expect(screen.queryByTestId('person-history')).toBeNull()
  })

  it('says None for a block with no rows', async () => {
    mount({ hasMember: true })
    const block = await screen.findByTestId('history-sr-member')
    expect(await within(block).findByText('None')).toBeInTheDocument()
  })

  it('summarizes requests by stored status and hides the person\'s own column', async () => {
    answers.srMember = [sr('1', 'Completed'), sr('2', 'Member cancelled'), sr('3', 'Completed')]
    mount({ hasMember: true })
    const block = await screen.findByTestId('history-sr-member')
    expect(await within(block).findByText('3 requests · 2 Completed · 1 Member cancelled')).toBeInTheDocument()
    const headers = within(block).getAllByRole('columnheader').map(h => h.textContent.trim())
    expect(headers).toContain('Volunteer')
    expect(headers).not.toContain('Member')
    expect(headers).not.toContain('Actions')
  })

  it('opens a request from its row', async () => {
    answers.srVolunteer = [sr('42', 'Completed', { villageId: '3' })]
    mount({ hasVolunteer: true })
    const block = await screen.findByTestId('history-sr-volunteer')
    await fireEvent.click((await within(block).findAllByText('Ride: Medical Appnt'))[0])
    expect(push).toHaveBeenCalledWith({ name: 'service-request-detail', params: { villageId: '3', id: '42' }, query: { from: 'meta' } })
  })

  it('counts a volunteer\'s multi-member report once in the summary', async () => {
    answers.friendVolunteer = [fr('9', { friendId: '9:1' }), fr('9', { friendId: '9:3' }), fr('10', { timeSpentMinutes: 30 })]
    mount({ hasVolunteer: true })
    const block = await screen.findByTestId('history-friend-volunteer')
    expect(await within(block).findByText('2 reports · 1h 30m')).toBeInTheDocument()
    const headers = within(block).getAllByRole('columnheader').map(h => h.textContent.trim())
    expect(headers).toContain('Member')
    expect(headers).not.toContain('Volunteer')
  })

  it('shows Notes only when a loaded report carries the notes key', async () => {
    answers.friendMember = [fr('1')]
    answers.friendVolunteer = [fr('2', { notes: 'Brought soup' })]
    mount({ hasMember: true, hasVolunteer: true })
    const asMember = await screen.findByTestId('history-friend-member')
    const asVolunteer = await screen.findByTestId('history-friend-volunteer')
    await within(asVolunteer).findByText('Visit Date')
    expect(within(asMember).queryByText('Notes')).toBeNull()
    expect(within(asVolunteer).getByText('Notes')).toBeInTheDocument()
    expect(within(asVolunteer).getByTestId('history-note')).toBeInTheDocument()
  })

  it('phone cards come 10 at a time, with Show more', async () => {
    answers.srVolunteer = Array.from({ length: 23 }, (_, i) => sr(String(i + 1), 'Completed', { serviceDate: `2026-01-${String(i + 1).padStart(2, '0')}` }))
    answers.friendVolunteer = Array.from({ length: 12 }, (_, i) => fr(String(100 + i)))
    mount({ hasVolunteer: true })
    const srBlock = await screen.findByTestId('history-sr-volunteer')
    await within(srBlock).findByText('23 requests · 23 Completed')
    expect(srBlock.querySelectorAll('.request-card')).toHaveLength(10)
    await fireEvent.click(within(srBlock).getByRole('button', { name: 'Show more (13 left)' }))
    expect(srBlock.querySelectorAll('.request-card')).toHaveLength(20)
    await fireEvent.click(within(srBlock).getByRole('button', { name: 'Show more (3 left)' }))
    expect(srBlock.querySelectorAll('.request-card')).toHaveLength(23)
    expect(within(srBlock).queryByTestId('cards-show-more')).toBeNull()

    const frBlock = screen.getByTestId('history-friend-volunteer')
    await within(frBlock).findByText('12 reports · 12h')
    expect(frBlock.querySelectorAll('.friend-card')).toHaveLength(10)
    await fireEvent.click(within(frBlock).getByRole('button', { name: 'Show more (2 left)' }))
    expect(frBlock.querySelectorAll('.friend-card')).toHaveLength(12)
  })

  it('tags the other person with their village when it differs from this person\'s', async () => {
    const member = (villageId, villageName) => ({ personId: '1', fullName: 'Griffin, Peter', villageId, villageName })
    const volunteer = (villageId, villageName) => ({ personId: '2', fullName: 'Swanson, Joe', villageId, villageName })
    answers.srMember = [sr('1', 'Completed', { villageId: '1', villageName: 'Quahog', volunteerVillageId: '3', volunteerVillageName: 'Edgewood' })]
    answers.srVolunteer = [
      sr('2', 'Completed', { villageId: '7', villageName: 'Warwick' }),
      sr('3', 'Completed', { villageId: '1', villageName: 'Quahog' })
    ]
    answers.friendMember = [fr('9', { member: member('1', 'Quahog'), volunteer: volunteer('3', 'Edgewood') })]
    answers.friendVolunteer = [fr('10', { member: member('7', 'Warwick'), volunteer: volunteer('1', 'Quahog') })]
    mount({ hasMember: true, hasVolunteer: true })
    // Table and phone cards both render in jsdom, so each tag appears twice.
    for (const [key, tag] of [['sr-member', 'Edgewood'], ['sr-volunteer', 'Warwick'], ['friend-member', 'Edgewood'], ['friend-volunteer', 'Warwick']]) {
      const block = await screen.findByTestId(`history-${key}`)
      expect(await within(block).findAllByText(tag)).toHaveLength(2)
    }
    expect(screen.queryByText('Quahog')).toBeNull()
  })

  describe('on a village page', () => {
    beforeEach(() => {
      federation = []
      byVillage = { 1: ['sr:read', 'friend:read'] }
    })

    it('titles the blocks without a role', async () => {
      mount({ villagePage: true, hasVolunteer: true })
      await screen.findByTestId('person-history')
      expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent))
        .toEqual(['Service requests', 'Friendly calls & visits'])
    })

    it('asks for a volunteer\'s requests in every village', async () => {
      mount({ villagePage: true, hasVolunteer: true })
      await screen.findByText('Service requests')
      expect(calls()).toEqual([
        ['getServiceRequests', { volunteerPersonId: '5', serviceDateStart: '2000-01-01' }],
        ['getFriends', { volunteerPersonId: '5', villageId: ['1'] }]
      ])
    })

    it('leaves Hub cancelled requests out of the rows and the summary', async () => {
      answers.srMember = [sr('1', 'Completed'), sr('2', 'Hub cancelled')]
      mount({ villagePage: true, hasMember: true })
      const block = await screen.findByTestId('history-sr-member')
      expect(await within(block).findByText('1 request · 1 Completed')).toBeInTheDocument()
      expect(within(block).queryByText('Hub cancelled')).toBeNull()
    })

    it('rows and cards open nothing', async () => {
      answers.srVolunteer = [sr('42', 'Completed')]
      mount({ villagePage: true, hasVolunteer: true })
      const block = await screen.findByTestId('history-sr-volunteer')
      const cells = await within(block).findAllByText('Ride: Medical Appnt')
      expect(cells).toHaveLength(2)
      for (const cell of cells) await fireEvent.click(cell)
      expect(push).not.toHaveBeenCalled()
    })
  })

  it('the Hub person page still shows Hub cancelled requests', async () => {
    answers.srMember = [sr('2', 'Hub cancelled')]
    mount({ hasMember: true })
    expect(await screen.findByText('1 request · 1 Hub cancelled')).toBeInTheDocument()
  })
})

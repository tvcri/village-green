// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { reactive } from 'vue'
import PrimeVue from 'primevue/config'
import FriendList from '../components/FriendList.vue'
import { getFriends } from '../api/friendApi.js'

const routeParams = reactive({ villageId: '1' })
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), afterEach: () => () => {} }),
  useRoute: () => ({ params: routeParams })
}))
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

// RouterLink is stubbed to an anchor carrying its target, so a test can read
// where a name links without a real router.
const RouterLinkStub = { props: ['to'], template: '<a class="router-link" :data-to="JSON.stringify(to)"><slot /></a>' }
const mount = () => render(FriendList, { global: { plugins: [PrimeVue], directives: { tooltip: {} }, stubs: { RouterLink: RouterLinkStub } } })

const daysAgo = (n) => {
  const d = new Date(); d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

beforeEach(() => {
  getFriends.mockClear()
  routeParams.villageId = '1'
  // A user holding the read permissions on Quahog (village 1) only.
  globalThis.VG = { curUser: {
    permissions: { federation: [], byVillage: { 1: ['friend:read', 'member:read', 'volunteer:read'] } },
    grants: { 1: {} }, federationGrants: []
  } }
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

describe('FriendList — person links', () => {
  it('links names to the person pages in their own village', async () => {
    mount()
    const link = (await screen.findAllByText('Griffin, Peter'))[0].closest('a')
    expect(JSON.parse(link.dataset.to)).toEqual({ name: 'member-detail', params: { villageId: '1', personId: '10' } })
    const vol = (await screen.findAllByText('Swanson, Joe'))[0].closest('a')
    expect(JSON.parse(vol.dataset.to)).toEqual({ name: 'volunteer-detail', params: { villageId: '1', personId: '20' } })
  })

  it('leaves a name from a village the user cannot read as plain text', async () => {
    getFriends.mockResolvedValueOnce([
      { friendId: 'x', submissionId: 's9', visitDate: '2026-11-22', contactType: 'Phone', activityTypes: [], timeSpentMinutes: 20,
        member: { personId: '10', fullName: 'Griffin, Peter', villageId: '1', villageName: 'Quahog' },
        volunteer: { personId: '40', fullName: 'Marsh, Obed', villageId: '2', villageName: 'Innsmouth' } }
    ])
    mount()
    const names = await screen.findAllByText('Marsh, Obed')
    expect(names.every(n => !n.closest('a'))).toBe(true)
    expect((await screen.findAllByText('Griffin, Peter'))[0].closest('a')).not.toBeNull()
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

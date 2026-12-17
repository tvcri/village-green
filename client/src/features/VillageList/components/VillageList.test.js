// @vitest-environment jsdom
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'
import VillageList from './VillageList.vue'

const routerPush = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush })
}))

const currentUser = vi.hoisted(() => ({ value: { user: null, hasFederationAccess: false } }))
vi.mock('../../../shared/composables/useCurrentUser.js', () => ({
  useCurrentUser: () => ({
    user: { value: currentUser.value.user },
    hasFederationAccess: { value: currentUser.value.hasFederationAccess }
  })
}))

const getVillages = vi.hoisted(() => vi.fn())
vi.mock('../api/villageApi.js', () => ({ getVillages }))

const village = (villageId, name, personCounts, srStatusCounts) => ({
  villageId, name, personCounts, srStatusCounts
})

const renderList = () => render(VillageList, { global: { plugins: [PrimeVue], directives: { tooltip: Tooltip } } })

beforeEach(() => {
  routerPush.mockClear()
  currentUser.value = { user: null, hasFederationAccess: false }
  getVillages.mockReset()
  getVillages.mockResolvedValue([])
})
afterEach(() => cleanup())

describe('VillageList', () => {
  it('renders a card per village with both-inclusive counts', async () => {
    getVillages.mockResolvedValue([village('1', 'Aquidneck Island', { member: 10, volunteer: 4, both: 3 }, { open: 2, confirmed: 1 })])
    renderList()

    await waitFor(() => expect(screen.getByText('Aquidneck Island')).toBeInTheDocument())
    // members 10+3, volunteers 4+3, total 17 — the figures the lib computes.
    expect(screen.getByText('13')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('17')).toBeInTheDocument()
  })

  it('explains the total on hover, on village cards and the Hub card', async () => {
    currentUser.value = { user: {}, hasFederationAccess: true }
    getVillages.mockResolvedValue([
      village('1', 'One', { member: 10, volunteer: 4, both: 3 }, { open: 0, confirmed: 0 }),
      village('2', 'Two', { member: 1, volunteer: 1, both: 0 }, { open: 0, confirmed: 0 })
    ])
    renderList()

    for (const [name, total] of [['One', 17], ['Hub', 19]]) {
      const card = (await screen.findByText(name)).closest('.village-card')
      const text = `${total} total participants. Someone who is both a member and a volunteer is counted once here.`
      const badge = card.querySelector('.name-band-total')
      expect(badge).toHaveAttribute('aria-label', text)
      await fireEvent.mouseEnter(badge)
      expect(await screen.findByText(text)).toBeInTheDocument()
      await fireEvent.mouseLeave(badge)
    }
  })

  it('navigates to the village on click', async () => {
    getVillages.mockResolvedValue([village('42', 'Quahog', { member: 1, volunteer: 1, both: 0 }, { open: 0, confirmed: 0 })])
    renderList()

    const card = await screen.findByText('Quahog')
    card.closest('.village-card').click()
    expect(routerPush).toHaveBeenCalledWith({ name: 'village-detail', params: { villageId: '42' } })
  })

  it('shows dashes for a village with no people', async () => {
    // What the API sends: no row to group, so null; SUM over no requests, so nulls.
    getVillages.mockResolvedValue([village('1', 'Empty Village', null, { open: null, confirmed: null })])
    const { container } = renderList()

    await waitFor(() => expect(screen.getByText('Empty Village')).toBeInTheDocument())
    const texts = (selector) => [...container.querySelectorAll(selector)].map(e => e.textContent)
    expect(texts('.people-value')).toEqual(['–', '–'])
    expect(texts('.request-value')).toEqual(['–', '–'])
    const badge = container.querySelector('.name-band-total')
    expect(badge.textContent).toBe('–')
    expect(badge).toHaveAttribute('aria-label', 'No members or volunteers yet.')
  })

  it('keeps zeros for a village that has people but no requests', async () => {
    getVillages.mockResolvedValue([village('1', 'Quiet Village', { member: 5, volunteer: 0, both: 0 }, { open: null, confirmed: null })])
    const { container } = renderList()

    await waitFor(() => expect(screen.getByText('Quiet Village')).toBeInTheDocument())
    expect([...container.querySelectorAll('.people-value')].map(e => e.textContent)).toEqual(['5', '0'])
    expect([...container.querySelectorAll('.request-value')].map(e => e.textContent)).toEqual(['0', '0'])
  })

  it('shows an inline message, not a crash, when access is denied', async () => {
    // getHttpStatus reads err.status directly — not an axios-style err.response.
    getVillages.mockRejectedValue({ status: 403 })
    renderList()

    await waitFor(() =>
      expect(screen.getByText(/don.t have access to any villages yet/i)).toBeInTheDocument()
    )
  })

  it('reports an empty roster', async () => {
    getVillages.mockResolvedValue([])
    renderList()
    await waitFor(() => expect(screen.getByText('No villages found')).toBeInTheDocument())
  })

  describe('Hub card', () => {
    const twoVillages = [
      village('1', 'One', { member: 4, volunteer: 1, both: 2 }, { open: 3, confirmed: 1 }),
      village('2', 'Two', { member: 3, volunteer: 2, both: 1 }, { open: 4, confirmed: 2 })
    ]

    it('aggregates every village when the user has federation access', async () => {
      currentUser.value = { user: {}, hasFederationAccess: true }
      getVillages.mockResolvedValue(twoVillages)
      renderList()

      await waitFor(() => expect(screen.getByText('Hub')).toBeInTheDocument())
      // Scope to the Meta card: its figures collide with the per-village ones
      // (village Two's total is also 6), so a document-wide query is ambiguous.
      const meta = screen.getByText('Hub').closest('.village-card')
      // members 7+3, volunteers 3+3, total 13; requests 7 open / 3 confirmed.
      expect(meta.querySelector('.name-band-total').textContent).toContain('13')
      const values = [...meta.querySelectorAll('.people-value')].map(e => e.textContent)
      expect(values).toEqual(['10', '6'])
      const requests = [...meta.querySelectorAll('.request-value')].map(e => e.textContent)
      expect(requests).toEqual(['7', '3'])
    })

    it('stays hidden without federation access', async () => {
      currentUser.value = { user: {}, hasFederationAccess: false }
      getVillages.mockResolvedValue(twoVillages)
      renderList()

      await waitFor(() => expect(screen.getByText('One')).toBeInTheDocument())
      expect(screen.queryByText('Hub')).toBeNull()
    })

    it('stays hidden for a lone village, which is already its own total', async () => {
      currentUser.value = { user: {}, hasFederationAccess: true }
      getVillages.mockResolvedValue([twoVillages[0]])
      renderList()

      await waitFor(() => expect(screen.getByText('One')).toBeInTheDocument())
      expect(screen.queryByText('Hub')).toBeNull()
    })
  })

  describe('Volunteer Self Signup card', () => {
    it('appears for a user holding a volunteer record', async () => {
      currentUser.value = { user: { volunteers: [{ volunteerId: 1 }] }, hasFederationAccess: false }
      // Needs a non-empty roster: the card lives in the v-else grid, which the
      // empty-state branch pre-empts.
      getVillages.mockResolvedValue([village('1', 'One', undefined, undefined)])
      renderList()

      await waitFor(() => expect(screen.getByText('Volunteer Self Signup')).toBeInTheDocument())
    })

    it('stays hidden for a non-volunteer', async () => {
      currentUser.value = { user: { volunteers: [] }, hasFederationAccess: false }
      getVillages.mockResolvedValue([village('1', 'One', undefined, undefined)])
      renderList()

      await waitFor(() => expect(screen.getByText('One')).toBeInTheDocument())
      expect(screen.queryByText('Volunteer Self Signup')).toBeNull()
    })
  })
})

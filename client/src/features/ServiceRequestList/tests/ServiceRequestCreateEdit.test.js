// @vitest-environment jsdom
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import PrimeVue from 'primevue/config'
import ServiceRequestCreateEdit from '../components/ServiceRequestCreateEdit.vue'
import { PAUSE_WORDING } from '../../../shared/lib/volunteerPause.js'

const routeParams = { value: {} }
// Shared spy (vi.hoisted, same reasoning as toastAdd below) so tests can
// assert on navigation the component triggers (or, for Unmatched, does not).
const routerPush = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush, afterEach: () => () => {} }),
  useRoute: () => ({ params: routeParams.value })
}))
// One shared spy across mounts so tests can assert on what the component
// actually told the user (useToast: () => ({ add: vi.fn() }) would hand back a
// fresh, uninspectable fn on every call).
const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: toastAdd }) }))
const confirmRequire = vi.hoisted(() => vi.fn())
vi.mock('primevue/useconfirm', () => ({ useConfirm: () => ({ require: confirmRequire }) }))
vi.mock('../../../shared/composables/useRequirePermission.js', () => ({
  useRequirePermission: () => {}
}))
vi.mock('../../PersonList/api/personApi.js', () => ({
  getPerson: vi.fn().mockResolvedValue({
    address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100'
  }),
  // Reused on member-select to geocode the home for the lookup's bias circle.
  geocodeTown: vi.fn().mockResolvedValue({ town: 'Springfield', latitude: 38.77, longitude: -77.19 })
}))
vi.mock('../api/serviceRequestApi.js', () => ({
  getServiceRequest: vi.fn().mockResolvedValue(null),
  createServiceRequest: vi.fn().mockResolvedValue({ serviceRequestId: 1 }),
  updateServiceRequest: vi.fn().mockResolvedValue({ serviceRequestId: 1 }),
  searchPlaces: vi.fn().mockResolvedValue({ places: [] })
}))
vi.mock('../../VillageList/api/villageApi.js', () => ({
  getVillages: vi.fn().mockResolvedValue([{ villageId: '1', name: 'V1' }])
}))
vi.mock('../../MemberList/api/memberApi.js', () => ({
  getVillageMembers: vi.fn().mockResolvedValue([
    { personId: '7', personFullName: 'Mabel Member' }
  ])
}))
vi.mock('../../VolunteerList/api/volunteerApi.js', () => ({
  getVillageVolunteers: vi.fn().mockResolvedValue([]),
  getVolunteers: vi.fn().mockResolvedValue([])
}))
vi.mock('../../../shared/api/apiClient.js', () => ({
  apiCall: vi.fn().mockResolvedValue({ serviceRequestId: 1, requestNumber: 1 }),
  isPrivacyAckError: () => false
}))

beforeEach(() => {
  // jsdom has no matchMedia; PrimeVue Select uses it on mount.
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {}
  })
})

afterEach(() => {
  // Unmount between tests so screen queries don't see a prior test's DOM
  // (e.g. a Ride render's "Starting Location" leaking into an Errand assertion).
  cleanup()
  vi.clearAllMocks()
  routeParams.value = {}
})

const globalOpts = {
  plugins: [PrimeVue],
  // PrimeVue components reference a `tooltip` directive that isn't registered
  // when we mount the SFC in isolation.
  directives: { tooltip: {}, Tooltip: {} }
}

// Render and capture the component's setup state so tests can assert on and
// drive reactive script-setup bindings (form, selectedMember, helpers).
async function mountAndExpose () {
  let setupState = null
  render(ServiceRequestCreateEdit, {
    global: {
      ...globalOpts,
      mixins: [{
        created () {
          // The SFC under test is the VTU root's only child; grab its setup state.
          if (this.$options.name === 'ServiceRequestCreateEdit') {
            setupState = this.$.setupState
          }
        }
      }]
    }
  })
  await waitFor(() => expect(setupState).not.toBeNull())
  return setupState
}

// Mounts in edit mode with a stored request. `mountAndExpose` always mounts in
// create mode, because edit mode is driven by route.params.id.
async function mountEditAndExpose (request) {
  const { getServiceRequest } = await import('../api/serviceRequestApi.js')
  getServiceRequest.mockResolvedValue(request)
  routeParams.value = { id: String(request.serviceRequestId) }
  const vm = await mountAndExpose()
  await waitFor(() => expect(vm.existingRequest).toBeTruthy())
  return vm
}

describe('ServiceRequestCreateEdit start section', () => {
  it('renders a Starting Location section header when location fields are shown', async () => {
    const vm = await mountAndExpose()
    // Location sections (Starting Location/Destination) only render once a
    // member is chosen (village + member gate) AND a located service is picked.
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Ride: Medical'
    await waitFor(() => {
      const headers = screen.getAllByText(/^Starting Location$/i)
      expect(headers.length).toBeGreaterThan(0)
    })
  })

  it('hides Starting Location for an Errand but shows Destination', async () => {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Errand: Shopping'
    await waitFor(() => {
      expect(screen.getAllByText(/^Destination$/).length).toBeGreaterThan(0)
    })
    expect(screen.queryAllByText(/^Starting Location$/).length).toBe(0)
  })

  it('hides "Use member\'s home" on the Destination for an Errand', async () => {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Errand: Shopping'
    await waitFor(() => {
      expect(screen.getAllByText(/^Destination$/).length).toBeGreaterThan(0)
    })
    // An Errand's destination is a shop, not the member's house — so the
    // home-fill helper stays Rides-only. Clear fields is NOT gated: the
    // lookup can populate the fields for an Errand, so it must be undoable.
    expect(document.querySelectorAll('.use-home-btn').length).toBe(0)
  })

  // An Errand has a destination but no starting location, and no home-fill
  // helper. The lookup is about the destination, not the ride, so it belongs
  // here too — it was gated on isRideService by mistake.
  it('offers the destination lookup for an Errand', async () => {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Errand: Shopping'
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Look up destination' })).toBeTruthy()
    })
    // Still no starting-location lookup: an Errand has no start leg.
    expect(screen.queryByRole('button', { name: 'Look up starting location' })).toBeNull()
    // The home-fill helper stays hidden, as before.
    expect(document.querySelectorAll('.use-home-btn').length).toBe(0)
    // But Clear fields is offered: a lookup that can fill must be undoable.
    expect(screen.getByRole('button', { name: 'Clear destination' })).toBeTruthy()
  })

  it('shows a "Use member\'s home" button for a Ride destination', async () => {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Ride: Medical Appnt'
    await waitFor(() => {
      // Ride renders both Start and Destination use-home buttons.
      expect(document.querySelectorAll('.use-home-btn').length).toBe(2)
    })
  })

  it('shows a "Look up…" button for a Ride destination', async () => {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Ride: Medical Appnt'
    // Accessible name is the aria-label, per the sibling "Clear fields" /
    // "Clear destination" convention.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Look up destination' })).toBeTruthy())
  })

  it('shows a "Look up…" button for the Ride starting location too', async () => {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Ride: Medical Appnt'
    // One per leg: Starting Location and Destination.
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Look up destination' })).toHaveLength(1))
    expect(screen.getAllByRole('button', { name: 'Look up starting location' })).toHaveLength(1)
  })

  it('applying a looked-up place fills the start fields and clears start phone', async () => {
    const vm = await mountAndExpose()
    vm.form.startPhone = '401-555-0199'
    vm.applyPlaceToStart({
      placeId: 'p1',
      name: 'Newport Hospital',
      formattedAddress: '20 Powel Ave, Newport, RI 02840, USA',
      address: '20 Powel Avenue',
      city: 'Newport',
      state: 'RI',
      zip: '02840'
    })
    expect(vm.form.start).toBe('Newport Hospital')
    expect(vm.form.startAddress).toBe('20 Powel Avenue')
    expect(vm.form.startCity).toBe('Newport')
    expect(vm.form.startState).toBe('RI')
    expect(vm.form.startZip).toBe('02840')
    expect(vm.form.startPhone).toBe('')
  })

  it('applying a looked-up place fills the destination fields and clears phone', async () => {
    const vm = await mountAndExpose()
    vm.form.destinations[0].phone = '401-555-0100'
    vm.applyPlaceToDestination({
      placeId: 'ChIJuxtkRqxR5IkRgn0NsxVSiws',
      name: 'Serra Physical Therapy',
      formattedAddress: '60 Bay Spring Ave A2, Barrington, RI 02806, USA',
      address: '60 Bay Spring Avenue, Suite A2',
      city: 'Barrington',
      state: 'RI',
      zip: '02806'
    })
    const block = vm.form.destinations[0]
    expect(block.destination).toBe('Serra Physical Therapy')
    expect(block.address).toBe('60 Bay Spring Avenue, Suite A2')
    expect(block.city).toBe('Barrington')
    expect(block.state).toBe('RI')
    expect(block.zip).toBe('02806')
    expect(block.phone).toBe('')
  })

  // The sequence that made this matter: "Use member's home" fills all six
  // fields including the member's home phone, then a lookup replaces the place.
  // Leaving the phone behind put the member's home number on a hospital, shown
  // as a tel: link on the detail view. Google's number is not substituted —
  // it sits behind the Enterprise field mask we chose not to buy — so the
  // field is emptied for the coordinator to fill if they want it.
  it('does not leave the member home phone on a looked-up place', async () => {
    const vm = await mountAndExpose()
    vm.selectedMemberHome = {
      address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100'
    }
    vm.applyMemberHomeToDestination(0)
    expect(vm.form.destinations[0].phone).toBe('555-0100')
    vm.applyPlaceToDestination({
      placeId: 'p2', name: 'Newport Hospital', address: '20 Powel Avenue',
      city: 'Newport', state: 'RI', zip: '02840'
    })
    expect(vm.form.destinations[0].destination).toBe('Newport Hospital')
    expect(vm.form.destinations[0].phone).toBe('')

    vm.applyMemberHomeToStart()
    expect(vm.form.startPhone).toBe('555-0100')
    vm.applyPlaceToStart({
      placeId: 'p3', name: 'Newport Hospital', address: '20 Powel Avenue',
      city: 'Newport', state: 'RI', zip: '02840'
    })
    expect(vm.form.startPhone).toBe('')
  })

  it('auto-populates Start from member home when a Ride is selected and Start is empty', async () => {
    const vm = await mountAndExpose()
    const { getPerson } = await import('../../PersonList/api/personApi.js')

    vm.form.villageId = '1'
    vm.form.memberPersonId = '7'
    vm.selectedMember = { label: 'Mabel Member', value: '7' }
    await waitFor(() => expect(getPerson).toHaveBeenCalledWith('7', ['member']))
    // No Ride yet -> Start stays empty.
    expect(vm.form.startAddress).toBe('')

    vm.form.serviceName = 'Ride: Medical Appnt'
    await waitFor(() => expect(vm.form.startAddress).toBe('1 Home St'))
    expect(vm.form.startCity).toBe('Springfield')
    expect(vm.form.startZip).toBe('22150')
  })

  // The address fields are COPIES — applyMemberHomeTo* writes values into the
  // form — so nulling selectedMemberHome leaves them untouched. They used to
  // survive a member change and be submitted against the new member.
  describe('member-derived addresses follow the member', () => {
    const OTHER_HOME = {
      address: '99 Other Rd', city: 'Newport', state: 'RI', zip: '02840', phone: '555-0199'
    }

    it('clears the start address when the member is cleared', async () => {
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      vm.form.serviceName = 'Ride: Medical Appnt'
      await waitFor(() => expect(vm.form.startAddress).toBe('1 Home St'))

      vm.selectedMember = null
      await waitFor(() => expect(vm.form.startAddress).toBe(''))
      expect(vm.form.start).toBe('')
      expect(vm.form.startCity).toBe('')
      expect(vm.form.startZip).toBe('')
    })

    // The bug as reported: the stale address made startIsEmpty false, so the
    // refill guard declined to run and the FIRST member's home stayed on the
    // form under the second member's name.
    it('replaces the start address when a different member is chosen', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      vm.form.serviceName = 'Ride: Medical Appnt'
      await waitFor(() => expect(vm.form.startAddress).toBe('1 Home St'))

      getPerson.mockResolvedValueOnce(OTHER_HOME)
      vm.selectedMember = { label: 'Other Member', value: '8' }
      await waitFor(() => expect(vm.form.startAddress).toBe('99 Other Rd'))
      expect(vm.form.startCity).toBe('Newport')
      expect(vm.form.startZip).toBe('02840')
    })

    it('clears the start address when the village changes', async () => {
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      vm.form.serviceName = 'Ride: Medical Appnt'
      await waitFor(() => expect(vm.form.startAddress).toBe('1 Home St'))

      vm.form.villageId = '2'
      await waitFor(() => expect(vm.form.startAddress).toBe(''))
      expect(vm.selectedMember).toBeNull()
    })

    // A destination the coordinator typed or looked up has nothing to do with
    // which member is travelling. Clearing it would destroy real work.
    it('keeps a real destination when the member changes', async () => {
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      vm.form.serviceName = 'Ride: Medical Appnt'
      await waitFor(() => expect(vm.form.startAddress).toBe('1 Home St'))

      vm.form.destinations[0] = {
        ...vm.form.destinations[0],
        destination: 'Newport Hospital',
        address: '11 Friendship St',
        city: 'Newport',
        zip: '02840'
      }

      vm.selectedMember = null
      await waitFor(() => expect(vm.form.startAddress).toBe(''))
      // Untouched: it was never the member's home.
      expect(vm.form.destinations[0].destination).toBe('Newport Hospital')
      expect(vm.form.destinations[0].address).toBe('11 Friendship St')
    })

    // ...but a destination holding the member's home (the "Use member's home"
    // return-trip case) is member-derived and must go with them.
    it('clears a destination that holds the outgoing member home', async () => {
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      vm.form.serviceName = 'Ride: Medical Appnt'
      await waitFor(() => expect(vm.selectedMemberHome?.address).toBe('1 Home St'))
      vm.applyMemberHomeToDestination(0)
      await waitFor(() => expect(vm.form.destinations[0].address).toBe('1 Home St'))

      vm.selectedMember = null
      await waitFor(() => expect(vm.form.destinations[0].address).toBe(''))
      expect(vm.form.destinations[0].destination).toBe('')
    })
  })

  // The destination lookup ranks results near the member. The coordinates come
  // from geocoding the member's home on select — nothing is persisted — and the
  // geocode overlaps with the coordinator choosing a service and a date, so it
  // costs the search itself no latency.
  describe('member coordinates for the lookup bias', () => {
    it('geocodes the member home on select and hands it to the lookup', async () => {
      const { geocodeTown } = await import('../../PersonList/api/personApi.js')
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(geocodeTown).toHaveBeenCalledWith({
        street: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150'
      }))
      await waitFor(() => expect(vm.selectedMemberCoords).toEqual({ latitude: 38.77, longitude: -77.19 }))
      expect(vm.memberCoordsStatus).toBe('ok')
    })

    // Null, not a partial object: the dialog and the API both read absence as
    // "fall back to the statewide circle".
    it('leaves the coordinates null when the address does not geocode', async () => {
      const { geocodeTown } = await import('../../PersonList/api/personApi.js')
      geocodeTown.mockResolvedValueOnce({ town: null, latitude: null, longitude: null })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.memberCoordsStatus).toBe('failed'))
      expect(vm.selectedMemberCoords).toBeNull()
    })

    it('survives a geocode failure without disturbing the rest of the form', async () => {
      const { geocodeTown } = await import('../../PersonList/api/personApi.js')
      geocodeTown.mockRejectedValueOnce(new Error('network'))
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      // The home address still loaded — the geocode is a side errand.
      await waitFor(() => expect(vm.selectedMemberHome?.address).toBe('1 Home St'))
      await waitFor(() => expect(vm.memberCoordsStatus).toBe('failed'))
      expect(vm.selectedMemberCoords).toBeNull()
    })

    // A member with no address on file has nothing to geocode; skip the call
    // rather than sending Census an empty query.
    it('does not geocode a member with no usable address', async () => {
      const { getPerson, geocodeTown } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValueOnce({ address: '', city: '', state: '', zip: '', phone: '' })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.memberCoordsStatus).toBe('failed'))
      // Settled, not pending: there is nothing to wait for, so the dialog can
      // disable the option immediately rather than offering it optimistically.
      expect(geocodeTown).not.toHaveBeenCalled()
      expect(vm.selectedMemberCoords).toBeNull()
    })

    // Coordinates from a previously-selected member must never centre the
    // circle on the wrong home.
    it('clears the coordinates when the member is deselected', async () => {
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.selectedMemberCoords).toBeTruthy())
      vm.selectedMember = null
      await waitFor(() => expect(vm.selectedMemberCoords).toBeNull())
      expect(vm.memberCoordsStatus).toBe('idle')
    })

    // The window this is all about: between member-select and the geocode
    // landing, the option stays offered rather than flickering disabled.
    it('reports pending while the geocode is in flight', async () => {
      const { geocodeTown } = await import('../../PersonList/api/personApi.js')
      let release
      geocodeTown.mockReturnValueOnce(new Promise((r) => { release = r }))
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.memberCoordsStatus).toBe('pending'))
      release({ town: 'Springfield', latitude: 38.77, longitude: -77.19 })
      await waitFor(() => expect(vm.memberCoordsStatus).toBe('ok'))
    })

    // The person fetch failing means loadMemberCoords never runs. Left at
    // 'idle' the dialog would read that as "still coming" and keep offering a
    // centre that is never going to arrive.
    it('settles the status when the person fetch itself fails', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockRejectedValueOnce(new Error('network'))
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.memberCoordsStatus).toBe('failed'))
      expect(vm.selectedMemberCoords).toBeNull()
    })
  })

  // Service Coordinator Notes (member.scNotes): rendered only
  // when the selected member actually has them. The panel has no empty state by
  // design, so absence must render nothing.
  describe('service coordinator notes', () => {
    it('renders the panel when the member has sc notes', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValueOnce({
        address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100',
        member: { scNotes: "Call her daughter Jo-Ann, not the member." }
      })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }

      await waitFor(() => {
        expect(document.querySelector('[data-testid="sc-notes"]')).not.toBeNull()
      })
      expect(document.querySelector('[data-testid="sc-notes"]').textContent)
        .toContain('Call her daughter Jo-Ann')
      // The selection must fetch exactly once; a second fetch would overwrite
      // the notes with a response that has no `member` projection.
      expect(getPerson).toHaveBeenCalledTimes(1)
    })

    it('labels the panel Service Coordinator Notes, not the column name', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValueOnce({
        address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100',
        member: { scNotes: 'Call her daughter Jo-Ann, not the member.' }
      })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }

      const toggle = await waitFor(() => {
        const el = document.querySelector('[data-testid="sc-notes-toggle"]')
        expect(el).not.toBeNull()
        return el
      })
      expect(toggle.textContent).toContain('Service Coordinator Notes')
      // "Confidential" is a badge beside the heading, not part of the name:
      // the title element itself must not have been renamed back.
      expect(toggle.querySelector('.sc-notes-title').firstChild.textContent.trim())
        .toBe('Service Coordinator Notes')
      expect(toggle.querySelector('.sc-notes-badge').textContent.trim())
        .toBe('Confidential')
    })

    it('renders nothing when the member has no sc notes', async () => {
      // Default mock returns no `member` key at all.
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }

      await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())
      await new Promise((r) => setTimeout(r, 0))
      expect(vm.selectedMemberScNotes).toBe('')
      expect(document.querySelector('[data-testid="sc-notes"]')).toBeNull()
    })

    it('renders nothing for whitespace-only notes', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValueOnce({
        address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100',
        member: { scNotes: '   \n  ' }
      })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }

      await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())
      await new Promise((r) => setTimeout(r, 0))
      expect(vm.selectedMemberScNotes).toBe('')
      expect(document.querySelector('[data-testid="sc-notes"]')).toBeNull()
    })

    it('collapses and re-expands the panel from the header toggle', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValueOnce({
        address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100',
        member: { scNotes: 'Call her daughter Jo-Ann, not the member.' }
      })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }

      const toggle = await waitFor(() => {
        const el = document.querySelector('[data-testid="sc-notes-toggle"]')
        expect(el).not.toBeNull()
        return el
      })
      // Starts collapsed: the bar is visible, the note text is not.
      expect(vm.scNotesCollapsed).toBe(true)
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(document.querySelector('[data-testid="sc-notes"]')).not.toBeNull()
      // v-show hides the body rather than unmounting it.
      expect(document.querySelector('[data-testid="sc-notes-body"]').style.display)
        .toBe('none')

      toggle.click()
      await waitFor(() => expect(vm.scNotesCollapsed).toBe(false))
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(document.querySelector('[data-testid="sc-notes-body"]').style.display)
        .not.toBe('none')

      toggle.click()
      await waitFor(() => expect(vm.scNotesCollapsed).toBe(true))
      expect(document.querySelector('[data-testid="sc-notes-body"]').style.display)
        .toBe('none')
    })

    it('re-collapses when a different member is selected', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValue({
        address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100',
        member: { scNotes: 'Check for a duplicate request first.' }
      })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.selectedMemberScNotes).toContain('duplicate'))

      vm.scNotesCollapsed = false
      await waitFor(() => expect(vm.scNotesCollapsed).toBe(false))

      // A different member must not inherit the previous member's expansion —
      // one member's notes must never be on screen under another member's name.
      vm.selectedMember = { label: 'Other Member', value: '8' }
      await waitFor(() => expect(vm.scNotesCollapsed).toBe(true))
    })

    it('clears the notes when the member is deselected', async () => {
      const { getPerson } = await import('../../PersonList/api/personApi.js')
      getPerson.mockResolvedValueOnce({
        address: '1 Home St', city: 'Springfield', state: 'VA', zip: '22150', phone: '555-0100',
        member: { scNotes: 'Check for a duplicate request first.' }
      })
      const vm = await mountAndExpose()
      vm.form.villageId = '1'
      vm.selectedMember = { label: 'Mabel Member', value: '7' }
      await waitFor(() => expect(vm.selectedMemberScNotes).toContain('duplicate'))

      vm.selectedMember = null
      await waitFor(() => expect(vm.selectedMemberScNotes).toBe(''))
      expect(document.querySelector('[data-testid="sc-notes"]')).toBeNull()
    })
  })

  it('does not clobber a non-empty Start when a member is selected', async () => {
    const vm = await mountAndExpose()
    vm.form.startAddress = '99 Prefilled Ave'
    vm.selectedMember = { label: 'Mabel Member', value: '7' }
    await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())
    // Let the loadMemberHome().then() microtask settle before asserting.
    await new Promise((r) => setTimeout(r, 0))
    expect(vm.form.startAddress).toBe('99 Prefilled Ave')
  })

  it('clearStart empties the start name and all five address fields', async () => {
    const vm = await mountAndExpose()
    vm.form.start = 'Trader Joes'
    vm.form.startAddress = 'a'
    vm.form.startCity = 'b'
    vm.form.startState = 'VA'
    vm.form.startZip = '00000'
    vm.form.startPhone = '555'
    vm.clearStart()
    expect(vm.form.start).toBe('')
    expect(vm.form.startAddress).toBe('')
    expect(vm.form.startCity).toBe('')
    expect(vm.form.startState).toBe('')
    expect(vm.form.startZip).toBe('')
    expect(vm.form.startPhone).toBe('')
  })

  it('does not populate Start for a non-Ride (Errand) service', async () => {
    const vm = await mountAndExpose()
    vm.selectedMember = { label: 'Mabel Member', value: '7' }
    await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())
    vm.form.serviceName = 'Errand: Shopping'
    await new Promise((r) => setTimeout(r, 0))
    expect(vm.form.startAddress).toBe('')
    expect(vm.form.start).toBe('')
  })

  it('clears Start when switching from a Ride to a non-Ride', async () => {
    const vm = await mountAndExpose()
    vm.selectedMember = { label: 'Mabel Member', value: '7' }
    await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())
    vm.form.serviceName = 'Ride: Medical Appnt'
    await waitFor(() => expect(vm.form.startAddress).toBe('1 Home St'))
    vm.form.serviceName = 'Errand: Shopping'
    await waitFor(() => expect(vm.form.startAddress).toBe(''))
    expect(vm.form.start).toBe('')
  })

  it('fill-from-home writes the "Member\'s Home" name label into each leg', async () => {
    const vm = await mountAndExpose()
    // Load the member's home first.
    vm.selectedMember = { label: 'Mabel Member', value: '7' }
    await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())

    // Start fills only once a Ride is chosen; the name label is included.
    vm.form.serviceName = 'Ride: Medical Appnt'
    await waitFor(() => expect(vm.form.start).toBe("Member's Home"))

    // Explicit destination fill writes the name so the required field is set.
    vm.applyMemberHomeToDestination(0)
    expect(vm.form.destinations[0].destination).toBe("Member's Home")
    expect(vm.form.destinations[0].address).toBe('1 Home St')
  })

  // Regression: a One Way trip carrying a stale apptTime (left over from Round
  // Trip) must not fail time-ordering validation — Arrive/Return are
  // Round-Trip-only. Bug reported: "Arrival time must be after start time" on a
  // valid One Way (start 2pm, finish 2:45pm).
  it('One Way with a stale early apptTime still passes time-ordering', async () => {
    const vm = await mountAndExpose()
    vm.form.transportationType = 'One Way'
    vm.form.startTime = 840   // 14:00
    vm.form.finishTime = 885  // 14:45
    vm.form.apptTime = 0      // stale 00:00, <= startTime — would falsely fail if not gated
    await waitFor(() => expect(unref(vm.timeOutOfOrder)).toBeNull())
  })

  it('switching Round Trip -> One Way clears Arrive and Return', async () => {
    const vm = await mountAndExpose()
    vm.form.transportationType = 'Round Trip'
    vm.form.apptTime = 600
    vm.form.returnTime = 660
    vm.form.transportationType = 'One Way'
    await waitFor(() => {
      expect(vm.form.apptTime).toBeNull()
      expect(vm.form.returnTime).toBeNull()
    })
  })
})

// The OAS rejects {status: Completed, notify: true} outright, so the primary
// save action must neither promise nor send a notification once the resolved
// status is Completed.
describe('the primary save action never notifies when the status is Completed', () => {
  const baseRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Member cancelled', volunteerPersonId: null
  }

  // Attaching a volunteer no longer completes a cancelled request as of this
  // task (#27233) — the status droplist (Task 2) is the only way to reach
  // Completed from a cancelled request, so the derivation this block used to
  // exercise that way is gone. The guarantee itself (never notify once the
  // resolved status is Completed) is still asserted below via a request that
  // arrives at Completed by already being Completed.
  it('relabels an already-Completed request, which notified and 400d before', async () => {
    await mountEditAndExpose({ ...baseRequest, status: 'Completed', volunteerPersonId: '9' })

    await waitFor(() => expect(screen.getByText('Save')).toBeTruthy())
    expect(screen.queryByText('Save and Notify')).toBeNull()
  })

  it('submits notify:false for an already-Completed request', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    apiCall.mockResolvedValue({ serviceRequestId: 1, requestNumber: 1 })
    const vm = await mountEditAndExpose({ ...baseRequest, status: 'Completed', volunteerPersonId: '9' })

    await vm.handleSubmit(unref(vm.notifyOnPrimarySave))
    await waitFor(() => expect(apiCall).toHaveBeenCalled())
    const [operationId, , payload] = apiCall.mock.calls.at(-1)
    expect(operationId).toBe('patchServiceRequest')
    expect(payload.status).toBe('Completed')
    expect(payload.notify).toBe(false)
  })

  // Saving an edit to an already-cancelled request announces nothing: the
  // cancelled event belongs to the act of cancelling, which doCancelRequest
  // sends. Offering "Save and Notify" here promised a message that describes
  // no event.
  it.each(['Member cancelled', 'Volunteer cancelled', 'Hub cancelled'])(
    'offers a plain Save on an already-%s request',
    async (status) => {
      await mountEditAndExpose({ ...baseRequest, status })

      await waitFor(() => expect(screen.getByText('Save')).toBeTruthy())
      expect(screen.queryByText('Save and Notify')).toBeNull()
      expect(screen.queryByText('Save only')).toBeNull()
    }
  )

  it('submits notify:false when saving an edit to a cancelled request', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    apiCall.mockResolvedValue({ serviceRequestId: 1, requestNumber: 1 })
    const vm = await mountEditAndExpose(baseRequest)

    await vm.handleSubmit(unref(vm.notifyOnPrimarySave))
    await waitFor(() => expect(apiCall).toHaveBeenCalled())
    const [, , payload] = apiCall.mock.calls.at(-1)
    expect(payload.status).toBe('Member cancelled')
    expect(payload.notify).toBe(false)
  })

  it('still offers Save and Notify on an Open request', async () => {
    await mountEditAndExpose({ ...baseRequest, status: 'Open' })

    await waitFor(() => expect(screen.getByText('Save and Notify')).toBeTruthy())
  })
})

describe('Completed requests require a volunteer', () => {
  const completedRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Completed', volunteerPersonId: '9'
  }

  it('does not submit a Completed request whose volunteer was cleared', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(completedRequest)

    vm.form.volunteerPersonId = null
    await vm.handleSubmit(false)

    // isSubmitting is reset to false in a finally block regardless of whether
    // the guard fired, so it can't distinguish "returned early" from "the
    // mocked PATCH resolved" on its own. apiCall not being reached is the
    // signal that actually proves the guard fired.
    expect(vm.isSubmitting).toBe(false)
    expect(apiCall).not.toHaveBeenCalled()
  })

  it('submits normally when the volunteer is present', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(completedRequest)

    await vm.handleSubmit(false)
    // apiCall being reached is what proves the guard did not fire —
    // computedStatus is the same either way.
    expect(apiCall).toHaveBeenCalled()
    expect(unref(vm.computedStatus)).toBe('Completed')
  })
})

describe('status droplist', () => {
  const cancelledRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Member cancelled', volunteerPersonId: null
  }

  it('offers the other cancel reasons plus Completed on a cancelled request', async () => {
    const vm = await mountEditAndExpose(cancelledRequest)
    expect(unref(vm.isTerminal)).toBe(true)
    expect(unref(vm.statusOptions)).toEqual([
      'Member cancelled', 'Volunteer cancelled', 'Hub cancelled', 'Completed'
    ])
  })

  it('does not render the droplist on a non-terminal request', async () => {
    const vm = await mountEditAndExpose({ ...cancelledRequest, status: 'Open' })
    expect(unref(vm.isTerminal)).toBe(false)
  })

  it('offers the cancel reasons on an already-Completed request', async () => {
    // Staff move a request between end states in BOTH directions: a request
    // completed in error must be able to go back to a cancellation reason.
    const vm = await mountEditAndExpose({
      ...cancelledRequest, status: 'Completed', volunteerPersonId: '9'
    })
    expect(unref(vm.isTerminal)).toBe(true)
    expect(unref(vm.statusOptions)).toEqual([
      'Member cancelled', 'Volunteer cancelled', 'Hub cancelled', 'Completed'
    ])
  })

  it('sends the chosen cancel reason when reversing a Completed request', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose({
      ...cancelledRequest, status: 'Completed', volunteerPersonId: '9'
    })

    vm.form.status = 'Member cancelled'
    await vm.handleSubmit(false)

    const [, , payload] = apiCall.mock.calls.at(-1)
    expect(payload.status).toBe('Member cancelled')
    // The volunteer stays on the row — they were assigned, and that is history.
    expect(payload.volunteerPersonId).toBe('9')
  })

  it('previews the pending selection in the header Tag before saving', async () => {
    const vm = await mountEditAndExpose(cancelledRequest)
    expect(unref(vm.computedStatus)).toBe('Member cancelled')

    vm.form.status = 'Hub cancelled'
    await waitFor(() => expect(unref(vm.computedStatus)).toBe('Hub cancelled'))
    // Nothing was saved — the preview is local until Save.
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    expect(apiCall).not.toHaveBeenCalled()
  })

  it('sends the selected status on save', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(cancelledRequest)

    vm.form.status = 'Hub cancelled'
    await vm.handleSubmit(false)

    const [, , payload] = apiCall.mock.calls.at(-1)
    expect(payload.status).toBe('Hub cancelled')
  })
})

describe('submitting the form with the keyboard', () => {
  // Enter in a text field fires a native submit, which bypasses the Save
  // buttons entirely. Binding the method by name would pass the SubmitEvent
  // as handleSubmit's `notify` argument — the default never applies to a
  // defined value — sending notify: [object Event]. Bodies are not coerced
  // (coerceTypes: false), so the OAS rejects it and the save is lost.
  const openRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Open', volunteerPersonId: null
  }

  async function submitViaForm () {
    const form = document.querySelector('form.form')
    expect(form).toBeTruthy()
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await waitFor(async () => {
      const { apiCall } = await import('../../../shared/api/apiClient.js')
      expect(apiCall).toHaveBeenCalled()
    })
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    return apiCall.mock.calls.at(-1)[2]
  }

  it('sends a boolean notify, never the submit event', async () => {
    await mountEditAndExpose(openRequest)
    const payload = await submitViaForm()
    expect(typeof payload.notify).toBe('boolean')
  })

  it('matches the primary button: an Open request still offers to notify', async () => {
    const vm = await mountEditAndExpose(openRequest)
    expect(unref(vm.notifyOnPrimarySave)).toBe(true)
    const payload = await submitViaForm()
    expect(payload.notify).toBe(true)
  })

  it('matches the primary button: a terminal request notifies nobody', async () => {
    const vm = await mountEditAndExpose({
      ...openRequest, status: 'Member cancelled'
    })
    expect(unref(vm.notifyOnPrimarySave)).toBe(false)
    const payload = await submitViaForm()
    expect(payload.notify).toBe(false)
  })
})

describe('volunteer requirement when completing', () => {
  const cancelledRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Member cancelled', volunteerPersonId: null
  }

  it('marks the volunteer field required once Completed is selected', async () => {
    const vm = await mountEditAndExpose(cancelledRequest)
    expect(screen.queryByTestId('volunteer-required')).toBeNull()

    vm.form.status = 'Completed'
    await waitFor(() => {
      expect(screen.getByTestId('volunteer-required')).toBeTruthy()
    })
  })

  it('drops the marker when a non-completing status is selected', async () => {
    const vm = await mountEditAndExpose(cancelledRequest)

    vm.form.status = 'Completed'
    await waitFor(() => expect(screen.getByTestId('volunteer-required')).toBeTruthy())

    vm.form.status = 'Hub cancelled'
    await waitFor(() => expect(screen.queryByTestId('volunteer-required')).toBeNull())
  })
})

describe('a rejected save explains itself', () => {
  // The API's lifecycle rules throw SmError.UnprocessableError(detail), which
  // errorHandlers.js serializes as { error, code, detail } and apiClient parses
  // onto ApiError.body. Without surfacing body.detail the user sees only
  // "Failed to update service request" — e.g. rule 1's refusal to reassign the
  // volunteer on a cancelled row.
  //
  // Uses a CANCELLED row: on an Unmatched row the form's own volunteer guard
  // stops this save before it reaches the API.
  const rejectedRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Member cancelled', volunteerPersonId: null
  }

  function apiError (body) {
    const err = new Error('HTTP 422')
    err.name = 'ApiError'
    err.status = 422
    err.body = body
    return err
  }

  it("shows the server's explanation instead of the generic failure", async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(rejectedRequest)
    apiCall.mockRejectedValueOnce(apiError({
      error: 'Unprocessable Entity.',
      detail: 'Cannot change the volunteer on a request with status Member cancelled.'
    }))
    toastAdd.mockClear()

    vm.form.volunteerPersonId = '9'
    await vm.handleSubmit(false)

    const errorToast = toastAdd.mock.calls.map(c => c[0]).find(t => t.severity === 'error')
    expect(errorToast?.detail).toBe('Cannot change the volunteer on a request with status Member cancelled.')
  })

  it('falls back to the generic message when the error carries no detail string', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(rejectedRequest)
    // A structured detail object (some endpoints send one) carries no sentence.
    apiCall.mockRejectedValueOnce(apiError({ error: 'Unprocessable Entity.', detail: { reason: 'nope' } }))
    toastAdd.mockClear()

    await vm.handleSubmit(false)

    const errorToast = toastAdd.mock.calls.map(c => c[0]).find(t => t.severity === 'error')
    expect(errorToast?.detail).toBe('Failed to update service request')
  })
})

describe('editing an Unmatched request', () => {
  // The nightly auto-complete event marks a request Unmatched when nobody was
  // assigned. A coordinator then records what actually happened: a volunteer
  // did it after all (Completed), it was really a cancellation, or just a
  // correction that leaves it Unmatched. Unmatched is not writable through the
  // API, so staying Unmatched means sending no status at all.
  const unmatchedRequest = {
    serviceRequestId: 5, requestNumber: 5, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-08-01',
    status: 'Unmatched', volunteerPersonId: null
  }

  it('renders the editable form, with no redirect', async () => {
    const vm = await mountEditAndExpose(unmatchedRequest)

    await waitFor(() => expect(document.querySelector('form')).not.toBeNull())
    expect(routerPush).not.toHaveBeenCalled()
    expect(vm.form.memberPersonId).toBe('7')
  })

  it('shows Unmatched in the header Tag, not the volunteer-presence fallback', async () => {
    const vm = await mountEditAndExpose(unmatchedRequest)
    expect(unref(vm.computedStatus)).toBe('Unmatched')
  })

  it('offers Unmatched first, then the cancel reasons and Completed', async () => {
    const vm = await mountEditAndExpose(unmatchedRequest)
    expect(unref(vm.isTerminal)).toBe(true)
    expect(unref(vm.statusOptions)).toEqual([
      'Unmatched', 'Member cancelled', 'Volunteer cancelled', 'Hub cancelled', 'Completed'
    ])
  })

  it('offers a plain Save, never Save and Notify', async () => {
    const vm = await mountEditAndExpose(unmatchedRequest)
    expect(unref(vm.notifyOnPrimarySave)).toBe(false)
    await waitFor(() => expect(screen.getByText('Save')).toBeTruthy())
    expect(screen.queryByText('Save and Notify')).toBeNull()
  })

  it('sends no status on a save that leaves it Unmatched', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(unmatchedRequest)

    vm.form.description = 'corrected'
    await vm.handleSubmit(false)

    const [operationId, , payload] = apiCall.mock.calls.at(-1)
    expect(operationId).toBe('patchServiceRequest')
    expect(payload).not.toHaveProperty('status')
    expect(payload.notify).toBe(false)
    expect(payload.description).toBe('corrected')
  })

  it('sends Completed with the volunteer when the service happened after all', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(unmatchedRequest)

    vm.form.status = 'Completed'
    vm.form.volunteerPersonId = '9'
    await vm.handleSubmit(false)

    const [, , payload] = apiCall.mock.calls.at(-1)
    expect(payload.status).toBe('Completed')
    expect(payload.volunteerPersonId).toBe('9')
  })

  it('sends the chosen cancel reason', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(unmatchedRequest)

    vm.form.status = 'Member cancelled'
    await vm.handleSubmit(false)

    const [, , payload] = apiCall.mock.calls.at(-1)
    expect(payload.status).toBe('Member cancelled')
  })

  it('refuses a volunteer without Completed, and says how to record one', async () => {
    // Mirrors API rule 1, which would refuse the same save with a sentence
    // that does not tell the coordinator what to do instead.
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(unmatchedRequest)

    vm.form.volunteerPersonId = '9'
    await vm.handleSubmit(false)

    expect(apiCall).not.toHaveBeenCalled()
    const errorToast = toastAdd.mock.calls.map(c => c[0]).find(t => t.severity === 'error')
    expect(errorToast?.detail).toMatch(/set its status to Completed/)
  })

  it('never offers Unmatched on a request that is not already Unmatched', async () => {
    const vm = await mountEditAndExpose({ ...unmatchedRequest, status: 'Member cancelled' })
    expect(unref(vm.statusOptions)).not.toContain('Unmatched')
  })
})

describe('#27233 — a cancelled request that already has a volunteer', () => {
  // The request was Confirmed with a volunteer, then cancelled. The volunteer
  // is still recorded on it. Before the droplist, computedStatus tested
  // volunteer *presence*, so this previewed Completed on load and any save
  // silently completed the request.
  const cancelledWithVolunteer = {
    serviceRequestId: 27233, requestNumber: 27233, villageId: '1',
    memberPersonId: '7', serviceName: 'Errand: Shopping',
    serviceDate: '2026-08-01', status: 'Member cancelled',
    volunteerPersonId: '9', description: 'original note'
  }

  it('loads showing its cancelled status, not Completed', async () => {
    const vm = await mountEditAndExpose(cancelledWithVolunteer)
    expect(unref(vm.computedStatus)).toBe('Member cancelled')
    expect(screen.queryByTestId('volunteer-required')).toBeNull()
  })

  it('saves an unrelated edit without changing status', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountEditAndExpose(cancelledWithVolunteer)

    vm.form.description = 'edited note'
    await vm.handleSubmit(false)

    const [, , payload] = apiCall.mock.calls.at(-1)
    expect(payload.description).toBe('edited note')
    expect(payload.status).toBe('Member cancelled')
  })
})

describe('volunteer pause on the request form', () => {
  // Far-future dates with a fake clock in the same year, so the no-year copy
  // is deterministic. Only Date is faked; waitFor still needs real timers.
  const volunteers = [
    { personId: '9', personFullName: 'Example, Pat', displayName: 'Pat Example', pause: { startDate: '2030-03-01', endDate: '2030-03-15', scope: 'window' } },
    { personId: '10', personFullName: 'Sample, Sam', displayName: 'Sam Sample', pause: { startDate: null, endDate: null, scope: 'all' } },
    { personId: '11', personFullName: 'Other, Olive', displayName: 'Olive Other', pause: null }
  ]
  const editRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2030-03-10',
    status: 'Confirmed', volunteerPersonId: '9'
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-15T12:00:00Z'))
    const { getVillageVolunteers } = await import('../../VolunteerList/api/volunteerApi.js')
    getVillageVolunteers.mockResolvedValue(volunteers)
  })
  afterEach(() => vi.useRealTimers())

  async function mountCreateWithVolunteers () {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    await waitFor(() => expect(vm.allVolunteerOptions.length).toBe(3))
    return vm
  }
  const option = (vm, id) => vm.allVolunteerOptions.find(o => o.value === id)
  const saveButton = () => screen.getByText(/^Save/).closest('button')

  // A pause only stops the open-request emails: a paused volunteer stays
  // assignable, with a tag in the list and a warning that never blocks Save.
  it('a volunteer paused on the chosen date is tagged and still selectable', async () => {
    const vm = await mountCreateWithVolunteers()
    vm.form.serviceDate = new Date(2030, 2, 10)
    await waitFor(() => expect(option(vm, '9').pauseLabel).toBe(`${PAUSE_WORDING.tag} Mar 1–15`))
    expect(option(vm, '9').disabled).toBeUndefined()
    expect(option(vm, '10').disabled).toBeUndefined()
  })

  it('a no-end pause that starts later is tagged from its start', async () => {
    const { getVillageVolunteers } = await import('../../VolunteerList/api/volunteerApi.js')
    getVillageVolunteers.mockResolvedValue([
      { personId: '9', personFullName: 'Example, Pat', displayName: 'Pat Example', pause: { startDate: '2030-03-01', endDate: null, scope: 'all' } },
      { personId: '10', personFullName: 'Sample, Sam', displayName: 'Sam Sample', pause: null },
      { personId: '11', personFullName: 'Other, Olive', displayName: 'Olive Other', pause: null }
    ])
    const vm = await mountCreateWithVolunteers()
    expect(option(vm, '9').pauseLabel).toBe(`${PAUSE_WORDING.tag} from Mar 1`)
  })

  it('a covered date shows the warning and leaves Save enabled', async () => {
    const vm = await mountCreateWithVolunteers()
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Errand: Shopping'
    vm.form.serviceDate = new Date(2030, 2, 20)
    vm.selectedVolunteer = option(vm, '9')
    await waitFor(() => expect(saveButton().disabled).toBe(false))
    expect(vm.pauseNotice).toBeNull()

    vm.form.serviceDate = new Date(2030, 2, 10)
    await waitFor(() => expect(screen.getByTestId('pause-notice')).toBeTruthy())
    expect(saveButton().disabled).toBe(false)
  })

  it('changing the date out of the pause clears the warning', async () => {
    const vm = await mountCreateWithVolunteers()
    vm.selectedVolunteer = option(vm, '9')
    vm.form.serviceDate = new Date(2030, 2, 10)
    await waitFor(() => expect(screen.getByTestId('pause-notice')).toBeTruthy())

    vm.form.serviceDate = new Date(2030, 3, 2)
    await waitFor(() => expect(screen.queryByTestId('pause-notice')).toBeNull())
  })

  it('edit with unchanged volunteer and date shows no warning', async () => {
    const vm = await mountEditAndExpose(editRequest)
    await waitFor(() => expect(vm.allVolunteerOptions.length).toBe(3))
    expect(vm.pauseNotice).toBeNull()
    expect(screen.queryByTestId('pause-notice')).toBeNull()
    await waitFor(() => expect(saveButton().disabled).toBe(false))
  })

  it('edit that moves the date into the pause warns and still saves', async () => {
    const vm = await mountEditAndExpose({ ...editRequest, serviceDate: '2030-04-10' })
    await waitFor(() => expect(vm.allVolunteerOptions.length).toBe(3))
    expect(vm.pauseNotice).toBeNull()
    vm.form.serviceDate = new Date(2030, 2, 5)
    await waitFor(() => expect(vm.pauseNotice).toBeTruthy())
    expect(saveButton().disabled).toBe(false)
  })

  it('submitting with a paused volunteer on a covered date calls the API', async () => {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    const vm = await mountCreateWithVolunteers()
    vm.form.memberPersonId = '7'
    vm.form.serviceName = 'Errand: Shopping'
    vm.selectedVolunteer = option(vm, '9')
    vm.form.serviceDate = new Date(2030, 2, 10)
    await waitFor(() => expect(vm.pauseNotice).toBeTruthy())
    apiCall.mockClear()
    await vm.handleSubmit(false)
    await waitFor(() => expect(apiCall).toHaveBeenCalledTimes(1))
  })

  it('warning copy is the pause sentence', async () => {
    const vm = await mountCreateWithVolunteers()
    vm.selectedVolunteer = option(vm, '9')
    vm.form.serviceDate = new Date(2030, 2, 10)
    await waitFor(() => expect(screen.getByTestId('pause-notice').textContent).toBe(`${PAUSE_WORDING.sentence('Pat Example')} Mar 1 – Mar 15.`))
  })

  it('recording Completed with a paused volunteer shows no warning', async () => {
    const vm = await mountEditAndExpose({ ...editRequest, serviceDate: '2030-04-10', status: 'Member cancelled', volunteerPersonId: null })
    await waitFor(() => expect(vm.allVolunteerOptions.length).toBe(3))
    vm.form.status = 'Completed'
    vm.form.serviceDate = new Date(2030, 2, 10)
    vm.selectedVolunteer = option(vm, '9')
    await waitFor(() => expect(vm.form.volunteerPersonId).toBe('9'))
    expect(vm.pauseNotice).toBeNull()
    expect(screen.queryByTestId('pause-notice')).toBeNull()
    expect(saveButton().disabled).toBe(false)
  })
})

describe('several destinations on a request', () => {
  const HOSPITAL = {
    destination: 'Newport Hospital', address: '11 Friendship St', city: 'Newport',
    state: 'RI', zip: '02840', phone: null
  }
  const PHARMACY = {
    destination: 'Corner Pharmacy', address: '100 Main St', city: 'Wakefield',
    state: 'RI', zip: '02879', phone: '401-555-0123'
  }
  const PLACE = {
    placeId: 'p1', name: 'Serra Physical Therapy', address: '60 Bay Spring Avenue',
    city: 'Barrington', state: 'RI', zip: '02806'
  }
  const stored = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Ride: Medical Appnt', transportationType: 'Round Trip',
    serviceDate: '2026-08-01', status: 'Open', volunteerPersonId: null,
    timesFlexible: true, destinations: [HOSPITAL, PHARMACY]
  }
  const removeButtons = () => screen.queryAllByRole('button', { name: /^Remove destination/ })
  const addButton = () => screen.getByRole('button', { name: 'Add another destination' })
  const nameInputs = () => screen.getAllByPlaceholderText('Enter destination')

  // A new request with the member chosen, as a coordinator reaches it.
  async function mountNew (serviceName) {
    const vm = await mountAndExpose()
    vm.form.villageId = '1'
    vm.selectedMember = { label: 'Mabel Member', value: '7' }
    await waitFor(() => expect(vm.selectedMemberHome).not.toBeNull())
    vm.form.serviceName = serviceName
    vm.form.serviceDate = new Date(2026, 7, 1)
    await waitFor(() => expect(nameInputs().length).toBeGreaterThan(0))
    return vm
  }

  async function savedPayload (vm) {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    apiCall.mockResolvedValue({ serviceRequestId: 1, requestNumber: 1 })
    await vm.handleSubmit(false)
    await waitFor(() => expect(apiCall).toHaveBeenCalled())
    return apiCall.mock.calls.at(-1)[2]
  }

  async function expectNotSaved () {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(apiCall).not.toHaveBeenCalled()
  }

  it('new request shows one open block, no cross', async () => {
    await mountNew('Ride: Medical Appnt')
    expect(nameInputs()).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Destination' })).toBeTruthy()
    expect(removeButtons()).toHaveLength(0)
  })

  it('Add another destination adds an open block and the cross appears on both', async () => {
    await mountNew('Errand: Shopping')
    await fireEvent.click(addButton())
    await waitFor(() => expect(nameInputs()).toHaveLength(2))
    expect(removeButtons()).toHaveLength(2)
    expect(removeButtons().map(b => b.getAttribute('aria-label'))).toEqual(['Remove destination 1', 'Remove destination 2'])
    // The lone block's plain heading becomes numbered once there is a second.
    expect(screen.getByRole('heading', { name: 'Destination 1' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Destination 2' })).toBeTruthy()
  })

  it('the cross removes that block; with one left the cross is gone', async () => {
    const vm = await mountEditAndExpose({
      ...stored,
      destinations: [HOSPITAL, PHARMACY, { ...HOSPITAL, destination: 'Third Stop' }]
    })
    await waitFor(() => expect(removeButtons()).toHaveLength(3))

    await fireEvent.click(removeButtons()[0])
    await waitFor(() => expect(removeButtons()).toHaveLength(2))
    expect(vm.form.destinations.map(d => d.destination)).toEqual(['Corner Pharmacy', 'Third Stop'])
    expect(nameInputs().map(input => input.value)).toEqual(['Corner Pharmacy', 'Third Stop'])

    await fireEvent.click(removeButtons()[0])
    await waitFor(() => expect(removeButtons()).toHaveLength(0))
    expect(vm.form.destinations.map(d => d.destination)).toEqual(['Third Stop'])
  })

  it('editing a request with two destinations shows every block open', async () => {
    await mountEditAndExpose(stored)
    await waitFor(() => expect(nameInputs()).toHaveLength(2))
    expect(nameInputs().map(input => input.value)).toEqual(['Newport Hospital', 'Corner Pharmacy'])
    expect(removeButtons()).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Look up destination/ })).toHaveLength(2)
  })

  it('editing a request with one destination starts open', async () => {
    await mountEditAndExpose({ ...stored, destinations: [HOSPITAL] })
    await waitFor(() => expect(nameInputs()).toHaveLength(1))
    expect(nameInputs()[0].value).toBe('Newport Hospital')
    expect(removeButtons()).toHaveLength(0)
  })

  it('a stored request with no destinations gets one open blank block', async () => {
    const vm = await mountEditAndExpose({ ...stored, serviceName: 'Errand: Shopping', destinations: [] })
    await waitFor(() => expect(nameInputs()).toHaveLength(1))
    expect(vm.form.destinations).toHaveLength(1)
  })

  it('editing a block leaves the loaded request untouched', async () => {
    const vm = await mountEditAndExpose(stored)
    await waitFor(() => expect(vm.form.destinations).toHaveLength(2))
    vm.clearDestination(0)
    expect(vm.existingRequest.destinations[0].destination).toBe('Newport Hospital')
  })

  it('typing and picking a state update only their own block', async () => {
    const vm = await mountNew('Errand: Shopping')
    await fireEvent.click(addButton())
    await waitFor(() => expect(nameInputs()).toHaveLength(2))

    await fireEvent.update(nameInputs()[1], 'Corner Pharmacy')
    await waitFor(() => expect(vm.form.destinations[1].destination).toBe('Corner Pharmacy'))
    expect(vm.form.destinations[0].destination).toBe('')

    const stateSelect = screen.getAllByRole('combobox').at(-1)
    await fireEvent.click(stateSelect)
    const listId = stateSelect.getAttribute('aria-controls')
    const option = await waitFor(() => {
      const found = [...document.querySelectorAll(`[id="${listId}"] .p-select-option`)]
        .find(o => o.textContent.trim() === 'MA')
      expect(found).toBeTruthy()
      return found
    })
    await fireEvent.mouseDown(option)
    await waitFor(() => expect(vm.form.destinations[1].state).toBe('MA'))
    expect(vm.form.destinations[0].state).toBe('')
  })

  it('the lookup fills only the block that opened it', async () => {
    const vm = await mountNew('Errand: Shopping')
    vm.form.destinations = [{ ...HOSPITAL }, { ...PHARMACY }]

    await waitFor(() => expect(nameInputs()).toHaveLength(2))
    await fireEvent.click(screen.getByRole('button', { name: 'Look up destination 2' }))
    expect(vm.lookupVisible).toBe(true)
    expect(vm.lookupIndex).toBe(1)

    vm.applyPlaceToDestination(PLACE)
    expect(vm.form.destinations[0]).toEqual(HOSPITAL)
    expect(vm.form.destinations[1]).toEqual({
      destination: 'Serra Physical Therapy', address: '60 Bay Spring Avenue',
      city: 'Barrington', state: 'RI', zip: '02806', phone: ''
    })
  })

  it("Use member's home fills only its block and shows on Rides only", async () => {
    const vm = await mountNew('Ride: Medical Appnt')
    await fireEvent.click(addButton())
    await waitFor(() => expect(nameInputs()).toHaveLength(2))
    // One for Starting Location, one per destination block.
    expect(document.querySelectorAll('.use-home-btn')).toHaveLength(3)

    await fireEvent.click(document.querySelectorAll('.use-home-btn')[2])
    await waitFor(() => expect(vm.form.destinations[1].address).toBe('1 Home St'))
    expect(vm.form.destinations[1].destination).toBe("Member's Home")
    expect(vm.form.destinations[0].address).toBe('')

    vm.form.serviceName = 'Errand: Shopping'
    await waitFor(() => expect(document.querySelectorAll('.use-home-btn')).toHaveLength(0))
  })

  it('Clear fields empties only its block', async () => {
    const vm = await mountNew('Errand: Shopping')
    vm.form.destinations = [{ ...HOSPITAL }, { ...PHARMACY }]
    await waitFor(() => expect(nameInputs()).toHaveLength(2))
    await fireEvent.click(screen.getByRole('button', { name: 'Clear destination 1' }))
    await waitFor(() => expect(vm.form.destinations[0].destination).toBe(''))
    expect(vm.form.destinations[1]).toEqual(PHARMACY)
  })

  it('changing member clears a block holding the outgoing home; other blocks are untouched', async () => {
    const vm = await mountNew('Ride: Medical Appnt')
    vm.form.destinations = [{ ...HOSPITAL }, { ...PHARMACY }]
    vm.applyMemberHomeToDestination(1)

    vm.selectedMember = { label: 'Other Member', value: '8' }
    await waitFor(() => expect(vm.form.destinations[1].address).toBe(''))
    expect(vm.form.destinations[1].destination).toBe('')
    expect(vm.form.destinations[0]).toEqual(HOSPITAL)
  })

  it('a lone block holding the outgoing home stays, empty', async () => {
    const vm = await mountNew('Ride: Medical Appnt')
    vm.applyMemberHomeToDestination(0)

    vm.selectedMember = { label: 'Other Member', value: '8' }
    await waitFor(() => expect(vm.form.destinations[0].address).toBe(''))
    expect(vm.form.destinations).toHaveLength(1)
  })

  // The real path, through the button: Save has to stay clickable or none of
  // this reaches the coordinator.
  it('clicking Save on an Errand with a blank extra block explains itself', async () => {
    const vm = await mountNew('Errand: Shopping')
    vm.form.destinations[0].destination = 'Corner Pharmacy'
    await fireEvent.click(addButton())
    await waitFor(() => expect(nameInputs()).toHaveLength(2))

    const save = screen.getByText('Save and Notify').closest('button')
    expect(save.disabled).toBe(false)
    await fireEvent.click(save)

    await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Each destination needs a name'
    })))
    await expectNotSaved()
  })

  it('a Ride names its first block with the Ride message, even with a blank extra', async () => {
    const vm = await mountNew('Ride: Medical Appnt')
    vm.form.timesFlexible = true
    vm.form.destinations = [{ ...HOSPITAL, destination: '' }, { ...PHARMACY }]
    await vm.handleSubmit(false)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Destination is required for ride services'
    }))
    await expectNotSaved()
  })

  it('an Errand with a nameless extra block is blocked with its own message', async () => {
    const vm = await mountNew('Errand: Shopping')
    vm.form.destinations = [{ ...HOSPITAL }, { ...PHARMACY, destination: '   ' }]
    await waitFor(() => expect(unref(vm.isFormValid)).toBe(true))

    await vm.handleSubmit(false)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Each destination needs a name'
    }))
    await expectNotSaved()
  })

  it('an Errand block with an address and no name is blocked', async () => {
    const vm = await mountNew('Errand: Shopping')
    vm.form.destinations[0].address = '100 Main St'
    await vm.handleSubmit(false)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Each destination needs a name'
    }))
    await expectNotSaved()
  })

  it('save sends destinations in order and no flat fields', async () => {
    const vm = await mountEditAndExpose(stored)
    await waitFor(() => expect(vm.form.destinations).toHaveLength(2))
    await waitFor(() => expect(unref(vm.isFormValid)).toBe(true))
    const payload = await savedPayload(vm)

    expect(payload.destinations).toEqual([HOSPITAL, PHARMACY])
    for (const flat of ['destination', 'address', 'city', 'state', 'zip', 'phone']) {
      expect(payload).not.toHaveProperty(flat)
    }
  })

  it('an Errand with one blank block saves destinations []', async () => {
    const vm = await mountNew('Errand: Shopping')
    await waitFor(() => expect(unref(vm.isFormValid)).toBe(true))
    const payload = await savedPayload(vm)
    expect(payload.destinations).toEqual([])
  })

  it('switching to a service with no location fields saves destinations []', async () => {
    const vm = await mountEditAndExpose(stored)
    await waitFor(() => expect(vm.form.destinations).toHaveLength(2))
    // A nameless block the coordinator can no longer see must not block the save.
    vm.form.destinations[1].destination = ''
    vm.form.serviceName = 'Tech Support'
    await waitFor(() => expect(unref(vm.isFormValid)).toBe(true))
    const payload = await savedPayload(vm)
    expect(payload.destinations).toEqual([])
  })

  it('a Ride with one blank block is still blocked by the required-destination rule', async () => {
    const vm = await mountNew('Ride: Medical Appnt')
    vm.form.timesFlexible = true
    await waitFor(() => expect(unref(vm.isFormValid)).toBe(false))

    await vm.handleSubmit(false)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Destination is required for ride services'
    }))
    await expectNotSaved()
  })

  it('a Ride whose first name is only spaces is blocked', async () => {
    const vm = await mountNew('Ride: Medical Appnt')
    vm.form.destinations[0].destination = '   '
    await waitFor(() => expect(unref(vm.isFormValid)).toBe(false))
  })

  it('round trip time validation is the same with two destinations', async () => {
    const vm = await mountEditAndExpose({ ...stored, timesFlexible: false })
    await waitFor(() => expect(vm.form.destinations).toHaveLength(2))
    vm.form.startTime = 540

    await vm.handleSubmit(false)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Enter Start and Finish times, or check "Times flexible"'
    }))
    await expectNotSaved()

    vm.form.apptTime = 600
    vm.form.returnTime = 660
    vm.form.finishTime = 720
    const payload = await savedPayload(vm)
    expect(payload).toMatchObject({
      startTime: '09:00:00', apptTime: '10:00:00', returnTime: '11:00:00', finishTime: '12:00:00'
    })
  })

  it('times flexible still waives all four with two destinations', async () => {
    const vm = await mountEditAndExpose(stored)
    await waitFor(() => expect(vm.form.destinations).toHaveLength(2))
    const payload = await savedPayload(vm)
    expect(payload.startTime).toBeNull()
    expect(payload.destinations).toHaveLength(2)
  })

  it('after a create the form is back to one open blank block', async () => {
    const vm = await mountNew('Errand: Shopping')
    vm.form.destinations = [{ ...HOSPITAL }, { ...PHARMACY }]
    await savedPayload(vm)
    await waitFor(() => expect(vm.form.destinations).toHaveLength(1))
    expect(vm.form.destinations[0].destination).toBe('')
  })
})

// A Round Trip needs only Start and Finish. Arrive and Return are optional, so
// a coordinator can enter "pick up at 10, home by noon" without inventing the
// interior times. Each time is checked against the nearest earlier time that is
// filled in.
describe('round trip times: Start and Finish required, Arrive and Return optional', () => {
  const roundTrip = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Ride: Medical Appnt', transportationType: 'Round Trip',
    serviceDate: '2026-08-01', status: 'Open', volunteerPersonId: null,
    timesFlexible: false,
    startTime: null, apptTime: null, returnTime: null, finishTime: null,
    destinations: [{
      destination: 'Newport Hospital', address: '11 Friendship St', city: 'Newport',
      state: 'RI', zip: '02840', phone: null
    }]
  }

  async function mountRoundTrip (times = {}) {
    const vm = await mountEditAndExpose({ ...roundTrip, ...times })
    await waitFor(() => expect(vm.form.destinations).toHaveLength(1))
    return vm
  }

  async function submit (vm) {
    const { apiCall } = await import('../../../shared/api/apiClient.js')
    apiCall.mockResolvedValue({ serviceRequestId: 1, requestNumber: 1 })
    await vm.handleSubmit(false)
    await new Promise(resolve => setTimeout(resolve, 0))
    return apiCall.mock.calls.at(-1)?.[2] ?? null
  }

  const optionValues = (opts) => unref(opts).map(o => o.value)

  it('saves with only Start and Finish', async () => {
    const vm = await mountRoundTrip()
    vm.form.startTime = 600   // 10:00
    vm.form.finishTime = 720  // 12:00
    const payload = await submit(vm)
    expect(payload).toMatchObject({
      startTime: '10:00:00', apptTime: null, returnTime: null, finishTime: '12:00:00'
    })
  })

  it('saves with Arrive filled and Return blank', async () => {
    const vm = await mountRoundTrip()
    vm.form.startTime = 600
    vm.form.apptTime = 630
    vm.form.finishTime = 720
    const payload = await submit(vm)
    expect(payload).toMatchObject({ apptTime: '10:30:00', returnTime: null })
  })

  it('still requires Finish', async () => {
    const vm = await mountRoundTrip()
    vm.form.startTime = 600
    vm.form.apptTime = 630
    vm.form.returnTime = 660
    expect(await submit(vm)).toBeNull()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Enter Start and Finish times, or check "Times flexible"'
    }))
  })

  it('still requires Start on a One Way', async () => {
    const vm = await mountRoundTrip({ transportationType: 'One Way' })
    vm.form.finishTime = 720
    expect(await submit(vm)).toBeNull()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Enter Start and Finish times, or check "Times flexible"'
    }))
  })

  it('offers Return times after Start when Arrive is blank', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00' })
    const values = optionValues(vm.returnOptions)
    expect(Math.min(...values)).toBe(615)
  })

  it('offers Finish times after Arrive when Return is blank', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00', apptTime: '10:30:00' })
    const values = optionValues(vm.finishOptions)
    expect(Math.min(...values)).toBe(645)
  })

  it('offers Finish times after Start when Arrive and Return are blank', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00' })
    const values = optionValues(vm.finishOptions)
    expect(Math.min(...values)).toBe(615)
  })

  it('changing Start keeps a Finish that is still after it', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00', finishTime: '12:00:00' })
    vm.form.startTime = 570  // 9:30
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(vm.form.finishTime).toBe(720)
  })

  it('moving Start past Finish clears Finish', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00', finishTime: '12:00:00' })
    vm.form.startTime = 750  // 12:30
    await waitFor(() => expect(vm.form.finishTime).toBeNull())
  })

  it('clearing Arrive keeps Return and Finish', async () => {
    const vm = await mountRoundTrip({
      startTime: '10:00:00', apptTime: '10:30:00', returnTime: '11:30:00', finishTime: '12:00:00'
    })
    vm.form.apptTime = null
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(vm.form.returnTime).toBe(690)
    expect(vm.form.finishTime).toBe(720)
  })

  it('blocks a Finish that is not after Arrive when Return is blank', async () => {
    const vm = await mountRoundTrip({
      startTime: '10:00:00', apptTime: '11:00:00', finishTime: '11:00:00'
    })
    expect(await submit(vm)).toBeNull()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Finish time must be after Arrive time'
    }))
  })

  // Entering Start and Finish first, then adding an interior time, is the
  // workflow this change exists for: the interior lists stop before the next
  // filled time so the pick can't silently clear it.
  it('offers Arrive times before Finish when Start and Finish are set', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00', finishTime: '12:00:00' })
    const values = optionValues(vm.apptOptions)
    expect(Math.min(...values)).toBe(615)
    expect(Math.max(...values)).toBe(705)
  })

  it('offers Return times before Finish', async () => {
    const vm = await mountRoundTrip({ startTime: '10:00:00', finishTime: '12:00:00' })
    expect(Math.max(...optionValues(vm.returnOptions))).toBe(705)
  })

  it('offers Arrive times before Return when Return is set', async () => {
    const vm = await mountRoundTrip({
      startTime: '10:00:00', returnTime: '11:30:00', finishTime: '12:00:00'
    })
    expect(Math.max(...optionValues(vm.apptOptions))).toBe(675)
  })

  // A stored or imported request can already hold times out of order. Editing
  // one time must not quietly clear a different, untouched one; Save's check
  // names the problem instead.
  it('editing Finish leaves an untouched out-of-order Arrive for Save to report', async () => {
    const vm = await mountRoundTrip({
      startTime: '10:00:00', apptTime: '09:30:00', returnTime: '11:00:00', finishTime: '12:00:00'
    })
    vm.form.finishTime = 735
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(vm.form.apptTime).toBe(570)
    expect(await submit(vm)).toBeNull()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Arrive time must be after Start time'
    }))
  })

  it('blocks a Return that is not after Start when Arrive is blank', async () => {
    const vm = await mountRoundTrip({
      startTime: '10:00:00', returnTime: '10:00:00', finishTime: '12:00:00'
    })
    expect(await submit(vm)).toBeNull()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      detail: 'Return time must be after Start time'
    }))
  })
})

// Vue unwraps top-level refs on the setupState proxy in most cases, but a
// computed may surface as a ref — read through this to be safe.
function unref (v) {
  return v && typeof v === 'object' && 'value' in v ? v.value : v
}

describe('saving after a last-chance email has gone out', () => {
  const lastChance = {
    id: 2, eventType: 'last_chance', createdAt: '2026-12-22T10:00:00Z', sentAt: '2026-12-22T10:00:30Z',
    recipients: [{ id: 3, fullName: 'Lee, C' }]
  }
  const openRequest = {
    serviceRequestId: 1, requestNumber: 1, villageId: '1', memberPersonId: '7',
    serviceName: 'Errand: Shopping', serviceDate: '2026-12-28',
    status: 'Open', volunteerPersonId: null, notificationHistory: [lastChance]
  }
  const patched = async () => (await import('../../../shared/api/apiClient.js')).apiCall

  it('asks before Save and Notify, then saves once accepted', async () => {
    const apiCall = await patched()
    const vm = await mountEditAndExpose(openRequest)
    const saving = vm.handleSubmit(true)
    await waitFor(() => expect(confirmRequire).toHaveBeenCalledTimes(1))
    expect(confirmRequire.mock.calls[0][0].message)
      .toBe('A last-chance email went out on Tue, Dec 22. Email volunteers again anyway?')
    expect(apiCall).not.toHaveBeenCalled()
    confirmRequire.mock.calls[0][0].accept()
    await saving
    expect(apiCall.mock.calls.at(-1)[2].notify).toBe(true)
  })

  it('going back saves nothing and stays on the form', async () => {
    const apiCall = await patched()
    const vm = await mountEditAndExpose(openRequest)
    const saving = vm.handleSubmit(true)
    await waitFor(() => expect(confirmRequire).toHaveBeenCalledTimes(1))
    confirmRequire.mock.calls[0][0].reject()
    await saving
    expect(apiCall).not.toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('does not ask on Save only', async () => {
    const vm = await mountEditAndExpose(openRequest)
    await vm.handleSubmit(false)
    expect(confirmRequire).not.toHaveBeenCalled()
  })

  it('does not ask when a volunteer is assigned: that email is a confirmation', async () => {
    const apiCall = await patched()
    const vm = await mountEditAndExpose(openRequest)
    vm.form.volunteerPersonId = '9'
    await vm.handleSubmit(true)
    expect(confirmRequire).not.toHaveBeenCalled()
    expect(apiCall.mock.calls.at(-1)[2].notify).toBe(true)
  })

  it('loads the history with the request', async () => {
    const { getServiceRequest } = await import('../api/serviceRequestApi.js')
    await mountEditAndExpose(openRequest)
    expect(getServiceRequest).toHaveBeenCalledWith('1', ['notificationHistory'])
  })
})

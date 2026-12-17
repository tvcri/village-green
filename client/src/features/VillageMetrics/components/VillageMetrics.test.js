// @vitest-environment jsdom
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { reactive, nextTick } from 'vue'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'

// --- module mocks (must be declared before importing the component under test) ---
// mockRoute is REACTIVE and mockRouter.replace WRITES BACK into it, assigning a brand new
// query object exactly as vue-router 4 does per navigation. An inert replace() that never
// mutates the route cannot observe query-driven re-renders or refetches, which is precisely
// how a green suite once missed "every tab click refetches".
const mockRoute = reactive({ params: {}, query: {} })

const mockRouter = {
  replace: vi.fn(({ query }) => {
    // fresh object per navigation — this is what invalidates route.query-derived computeds
    mockRoute.query = { ...query }
  }),
  push: vi.fn(),
}

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
}))

const getVillageMetrics = vi.fn()
vi.mock('../api/villageMetricsApi.js', () => ({
  getVillageMetrics: (...args) => getVillageMetrics(...args),
}))

// The PDF path: jsdom has no canvas, so captures are recorded and come back
// empty (the PDF then prints each chart's empty message). buildMetricsPdf is
// the REAL builder, wrapped so a test can read the report it was handed.
const captureChart = vi.fn(() => null)
vi.mock('../lib/captureCharts.js', () => ({
  captureChart: (...args) => captureChart(...args),
}))
vi.mock('chart.js/auto', () => ({ default: class {} }))
vi.mock('../lib/metricsPdf.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, buildMetricsPdf: vi.fn(actual.buildMetricsPdf) }
})
const { buildMetricsPdf, BAR_WIDTH } = await import('../lib/metricsPdf.js')

const VillageMetrics = (await import('./VillageMetrics.vue')).default

// jsdom has no canvas; stub primevue/chart so MetricsChartCard mounts without touching it.
// Records the `type` of every Chart rendered this mount, so a test can assert
// the page-level toggle reached the card. The push lives in the render
// function (not `setup`, which only runs once) because clicking the
// SelectButton updates `type` reactively on an already-mounted card rather
// than remounting it — `setup` would only ever capture the initial value.
let chartTypes = []
const ChartStub = {
  name: 'Chart',
  props: ['type', 'data', 'options'],
  setup (props) {
    return () => {
      chartTypes.push(props.type)
      return null
    }
  },
}

function byStatus (over = {}) {
  return {
    completed: 0,
    unmatched: 0,
    memberCancelled: 0,
    volunteerCancelled: 0,
    ...over,
  }
}

// totals: 10 completed (4 round trips); 2 member-cancelled (2 round trips),
// 1 volunteer-cancelled (no round trip).
const METRICS = {
  villageName: 'Testville',
  totals: {
    totalRequests: 13,
    byStatus: byStatus({ completed: 10, memberCancelled: 2, volunteerCancelled: 1 }),
    roundTrips: byStatus({ completed: 4, memberCancelled: 2 }),
  },
  byCategory: [
    { category: 'Rides', byStatus: byStatus({ completed: 6 }), roundTrips: byStatus({ completed: 4 }) },
    { category: 'Errands', byStatus: byStatus({ completed: 4 }), roundTrips: byStatus() },
    { category: 'Home Help', byStatus: byStatus(), roundTrips: byStatus() },
    { category: 'Tech Support', byStatus: byStatus(), roundTrips: byStatus() },
  ],
  byServiceType: [
    { serviceName: 'Ride: Medical', category: 'Rides', byStatus: byStatus({ completed: 6 }), roundTrips: byStatus({ completed: 4 }) },
    { serviceName: 'Grocery run', category: 'Errands', byStatus: byStatus({ completed: 4 }), roundTrips: byStatus() },
  ],
  byMember: [
    { personId: 1, fullName: 'Ada Member', count: 6, completedRoundTrips: 4 },
  ],
  byVolunteer: [
    { personId: 2, fullName: 'Bob Volunteer', count: 4, completedRoundTrips: 0 },
  ],
}

const ACTIVITY_CODES = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']
const ACTIVITY_AMOUNTS = { companionship: [3, 150], outing: [1, 60] }

// 3 reports, 2 h 30 m: one In-Person (companionship + outing, 60 m), two Phone
// (companionship, 45 m each).
const FRIENDS = {
  totals: { reports: 3, timeSpentMinutes: 150, volunteersActive: 2, membersContacted: 4 },
  byContactType: [
    { contactType: 'In-Person', reports: 1, timeSpentMinutes: 60 },
    { contactType: 'Phone', reports: 2, timeSpentMinutes: 90 },
    { contactType: 'Virtual', reports: 0, timeSpentMinutes: 0 },
  ],
  byActivity: ACTIVITY_CODES.map(c => ({
    activityType: c,
    reports: (ACTIVITY_AMOUNTS[c] ?? [0, 0])[0],
    timeSpentMinutes: (ACTIVITY_AMOUNTS[c] ?? [0, 0])[1],
  })),
  cells: [
    { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 60 },
    { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 60 },
    { contactType: 'Phone', activityType: 'companionship', reports: 2, timeSpentMinutes: 90 },
  ],
  byMember: [],
  byVolunteer: [],
}

const BOTH = { ...METRICS, friends: FRIENDS }

// What a friend:read-only caller gets: no service-request fields at all.
const FRIENDS_ONLY = {
  villageName: 'Testville',
  friends: FRIENDS,
}

function renderPage () {
  return render(VillageMetrics, {
    global: {
      plugins: [PrimeVue],
      directives: { tooltip: Tooltip },
      stubs: { Chart: ChartStub },
    },
  })
}

// Wait for the async fetch to resolve and the dashboard to paint.
async function renderLoaded () {
  const utils = renderPage()
  await waitFor(() => expect(screen.getByText('Round trip = 2 legs')).toBeTruthy())
  return utils
}

// For views without the round-trip toggle: wait for the figures row instead.
async function renderFigures () {
  const utils = renderPage()
  await waitFor(() => expect(utils.container.querySelector('.summary-strip')).toBeTruthy())
  return utils
}

describe('VillageMetrics container', () => {
  beforeEach(() => {
    global.VG = {
      curUser: { permissions: { federation: ['*'], byVillage: {} } },
    }
    // PrimeVue's TabList observes its own width on mount; jsdom has no ResizeObserver.
    global.ResizeObserver = global.ResizeObserver || class {
      observe () {}
      unobserve () {}
      disconnect () {}
    }
    window.matchMedia = window.matchMedia || (query => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    // reset the reactive route in place (it is a const reactive, not reassignable)
    mockRoute.params = { villageId: '1' }
    mockRoute.query = { start: '2026-01-01', end: '2026-12-31' }
    // mockClear, not mockReset: mockReset would strip replace()'s write-back implementation
    mockRouter.replace.mockClear()
    mockRouter.push.mockClear()
    getVillageMetrics.mockReset()
    getVillageMetrics.mockResolvedValue(METRICS)
    chartTypes = []
    captureChart.mockClear()
    buildMetricsPdf.mockClear()
    URL.createObjectURL = vi.fn(() => 'blob:metrics')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('fetches once on mount with the range from the query and renders the header', async () => {
    await renderLoaded()
    expect(getVillageMetrics).toHaveBeenCalledTimes(1)
    expect(getVillageMetrics).toHaveBeenCalledWith('1', '2026-01-01', '2026-12-31')
    expect(screen.getByText('Testville — Metrics')).toBeTruthy()
    // a valid range must not provoke a normalizing replace
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  it('normalizes a missing range without dropping the tab query key', async () => {
    mockRoute.query = { tab: 'people' }
    renderPage()
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled())
    const { query } = mockRouter.replace.mock.calls[0][0]
    expect(query.tab).toBe('people')
    expect(query.start).toBeTruthy()
    expect(query.end).toBeTruthy()
    // The write-back makes the range valid, so exactly one real fetch follows the
    // normalize — never two (no double-fetch, no replace loop).
    await waitFor(() => expect(getVillageMetrics).toHaveBeenCalledTimes(1))
    expect(getVillageMetrics).toHaveBeenCalledWith('1', query.start, query.end)
    expect(mockRouter.replace).toHaveBeenCalledTimes(1)
  })

  // --- regression: tab navigation must not refetch -------------------------------
  // `range` is a computed returning a new object literal each evaluation, and watch
  // compares non-deep sources with Object.is. Watching it refetched on EVERY navigation,
  // including tab-only ones. The container watches a primitive `rangeKey` instead.
  it('does not refetch when only the tab changes', async () => {
    await renderLoaded()
    expect(getVillageMetrics).toHaveBeenCalledTimes(1) // mount

    screen.getByText('People').click()
    await waitFor(() => expect(mockRoute.query.view).toBe('people'))
    await nextTick()
    expect(getVillageMetrics).toHaveBeenCalledTimes(1) // still 1 — no refetch

    screen.getByRole('button', { name: 'Service Requests' }).click()
    await waitFor(() => expect(mockRoute.query.view).toBe('sr'))
    screen.getByText('Outcomes').click()
    await waitFor(() => expect(mockRoute.query.tab).toBe('outcomes'))
    await nextTick()
    expect(getVillageMetrics).toHaveBeenCalledTimes(1) // still 1 after a second click
  })

  it('does refetch when the range actually changes', async () => {
    await renderLoaded()
    expect(getVillageMetrics).toHaveBeenCalledTimes(1)

    // simulate the range picker emitting a new range through the same router path
    mockRoute.query = { ...mockRoute.query, start: '2025-01-01', end: '2025-12-31' }
    await waitFor(() => expect(getVillageMetrics).toHaveBeenCalledTimes(2))
    expect(getVillageMetrics).toHaveBeenLastCalledWith('1', '2025-01-01', '2025-12-31')
  })

  it('applies the legs bump to the summary strip by default (toggle ON)', async () => {
    await renderLoaded()
    // Every outcome doubles its round trips: requests 13 + 6 = 19;
    // completed 10 + 4 = 14; cancelled 2 + 2 member round trips + 1 = 5
    expect(screen.getByText('19')).toBeTruthy()
    expect(screen.getAllByText('14').length).toBeGreaterThan(0)
    expect(screen.getAllByText('5').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Rides').length).toBeGreaterThan(0) // top category
  })

  it('shows no percentage on the village summary strip', async () => {
    const { container } = await renderLoaded()
    const strip = container.querySelector('.summary-strip')
    expect(strip).toBeTruthy()
    expect(strip.textContent).not.toContain('%')
  })

  it('renders the categories pie legend with legs-adjusted completed counts', async () => {
    await renderLoaded()
    // Rides completed 6 + 4 roundtrips = 10, Errands 4 → 10/14 ≈ 71%, 4/14 ≈ 29%
    expect(screen.getAllByText('10').length).toBeGreaterThan(0)
    expect(screen.getAllByText('71%').length).toBeGreaterThan(0)
    expect(screen.getAllByText('29%').length).toBeGreaterThan(0)
  })

  it('turning the legs toggle off removes the round-trip bump', async () => {
    const { container } = await renderLoaded()
    const input = container.querySelector('#legsToggle')
    expect(input).toBeTruthy()
    input.click()
    // Nothing doubles: completed 10, requests 13, cancelled 2 + 1 = 3
    await waitFor(() => expect(screen.getByText('13')).toBeTruthy())
    expect(screen.getAllByText('10').length).toBeGreaterThan(0)
    expect(screen.getAllByText('3').length).toBeGreaterThan(0)
  })

  it('People panel shows legs-adjusted member counts and plain volunteer counts', async () => {
    mockRoute.query = { start: '2026-01-01', end: '2026-12-31', tab: 'people' }
    await renderLoaded()
    expect(screen.getByText('Ada Member')).toBeTruthy()
    expect(screen.getByText('Bob Volunteer')).toBeTruthy()
    // Ada: 6 + 4 roundtrips = 10; Bob: 4 + 0 = 4
    expect(screen.getAllByText('10').length).toBeGreaterThan(0)
    expect(screen.getAllByText('4').length).toBeGreaterThan(0)
    expect(screen.getAllByText("Each row shows all of that person's activity in this range.")).toHaveLength(2)
    // service-request data only: no Friendly Calls & Visits columns
    expect(screen.queryByText('Contacts')).toBeNull()
  })

  it('People merges both programs into one row per person', async () => {
    getVillageMetrics.mockResolvedValue({
      ...BOTH,
      friends: {
        ...FRIENDS,
        byMember: [
          { personId: 1, fullName: 'Ada Member', contacts: 3, timeSpentMinutes: 150, volunteers: [{ personId: 9, fullName: 'Vic Visitor', villageId: 1, villageName: 'Testville' }] },
          { personId: 5, fullName: 'Cal Caller', contacts: 2, timeSpentMinutes: 45, volunteers: [] },
        ],
      },
    })
    mockRoute.query = { start: '2026-01-01', end: '2026-12-31', view: 'people' }
    const { container } = await renderLoaded()
    const memberTable = container.querySelectorAll('.metrics-people-table')[0]
    const rows = [...memberTable.querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(td => td.textContent.trim()).filter(Boolean))
    // Ada: 6 + 4 round trips = 10 completed, 3 contacts, 2 h 30 m
    expect(rows).toEqual([
      ['Ada Member', '10', '3', '2 h 30 m'],
      ['Cal Caller', '·', '2', '45 m'],
    ])
    expect(within(memberTable).getByText('Service Requests')).toBeTruthy()
    expect(within(memberTable).getByText('Friendly Calls & Visits')).toBeTruthy()
  })

  it('honors a valid ?tab= on entry and falls back to categories for a bogus value', async () => {
    mockRoute.query = { start: '2026-01-01', end: '2026-12-31', tab: 'outcomes' }
    const { unmount } = await renderLoaded()
    // Outcomes pie rows include the cancellation buckets
    expect(screen.getByText('Volunteer cancelled')).toBeTruthy()
    unmount()
    cleanup()

    mockRoute.query = { start: '2026-01-01', end: '2026-12-31', tab: 'bogus' }
    await renderLoaded()
    // categories panel is active: its status Select label is present
    expect(screen.getAllByText('Status').length).toBeGreaterThan(0)
    // and a bogus value is not corrected via a router.replace
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  it('changing tabs replaces the query while preserving start/end', async () => {
    await renderLoaded()
    screen.getByText('People').click()
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled())
    const { query } = mockRouter.replace.mock.calls.at(-1)[0]
    expect(query).toMatchObject({ start: '2026-01-01', end: '2026-12-31', view: 'people' })
  })

  it('offers a CSV download on the visible legend table', async () => {
    await renderLoaded()
    const buttons = screen.getAllByRole('button', { name: /download csv/i })
    expect(buttons.length).toBeGreaterThan(0)
  })

  it('offers a Download PDF button', async () => {
    await renderLoaded()
    expect(screen.getByRole('button', { name: /download pdf/i })).toBeTruthy()
  })

  // The Help button lives in the page header, which renders before the fetch
  // resolves — someone confused enough to want the guide may be staring at an
  // empty state, so it must not depend on loaded data.
  it('offers dashboard Help in the header linking to the guide PDF', async () => {
    await renderLoaded()
    const help = screen.getByRole('button', { name: /about the metrics dashboard/i })

    await fireEvent.click(help)
    await waitFor(() => expect(screen.getByText(/shows a Village's Service Requests and Friendly Calls/i)).toBeTruthy())

    const link = screen.getByRole('link', { name: /how to use the village metrics dashboard/i })
    // NOT '/docs/...': the API mounts Sphinx output at /docs (bootstrap/docs.js).
    expect(link.getAttribute('href')).toBe('/guides/village-metrics-guide.pdf')
    expect(link.getAttribute('target')).toBe('_blank')
    // target=_blank without noopener hands the PDF tab a window.opener handle.
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  // A prefixed deployment serves the client under e.g. /vg/, so a root-absolute
  // link would point at a path the asset does not occupy. init.js and the router
  // both branch on pathPrefix for exactly this reason.
  it('resolves the guide link against VG.Env.pathPrefix when deployed under a prefix', async () => {
    const prior = globalThis.VG
    globalThis.VG = { ...(prior ?? {}), Env: { ...(prior?.Env ?? {}), pathPrefix: '/vg/' } }
    try {
      await renderLoaded()
      await fireEvent.click(screen.getByRole('button', { name: /about the metrics dashboard/i }))
      await waitFor(() => expect(screen.getByRole('link', { name: /how to use the village metrics dashboard/i })).toBeTruthy())

      const link = screen.getByRole('link', { name: /how to use the village metrics dashboard/i })
      expect(link.getAttribute('href')).toBe('/vg/guides/village-metrics-guide.pdf')
    } finally {
      globalThis.VG = prior
    }
  })

  // The round-trip icon keeps its own narrow scope; the dashboard guide is a
  // separate affordance, not a replacement for it.
  it('keeps the round-trip info dialog separate from dashboard Help', async () => {
    await renderLoaded()
    const legsInfo = screen.getByRole('button', { name: /about round-trip ride counting/i })

    await fireEvent.click(legsInfo)
    await waitFor(() => expect(screen.getByText(/Many health insurers count round-trip rides/i)).toBeTruthy())
    expect(screen.queryByRole('link', { name: /how to use the village metrics dashboard/i })).toBeNull()
  })

  // The JSON item lives in the SplitButton's dropdown, which PrimeVue renders
  // only once opened — so drive it through the toggle rather than asserting on
  // markup that isn't mounted yet.
  it('offers Download JSON in the export dropdown', async () => {
    await renderLoaded()
    const toggle = document.querySelector('.p-splitbutton-dropdown')
    expect(toggle).not.toBeNull()

    await fireEvent.click(toggle)
    await waitFor(() => expect(screen.getByText('Download JSON')).toBeTruthy())
  })

  // The raw payload is exported unfiltered: no status/category selection and no
  // legs doubling, since those are client-side readings of this same JSON.
  it('downloads the unmodified API payload as JSON', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    // jsdom's Blob has no .text(), so capture the serialized parts on the way in.
    const captured = []
    const RealBlob = globalThis.Blob
    globalThis.Blob = class extends RealBlob {
      constructor (parts, opts) { super(parts, opts); captured.push({ parts, type: opts?.type }) }
    }
    const origCreate = URL.createObjectURL
    URL.createObjectURL = () => 'blob:stub'
    URL.revokeObjectURL = () => {}

    await renderLoaded()
    await fireEvent.click(document.querySelector('.p-splitbutton-dropdown'))
    await waitFor(() => expect(screen.getByText('Download JSON')).toBeTruthy())
    await fireEvent.click(screen.getByText('Download JSON'))

    const json = captured.find(c => c.type === 'application/json')
    expect(json).toBeTruthy()
    expect(JSON.parse(json.parts[0])).toEqual(METRICS)

    globalThis.Blob = RealBlob
    URL.createObjectURL = origCreate
    clickSpy.mockRestore()
  })

  it('switches the rendered chart type when the chart-type control changes', async () => {
    await renderLoaded()

    // defaults to pie
    expect(chartTypes).toContain('pie')
    expect(chartTypes).not.toContain('bar')

    chartTypes = []
    await fireEvent.click(screen.getByText('Bar'))
    await nextTick()

    expect(chartTypes).toContain('bar')
  })

  // ---- ?chart= persistence ----
  // The point of URL-backing: a reload keeps the choice, and a link can be
  // shared already in bar mode. Demos are served over ngrok where customers
  // drive their own browser, so this is the difference between them keeping
  // the view and landing back on pie every time.
  it('renders bars when the URL says ?chart=bar', async () => {
    mockRoute.query = { ...mockRoute.query, chart: 'bar' }
    await renderLoaded()
    expect(chartTypes).toContain('bar')
    expect(chartTypes).not.toContain('pie')
  })

  it('defaults to pie when ?chart= is absent', async () => {
    await renderLoaded()
    expect(chartTypes).toContain('pie')
    expect(chartTypes).not.toContain('bar')
  })

  // Falls back rather than writing a correction, matching ?tab= — a hand-typed
  // bad value renders sanely without pushing an extra history entry.
  it('falls back to pie for an unknown ?chart= value without rewriting the URL', async () => {
    mockRoute.query = { ...mockRoute.query, chart: 'banana' }
    await renderLoaded()

    expect(chartTypes).toContain('pie')
    expect(chartTypes).not.toContain('bar')
    // no navigation issued purely to correct the bad value
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  // The setter spreads route.query; dropping that would silently reset the
  // user's tab and date range every time they touched the chart-type control.
  it('preserves tab and range when the chart type changes', async () => {
    mockRoute.query = { start: '2026-01-01', end: '2026-12-31', tab: 'services' }
    await renderLoaded()

    await fireEvent.click(screen.getByText('Bar'))
    await nextTick()

    expect(mockRouter.replace).toHaveBeenCalledWith({
      query: { start: '2026-01-01', end: '2026-12-31', tab: 'services', chart: 'bar' },
    })
  })

  // ?chart= must not look like a range change: rangeKey is start|end precisely
  // so a chart or tab navigation does not refetch.
  it('does not refetch when only the chart type changes', async () => {
    await renderLoaded()
    expect(getVillageMetrics).toHaveBeenCalledTimes(1)

    await fireEvent.click(screen.getByText('Bar'))
    await nextTick()

    expect(getVillageMetrics).toHaveBeenCalledTimes(1)
  })

  // ---- two programs: title row, figures row, program switch, Friends tabs ----
  describe('with both programs', () => {
    beforeEach(() => { getVillageMetrics.mockResolvedValue(BOTH) })

    // Pie | Bar lives in each pie-capable tab's filter row, not the title row:
    // in the title row it read as governing every chart, and on Activities it
    // did nothing.
    it('puts Download PDF in the title row and Pie/Bar in the filter row, not the title row', async () => {
      const { container } = await renderLoaded()
      const header = container.querySelector('.header-row')
      expect(within(header).getByRole('button', { name: /download pdf/i })).toBeTruthy()
      expect(within(header).queryByRole('button', { name: 'Pie' })).toBeNull()
      expect(within(header).queryByRole('button', { name: 'Bar' })).toBeNull()
      const filters = container.querySelector('.panel-filters')
      expect(within(filters).getByRole('button', { name: 'Pie' })).toBeTruthy()
      expect(within(filters).getByRole('button', { name: 'Bar' })).toBeTruthy()
    })

    it.each([
      ['sr', 'categories'],
      ['sr', 'services'],
      ['sr', 'outcomes'],
      ['friends', 'contact-types'],
    ])('shows a labelled Pie/Bar switch in the %s %s filter row', async (view, tab) => {
      mockRoute.query = { ...mockRoute.query, view, tab }
      const { container } = await renderFigures()
      await waitFor(() => expect(container.querySelector('.panel-filters')).toBeTruthy())
      const filters = container.querySelector('.panel-filters')
      expect(within(filters).getByRole('button', { name: 'Pie' })).toBeTruthy()
      expect(within(filters).getByRole('button', { name: 'Bar' })).toBeTruthy()
      // the visible "Chart" label names the switch
      const sw = filters.querySelector('.p-selectbutton')
      const labelId = sw.getAttribute('aria-labelledby')
      expect(labelId).toBeTruthy()
      expect(document.getElementById(labelId).textContent).toBe('Chart')
      // after the last dropdown: the switch is the row's last element
      expect(filters.lastElementChild).toBe(sw)
    })

    // One shared preference: Bar chosen on one card carries to the next tab.
    it('carries Bar from Categories to Services', async () => {
      mockRoute.query = { ...mockRoute.query, view: 'sr', tab: 'categories' }
      await renderLoaded()
      await fireEvent.click(screen.getByRole('button', { name: 'Bar' }))
      await waitFor(() => expect(mockRoute.query.chart).toBe('bar'))

      chartTypes = []
      await fireEvent.click(screen.getByRole('tab', { name: 'Services' }))
      await waitFor(() => expect(mockRoute.query.tab).toBe('services'))
      await waitFor(() => expect(chartTypes.length).toBeGreaterThan(0))
      expect(chartTypes).not.toContain('pie')
      expect(chartTypes).toContain('bar')
      // the Services tab's own switch shows Bar selected
      const bar = screen.getByRole('button', { name: 'Bar' })
      expect(bar.getAttribute('aria-pressed')).toBe('true')
    })

    it('shows both programs in the figures row', async () => {
      const { container } = await renderLoaded()
      const strip = container.querySelector('.summary-strip')
      expect(within(strip).getByText('Service Requests')).toBeTruthy()
      expect(within(strip).getByText('Friendly Calls & Visits')).toBeTruthy()
      expect(within(strip).getByText('2 h 30 m')).toBeTruthy()
      expect(within(strip).getByText('Members contacted')).toBeTruthy()
      expect(screen.getByText('Hub-cancelled requests are excluded from Service Requests counts.')).toBeTruthy()
    })

    it('offers Service Requests, Friendly Calls & Visits and People in the switch', async () => {
      const { container } = await renderLoaded()
      const sw = container.querySelector('.program-switch')
      expect(within(sw).getByRole('button', { name: 'Service Requests' })).toBeTruthy()
      expect(within(sw).getByRole('button', { name: 'Friendly Calls & Visits' })).toBeTruthy()
      expect(within(sw).getByRole('button', { name: 'People' })).toBeTruthy()
    })

    it('shows the round-trip toggle on Service Requests and People only', async () => {
      await renderLoaded()
      expect(screen.getByText('Round trip = 2 legs')).toBeTruthy()

      await fireEvent.click(screen.getByRole('button', { name: 'Friendly Calls & Visits' }))
      await waitFor(() => expect(mockRoute.query.view).toBe('friends'))
      expect(screen.queryByText('Round trip = 2 legs')).toBeNull()
      expect(screen.getByRole('tab', { name: 'Contact Types' })).toBeTruthy()
      expect(screen.getByRole('tab', { name: 'Activities' })).toBeTruthy()

      await fireEvent.click(screen.getByRole('button', { name: 'People' }))
      await waitFor(() => expect(mockRoute.query.view).toBe('people'))
      expect(screen.getByText('Round trip = 2 legs')).toBeTruthy()
    })

    it('switching program writes view and tab and keeps the range', async () => {
      await renderLoaded()
      await fireEvent.click(screen.getByRole('button', { name: 'Friendly Calls & Visits' }))
      await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled())
      expect(mockRouter.replace.mock.calls.at(-1)[0].query).toMatchObject({
        start: '2026-01-01', end: '2026-12-31', view: 'friends', tab: 'contact-types',
      })
    })

    it('renders Contact Types with the page chart type', async () => {
      mockRoute.query = { ...mockRoute.query, view: 'friends', tab: 'contact-types' }
      await renderFigures()
      await waitFor(() => expect(chartTypes.length).toBeGreaterThan(0))
      expect(chartTypes).toContain('pie')
      expect(screen.getAllByText('In-Person').length).toBeGreaterThan(0)
    })

    it('renders Activities as a bar chart while the page is in Pie mode', async () => {
      mockRoute.query = { ...mockRoute.query, view: 'friends', tab: 'activities' }
      await renderFigures()
      await waitFor(() => expect(chartTypes.length).toBeGreaterThan(0))
      expect(chartTypes).toContain('bar')
      expect(chartTypes).not.toContain('pie')
      // Always bars, so no switch anywhere on the page.
      expect(screen.queryByRole('button', { name: 'Pie' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Bar' })).toBeNull()
      expect(screen.getByText('% of reports')).toBeTruthy()
      expect(screen.getByText('A report can list several activities, so these add up to more than the total.')).toBeTruthy()
      // Companionship 3 of 3 reports
      expect(screen.getAllByText('Companionship').length).toBeGreaterThan(0)
      expect(screen.getAllByText('100%').length).toBeGreaterThan(0)
    })

    it('measures Activities by time spent', async () => {
      mockRoute.query = { ...mockRoute.query, view: 'friends', tab: 'activities' }
      await renderFigures()
      // PrimeVue Select opens on click and picks on mousedown
      await fireEvent.click(document.getElementById('actMeasure'))
      await fireEvent.mouseDown(await screen.findByRole('option', { name: 'Time spent' }))
      await waitFor(() => expect(screen.getByText('% of time')).toBeTruthy())
      // Companionship 2 h 30 m; Outing 1 h of the 2 h 30 m total
      expect(screen.getAllByText('2 h 30 m').length).toBeGreaterThan(1)
      expect(screen.getAllByText('1 h').length).toBeGreaterThan(0)
    })

    it('says so when a Friends chart has no reports', async () => {
      getVillageMetrics.mockResolvedValue({
        ...BOTH,
        friends: {
          ...FRIENDS,
          totals: { reports: 0, timeSpentMinutes: 0, volunteersActive: 0, membersContacted: 0 },
          byContactType: FRIENDS.byContactType.map(e => ({ ...e, reports: 0, timeSpentMinutes: 0 })),
          byActivity: FRIENDS.byActivity.map(e => ({ ...e, reports: 0, timeSpentMinutes: 0 })),
          cells: [],
        },
      })
      mockRoute.query = { ...mockRoute.query, view: 'friends', tab: 'contact-types' }
      await renderFigures()
      expect(screen.getByText('No reports in this range')).toBeTruthy()
    })

    it('lands an old ?tab=services link on Service Requests → Services', async () => {
      mockRoute.query = { ...mockRoute.query, tab: 'services' }
      await renderLoaded()
      expect(screen.getByRole('tab', { name: 'Services', selected: true })).toBeTruthy()
      expect(mockRouter.replace).not.toHaveBeenCalled()
    })
  })

  describe('with Friendly Calls & Visits only', () => {
    beforeEach(() => { getVillageMetrics.mockResolvedValue(FRIENDS_ONLY) })

    it('shows one figures group, no Service Requests entry and no round-trip toggle', async () => {
      const { container } = await renderFigures()
      const strip = container.querySelector('.summary-strip')
      expect(within(strip).getByText('Friendly Calls & Visits')).toBeTruthy()
      expect(within(strip).queryByText('Service Requests')).toBeNull()
      expect(screen.queryByRole('button', { name: 'Service Requests' })).toBeNull()
      expect(screen.getByRole('button', { name: 'People' })).toBeTruthy()
      expect(screen.queryByText('Round trip = 2 legs')).toBeNull()
      expect(screen.queryByText(/Hub-cancelled/)).toBeNull()
      // lands on the program it has
      expect(screen.getByRole('tab', { name: 'Contact Types' })).toBeTruthy()
    })

    it('opens People without service-request data', async () => {
      mockRoute.query = { ...mockRoute.query, view: 'people' }
      const { container } = await renderFigures()
      expect(screen.getByText('By member')).toBeTruthy()
      expect(screen.getByText('By volunteer')).toBeTruthy()
      expect(screen.queryByText('Round trip = 2 legs')).toBeNull()
      const tables = container.querySelectorAll('.metrics-people-table')
      expect(tables).toHaveLength(2)
      for (const table of tables) {
        expect(within(table).queryByText('Completed')).toBeNull()
        expect(within(table).queryByText('Service Requests')).toBeNull()
        expect(within(table).getByText('Time spent')).toBeTruthy()
      }
    })
  })
  describe('Download PDF', () => {
    // jsdom cannot navigate; the anchor click is recorded instead.
    let clickSpy
    beforeEach(() => { clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { clickSpy.lastDownload = this.download }) })
    afterEach(() => clickSpy.mockRestore())

    // Resolves once the PDF has been built and handed to the download anchor.
    async function downloadPdf () {
      await fireEvent.click(screen.getByRole('button', { name: /download pdf/i }))
      await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled())
      return buildMetricsPdf.mock.calls.at(-1)[0]
    }

    it('builds both programs and the merged People tables', async () => {
      getVillageMetrics.mockResolvedValue(BOTH)
      await renderLoaded()
      const report = await downloadPdf()
      expect(report.serviceRequests.strip).toEqual({ requests: 19, completed: 14, cancelled: 5, unmatched: 0 })
      expect(report.serviceRequests.legs).toBe(true)
      expect(report.friends.strip.map(s => s.label)).toEqual(['Reports', 'Time spent', 'Volunteers reporting', 'Members contacted'])
      expect(report.friends.views.activities.total).toBe(3)
      expect(report.people.showServiceRequests).toBe(true)
      expect(report.people.showFriends).toBe(true)
      expect(report.people.members.map(r => r.fullName)).toEqual(['Ada Member'])
      expect(report.people.members[0].completed).toBe(10)
    })

    it('prints the People tables in the order the page shows them', async () => {
      getVillageMetrics.mockResolvedValue({
        ...BOTH,
        friends: {
          ...FRIENDS,
          byMember: [
            { personId: 1, fullName: 'Ada Member', contacts: 3, timeSpentMinutes: 150, volunteers: [] },
            { personId: 5, fullName: 'Cal Caller', contacts: 2, timeSpentMinutes: 45, volunteers: [] },
            { personId: 6, fullName: 'Dot Dialer', contacts: 1, timeSpentMinutes: 300, volunteers: [] },
          ],
        },
      })
      mockRoute.query = { start: '2026-01-01', end: '2026-12-31', view: 'people' }
      const { container } = await renderLoaded()
      const memberTable = container.querySelectorAll('.metrics-people-table')[0]
      const shown = () => [...memberTable.querySelectorAll('tbody tr td:first-child')].map(td => td.textContent.trim())

      // No sort: name order, on screen and in the PDF.
      expect((await downloadPdf()).people.members.map(r => r.fullName)).toEqual(['Ada Member', 'Cal Caller', 'Dot Dialer'])

      // Completed descending: Ada (10) first, the two · rows after in name order.
      await fireEvent.click(within(memberTable).getByText('Completed'))
      await fireEvent.click(within(memberTable).getByText('Completed'))
      await waitFor(() => expect(shown()).toEqual(['Ada Member', 'Cal Caller', 'Dot Dialer']))
      // Time spent descending.
      await fireEvent.click(within(memberTable).getByText('Time spent'))
      await fireEvent.click(within(memberTable).getByText('Time spent'))
      await waitFor(() => expect(shown()).toEqual(['Dot Dialer', 'Ada Member', 'Cal Caller']))
      // downloadPdf waits on createObjectURL: clear the first download's call.
      URL.createObjectURL.mockClear()
      buildMetricsPdf.mockClear()
      const report = await downloadPdf()
      expect(report.people.members.map(r => r.fullName)).toEqual(shown())
      // The volunteer table keeps its own (unset) sort.
      expect(report.people.volunteers.map(r => r.fullName)).toEqual(['Bob Volunteer'])
    })

    it('captures Activities as a bar chart at bar size, whatever the page shows', async () => {
      getVillageMetrics.mockResolvedValue(BOTH)
      // pie mode, and the Service Requests tab on screen: no Friends chart mounted
      await renderLoaded()
      await downloadPdf()
      const types = captureChart.mock.calls.map(c => c[2])
      // categories, services, outcomes, contact types follow the page; activities is bar
      expect(types).toEqual(['pie', 'pie', 'pie', 'pie', 'bar'])
      const activities = captureChart.mock.calls[4]
      expect(activities[0].map(s => s.label)).toEqual(['Companionship', 'Outing'])
      expect(activities[1].size).toBe(BAR_WIDTH * 3)
    })

    it('charts Friendly Calls & Visits at All and Reports, not the on-screen filter', async () => {
      getVillageMetrics.mockResolvedValue(BOTH)
      mockRoute.query = { ...mockRoute.query, view: 'friends', tab: 'contact-types' }
      await renderFigures()
      // Measure: Time spent on screen; the PDF still charts Reports
      await fireEvent.click(document.getElementById('ctMeasure'))
      await fireEvent.mouseDown(await screen.findByRole('option', { name: 'Time spent' }))
      await waitFor(() => expect(screen.getAllByText('1 h 30 m').length).toBeGreaterThan(0))
      const report = await downloadPdf()
      expect(report.friends.views.contactTypes.rows.map(r => r.value)).toEqual([1, 2, 0])
    })

    // A friend:read-only caller used to hit a TypeError here.
    it('builds a PDF without Service Requests for a friend:read-only caller', async () => {
      getVillageMetrics.mockResolvedValue(FRIENDS_ONLY)
      await renderFigures()
      const report = await downloadPdf()
      expect(report.serviceRequests).toBeNull()
      expect(report.friends).not.toBeNull()
      expect(report.people.showServiceRequests).toBe(false)
      await expect(buildMetricsPdf.mock.results.at(-1).value).resolves.toBeInstanceOf(Uint8Array)
      expect(clickSpy.lastDownload).toBe('testville-metrics-2026-01-01-2026-12-31.pdf')
    })

    it('builds a PDF without Friendly Calls & Visits for an sr:read-only caller', async () => {
      await renderLoaded()
      const report = await downloadPdf()
      expect(report.friends).toBeNull()
      expect(report.people.showFriends).toBe(false)
    })
  })
})

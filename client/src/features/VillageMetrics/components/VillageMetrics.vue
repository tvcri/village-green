<!-- client/src/features/VillageMetrics/components/VillageMetrics.vue -->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import TabPanels from 'primevue/tabpanels'
import TabPanel from 'primevue/tabpanel'
import Select from 'primevue/select'
import ToggleSwitch from 'primevue/toggleswitch'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import SelectButton from 'primevue/selectbutton'
import SplitButton from 'primevue/splitbutton'
import { captureChart } from '../lib/captureCharts.js'
import { buildMetricsPdf, chartDrawHeight, chartSlotWidth } from '../lib/metricsPdf.js'
import { getVillageMetrics } from '../api/villageMetricsApi.js'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'
import { useRefetchOnChange } from '../../../shared/composables/useRefetchOnChange.js'
import { presetRange, isValidRange } from '../lib/rangePresets.js'
import {
  STATUS_LABELS,
  STATUS_OPTIONS,
  CATEGORY_COLORS,
  categoryChart,
  serviceChart,
  outcomesChart,
  stripStats,
} from '../lib/metricsView.js'
import {
  formatMinutes,
  friendsStrip,
  contactTypeChart,
  activityChart,
  mergePeople,
  sortPeople,
} from '../lib/friendsView.js'
import { CONTACT_TYPES, ACTIVITY_TYPES, activityLabel } from '../../../shared/lib/fcvVocabulary.js'
import { CHART_TYPE_OPTIONS, PROGRAM_TABS, availablePrograms, resolveView, viewQuery } from '../lib/viewState.js'
import { dateToServiceDate } from '../../../shared/lib/civilDate.js'
import { csvFilename } from '../lib/metricsCsv.js'
import MetricsRangePicker from './MetricsRangePicker.vue'
import MetricsPeopleTable from './MetricsPeopleTable.vue'
import MetricsSummaryStrip from './MetricsSummaryStrip.vue'
import MetricsChartCard from './MetricsChartCard.vue'

defineOptions({ name: 'VillageMetrics' })

const route = useRoute()
const router = useRouter()

// "today" as a civil string — reading the clock is allowed; parsing a stored value is not.
const todayCivil = dateToServiceDate(new Date())

const villageId = computed(() => String(route.params.villageId))
const range = computed(() => ({ start: route.query.start, end: route.query.end }))

// Identity-stable watch source. `range` returns a NEW object literal each evaluation, and
// watch compares non-deep sources with Object.is — so watching `range` refetches on ANY
// navigation, including a tab-only one (vue-router builds a fresh query object per
// navigation, which invalidates the computed even when start/end are unchanged).
// A primitive string collapses that to a real value comparison.
const rangeKey = computed(() => `${route.query.start}|${route.query.end}`)

// Normalize the URL to a valid range (default = this-year) whenever it is missing/invalid.
// Spreads the existing query so a normalize doesn't drop the `tab` selection.
function normalizeRange () {
  if (!isValidRange(range.value)) {
    const def = presetRange('thisYear', todayCivil)
    router.replace({ query: { ...route.query, start: def.start, end: def.end } })
    return false // a replace will re-trigger the watcher with a valid range
  }
  return true
}

const { state: metrics, isLoading, execute } = useAsyncState(
  () => getVillageMetrics(villageId.value, range.value.start, range.value.end),
  { immediate: false },
)

// Fetch only when the range is valid; normalize otherwise.
function fetchIfValid () {
  if (normalizeRange()) execute()
}

// Refetch on any villageId or range change. Watches `rangeKey` (a primitive) rather
// than `range` (an object literal), so this fires exactly when start/end actually
// change — notably NOT when only `tab` changes. It does not fire on initial mount
// (watch is lazy by default).
useRefetchOnChange([villageId, rangeKey], fetchIfValid)

// The single mount trigger. onMounted fires once; fetchIfValid either executes
// (valid query) or router.replaces the default — and that replace changes route.query,
// which the useRefetchOnChange watcher above then picks up to run the one real fetch.
// Net: exactly one fetch on entry (no double-fetch, no replace loop, because a valid
// range makes normalizeRange a no-op that returns true).
onMounted(() => fetchIfValid())

// Spread the existing query so changing the range preserves the active `tab`.
function onRangeUpdate ({ start, end }) {
  router.replace({ query: { ...route.query, start, end } })
}

// ---- which programs the caller may see ----
// The API sends each program's fields only with its read permission, so the
// response itself says which programs this page has.
const hasSr = computed(() => !!metrics.value?.totals)
const hasFriends = computed(() => !!metrics.value?.friends)
const available = computed(() => ({ sr: hasSr.value, friends: hasFriends.value }))

// ---- program switch + tab selection (URL-backed) ----
// ?view=sr|friends|people&tab=<tab>; old ?tab= links resolve to the same view
// (viewState.js). Unknown or unavailable values fall back rather than writing a
// correction, so a hand-typed bad value renders sanely without an extra history
// entry. Setters spread route.query so start/end and chart survive.
const PROGRAM_LABELS = {
  sr: 'Service Requests',
  friends: 'Friendly Calls & Visits',
  people: 'People',
}

const programOptions = computed(() => availablePrograms(available.value)
  .map(value => ({ label: PROGRAM_LABELS[value], value })))

const view = computed(() => resolveView(route.query, available.value))

function replaceView (program, tabValue) {
  const query = { ...route.query, ...viewQuery(program, tabValue) }
  if (query.tab === undefined) delete query.tab
  router.replace({ query })
}

const program = computed({
  get: () => view.value.program,
  set: (value) => {
    if (!(value in PROGRAM_TABS) || value === view.value.program) return
    replaceView(value, PROGRAM_TABS[value][0] ?? '')
  },
})

const tab = computed({
  get: () => view.value.tab,
  set: (value) => {
    if (!PROGRAM_TABS[view.value.program].includes(value)) return
    replaceView(view.value.program, value)
  },
})

// Round trips only change service-request counts: the SR charts, and the
// Completed column on People.
const showLegs = computed(() => hasSr.value && (program.value === 'sr' || program.value === 'people'))

// ---- chart type (URL-backed) ----
const CHART_TYPE_VALUES = CHART_TYPE_OPTIONS.map(o => o.value)

// Same shape as `tab` above: ?chart= is read when present and valid, and a
// fresh visit falls back to the 'pie' default exactly as a fresh visit falls
// back to the Categories tab and the this-year range. Being in the URL means a
// reload keeps the choice and a link can be shared already in bar mode.
// Unknown values fall back rather than writing a correction, so ?chart=banana
// renders sanely without an extra history entry.
const chartType = computed({
  get: () => (CHART_TYPE_VALUES.includes(route.query.chart) ? route.query.chart : 'pie'),
  set: (value) => {
    if (!CHART_TYPE_VALUES.includes(value)) return
    router.replace({ query: { ...route.query, chart: value } })
  },
})

// ---- view state ----
const legs = ref(true) // default ON: a round-trip ride counts as 2 legs, whatever its outcome
const showLegsInfo = ref(false)
const catStatus = ref('completed')
const svcStatus = ref('completed')
const svcCategory = ref('all')

const categoryOptions = [
  { label: 'All categories', value: 'all' },
  ...Object.keys(CATEGORY_COLORS).map(c => ({ label: c, value: c })),
]

// Friendly Calls & Visits tabs: each charts one dimension, filtered by the other.
const ctActivity = ref('all')
const ctMeasure = ref('reports')
const actContactType = ref('all')
const actMeasure = ref('reports')

const MEASURE_OPTIONS = [
  { label: 'Reports', value: 'reports' },
  { label: 'Time spent', value: 'time' },
]
const activityOptions = [
  { label: 'All activities', value: 'all' },
  ...ACTIVITY_TYPES.map(code => ({ label: activityLabel(code), value: code })),
]
const contactTypeOptions = [
  { label: 'All contact types', value: 'all' },
  ...CONTACT_TYPES.map(type => ({ label: type, value: type })),
]

// "No completed requests in this range" / "No requests in this range" for 'all'.
function emptyMessageFor (sel) {
  const label = sel === 'all' ? '' : `${(STATUS_LABELS[sel] ?? sel).toLowerCase()} `
  return `No ${label}requests in this range`
}

// ---- derived views ----
const hasData = computed(() => !!metrics.value)

// The service-request figures as an object; the PDF reads this shape.
const strip = computed(() => (hasSr.value ? stripStats(metrics.value, legs.value) : null))

// Figures row: one group per program present. Never a combined figure.
const stripGroups = computed(() => {
  const groups = []
  if (hasSr.value) {
    const s = strip.value
    groups.push({
      label: PROGRAM_LABELS.sr,
      accent: 'sr',
      stats: [
        { label: 'Requests', value: s.requests },
        { label: 'Completed', value: s.completed },
        { label: 'Cancelled', value: s.cancelled },
        { label: 'Unmatched', value: s.unmatched },
      ],
    })
  }
  if (hasFriends.value) {
    groups.push({ label: PROGRAM_LABELS.friends, accent: 'friends', stats: friendsStrip(metrics.value.friends) })
  }
  return groups
})

const categoryView = computed(() => {
  if (!hasSr.value) return null
  return {
    ...categoryChart(metrics.value.byCategory, catStatus.value, legs.value),
    emptyMessage: emptyMessageFor(catStatus.value),
  }
})

const serviceView = computed(() => {
  if (!hasSr.value) return null
  return {
    ...serviceChart(metrics.value.byServiceType, svcStatus.value, svcCategory.value, legs.value),
    emptyMessage: emptyMessageFor(svcStatus.value),
  }
})

const outcomesView = computed(() => {
  if (!hasSr.value) return null
  return {
    ...outcomesChart(metrics.value.totals, legs.value),
    emptyMessage: 'No requests in this range',
  }
})

// CSV Value-column header: minutes are labeled, report counts say what they count.
const valueHeaderFor = measure => (measure === 'time' ? 'Time spent (minutes)' : 'Reports')
const formatFor = measure => (measure === 'time' ? formatMinutes : String)

const contactTypeView = computed(() => {
  if (!hasFriends.value) return null
  return {
    ...contactTypeChart(metrics.value.friends, ctActivity.value, ctMeasure.value),
    formatValue: formatFor(ctMeasure.value),
    valueHeader: valueHeaderFor(ctMeasure.value),
    emptyMessage: 'No reports in this range',
  }
})

// Not a partition: a report lists several activities, so the rows overlap.
// Always a bar chart, with the report (or time) total supplied and the
// percentage column labeled as a share of it rather than a slice.
const activityView = computed(() => {
  if (!hasFriends.value) return null
  return {
    ...activityChart(metrics.value.friends, actContactType.value, actMeasure.value),
    formatValue: formatFor(actMeasure.value),
    valueHeader: valueHeaderFor(actMeasure.value),
    tallLegend: true,
    pctHeader: actMeasure.value === 'time' ? '% of time' : '% of reports',
    note: 'A report can list several activities, so these add up to more than the total.',
    emptyMessage: 'No reports in this range',
  }
})

// People counts are "completed" counts, so the legs bump always applies when the
// toggle is on. Done here, before the rows meet the other program's.
function adjustPeople (rows) {
  return rows.map(r => ({ ...r, count: r.count + (legs.value ? (r.completedRoundTrips ?? 0) : 0) }))
}

// Service-request rows only, legs-adjusted, before the merge.
const memberRows = computed(() => (hasSr.value ? adjustPeople(metrics.value.byMember ?? []) : []))
const volunteerRows = computed(() => (hasSr.value ? adjustPeople(metrics.value.byVolunteer ?? []) : []))

// The People tables: both programs, one row per person. A program the page
// does not have is passed as null, so its columns stay hidden.
const memberPeople = computed(() => mergePeople('member',
  hasSr.value ? memberRows.value : null,
  hasFriends.value ? metrics.value.friends.byMember : null))
const volunteerPeople = computed(() => mergePeople('volunteer',
  hasSr.value ? volunteerRows.value : null,
  hasFriends.value ? metrics.value.friends.byVolunteer : null))

// Each People table's sort, held here so the PDF prints the rows in the order
// the page shows them. Plain refs, like the other view state: a sort survives a
// switch to another program, and a PDF downloaded from there uses it too.
const memberSort = ref({ field: null, order: null })
const volunteerSort = ref({ field: null, order: null })
const sortedMemberPeople = computed(() => sortPeople(memberPeople.value, memberSort.value.field, memberSort.value.order))
const sortedVolunteerPeople = computed(() => sortPeople(volunteerPeople.value, volunteerSort.value.field, volunteerSort.value.order))

// Filenames carry the filter state because the contents do: without it, four
// downloads at different statuses all collide as one name in Downloads.
function nameFor (table, state) {
  return csvFilename({
    villageName: metrics.value?.villageName || 'village',
    table,
    state,
    start: range.value.start,
    end: range.value.end,
  })
}

const categoryCsvName = computed(() => nameFor('categories', catStatus.value))
const serviceCsvName = computed(() => nameFor('services', svcStatus.value))
const outcomesCsvName = computed(() => nameFor('outcomes', ''))
// State: the filter when one is set, then the measure.
const friendsState = (filter, measure) => [filter === 'all' ? '' : filter, measure].filter(Boolean).join('-')
const contactTypeCsvName = computed(() => nameFor('contact-types', friendsState(ctActivity.value, ctMeasure.value)))
const activityCsvName = computed(() => nameFor('activities', friendsState(actContactType.value, actMeasure.value)))
const memberCsvName = computed(() => nameFor('members', ''))
const volunteerCsvName = computed(() => nameFor('volunteers', ''))

// ---- PDF export ----
// No spinner: a measured export runs ~200ms, where a spinner would only flash.
// The disabled button plus a changed label is enough, and it also prevents the
// double-click-two-PDFs race.
const isExporting = ref(false)

// Chart.js is loaded on demand so the export path costs nothing until used.
async function chartDeps () {
  const { default: Chart } = await import('chart.js/auto')
  return {
    createCanvas: (w, h = w) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      return c
    },
    createChart: (canvas, cfg) => new Chart(canvas, cfg),
  }
}

// Captures render at 3x the PDF's point size so the raster holds up in print.
// The canvas MUST have the same proportions as the box it is drawn into: a bar
// capture at the pie's default square width but a taller height gets squashed
// horizontally by pdf-lib to fit. So both dimensions derive from the PDF's own
// measurements — chartSlotWidth() for width, chartDrawHeight() for height.
const CAPTURE_SCALE = 3

function captureFor (view, deps, type = chartType.value) {
  const sized = type === 'bar'
    ? {
        ...deps,
        size: chartSlotWidth('bar') * CAPTURE_SCALE,
        // Must match the height drawChartSection will draw it at, or pdf-lib
        // stretches the raster to fit.
        height: chartDrawHeight(view.slices.length, 'bar') * CAPTURE_SCALE,
      }
    : deps
  return captureChart(view.slices, sized, type)
}

// chartType and sliceCount ride along on each view so drawChartSection can
// size the image the same way the capture did. sliceCount is the BAR count,
// which differs from rows.length: Services merges its tail into a single
// "Other" slice while the legend lists every row.
function pdfServiceRequests (deps) {
  if (!hasSr.value) return null
  const cat = categoryView.value
  const svc = serviceView.value
  const out = outcomesView.value
  return {
    legs: legs.value,
    strip: strip.value,
    images: {
      categories: captureFor(cat, deps),
      services: captureFor(svc, deps),
      outcomes: captureFor(out, deps),
    },
    views: {
      categories: { rows: cat.rows, sliceCount: cat.slices.length, status: catStatus.value, emptyMessage: cat.emptyMessage, chartType: chartType.value },
      services: { rows: svc.rows, sliceCount: svc.slices.length, status: svcStatus.value, category: svcCategory.value, emptyMessage: svc.emptyMessage, chartType: chartType.value },
      outcomes: { rows: out.rows, sliceCount: out.slices.length, emptyMessage: out.emptyMessage, chartType: chartType.value },
    },
  }
}

// The PDF charts Friendly Calls & Visits at the All filter and the Reports
// measure, whatever the tabs show. Built from the payload rather than the
// on-screen charts, so it works when that program's tab never mounted.
// Activities is always a bar chart, captured at bar size.
function pdfFriends (deps) {
  if (!hasFriends.value) return null
  const friends = metrics.value.friends
  const ct = contactTypeChart(friends, 'all', 'reports')
  const act = activityChart(friends, 'all', 'reports')
  return {
    strip: friendsStrip(friends),
    images: {
      contactTypes: captureFor(ct, deps),
      activities: captureFor(act, deps, 'bar'),
    },
    views: {
      contactTypes: { rows: ct.rows, sliceCount: ct.slices.length, chartType: chartType.value, emptyMessage: 'No reports in this range' },
      activities: { rows: act.rows, sliceCount: act.slices.length, total: act.total, emptyMessage: 'No reports in this range' },
    },
  }
}

async function onDownloadPdf () {
  isExporting.value = true
  try {
    const deps = await chartDeps()
    const bytes = await buildMetricsPdf({
      villageName: metrics.value?.villageName || 'Village',
      start: range.value.start,
      end: range.value.end,
      serviceRequests: pdfServiceRequests(deps),
      friends: pdfFriends(deps),
      people: {
        members: sortedMemberPeople.value,
        volunteers: sortedVolunteerPeople.value,
        showServiceRequests: hasSr.value,
        showFriends: hasFriends.value,
      },
    })

    saveBlob(new Blob([bytes], { type: 'application/pdf' }), pdfName.value)
  } finally {
    isExporting.value = false
  }
}

// Shared by the PDF and JSON downloads. The CSV path uses downloadCsv() from
// csvUtils.js instead — it owns its own text/csv Blob and the same anchor dance.
function saveBlob (blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// Reuses csvFilename's slug + range construction, swapping the extension —
// so PDF, JSON and the seven CSVs all carry the same village/range identity.
function exportName (ext) {
  return csvFilename({
    villageName: metrics.value?.villageName || 'village',
    table: 'metrics',
    state: '',
    start: range.value.start,
    end: range.value.end,
  }).replace(/\.csv$/, ext)
}

const pdfName = computed(() => exportName('.pdf'))
const jsonName = computed(() => exportName('.json'))

// The RAW API response, deliberately unfiltered: no status/category selection
// and no legs doubling, because those are client-side interpretations of this
// payload rather than part of it. The seven CSVs cover the filtered views; `friends` rides along in it.
function onDownloadJson () {
  if (!metrics.value) return
  const json = JSON.stringify(metrics.value, null, 2)
  saveBlob(new Blob([json], { type: 'application/json' }), jsonName.value)
}

const exportMenuItems = computed(() => [
  {
    label: 'Download JSON',
    icon: 'pi pi-code',
    command: onDownloadJson,
  },
])

// Dashboard-wide help. The round-trip dialog (showLegsInfo) stays scoped to its
// toggle; this one covers the whole page and links out to the full guide.
const showDashboardHelp = ref(false)

// Prefix-aware, following init.js/router: under a prefixed deployment the asset
// lives at `${pathPrefix}guides/...`, not at the domain root. NOT '/docs/' —
// the API mounts Sphinx output there (bootstrap/docs.js), and the client only
// wins today by middleware registration order.
const GUIDE_URL = `${globalThis.VG?.Env?.pathPrefix ?? '/'}guides/village-metrics-guide.pdf`

</script>

<template>
  <div class="village-metrics">
    <header class="metrics-header">
      <div class="header-row">
        <h1>{{ metrics?.villageName || 'Village' }} — Metrics</h1>
        <div class="header-actions">
          <template v-if="hasData">
            <SplitButton
              icon="pi pi-file-pdf"
              :label="isExporting ? 'Preparing…' : 'Download PDF'"
              :disabled="isExporting"
              :model="exportMenuItems"
              @click="onDownloadPdf"
            />
          </template>
          <Button
            icon="pi pi-question-circle"
            text
            rounded
            class="help-button"
            v-tooltip.left="'About the Metrics Dashboard'"
            aria-label="About the Metrics Dashboard"
            @click="showDashboardHelp = true"
          />
        </div>
      </div>
      <MetricsRangePicker
        v-if="isValidRange(range)"
        :start="range.start"
        :end="range.end"
        :today="todayCivil"
        @update:range="onRangeUpdate"
      />
    </header>

    <div v-if="isLoading" class="loading-state"><p>Loading metrics…</p></div>

    <template v-else-if="hasData">
      <MetricsSummaryStrip :groups="stripGroups" />
      <p v-if="hasSr" class="exclusion-note">Hub-cancelled requests are excluded from Service Requests counts.</p>

      <div class="program-nav">
        <SelectButton
          v-model="program"
          class="program-switch"
          :options="programOptions"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          aria-label="Program"
        />
        <div v-if="showLegs" class="legs-toggle">
          <ToggleSwitch v-model="legs" inputId="legsToggle" />
          <label for="legsToggle">Round trip = 2 legs</label>
          <Button
            icon="pi pi-info-circle"
            text
            rounded
            severity="secondary"
            aria-label="About round-trip ride counting"
            @click="showLegsInfo = true"
          />
        </div>
      </div>

      <Tabs v-if="program === 'sr'" v-model:value="tab" lazy>
        <TabList>
          <Tab value="categories">Categories</Tab>
          <Tab value="services">Services</Tab>
          <Tab value="outcomes">Outcomes</Tab>
        </TabList>
        <TabPanels>
          <TabPanel value="categories">
            <div class="panel-filters">
              <label for="catStatus">Status</label>
              <Select
                inputId="catStatus"
                v-model="catStatus"
                :options="STATUS_OPTIONS"
                optionLabel="label"
                optionValue="value"
              />
              <span id="catChartLabel" class="filter-label">Chart</span>
              <SelectButton
                v-model="chartType"
                :options="CHART_TYPE_OPTIONS"
                optionLabel="label"
                optionValue="value"
                :allowEmpty="false"
                ariaLabelledby="catChartLabel"
              />
            </div>
            <MetricsChartCard v-bind="categoryView" :csvFilename="categoryCsvName" :chartType="chartType" />
          </TabPanel>

          <TabPanel value="services">
            <div class="panel-filters">
              <label for="svcStatus">Status</label>
              <Select
                inputId="svcStatus"
                v-model="svcStatus"
                :options="STATUS_OPTIONS"
                optionLabel="label"
                optionValue="value"
              />
              <label for="svcCategory">Category</label>
              <Select
                inputId="svcCategory"
                v-model="svcCategory"
                :options="categoryOptions"
                optionLabel="label"
                optionValue="value"
              />
              <span id="svcChartLabel" class="filter-label">Chart</span>
              <SelectButton
                v-model="chartType"
                :options="CHART_TYPE_OPTIONS"
                optionLabel="label"
                optionValue="value"
                :allowEmpty="false"
                ariaLabelledby="svcChartLabel"
              />
            </div>
            <MetricsChartCard v-bind="serviceView" :csvFilename="serviceCsvName" :chartType="chartType" />
          </TabPanel>

          <TabPanel value="outcomes">
            <!-- No filters here; the row holds the switch so it sits where it
                 does on the other tabs. -->
            <div class="panel-filters">
              <span id="outChartLabel" class="filter-label">Chart</span>
              <SelectButton
                v-model="chartType"
                :options="CHART_TYPE_OPTIONS"
                optionLabel="label"
                optionValue="value"
                :allowEmpty="false"
                ariaLabelledby="outChartLabel"
              />
            </div>
            <MetricsChartCard v-bind="outcomesView" :csvFilename="outcomesCsvName" :chartType="chartType" />
          </TabPanel>
        </TabPanels>
      </Tabs>

      <Tabs v-else-if="program === 'friends'" v-model:value="tab" lazy>
        <TabList>
          <Tab value="contact-types">Contact Types</Tab>
          <Tab value="activities">Activities</Tab>
        </TabList>
        <TabPanels>
          <TabPanel value="contact-types">
            <div class="panel-filters">
              <label for="ctActivity">Activity</label>
              <Select
                inputId="ctActivity"
                v-model="ctActivity"
                :options="activityOptions"
                optionLabel="label"
                optionValue="value"
              />
              <label for="ctMeasure">Measure</label>
              <Select
                inputId="ctMeasure"
                v-model="ctMeasure"
                :options="MEASURE_OPTIONS"
                optionLabel="label"
                optionValue="value"
              />
              <span id="ctChartLabel" class="filter-label">Chart</span>
              <SelectButton
                v-model="chartType"
                :options="CHART_TYPE_OPTIONS"
                optionLabel="label"
                optionValue="value"
                :allowEmpty="false"
                ariaLabelledby="ctChartLabel"
              />
            </div>
            <MetricsChartCard v-bind="contactTypeView" :csvFilename="contactTypeCsvName" :chartType="chartType" />
          </TabPanel>

          <TabPanel value="activities">
            <div class="panel-filters">
              <label for="actContactType">Contact type</label>
              <Select
                inputId="actContactType"
                v-model="actContactType"
                :options="contactTypeOptions"
                optionLabel="label"
                optionValue="value"
              />
              <label for="actMeasure">Measure</label>
              <Select
                inputId="actMeasure"
                v-model="actMeasure"
                :options="MEASURE_OPTIONS"
                optionLabel="label"
                optionValue="value"
              />
            </div>
            <!-- Activities overlap, so a pie would misread them: always bars. -->
            <MetricsChartCard v-bind="activityView" :csvFilename="activityCsvName" chartType="bar" />
          </TabPanel>
        </TabPanels>
      </Tabs>

      <div v-else class="people-stack">
        <section class="metrics-section">
          <h2>By member</h2>
          <p class="caption">Each row shows all of that person's activity in this range.</p>
          <MetricsPeopleTable
            v-model:sortField="memberSort.field"
            v-model:sortOrder="memberSort.order"
            kind="member"
            :rows="memberPeople"
            :showServiceRequests="hasSr"
            :showFriends="hasFriends"
            :csvFilename="memberCsvName"
          />
        </section>
        <section class="metrics-section">
          <h2>By volunteer</h2>
          <p class="caption">Each row shows all of that person's activity in this range.</p>
          <MetricsPeopleTable
            v-model:sortField="volunteerSort.field"
            v-model:sortOrder="volunteerSort.order"
            kind="volunteer"
            :rows="volunteerPeople"
            :showServiceRequests="hasSr"
            :showFriends="hasFriends"
            :csvFilename="volunteerCsvName"
          />
        </section>
      </div>
    </template>

    <Dialog
      v-model:visible="showDashboardHelp"
      modal
      header="About the Metrics Dashboard"
      :style="{ width: '32rem' }"
      :breakpoints="{ '640px': '90vw' }"
    >
      <p class="help-body">
        The Metrics Dashboard shows a Village's Service Requests and Friendly
        Calls &amp; Visits for a reporting period you choose. The figures at the
        top summarize each program. Use the switch below them to choose Service
        Requests, Friendly Calls &amp; Visits, or People, then explore the charts
        and tables, change how they are displayed, and download reports. The
        dashboard updates automatically as new information is entered into the
        system.
      </p>
      <p class="help-body">
        For more details, see
        <a :href="GUIDE_URL" target="_blank" rel="noopener">
          How to Use the Village Metrics Dashboard
          <i class="pi pi-external-link help-link-icon" aria-hidden="true" />
        </a>
        <span class="help-meta">(PDF, 8 pages) (describes the earlier layout)</span>
      </p>
    </Dialog>

    <Dialog
      v-model:visible="showLegsInfo"
      modal
      header="Round-trip Rides"
      :style="{ width: '28rem' }"
      :breakpoints="{ '640px': '90vw' }"
    >
      <p class="legs-info-body">
        Many health insurers count round-trip rides to medical appointments as
        TWO services even if the driver waited for the insured and provided the
        return trip home. This dashboard follows that practice, and applies it
        to every outcome, so a round-trip ride that went unmatched or was
        cancelled also counts as two. Completed, cancelled and unmatched are
        then counted on the same basis. The "Round trip = 2 legs" toggle turns
        this on and off. It is on by default; turn it off to count each ride
        once.
      </p>
    </Dialog>
  </div>
</template>

<style scoped>
.village-metrics { padding: 1rem 1.5rem; }
.metrics-header { margin-bottom: 1rem; }
.exclusion-note { color: var(--color-text-muted, #6b7280); font-size: 0.8rem; margin: 0 0 0.75rem; }
.metrics-section { margin-bottom: 2rem; }
.caption { color: var(--color-text-muted, #6b7280); font-size: 0.85rem; margin: 0 0 0.5rem; }
/* The program switch, then (Service Requests and People only) the round-trip
   toggle under it, beside the tabs it affects. */
.program-nav {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
  margin-bottom: 0.5rem;
}
.legs-toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.legs-toggle label { font-size: 0.9rem; cursor: pointer; }
.legs-info-body { margin: 0; line-height: 1.5; }
/* Title left; page-wide controls (Download PDF) and Help flush right. Pie/Bar
   sits in each pie-capable tab's filter row, not here: in the title row it read
   as governing every chart, and Activities is always bars.
   Align to the center so the small help button sits with the heading rather
   than above it. */
.header-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
}
.header-row h1 { margin: 0; }
.header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin-left: auto;
}
/* Deliberately understated: this is a secondary affordance next to the page
   title, not a call to action. Opacity rather than a fixed color so it stays
   correct in both themes; full strength on hover/focus keeps it discoverable.
   Focus-visible is excluded from the dimming so keyboard focus stays obvious. */
.help-button {
  opacity: 0.75;
  transition: opacity 0.15s ease;
}
.help-button :deep(.pi) { font-size: 1.25rem; }
.help-button:hover,
.help-button:focus-visible { opacity: 1; }
.help-body { margin: 0 0 0.75rem; line-height: 1.5; }
.help-body:last-child { margin-bottom: 0; }
.help-link-icon { font-size: 0.75rem; margin-left: 0.25rem; }
.help-meta { color: var(--color-text-muted, #6b7280); font-size: 0.85rem; margin-left: 0.35rem; }
.panel-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-bottom: 1rem;
}
.panel-filters label,
.panel-filters .filter-label { color: var(--color-text-muted, #6b7280); font-size: 0.85rem; }
/* Stacked, not side by side: each table carries both programs' columns.
   min-width: 0 lets a wide table scroll inside its own wrapper on a phone. */
.people-stack { min-width: 0; }
.loading-state { padding: 2rem; }

@media (max-width: 640px) {
  /* 1.5rem each side is a meaningful slice of a 320px screen; the content needs
     it back more than the page needs the gutter. */
  .village-metrics { padding: 1rem 0.75rem; }

  /* Each filter gets its own line: label above control, control full-width,
     rather than four items competing for one row. */
  .panel-filters { flex-direction: column; align-items: stretch; gap: 0.5rem; }
  .panel-filters :deep(.p-select) { width: 100%; }
  /* Two short options: keep the switch its natural width, not stretched. */
  .panel-filters :deep(.p-selectbutton) { align-self: flex-start; }
}
</style>

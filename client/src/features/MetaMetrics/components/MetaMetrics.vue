<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import TabPanels from 'primevue/tabpanels'
import TabPanel from 'primevue/tabpanel'
import SelectButton from 'primevue/selectbutton'
import Select from 'primevue/select'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import MetaOutcomesCard from './MetaOutcomesCard.vue'
import MetricsSummaryStrip from '../../VillageMetrics/components/MetricsSummaryStrip.vue'
import MetaPeoplePanel from './MetaPeoplePanel.vue'
import { getMetaMetrics } from '../api/metaMetricsApi.js'
import { byVillage, STATUS_SERIES } from '../lib/reduceCells.js'
import { byVillageCategory, CATEGORY_SERIES } from '../lib/byVillageCategory.js'
import { byVillageService, serviceSeries, drilldownCategories } from '../lib/byVillageService.js'
import { orderRows, DEFAULT_SORT } from '../lib/orderRows.js'
import { metaStripStats } from '../lib/stripStats.js'
import { metaCsvFilename, metaPdfFilename, matrixColumns, matrixCells } from '../lib/matrixTable.js'
import {
  SUMMARY_SERIES, CONTACT_TYPE_SERIES, ACTIVITY_SERIES,
  summaryRows, contactTypeRows, activityRows, hubRow, overlapNote,
} from '../lib/friendsByVillage.js'
import { PROGRAM_TABS, availablePrograms, resolveView } from '../lib/viewState.js'
import { formatMinutes, friendsStrip } from '../../VillageMetrics/lib/friendsView.js'
import { CONTACT_TYPES, ACTIVITY_TYPES, activityLabel } from '../../../shared/lib/fcvVocabulary.js'
import { toCsv, downloadCsv } from '../../../shared/lib/csvUtils.js'
import { buildMetaMetricsPdf } from '../lib/metaMetricsPdf.js'
import { getHttpStatus } from '../../../shared/api/apiClient.js'
import { dateToServiceDate } from '../../../shared/lib/civilDate.js'
import { useToast } from 'primevue/usetoast'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'
import { useRefetchOnChange } from '../../../shared/composables/useRefetchOnChange.js'
import { presetRange, isValidRange } from '../../VillageMetrics/lib/rangePresets.js'
import MetricsRangePicker from '../../VillageMetrics/components/MetricsRangePicker.vue'

defineOptions({ name: 'MetaMetrics' })

const route = useRoute()
const router = useRouter()

// "today" as a civil string — reading the clock is allowed; parsing a stored value is not.
const todayCivil = dateToServiceDate(new Date())

const range = computed(() => ({ start: route.query.start, end: route.query.end }))

// Identity-stable watch source. `range` returns a NEW object literal each evaluation, and
// watch compares non-deep sources with Object.is — so watching `range` refetches on ANY
// navigation, including a tab-only one. A primitive string collapses that to a real
// value comparison.
const rangeKey = computed(() => `${route.query.start}|${route.query.end}`)

// Normalize the URL to a valid range (default = this-year) whenever it is missing/invalid.
// Spreads the existing query so a normalize doesn't drop tab/view/sort.
function normalizeRange () {
  if (!isValidRange(range.value)) {
    const def = presetRange('thisYear', todayCivil)
    router.replace({ query: { ...route.query, start: def.start, end: def.end } })
    return false // a replace will re-trigger the watcher with a valid range
  }
  return true
}

// Resolved in onMounted: useToast() needs the ToastService provider, which is
// not present when a component is mounted bare in a test.
let toast = null
onMounted(() => { toast = useToast() })

// A 403 means the caller has no granted villages at all — an expected outcome,
// not a bug, and it renders inline (see `isDenied`). EVERY OTHER failure is a
// real one and must say so: `onError: null` alone silenced all of them, so a
// 500 on a range change left the previous range's numbers on screen under the
// newly-chosen dates with nothing to indicate the fetch had failed.
// The stale payload is deliberately left in place — see the note on the range
// picker: reverting the user's chosen range is a separate decision.
function onFetchError (e) {
  if (getHttpStatus(e) === 403) return
  toast?.add({
    severity: 'error',
    summary: 'Could not load metrics',
    detail: 'The figures shown are from the previous range. Try again, or pick a different range.',
    life: 6000,
  })
}

const { state: payload, isLoading, error, execute } = useAsyncState(
  () => getMetaMetrics(range.value.start, range.value.end),
  { immediate: false, onError: onFetchError },
)

const isDenied = computed(() => getHttpStatus(error.value) === 403)

function fetchIfValid () {
  if (normalizeRange()) execute()
}

useRefetchOnChange([rangeKey], fetchIfValid)

// The single mount trigger — see VillageMetrics.vue for the full note. Net:
// exactly one fetch on entry, no double-fetch and no replace loop.
onMounted(() => fetchIfValid())

function onRangeUpdate ({ start, end }) {
  router.replace({ query: { ...route.query, start, end } })
}

// ---- URL-backed selections ----
// All follow the same shape: read when present and valid, otherwise fall back
// WITHOUT writing a correction, so a hand-typed bad value renders sanely with no
// extra history entry. Every setter spreads route.query so params don't clobber
// each other.
function urlState (param, values, fallback) {
  return computed({
    get: () => (values.includes(route.query[param]) ? route.query[param] : fallback),
    set: (value) => {
      if (!values.includes(value)) return
      router.replace({ query: { ...route.query, [param]: value } })
    },
  })
}

// ---- which programs the caller may see ----
// The API sends each program's fields only with its read permission, so the
// response itself says which programs this page has.
const hasSr = computed(() => !!payload.value?.cells)
const hasFriends = computed(() => !!payload.value?.friends)
const available = computed(() => ({ sr: hasSr.value, friends: hasFriends.value }))

// ---- program switch + tab (URL-backed) ----
// ?program=sr|friends|people&tab=<tab> (?view= is Counts | Percent here). Old
// ?tab= links land on the same view; see viewState.js. The matrix tabs (every
// program but People) share one card, the view toggle, the CSV and the PDF.
const PROGRAM_LABELS = {
  sr: 'Service Requests',
  friends: 'Friendly Calls & Visits',
  people: 'People',
}
const TAB_LABELS = {
  outcomes: 'Outcomes',
  categories: 'Categories',
  detail: 'Detail',
  summary: 'Summary',
  'contact-types': 'Contact Types',
  activities: 'Activities',
}

const programOptions = computed(() => availablePrograms(available.value)
  .map(value => ({ label: PROGRAM_LABELS[value], value })))

const current = computed(() => resolveView(route.query, available.value))

function replaceView (programValue, tabValue) {
  const query = { ...route.query, program: programValue, tab: tabValue }
  if (!tabValue) delete query.tab
  router.replace({ query })
}

const program = computed({
  get: () => current.value.program,
  set: (value) => {
    if (!(value in PROGRAM_TABS) || value === current.value.program) return
    replaceView(value, PROGRAM_TABS[value][0] ?? '')
  },
})

const tab = computed({
  get: () => current.value.tab,
  set: (value) => {
    if (!PROGRAM_TABS[current.value.program].includes(value)) return
    replaceView(current.value.program, value)
  },
})

const programTabs = computed(() => PROGRAM_TABS[program.value])
const isFriends = computed(() => program.value === 'friends')
const isCategories = computed(() => program.value === 'sr' && tab.value === 'categories')
const isDetail = computed(() => program.value === 'sr' && tab.value === 'detail')
const isPeople = computed(() => program.value === 'people')
const isSummary = computed(() => isFriends.value && tab.value === 'summary')

// ---- Friendly Calls & Visits filters ----
// Each tab charts one dimension, filtered by the other, as on the village
// page. Page state rather than URL state, as there.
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

// The tab's options, for its rows, its All Villages line and its labels.
function friendsOpts (tabValue) {
  if (tabValue === 'contact-types') return { activity: ctActivity.value, measure: ctMeasure.value }
  if (tabValue === 'activities') return { contactType: actContactType.value, measure: actMeasure.value }
  return { measure: 'reports' }
}

function friendsRows (tabValue, opts) {
  const friends = payload.value.friends
  if (tabValue === 'summary') return summaryRows(friends)
  if (tabValue === 'contact-types') return contactTypeRows(friends, opts.activity, opts.measure)
  return activityRows(friends, opts.contactType, opts.measure)
}

// What MetaMatrixTable needs beyond rows and series for a Friends tab. The
// total column: Contact Types' row sum ("Total"; in percent the reports or
// time it is a share of), Activities' village reports, none on Summary.
function friendsTableProps (tabValue, opts) {
  const measureLabel = opts.measure === 'time' ? 'Time spent' : 'Reports'
  return {
    totalsRow: hubRow(payload.value.friends, tabValue, opts),
    showBars: tabValue === 'contact-types',
    showTotal: tabValue !== 'summary',
    totalHeader: tabValue === 'activities' || view.value === 'percent' ? measureLabel : 'Total',
    formatValue: opts.measure === 'time' ? formatMinutes : undefined,
  }
}

// Only categories with more than one service are worth drilling into — Home
// Help and Tech Support have exactly one each today, so their detail table
// would be a single column identical to the total. Derived from the payload so
// a category appears the moment it gains a second service.
const detailOptions = computed(() =>
  payload.value ? drilldownCategories(payload.value.cells, { legs: true }) : [])

// REQUIRED, with no "all": a table of every service across every category is
// the 130-cell explosion this tab exists to avoid. Defaults to the first
// available option (Rides in practice, at ~74% of all requests).
const detailCategory = computed({
  get: () => (detailOptions.value.includes(route.query.category)
    ? route.query.category
    : detailOptions.value[0] ?? ''),
  set: (value) => {
    if (!detailOptions.value.includes(value)) return
    router.replace({ query: { ...route.query, category: value } })
  },
})

const FRIENDS_SERIES = {
  summary: SUMMARY_SERIES,
  'contact-types': CONTACT_TYPE_SERIES,
  activities: ACTIVITY_SERIES,
}

// Each tab supplies its own series, and with them its own valid sort columns.
const series = computed(() => {
  if (isFriends.value) return FRIENDS_SERIES[tab.value]
  if (isDetail.value) {
    return payload.value ? serviceSeries(payload.value.cells, detailCategory.value, { legs: true }) : []
  }
  return isCategories.value ? CATEGORY_SERIES : STATUS_SERIES
})
const seriesKeys = computed(() => series.value.map(s => s.key))

// 'Percent' rather than 'Share'. The label has to land on a reader who sees it
// twice a month, and 'Share' did not — it is analytics vocabulary assuming
// "share of a whole". 'Percent' names what the cells literally contain, and
// pairs with 'Counts' because both name a FORMAT rather than a meaning; the
// note beside the toggle carries the meaning, which differs per tab anyway.
//
// Rejected: 'Ratio' (conventionally 3:1 or 1.5x, not a part of a whole), 'Mix'
// (right for Categories, wrong for a completion rate) and 'Rate' (the inverse).
// Only a format word works across all three tabs.
const VIEW_OPTIONS = [
  { label: 'Counts', value: 'counts' },
  { label: 'Percent', value: 'percent' },
]
const view = urlState('view', ['counts', 'percent'], 'counts')

const sortKeys = computed(() => ['villageName', 'total', ...seriesKeys.value])
// urlState needs the valid set at call time, and it changes with the tab — so
// this one is written out rather than using the helper. Same contract: read
// when valid, fall back silently otherwise, never write a correction.
const sort = computed({
  get: () => (sortKeys.value.includes(route.query.sort) ? route.query.sort : DEFAULT_SORT.sort),
  set: (value) => {
    if (!sortKeys.value.includes(value)) return
    router.replace({ query: { ...route.query, sort: value } })
  },
})
const dir = urlState('dir', ['asc', 'desc'], DEFAULT_SORT.dir)

function onSortUpdate (next) {
  router.replace({ query: { ...route.query, sort: next.sort, dir: next.dir } })
}

// ---- theme ----
// The theme toggle swaps `app-dark` on <html>, which is invisible to Vue, so a
// computed reading it would never re-evaluate. The observer is what makes it react.
const themeTick = ref(0)
let themeObserver = null

onMounted(() => {
  if (typeof MutationObserver === 'undefined') return
  themeObserver = new MutationObserver(() => { themeTick.value++ })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})

onBeforeUnmount(() => {
  themeObserver?.disconnect()
  themeObserver = null
})

const dark = computed(() => {
  void themeTick.value
  return document.documentElement.classList.contains('app-dark')
})

// ---- derived views ----
// legs is pinned TRUE: the federation counts a round-trip ride as two
// services, whatever its outcome, and will not count differently, so this
// page ships no toggle. The parameter stays for a future multi-village-grant
// user.
const villageRows = computed(() => {
  if (!payload.value || isPeople.value) return []
  if (isFriends.value) return friendsRows(tab.value, friendsOpts(tab.value))
  if (!hasSr.value) return []
  const { cells, villages } = payload.value
  if (isDetail.value) {
    return byVillageService(cells, villages, detailCategory.value, { legs: true })
  }
  return isCategories.value
    ? byVillageCategory(cells, villages, { legs: true })
    : byVillage(cells, villages, { legs: true })
})

// ONE ordered list. The bars live inside the table's rows, so ordering the
// rows orders the bars — there is no second thing to keep in step.
const orderedRows = computed(() =>
  orderRows(villageRows.value, {
    sort: sort.value, dir: dir.value, view: view.value, seriesKeys: seriesKeys.value,
  })
)

// Extra MetaMatrixTable props on a Friends tab; none on the others.
const tableProps = computed(() => (isFriends.value && payload.value
  ? friendsTableProps(tab.value, friendsOpts(tab.value))
  : {}))

// A report involving two villages counts in both rows, so the rows can add
// up to more than the All Villages line. Says so when they do.
const overlap = computed(() => (isFriends.value && payload.value
  ? overlapNote(villageRows.value, tableProps.value.totalsRow, friendsOpts(tab.value).measure)
  : ''))

// Always the OUTCOME totals, whichever tab is showing. The strip answers "how
// is the hub doing" and must not change meaning under the reader when they
// switch tabs — and a Categories row carries no completed/cancelled fields to
// sum anyway.
const strip = computed(() => metaStripStats(
  hasSr.value ? byVillage(payload.value.cells, payload.value.villages, { legs: true }) : [],
))

// The figures row: one labeled group per program present. Never a combined
// figure. The Service Requests percentages keep their bases, since the three
// do not share one.
const pctNote = (value, base) => (typeof value === 'number' ? `${value.toFixed(1)}% ${base}` : '')
const stripGroups = computed(() => {
  const groups = []
  if (hasSr.value) {
    const s = strip.value
    groups.push({
      label: PROGRAM_LABELS.sr,
      accent: 'sr',
      stats: [
        { label: 'Villages', value: s.villages.toLocaleString() },
        { label: 'Requests', value: s.requests.toLocaleString() },
        { label: 'Completed', value: s.completed.toLocaleString(), note: pctNote(s.completedPct, s.completedPctBase) },
        { label: 'Cancelled', value: s.cancelled.toLocaleString(), note: pctNote(s.cancelledPct, s.cancelledPctBase) },
        { label: 'Unmatched', value: s.unmatched.toLocaleString(), note: pctNote(s.unmatchedPct, s.unmatchedPctBase),
          title: 'Unmatched ÷ (unmatched + completed). Cancelled requests are left out.' },
      ],
    })
  }
  if (hasFriends.value) {
    groups.push({ label: PROGRAM_LABELS.friends, accent: 'friends', stats: friendsStrip(payload.value.friends) })
  }
  return groups
})

const slug = text => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

// A Friends tab's slug carries its filter (when set) and measure, because the
// contents do.
function friendsSlug (tabValue) {
  const opts = friendsOpts(tabValue)
  const filter = opts.activity ?? opts.contactType
  return ['friends', tabValue, filter && filter !== 'all' ? slug(filter) : '',
    tabValue === 'summary' ? '' : opts.measure].filter(Boolean).join('-')
}

const csvName = computed(() => metaCsvFilename({
  // The category rides along in the tab slug, so a Rides download and an
  // Errands download do not land as the same filename.
  tab: isFriends.value
    ? friendsSlug(tab.value)
    : isDetail.value && detailCategory.value
      ? `detail-${detailCategory.value.toLowerCase().replace(/\s+/g, '-')}`
      : tab.value,
  view: view.value,
  start: range.value.start,
  end: range.value.end,
}))

// The bar means something different on each tab, so the caption has to say
// which. Categories counts COMPLETED work only — its bar is work done, not
// requests received — and that is not inferable from the chart itself.
// Takes the tab rather than reading the active one, because the PDF needs the
// note for all three sections at once, not just the one on screen.
function noteFor (tabValue, viewValue) {
  if (tabValue === 'summary') {
    return 'Each village counts the reports its own volunteers and members took part in.'
  }
  if (tabValue === 'contact-types') {
    return viewValue === 'percent'
      ? 'Each bar is that village’s own mix of contact types.'
      : 'Bar length is the village’s total; segments are its mix.'
  }
  if (tabValue === 'activities') {
    return viewValue === 'percent'
      ? 'Each activity as a share of the village’s total. A report can list several activities, so a row can pass 100%.'
      : 'A report can list several activities, so a row’s activities add up to more than its total.'
  }
  if (tabValue === 'detail') {
    const cat = detailCategory.value.toLowerCase()
    return viewValue === 'percent'
      ? `Completed ${cat} only. Each bar is that village’s own mix.`
      : `Completed ${cat} only. Bar length is the village’s total; segments are its mix.`
  }
  if (tabValue === 'categories') {
    return viewValue === 'percent'
      ? 'Completed work only. Each bar is that village’s own mix of categories.'
      : 'Completed work only. Bar length is the village’s total work; segments are its mix.'
  }
  return viewValue === 'percent'
    ? 'Each bar is that village’s own total, split by outcome.'
    : 'Bars share one scale, so lengths compare directly between villages.'
}

const scaleNote = computed(() => noteFor(tab.value, view.value))

const emptyMessage = computed(() => {
  if (isFriends.value) return 'No villages in scope'
  return isCategories.value || isDetail.value
    ? 'No completed requests in this range'
    : 'No requests in this range'
})

// The export lives here rather than in the table because the button sits on the
// tab strip, above the card — and the page already holds everything the file
// needs. Full labels, not the abbreviated headers: a CSV column has no width to
// fit into and a reader opening the file expects the real name.
function onDownloadCsv () {
  const { showTotal = true, totalHeader = null, formatValue } = tableProps.value
  // Raw minutes in the file, so its header says so.
  const fullTotalHeader = formatValue && totalHeader === 'Time spent' ? 'Time spent (minutes)' : totalHeader
  const columns = matrixColumns(series.value, view.value, { full: true, showTotal, totalHeader: fullTotalHeader })
  downloadCsv(toCsv(matrixCells(orderedRows.value, series.value, view.value, { raw: true }), columns), csvName.value)
}

// ---- PDF export ----
// Covers ALL THREE tabs, like the village report — a document you hand someone,
// not a print of whatever happens to be on screen. So it derives each section
// from the payload directly rather than reading the active tab's state.
//
// The current view (counts vs share) IS carried through, because it is the
// reader's stated question, not an accident of navigation.
const isExporting = ref(false)

function sectionFor (tabValue) {
  if (!hasSr.value) return null
  const { cells, villages } = payload.value

  const rows = tabValue === 'outcomes'
    ? byVillage(cells, villages, { legs: true })
    : tabValue === 'categories'
      ? byVillageCategory(cells, villages, { legs: true })
      : byVillageService(cells, villages, detailCategory.value, { legs: true })

  const sectionSeries = tabValue === 'outcomes'
    ? STATUS_SERIES
    : tabValue === 'categories'
      ? CATEGORY_SERIES
      : serviceSeries(cells, detailCategory.value, { legs: true })

  if (!sectionSeries.length) return null

  return {
    key: tabValue,
    program: 'sr',
    // Detail's heading names the category, since "Detail" alone would not say
    // which one the reader is looking at once the tab strip is gone.
    title: tabValue === 'detail' ? `Detail — ${detailCategory.value}` : TAB_LABELS[tabValue],
    note: noteFor(tabValue, view.value),
    rows: orderRows(rows, {
      sort: sort.value, dir: dir.value, view: view.value,
      seriesKeys: sectionSeries.map(x => x.key),
    }),
    series: sectionSeries,
  }
}

// The PDF's Friends pages, like the village PDF's, at the All filter and the
// Reports measure, whatever the tabs show. Summary has no percent form, so it
// prints counts in either view.
function friendsSectionFor (tabValue) {
  if (!hasFriends.value) return null
  const opts = { activity: 'all', contactType: 'all', measure: 'reports' }
  const rows = friendsRows(tabValue, opts)
  const sectionSeries = FRIENDS_SERIES[tabValue]
  const extra = friendsTableProps(tabValue, opts)
  return {
    key: tabValue,
    program: 'friends',
    title: `Friendly Calls & Visits — ${TAB_LABELS[tabValue]}`,
    note: noteFor(tabValue, view.value),
    overlap: overlapNote(rows, extra.totalsRow, 'reports'),
    view: tabValue === 'summary' ? 'counts' : view.value,
    rows: orderRows(rows, {
      sort: sort.value, dir: dir.value, view: view.value,
      seriesKeys: sectionSeries.map(x => x.key),
    }),
    series: sectionSeries,
    totalsRow: extra.totalsRow,
    bars: extra.showBars,
    showTotal: extra.showTotal,
    totalHeader: extra.totalHeader,
  }
}

async function onDownloadPdf () {
  isExporting.value = true
  try {
    const bytes = await buildMetaMetricsPdf({
      start: range.value.start,
      end: range.value.end,
      strip: hasSr.value ? strip.value : null,
      friendsStrip: hasFriends.value ? friendsStrip(payload.value.friends) : null,
      view: view.value,
      sections: [
        ...PROGRAM_TABS.sr.map(sectionFor),
        ...PROGRAM_TABS.friends.map(friendsSectionFor),
      ].filter(Boolean),
    })
    const blob = new Blob([bytes], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = metaPdfFilename({
      view: view.value,
      start: range.value.start,
      end: range.value.end,
    })
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } finally {
    isExporting.value = false
  }
}

// People lists the villages of either program's scope (today they agree).
const peopleVillages = computed(() => payload.value?.villages ?? payload.value?.friends?.villages ?? [])

const showCountingInfo = ref(false)
</script>

<template>
  <div class="meta-metrics">
    <header class="metrics-header">
      <div class="header-row">
        <h1>TVCRI Metrics</h1>
      </div>
      <MetricsRangePicker
        v-if="isValidRange(range)"
        :start="range.start"
        :end="range.end"
        :today="todayCivil"
        @update:range="onRangeUpdate"
      />
    </header>

    <p v-if="isDenied" class="notice">
      You have no villages in scope, so there are no metrics to show.
    </p>

    <p v-else-if="isLoading" class="notice">Loading metrics…</p>

    <template v-else-if="payload">
      <MetricsSummaryStrip :groups="stripGroups" stacked />
      <p v-if="hasSr" class="exclusion-note">
        Hub-cancelled requests are excluded from Service Requests counts.
        Round-trip rides count as two services.
        <Button
          icon="pi pi-info-circle"
          text
          rounded
          severity="secondary"
          aria-label="About round-trip ride counting"
          @click="showCountingInfo = true"
        />
      </p>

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
      </div>

      <!-- PAGE level, not per tab. It is one `?view=` param shared by every
           tab, so rendering it inside each filter row implied a per-table
           choice it never was. Summary has no percent form (its four columns
           are not parts of one whole), so the toggle hides there. -->
      <div class="view-bar">
        <SelectButton
          v-if="!isPeople && !isSummary"
          v-model="view"
          :options="VIEW_OPTIONS"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          aria-label="Bar view"
        />
        <!-- Beside the toggle rather than inside the card, because it describes
             what the toggle DOES. -->
        <p v-if="!isPeople" class="scale-note">{{ scaleNote }}</p>

        <!-- PAGE level: the document covers every matrix tab of both programs
             and the figures. No spinner: a measured export runs well under a
             second. The disabled state prevents the double-click race. -->
        <Button
          class="pdf-button"
          icon="pi pi-file-pdf"
          :label="isExporting ? 'Preparing…' : 'Download PDF'"
          :disabled="isExporting"
          @click="onDownloadPdf"
        />
      </div>

      <div v-if="isPeople">
        <MetaPeoplePanel :start="range.start" :end="range.end" :villages="peopleVillages" />
      </div>

      <!-- The CSV button sits over the right of the tab strip: it costs no
           vertical space there, and PrimeVue's only TabList slot is INSIDE
           role="tablist", where a button would be announced as a tab. -->
      <div v-else class="tabs-wrap">
      <Tabs v-model:value="tab" lazy>
        <TabList>
          <Tab v-for="value in programTabs" :key="value" :value="value">{{ TAB_LABELS[value] }}</Tab>
        </TabList>
        <div class="tabs-csv">
          <Button
            icon="pi pi-download"
            label="Download CSV"
            text
            size="small"
            @click="onDownloadCsv"
          />
        </div>
        <TabPanels>
          <!-- Every panel renders the same card; only the series, the
               options and the scale note differ. `lazy` on Tabs means only
               the active one mounts. -->
          <TabPanel v-for="value in programTabs" :key="value" :value="value">
            <!-- Only genuinely per-tab controls live here. Detail's category
                 is deliberately offered with no "all" option — every service
                 at once is the 130-cell table this tab exists to avoid. -->
            <div v-if="isDetail && detailOptions.length" class="panel-filters">
              <label for="detailCategory">Category</label>
              <Select
                inputId="detailCategory"
                v-model="detailCategory"
                :options="detailOptions"
                aria-label="Service category"
              />
            </div>
            <div v-else-if="value === 'contact-types'" class="panel-filters">
              <label for="ctActivity">Activity</label>
              <Select
                inputId="ctActivity"
                v-model="ctActivity"
                :options="activityOptions"
                optionLabel="label"
                optionValue="value"
              />
              <span id="ctMeasureLabel" class="filter-label">Measure</span>
              <SelectButton
                v-model="ctMeasure"
                :options="MEASURE_OPTIONS"
                optionLabel="label"
                optionValue="value"
                :allowEmpty="false"
                ariaLabelledby="ctMeasureLabel"
              />
            </div>
            <div v-else-if="value === 'activities'" class="panel-filters">
              <label for="actContactType">Contact type</label>
              <Select
                inputId="actContactType"
                v-model="actContactType"
                :options="contactTypeOptions"
                optionLabel="label"
                optionValue="value"
              />
              <span id="actMeasureLabel" class="filter-label">Measure</span>
              <SelectButton
                v-model="actMeasure"
                :options="MEASURE_OPTIONS"
                optionLabel="label"
                optionValue="value"
                :allowEmpty="false"
                ariaLabelledby="actMeasureLabel"
              />
            </div>
            <!-- Nothing to drill into: every category has a single service, so
                 a detail table would repeat the Categories tab column for
                 column. Says so rather than rendering an empty card. -->
            <p v-if="isDetail && !detailOptions.length" class="notice">
              No category has more than one service in this range, so there is
              nothing to break down here.
            </p>

            <template v-else>
              <p v-if="overlap" class="overlap-note">{{ overlap }}</p>
              <MetaOutcomesCard
                v-bind="tableProps"
                :rows="orderedRows"
                :series="series"
                :view="isSummary ? 'counts' : view"
                :sort="sort"
                :dir="dir"
                :dark="dark"
                :emptyMessage="emptyMessage"
                @update:sort="onSortUpdate"
              />
            </template>
          </TabPanel>
        </TabPanels>
      </Tabs>
      </div>
    </template>

    <Dialog
      v-model:visible="showCountingInfo"
      modal
      header="Round-trip Rides"
      :style="{ width: '28rem' }"
      :breakpoints="{ '640px': '90vw' }"
    >
      <p class="info-body">
        Many health insurers count round-trip rides to medical appointments as
        TWO services even if the driver waited for the insured and provided the
        return trip home. This dashboard follows that practice, and applies it
        to every outcome, so a round-trip ride that went unmatched or was
        cancelled also counts as two. Completed, cancelled and unmatched are
        then counted on the same basis.
      </p>
    </Dialog>
  </div>
</template>

<style scoped>
.meta-metrics { padding: 1rem 1.5rem; min-width: 0; }
.metrics-header { margin-bottom: 1rem; }
.header-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
}
.header-row h1 { margin: 0; color: var(--color-text-primary); }
.exclusion-note {
  color: var(--color-text-muted, #6b7280);
  font-size: 0.85rem;
  margin: 0.25rem 0 0;
}
.notice { color: var(--color-text-muted, #6b7280); margin-top: 1.5rem; }
.tabs-wrap { position: relative; }
/* Sits on the tab strip's own line, right-aligned. The strip's height is set by
   the tabs, so this costs nothing. */
.tabs-csv {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 1;
}
.view-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1rem;
  margin-bottom: 1rem;
}
.scale-note {
  margin: 0;
  font-size: 0.8rem;
  color: var(--color-text-muted, #6b7280);
}
/* Pushes the export to the right edge, leaving the toggle and its note
   left-grouped — the same shape as VillageMetrics' controls bar. */
.pdf-button { margin-left: auto; }
.program-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  margin: 1rem 0 0.75rem;
}
.overlap-note {
  margin: 0 0 0.5rem;
  font-size: 0.85rem;
  color: var(--color-text-muted, #6b7280);
}
.filter-label { margin-left: 0.5rem; }
.panel-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-bottom: 1rem;
}
.info-body { margin: 0; line-height: 1.5; }

@media (max-width: 640px) {
  .meta-metrics { padding: 1rem 0.75rem; }
  .panel-filters { flex-direction: column; align-items: stretch; }
}
</style>

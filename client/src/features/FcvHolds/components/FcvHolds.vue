<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useToast } from 'primevue/usetoast'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import FcvHoldCard from './FcvHoldCard.vue'
import { allReportsIgnored, answerFor, dateProblem, formatDate, indexNameMatches, joinNames, reportTally, reportsFor, roleLabel, searchTextOf } from '../lib/fcvHolds.js'
import { getFcvHolds, getFcvNameMatches, getFcvSubmissions, resolveFcvHold } from '../api/fcvHoldApi.js'
import { getPerson } from '../../PersonList/api/personApi.js'
import { useCurrentUser } from '../../../shared/composables/useCurrentUser.js'

defineOptions({ name: 'FcvHolds' })

// The JotForm sync screen: Friendly Calls & Visits reports the sync couldn't
// place, held out of every Friends list until staff answer (VG-202611-528).
// The sync (tvcri/vg-sync, src/jotform-vg) writes the holds and carries out
// answers on its next pass; this page reads them and posts answers.
// Names and dates are different work (a search, a judgment on a date), so
// each has its own tab. In a tab, the holds are on the left and the chosen
// one's reports and answer on the right.
const toast = useToast()
const { hasPermission } = useCurrentUser()
const canResolve = computed(() => hasPermission('fcv_hold:resolve'))

const STATES = [
  { value: 'open', label: 'Waiting' },
  { value: 'closed', label: 'Closed' },
]
const state = ref('open')

// The tab staff last used, remembered in this browser.
const TABS = [
  { key: 'name', label: 'Names' },
  { key: 'date', label: 'Dates' },
]
const TAB_KEY = 'vg.fcvHolds.tab'
const readTab = () => {
  try { return localStorage.getItem(TAB_KEY) === 'date' ? 'date' : 'name' }
  catch { return 'name' }
}
const tab = ref(readTab())
watch(tab, (v) => {
  try { localStorage.setItem(TAB_KEY, v) }
  catch { /* the tab just isn't remembered */ }
})
const search = ref('')
const holds = ref([])
const reportsById = ref(new Map())
const matchesByKey = ref(new Map())
const personNames = ref(new Map())
const loading = ref(false)
const loaded = ref(false)

// Names for the people answers point at; the remembered answers carry ids.
async function fillPersonNames (rows) {
  const missing = [...new Set(rows
    .flatMap(r => r.answer?.kind === 'match' ? [r.answer.personId]
      : r.answer?.kind === 'split' ? r.answer.personIds : [])
    .filter(id => id && !personNames.value.has(id)))]
  if (!missing.length) return
  const found = await Promise.all(missing.map(id => getPerson(id).catch(() => null)))
  const next = new Map(personNames.value)
  found.forEach((p, i) => { if (p?.displayName) next.set(missing[i], p.displayName) })
  personNames.value = next
}

let loadSeq = 0
async function load () {
  const seq = ++loadSeq
  loading.value = true
  try {
    const [h, subs, matches] = await Promise.all([getFcvHolds(state.value), getFcvSubmissions(), getFcvNameMatches()])
    if (seq !== loadSeq) return
    holds.value = h ?? []
    reportsById.value = new Map((subs ?? []).map(s => [String(s.id), s]))
    matchesByKey.value = indexNameMatches(matches)
    await fillPersonNames(rows.value)
  }
  catch {
    if (seq === loadSeq) toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load the JotForm sync list', life: 4000 })
  }
  finally {
    if (seq === loadSeq) {
      loading.value = false
      // The first time, don't open on an empty tab when the other has work.
      if (!loaded.value && !inTab(tab.value).length) {
        const other = TABS.find(t => t.key !== tab.value).key
        if (inTab(other).length) tab.value = other
      }
      loaded.value = true
    }
  }
}
onMounted(load)
watch(state, () => {
  selectedId.value = null
  load()
})

const villageNames = computed(() => {
  const m = new Map()
  for (const r of reportsById.value.values()) if (r.villageId != null && r.villageName) m.set(String(r.villageId), r.villageName)
  return m
})

const rows = computed(() => holds.value.map(hold => {
  const reports = reportsFor(hold, reportsById.value)
  const villageName = hold.villageId != null
    ? villageNames.value.get(String(hold.villageId)) ?? null
    : reports?.[0]?.villageName ?? null
  const answer = answerFor(hold, matchesByKey.value, reportsById.value)
  return {
    hold,
    reports,
    villageName,
    answer,
    answerName: answer?.kind === 'match' ? personNames.value.get(answer.personId) ?? null : null,
    answerNames: answer?.kind === 'split' ? answer.personIds.map(id => personNames.value.get(id) ?? null) : null,
    tally: reportTally(hold, reports),
    allIgnored: allReportsIgnored(hold, reports),
    text: searchTextOf(hold, reports, villageName),
  }
}))

const visible = computed(() => {
  const q = search.value.trim().toLowerCase()
  return rows.value.filter(r => !q || r.text.includes(q))
})

// The API's order. An answered hold keeps its place (marked Answered) until
// the sync closes it, so the list doesn't shift under staff as they work.
// Each tab's count follows the filter, so a match on the other tab shows.
const inTab = (key) => visible.value.filter(r => r.hold.kind === key)
const tabCounts = computed(() => Object.fromEntries(TABS.map(t => [t.key, inTab(t.key).length])))
const ordered = computed(() => inTab(tab.value))
const engineerCount = computed(() => rows.value.filter(r => r.hold.kind === 'unreadable').length)
// Waiting: unanswered, and something still waits on it (not a name whose
// every report was ignored).
const isWaiting = (r) => !r.answer && !r.allIgnored
const waitingCount = computed(() => rows.value.filter(r => r.hold.kind !== 'unreadable' && isWaiting(r)).length)

// The chosen hold, in the current tab. Starts on the first unanswered one.
const selectedId = ref(null)
const selected = computed(() => ordered.value.find(r => r.hold.holdId === selectedId.value)
  ?? ordered.value.find(isWaiting) ?? ordered.value[0] ?? null)
function nextWaitingAfter (holdId) {
  const list = ordered.value
  const i = list.findIndex(r => r.hold.holdId === holdId)
  return [...list.slice(i + 1), ...list.slice(0, Math.max(i, 0))].find(isWaiting)?.hold.holdId ?? holdId
}

const tallyText = ({ waiting, ignored }) => [
  waiting || !ignored ? `${waiting} ${waiting === 1 ? 'report' : 'reports'}` : null,
  ignored ? `${ignored} ignored` : null,
].filter(Boolean).join(', ')
const listTitle = (r) => (r.hold.kind === 'name' ? r.hold.rawName : `Visit ${formatDate(r.hold.detail?.visitDate)}`)
const listSub = (r) => (r.hold.kind === 'name'
  ? [roleLabel(r.hold.role), r.villageName, tallyText(r.tally)]
  : [r.villageName, dateProblem(r.hold)]).filter(Boolean).join(' · ')

async function act (row, action, payload) {
  const { hold } = row
  const reportLevel = action === 'ignoreReport' || action === 'unignoreReport'
  const body = action === 'match' ? { personId: String(payload.personId) }
    : action === 'split' ? { personIds: payload.map(p => String(p.personId)) }
      : action === 'accept' ? { accept: true }
      : reportLevel ? { submissionId: String(payload.submissionId), ignore: action === 'ignoreReport' }
        : { ignore: true }
  await resolveFcvHold(hold.holdId, body)
  if (reportLevel) {
    // The name is still unanswered: stay on it.
    toast.add({
      severity: 'success',
      summary: 'Saved',
      detail: action === 'ignoreReport'
        ? 'The report will be left out when the sync next runs, within 5 minutes.'
        : 'The report is no longer ignored.',
      life: 4000,
    })
    await load()
    return
  }
  // The search row carries only fullName ("Last, First"); running text wants
  // the person's displayName, so fetch the person.
  let matchedName = null
  if (action === 'match') {
    const person = await getPerson(payload.personId).catch(() => null)
    matchedName = person?.displayName ?? null
    if (matchedName) {
      const next = new Map(personNames.value)
      next.set(String(payload.personId), matchedName)
      personNames.value = next
    }
  }
  let splitNames = null
  if (action === 'split') {
    const found = await Promise.all(payload.map(p => p.displayName
      ? p.displayName
      : getPerson(p.personId).then(x => x?.displayName ?? null).catch(() => null)))
    if (found.every(Boolean)) {
      splitNames = found
      const next = new Map(personNames.value)
      payload.forEach((p, i) => next.set(String(p.personId), found[i]))
      personNames.value = next
    }
  }
  const what = action === 'split'
    ? (splitNames ? `“${hold.rawName}” will match ${joinNames(splitNames)}` : `“${hold.rawName}” will be matched to ${payload.length} members`)
    : action === 'match'
    ? (matchedName ? `“${hold.rawName}” will match ${matchedName}` : `“${hold.rawName}” will be matched`)
    : action === 'accept' ? 'The date will be accepted'
      : hold.kind === 'name' ? `“${hold.rawName}” will be ignored` : 'The report will be ignored'
  toast.add({ severity: 'success', summary: 'Saved', detail: `${what} when the sync next runs, within 5 minutes.`, life: 4000 })
  selectedId.value = nextWaitingAfter(hold.holdId)
  await load()
}
</script>

<template>
  <div class="fcv-holds">
    <h1>JotForm sync</h1>
    <p class="lede">
      Friendly Calls &amp; Visits reports the sync couldn’t place on its own. A report waiting here is left out of
      every Friends list and download until it’s answered. Each name you match is remembered, so later reports with
      that name match on their own.
    </p>

    <div class="toolbar">
      <div class="seg" role="group" aria-label="Show">
        <Button v-for="s in STATES" :key="s.value" :label="s.label" size="small"
          :outlined="state !== s.value" :aria-pressed="state === s.value" @click="state = s.value" />
      </div>
      <InputText id="fcv-holds-filter" v-model="search" placeholder="Filter by name, email or village" aria-label="Filter by name, email or village" class="filter" />
      <span v-if="loaded && state === 'open'" class="tally">{{ waitingCount }} waiting for an answer</span>
    </div>

    <Tabs v-model:value="tab" class="kind-tabs">
      <TabList>
        <Tab v-for="t in TABS" :key="t.key" :value="t.key">
          {{ t.label }} <span v-if="loaded" class="count">{{ tabCounts[t.key] }}</span>
        </Tab>
      </TabList>
    </Tabs>

    <div v-if="loaded && !ordered.length" class="empty">
      <template v-if="search">Nothing here matches the filter.</template>
      <template v-else-if="state === 'open'">{{ tab === 'name' ? 'No names waiting.' : 'No dates waiting.' }}</template>
      <template v-else>Nothing closed yet.</template>
    </div>

    <div v-else-if="ordered.length" class="split">
      <nav class="pick" :aria-label="tab === 'name' ? 'Names' : 'Dates'">
        <button v-for="r in ordered" :key="r.hold.holdId" type="button" class="pick-item"
          :class="{ on: selected?.hold.holdId === r.hold.holdId, done: r.answer || r.allIgnored }"
          :aria-current="selected?.hold.holdId === r.hold.holdId ? 'true' : undefined"
          @click="selectedId = r.hold.holdId">
          <span class="pick-title">{{ listTitle(r) }}</span>
          <span class="pick-sub">{{ listSub(r) }}</span>
          <span v-if="r.answer && state === 'open'" class="pick-badge">Answered</span>
          <span v-else-if="r.allIgnored" class="pick-badge">All reports ignored</span>
        </button>
      </nav>
      <section v-if="selected" class="pane" aria-live="polite">
        <FcvHoldCard :hold="selected.hold" :reports="selected.reports" :answer="selected.answer"
          :answer-name="selected.answerName" :answer-names="selected.answerNames" :village-name="selected.villageName" :can-resolve="canResolve"
          :act="(a, p) => act(selected, a, p)" />
      </section>
    </div>

    <p v-if="loaded && engineerCount" class="engineer">
      {{ engineerCount }} {{ engineerCount === 1 ? 'report' : 'reports' }} the sync couldn’t read
      {{ engineerCount === 1 ? 'is' : 'are' }} with the developer.
    </p>
  </div>
</template>

<style scoped>
/* Status colours, as the LGL sync page. */
.fcv-holds {
  --hold-wait-bg: var(--p-amber-100);
  --hold-wait-fg: var(--p-amber-900);
  --hold-done-bg: var(--p-green-100);
  --hold-done-fg: var(--p-green-900);
  --hold-error-fg: var(--p-red-700);
}
:global(html.app-dark .fcv-holds) {
  --hold-wait-bg: color-mix(in srgb, var(--p-amber-500), transparent 84%);
  --hold-wait-fg: var(--p-amber-300);
  --hold-done-bg: color-mix(in srgb, var(--p-green-500), transparent 84%);
  --hold-done-fg: var(--p-green-300);
  --hold-error-fg: var(--p-red-400);
}
.fcv-holds {
  padding: 2rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-width: 1200px;
}
h1 { margin: 0; color: var(--color-text-primary); }
.lede { margin: 0; color: var(--p-text-muted-color); max-width: 48rem; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; align-items: center; }
.seg { display: inline-flex; gap: 0.25rem; align-items: center; }
.filter { width: 18rem; max-width: 100%; }
.tally { color: var(--p-text-muted-color); font-size: 0.9rem; font-variant-numeric: tabular-nums; }
.empty {
  padding: 2rem 1rem;
  text-align: center;
  color: var(--p-text-muted-color);
  border: 1px dashed var(--p-content-border-color);
  border-radius: 8px;
}
.count {
  border: 1px solid var(--p-content-border-color);
  border-radius: 999px;
  padding: 0 0.55rem;
  font-size: 0.8rem;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.kind-tabs :deep(.p-tablist-tab-list) { background: transparent; }
.kind-tabs .count { margin-left: 0.4rem; }
.split {
  display: grid;
  grid-template-columns: minmax(14rem, 20rem) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}
.pick {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  max-height: calc(100vh - 17rem);
  overflow: auto;
  border: 1px solid var(--p-content-border-color);
  border-radius: 8px;
  background: var(--p-content-background);
  padding: 0.5rem;
  position: sticky;
  top: 1rem;
}
.pick-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 0.5rem;
  text-align: left;
  font: inherit;
  color: var(--p-content-color);
  background: transparent;
  border: 0;
  border-radius: 6px;
  padding: 0.4rem 0.5rem;
  cursor: pointer;
}
.pick-item:hover { background: var(--p-content-hover-background); }
.pick-item.on { background: var(--p-highlight-background); color: var(--p-highlight-color); }
.pick-item:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
.pick-title { font-weight: 600; overflow-wrap: anywhere; }
.pick-sub { grid-column: 1; font-size: 0.8rem; color: var(--p-text-muted-color); }
.pick-item.on .pick-sub { color: inherit; opacity: 0.8; }
.pick-item.done .pick-title { font-weight: 400; }
.pick-badge {
  grid-column: 2;
  grid-row: 1 / span 2;
  align-self: center;
  font-size: 0.75rem;
  border-radius: 4px;
  padding: 0.05rem 0.4rem;
  background: var(--hold-wait-bg);
  color: var(--hold-wait-fg);
}
.pane {
  border: 1px solid var(--p-content-border-color);
  border-radius: 8px;
  background: var(--p-content-background);
  color: var(--p-content-color);
  padding: 1rem 1.25rem;
  min-width: 0;
}


.engineer { margin: 0; color: var(--p-text-muted-color); font-size: 0.875rem; }

@media (max-width: 760px) {
  .fcv-holds { padding: 1rem; }
  .split { grid-template-columns: minmax(0, 1fr); }
  .pick { position: static; max-height: 18rem; }
}
</style>

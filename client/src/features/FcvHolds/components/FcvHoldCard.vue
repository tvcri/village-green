<script setup>
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import FcvPersonSearch from './FcvPersonSearch.vue'
import { allReportsIgnored, dateProblem, formatDate, joinNames, reportTally, roleLabel } from '../lib/fcvHolds.js'

// One hold, its reports, and everything needed to answer it.
// `act(action, payload)` posts the answer and rejects
// with the API's error; the page reloads on success.
const props = defineProps({
  hold: { type: Object, required: true },
  reports: { type: Array, default: null }, // null: the sync didn't say which
  answer: { type: Object, default: null },
  answerName: { type: String, default: null },
  answerNames: { type: Array, default: null }, // a split: a name (or null) per member
  villageName: { type: String, default: null },
  canResolve: { type: Boolean, default: false },
  act: { type: Function, required: true },
})

const open = computed(() => props.hold.state === 'open')
const isName = computed(() => props.hold.kind === 'name')
const role = computed(() => roleLabel(props.hold.role))
// Reports still waiting on the name, and those staff ignored one by one.
const tally = computed(() => reportTally(props.hold, props.reports))
const count = computed(() => tally.value.waiting)
const allIgnored = computed(() => allReportsIgnored(props.hold, props.reports))
const tallyLine = computed(() => {
  const { waiting, ignored } = tally.value
  const w = `${waiting} ${waiting === 1 ? 'report' : 'reports'}`
  return ignored ? `${w} waiting, ${ignored} ignored` : w
})
const span = computed(() => {
  const a = formatDate(props.hold.detail?.firstVisit)
  const b = formatDate(props.hold.detail?.lastVisit)
  if (!a) return ''
  return a === b ? a : `${a} to ${b}`
})

const changing = ref(false)
const confirmingIgnore = ref(false)
const confirmingReport = ref(null) // the report whose Ignore is being confirmed
const busy = ref(false)
const error = ref(null)
watch(() => props.hold.holdId, () => {
  changing.value = false
  confirmingIgnore.value = false
  confirmingReport.value = null
  error.value = null
})

const answered = computed(() => props.answer != null)
const answerText = computed(() => {
  const a = props.answer
  if (!a) return ''
  switch (a.kind) {
    case 'match': return `Matched to ${props.answerName ?? `person ${a.personId}`}`
    case 'split': return `Matched to ${joinNames(a.personIds.map((id, i) => props.answerNames?.[i] ?? `person ${id}`))}`
    case 'ignore': return isName.value ? 'Name ignored' : 'Report ignored'
    case 'accept': return 'Date accepted'
    default: return ''
  }
})
const canAnswer = computed(() => props.canResolve && open.value && (!answered.value || changing.value))

const ignoreLabel = computed(() => (isName.value ? 'Ignore this name' : 'Ignore the report'))
const ignoreConsequence = computed(() => (isName.value && count.value === 0
  ? 'Nothing is waiting on this name: all its reports are ignored. Ignoring the name closes this, and later reports with this name will be left out of every Friends list and download.'
  : isName.value
  ? `${tally.value.ignored ? (count.value === 1 ? 'Its one waiting report' : `Its ${count.value} waiting reports`) : (count.value === 1 ? 'Its report' : `All ${count.value} of its reports`)} will be left out of every Friends list and download, even where the other name on a report is real, and so will later reports with this name.${count.value > 1 ? ' To leave out only some reports, use Ignore on their rows instead.' : ''}`
  : 'The report will be left out of every Friends list and download.'))

// One report of a name hold: ignore it, or take that back, while the name
// stays open.
const canIgnoreReports = computed(() => isName.value && open.value && props.canResolve)
const describeReport = (r) => `the ${formatDate(r.visitDate)} report (${[r.rawVolunteerName, r.rawMemberName].filter(Boolean).join(' with ')})`

async function run (action, payload) {
  busy.value = true
  error.value = null
  try {
    await props.act(action, payload)
    changing.value = false
    confirmingIgnore.value = false
    confirmingReport.value = null
  }
  catch (err) {
    error.value = err?.body?.detail || 'That did not work. Reload and try again.'
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="hold-card" :data-hold="hold.holdId">
    <div class="head">
      <template v-if="isName">
        <h3><span class="typed">“{{ hold.rawName }}”</span>, {{ role }}</h3>
        <p class="sub">
          Form says {{ villageName ?? 'no village' }} · <strong>{{ tallyLine }}</strong><span v-if="span">, {{ span }}</span>
          <template v-if="hold.detail?.email"> · email on the form: {{ hold.detail.email }}</template>
        </p>
      </template>
      <template v-else-if="hold.kind === 'date'">
        <h3>Report from {{ villageName ?? 'no village' }}</h3>
        <p class="sub">
          Visit {{ formatDate(hold.detail?.visitDate) }}, sent {{ formatDate(hold.detail?.submittedAt) }} ·
          <span class="problem">{{ dateProblem(hold) }}</span>
        </p>
      </template>
      <template v-else>
        <h3>Report the sync couldn’t read</h3>
        <p class="sub">Reason: {{ hold.detail?.reason ?? 'unknown' }}</p>
      </template>
    </div>

    <p v-if="answered" class="answer">
      <span class="pill" :class="open ? 'wait' : 'done'">{{ open ? 'Answered' : 'Closed' }}</span>
      <span>{{ answerText }}.</span>
      <span v-if="open" class="muted">The sync carries it out within 5 minutes.</span>
      <Button v-if="open && canResolve && !changing" label="Change" size="small" text @click="changing = true" />
    </p>
    <p v-else-if="allIgnored" class="answer">
      <span class="pill done">All reports ignored</span>
      <span>Nothing is waiting on this name.</span>
      <span class="muted">Undo a report below, or match or ignore the name to close this.</span>
    </p>
    <p v-else-if="!open" class="answer">
      <span class="pill done">Closed</span>
      <span v-if="hold.kind === 'name'" class="muted">The sync no longer needs an answer for this name: its reports were ignored, changed or matched another way.</span>
      <span v-else class="muted">The report changed or was removed in JotForm.</span>
    </p>

    <div v-if="hold.kind !== 'unreadable'" class="reports">
      <p v-if="reports === null" class="muted">The sync hasn’t listed this name’s reports yet. They appear after its next pass.</p>
      <p v-else-if="!reports.length" class="muted">No reports to show.</p>
      <div v-else class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Visit</th><th>Sent</th><th>Volunteer</th><th>Member</th><th>Type</th><th class="n">Minutes</th>
              <th v-if="canIgnoreReports"><span class="sr-only">Report</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in reports" :key="r.id" :class="{ ignored: r.decision === 'ignore' }">
              <td>{{ formatDate(r.visitDate) }}</td>
              <td>{{ formatDate(r.submittedAt) }}</td>
              <td :class="{ mark: isName && hold.role === 'volunteer' }">{{ r.rawVolunteerName }}</td>
              <td :class="{ mark: isName && hold.role === 'member' }">{{ r.rawMemberName }}</td>
              <td>{{ r.contactType }}</td>
              <td class="n">{{ r.timeSpentMinutes }}</td>
              <td v-if="canIgnoreReports" class="act">
                <template v-if="r.decision === 'ignore'">
                  <span class="pill wait">Ignored</span>
                  <Button label="Undo" size="small" text :disabled="busy"
                    :aria-label="`Undo ignoring ${describeReport(r)}`" @click="run('unignoreReport', { submissionId: r.id })" />
                </template>
                <Button v-else label="Ignore" size="small" text severity="secondary" :disabled="busy"
                  :aria-label="`Ignore ${describeReport(r)}`" @click="confirmingReport = r" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="reports?.some(r => r.decision === 'ignore') && open" class="muted">
        Ignored reports stay listed, so they can be undone, until the name is matched or ignored.
      </p>
      <div v-if="confirmingReport" class="confirm" role="group" aria-label="Confirm ignoring the report">
        <p>
          <strong>Ignore {{ describeReport(confirmingReport) }}?</strong>
          It will be left out of every Friends list and download.
          <template v-if="count === 1 && confirmingReport.decision !== 'ignore'">
            That leaves nothing waiting on “{{ hold.rawName }}”. It stays here, so you can undo, until you match or ignore the name.
          </template>
          <template v-else>“{{ hold.rawName }}” stays here for its other reports.</template>
        </p>
        <div class="bar">
          <Button label="Ignore the report" severity="danger" size="small" :disabled="busy"
            @click="run('ignoreReport', { submissionId: confirmingReport.id })" />
          <Button label="Cancel" severity="secondary" text size="small" @click="confirmingReport = null" />
        </div>
      </div>
    </div>

    <template v-if="canAnswer && hold.kind !== 'unreadable'">
      <FcvPersonSearch v-if="isName" :hold="hold" :busy="busy" @choose="(p) => run('match', p)"
        @choose-several="(ps) => run('split', ps)" />
      <div class="bar">
        <Button v-if="hold.kind === 'date'" label="Accept the date" size="small" :disabled="busy" @click="run('accept')" />
        <Button :label="ignoreLabel" size="small" severity="secondary" outlined :disabled="busy"
          @click="confirmingIgnore = true" />
        <Button v-if="changing" label="Keep the answer" size="small" severity="secondary" text @click="changing = false" />
      </div>
      <div v-if="confirmingIgnore" class="confirm" role="group" aria-label="Confirm ignore">
        <p><strong>{{ isName ? `Ignore “${hold.rawName}”?` : 'Ignore this report?' }}</strong> {{ ignoreConsequence }}</p>
        <div class="bar">
          <Button :label="isName ? 'Ignore the name' : 'Ignore the report'" severity="danger" size="small" :disabled="busy"
            @click="run('ignore')" />
          <Button label="Cancel" severity="secondary" text size="small" @click="confirmingIgnore = false" />
        </div>
      </div>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.hold-card { display: flex; flex-direction: column; gap: 0.6rem; min-width: 0; }
.head h3 { margin: 0; font-size: 1.05rem; font-weight: 600; }
.typed { overflow-wrap: anywhere; }
.sub { margin: 0.15rem 0 0; color: var(--p-text-muted-color); font-size: 0.9rem; overflow-wrap: anywhere; }
.sub strong { color: var(--p-content-color); }
.problem { color: var(--hold-wait-fg); }
.answer { margin: 0; display: flex; flex-wrap: wrap; gap: 0.25rem 0.5rem; align-items: center; }
.muted { color: var(--p-text-muted-color); font-size: 0.9rem; }
.pill { display: inline-block; border-radius: 4px; padding: 0.1rem 0.5rem; font-size: 0.85rem; }
.pill.wait { background: var(--hold-wait-bg); color: var(--hold-wait-fg); }
.pill.done { background: var(--hold-done-bg); color: var(--hold-done-fg); }
.reports { min-width: 0; }
.table-wrap { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 0.9rem; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 0.3rem 0.5rem; border-bottom: 1px solid var(--p-content-border-color); white-space: nowrap; }
th { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--p-text-muted-color); font-weight: 600; }
td.mark { font-weight: 600; }
tr.ignored td:not(.act) { color: var(--p-text-muted-color); text-decoration: line-through; }
td.act { padding-top: 0; padding-bottom: 0; text-align: right; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.n { text-align: right; }
.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.confirm {
  background: var(--p-content-hover-background);
  border: 1px solid var(--p-content-border-color);
  border-radius: 6px;
  padding: 0.75rem;
}
.confirm p { margin: 0 0 0.5rem; }
.error { color: var(--hold-error-fg); margin: 0; }
</style>

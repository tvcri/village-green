<script setup>
// A person's history, one panel in PersonDetailCard's history slot. On the Hub
// person page (VG-202612-562) staff can answer a member's call without
// searching the request and Friends lists; the village member and volunteer
// pages show it to village leads (VG-202612-566). Up to four blocks: service
// requests and Friends reports, each as member and as volunteer.
//
// A block shows when the person has that role's record (base table, so a
// dropped member or inactive volunteer keeps their history) AND the viewer
// may read that list for the person's village. The gate is the permission,
// never a role name, so a village lead's grant fits without a change here.
import { computed, reactive, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useCurrentUser } from '../../../shared/composables/useCurrentUser.js'
import ServiceRequestTable from '../../ServiceRequestList/components/ServiceRequestTable.vue'
import { getServiceRequests } from '../../ServiceRequestList/api/serviceRequestApi.js'
import { getFriends } from '../../FriendList/api/friendApi.js'
import { formatMinutes } from '../../VillageMetrics/lib/friendsView.js'
import { srStatusCounts, friendTotals } from '../lib/historySummary.js'
import PersonFriendTable from './PersonFriendTable.vue'

const props = defineProps({
  personId: { type: String, required: true },
  villageId: { type: String, default: null },
  hasMember: { type: Boolean, default: false },
  hasVolunteer: { type: Boolean, default: false },
  // The village member or volunteer page: one role, so the titles don't name
  // it; rows open nothing, since a village lead may not open another village's
  // request; and Hub cancelled requests stay out, as on the village's list.
  villagePage: { type: Boolean, default: false }
})

const router = useRouter()
const { hasPermission } = useCurrentUser()

// GET /service-requests requires a lower bound; History is all time.
const ALL_TIME = '2000-01-01'

// The list endpoints' own rule: a federation grant reads everywhere; a
// village grant must name the village. null = the viewer may not read it.
function scopeFor (permission) {
  if (hasPermission(permission)) return {}
  if (props.villageId && hasPermission(permission, props.villageId)) return { villageId: [props.villageId] }
  return null
}

const blocks = computed(() => {
  const sr = scopeFor('sr:read')
  const friend = scopeFor('friend:read')
  const pid = props.personId
  const title = (name, role) => (props.villagePage ? name : `${name} (as ${role})`)
  const list = [
    {
      key: 'sr-member', kind: 'sr', role: 'member', title: title('Service requests', 'member'),
      show: props.hasMember && sr,
      load: () => getServiceRequests({ ...sr, memberPersonId: pid, serviceDateStart: ALL_TIME })
    },
    {
      key: 'sr-volunteer', kind: 'sr', role: 'volunteer', title: title('Service requests', 'volunteer'),
      show: props.hasVolunteer && sr,
      // No village: the volunteer's home village opens their requests in every
      // village, and naming one would narrow the list to it.
      load: () => getServiceRequests({ volunteerPersonId: pid, serviceDateStart: ALL_TIME })
    },
    {
      key: 'friend-member', kind: 'friend', role: 'member', title: title('Friendly calls & visits', 'member'),
      show: props.hasMember && friend,
      // getFriends takes one village id and wraps it in an array itself.
      load: () => getFriends({ villageId: friend?.villageId?.[0], memberPersonId: pid })
    },
    {
      key: 'friend-volunteer', kind: 'friend', role: 'volunteer', title: title('Friendly calls & visits', 'volunteer'),
      show: props.hasVolunteer && friend,
      load: () => getFriends({ villageId: friend?.villageId?.[0], volunteerPersonId: pid })
    }
  ]
  return list.filter(b => b.show)
})

function visibleRows (block, rows) {
  return props.villagePage && block.kind === 'sr' ? rows.filter(r => r.status !== 'Hub cancelled') : rows
}

// key -> { rows, loading, error }
const results = reactive({})

watch(
  () => [props.personId, blocks.value.map(b => b.key).join()],
  () => {
    for (const key of Object.keys(results)) delete results[key]
    for (const block of blocks.value) {
      const entry = reactive({ rows: [], loading: true, error: null })
      results[block.key] = entry
      const forPerson = props.personId
      block.load()
        .then(rows => { if (props.personId === forPerson) entry.rows = visibleRows(block, rows ?? []) })
        .catch(err => { entry.error = err })
        .finally(() => { entry.loading = false })
    }
  },
  { immediate: true }
)

function summary (block) {
  const rows = results[block.key]?.rows ?? []
  if (block.kind === 'sr') {
    const counts = srStatusCounts(rows).map(c => `${c.count.toLocaleString('en-US')} ${c.status}`)
    return [`${rows.length.toLocaleString('en-US')} ${rows.length === 1 ? 'request' : 'requests'}`, ...counts].join(' · ')
  }
  const t = friendTotals(rows)
  return `${t.reports.toLocaleString('en-US')} ${t.reports === 1 ? 'report' : 'reports'} · ${formatMinutes(t.minutes)}`
}

function openRequest (event) {
  const { serviceRequestId, villageId } = event.data
  router.push({ name: 'service-request-detail', params: { villageId, id: serviceRequestId }, query: { from: 'meta' } })
}
</script>

<template>
  <section v-if="blocks.length" class="person-history" data-testid="person-history">
    <h3>History</h3>
    <div v-for="block in blocks" :key="block.key" class="history-block" :data-testid="`history-${block.key}`">
      <div class="block-header">
        <h4>{{ block.title }}</h4>
        <span v-if="results[block.key] && !results[block.key].loading && !results[block.key].error && results[block.key].rows.length"
              class="block-summary" data-testid="history-summary">{{ summary(block) }}</span>
      </div>
      <p v-if="!results[block.key] || results[block.key].loading" class="block-note">Loading…</p>
      <p v-else-if="results[block.key].error" class="block-note">Unable to load. Please try again.</p>
      <p v-else-if="!results[block.key].rows.length" class="block-note">None</p>
      <ServiceRequestTable
        v-else-if="block.kind === 'sr'"
        :rows="results[block.key].rows"
        :is-loading="false"
        :has-loaded-once="true"
        :error="null"
        :sort-order="-1"
        :show-member-column="block.role !== 'member'"
        :show-volunteer-column="block.role !== 'volunteer'"
        :card-step="10"
        :tag-village-id="villageId"
        :clickable="!villagePage"
        @row-click="openRequest"
      />
      <PersonFriendTable v-else :rows="results[block.key].rows" :person-role="block.role" :tag-village-id="villageId" />
    </div>
  </section>
</template>

<style scoped>
/* A panel like PersonDetailCard's own .section, with its blue eyebrow over each
   block. The blocks are tall, so they stand further apart than subgroups do. */
.person-history {
  margin: 1rem 0;
  padding: 1rem 1.25rem 1.25rem;
  background: var(--color-panel-bg);
  border: 1px solid var(--color-panel-border);
  border-radius: 12px;
}
.person-history h3 { margin: 0; font-size: 1.15rem; font-weight: 600; color: var(--color-text-primary); }
.history-block { margin-top: 1rem; }
.history-block + .history-block { margin-top: 2rem; }
.history-block :deep(.p-datatable) { box-shadow: none; }
.block-header { display: flex; flex-direction: column; gap: 0.25rem; margin-bottom: 0.5rem; }
.block-header h4 {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: var(--p-primary-color);
}
.block-summary { color: var(--color-text-dim); font-size: 0.9rem; }
.block-note { margin: 0; color: var(--color-text-dim); }

/* The panel leaves the tables less room than a page does, so they give way to
   their cards sooner than their own 768px: where the card's sections narrow. */
@media (max-width: 900px) {
  .history-block :deep(.desktop-only) { display: none; }
  .history-block :deep(.mobile-only) { display: flex; }
}
</style>

<script setup>
// The History section under the map on the person page (VG-202612-562), so
// staff can answer a member's call without searching the request and Friends
// lists. Up to four blocks: service requests and Friends reports, each as
// member and as volunteer.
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
  hasVolunteer: { type: Boolean, default: false }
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
  const list = [
    {
      key: 'sr-member', kind: 'sr', role: 'member', title: 'Service requests (as member)',
      show: props.hasMember && sr,
      load: () => getServiceRequests({ ...sr, memberPersonId: pid, serviceDateStart: ALL_TIME })
    },
    {
      key: 'sr-volunteer', kind: 'sr', role: 'volunteer', title: 'Service requests (as volunteer)',
      show: props.hasVolunteer && sr,
      load: () => getServiceRequests({ ...sr, volunteerPersonId: pid, serviceDateStart: ALL_TIME })
    },
    {
      key: 'friend-member', kind: 'friend', role: 'member', title: 'Friendly calls & visits (as member)',
      show: props.hasMember && friend,
      // getFriends takes one village id and wraps it in an array itself.
      load: () => getFriends({ villageId: friend?.villageId?.[0], memberPersonId: pid })
    },
    {
      key: 'friend-volunteer', kind: 'friend', role: 'volunteer', title: 'Friendly calls & visits (as volunteer)',
      show: props.hasVolunteer && friend,
      load: () => getFriends({ villageId: friend?.villageId?.[0], volunteerPersonId: pid })
    }
  ]
  return list.filter(b => b.show)
})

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
        .then(rows => { if (props.personId === forPerson) entry.rows = rows ?? [] })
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
    <h2>History</h2>
    <div v-for="block in blocks" :key="block.key" class="history-block" :data-testid="`history-${block.key}`">
      <div class="block-header">
        <h3>{{ block.title }}</h3>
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
        @row-click="openRequest"
      />
      <PersonFriendTable v-else :rows="results[block.key].rows" :person-role="block.role" />
    </div>
  </section>
</template>

<style scoped>
.person-history { margin-top: 2rem; }
.person-history h2 { margin: 0 0 1rem; color: var(--color-text-primary); }
.history-block { margin-bottom: 2rem; }
.block-header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.5rem 1rem; margin-bottom: 0.5rem; }
.block-header h3 { margin: 0; font-size: 1.05rem; color: var(--color-text-primary); }
.block-summary { color: var(--color-text-dim); font-size: 0.9rem; }
.block-note { margin: 0; color: var(--color-text-dim); }
</style>

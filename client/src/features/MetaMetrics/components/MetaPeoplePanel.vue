<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import MetaPeopleTable from './MetaPeopleTable.vue'
import { getMetaMetricsPersons } from '../api/metaMetricsApi.js'
import { ACTIVITY_OPTIONS, ACTIVITY_VALUES, FRIENDS_OPTIONS, FRIENDS_VALUES, completedCount, inActivity, inFriends, peopleCsvFilename } from '../lib/peopleRows.js'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'

const props = defineProps({
  start: { type: String, required: true },
  end: { type: String, required: true },
  // From the /metrics payload: every village in the caller's scope.
  villages: { type: Array, required: true },
})

defineOptions({ name: 'MetaPeoplePanel' })

const route = useRoute()
const router = useRouter()

const villageNames = computed(() => new Map(props.villages.map(v => [v.villageId, v.villageName])))

const VILLAGE_OPTIONS = computed(() => [
  { label: 'All villages', value: 'all' },
  ...props.villages.map(v => ({ label: v.villageName, value: v.villageId })),
])

// No default: the tab opens empty and loads nothing until a village (or All)
// is chosen. Same URL contract as the page's other selections — read when
// valid, fall back silently, never write a correction.
const village = computed({
  get: () => (VILLAGE_OPTIONS.value.some(o => o.value === route.query.village) ? route.query.village : null),
  set: (value) => { router.replace({ query: { ...route.query, village: value } }) },
})

const activity = computed({
  get: () => (ACTIVITY_VALUES.includes(route.query.activity) ? route.query.activity : 'all'),
  set: (value) => {
    if (!ACTIVITY_VALUES.includes(value)) return
    router.replace({ query: { ...route.query, activity: value } })
  },
})

const friendsFilter = computed({
  get: () => (FRIENDS_VALUES.includes(route.query.friends) ? route.query.friends : 'all'),
  set: (value) => {
    if (!FRIENDS_VALUES.includes(value)) return
    router.replace({ query: { ...route.query, friends: value } })
  },
})

// One list at a time: stacked, the volunteers sat below almost a thousand
// members and read as missing.
const LIST_OPTIONS = [
  { label: 'Members', value: 'members' },
  { label: 'Volunteers', value: 'volunteers' },
]
const list = computed({
  get: () => (LIST_OPTIONS.some(o => o.value === route.query.list) ? route.query.list : 'members'),
  set: (value) => { router.replace({ query: { ...route.query, list: value } }) },
})

let toast = null
onMounted(() => { toast = useToast() })

const { state: payload, isLoading, execute } = useAsyncState(
  () => getMetaMetricsPersons(props.start, props.end, village.value === 'all' ? undefined : village.value),
  {
    immediate: false,
    onError: () => toast?.add({
      severity: 'error',
      summary: 'Could not load people',
      detail: 'Try again, or pick a different range.',
      life: 6000,
    }),
  },
)

// Primitive key: the list switch, filters and sort are client-side and must not
// refetch. The panel mounts only while its tab is active (Tabs is lazy), so
// a fetch never happens from another tab.
const fetchKey = computed(() => (village.value ? `${props.start}|${props.end}|${village.value}` : ''))
watch(fetchKey, (key) => { if (key) execute() }, { immediate: true })

// The API sends the Friends columns only with friend:read.
const showFriends = computed(() => [...(payload.value?.members ?? []), ...(payload.value?.volunteers ?? [])]
  .some(r => 'timeSpentMinutes' in r))

const rows = computed(() => (payload.value?.[list.value] ?? [])
  .filter(r => inActivity(completedCount(r), activity.value) &&
    (!showFriends.value || inFriends(r, friendsFilter.value))))
const showVillage = computed(() => village.value === 'all')

const csvFilename = computed(() => peopleCsvFilename({
  villageName: village.value === 'all' ? 'All villages' : villageNames.value.get(village.value),
  list: list.value,
  activity: activity.value,
  friends: showFriends.value ? friendsFilter.value : 'all',
  start: props.start,
  end: props.end,
}))

// What differs between the two lists' tables.
const tableProps = computed(() => (list.value === 'volunteers'
  ? { title: 'Volunteers', nameHeader: 'Volunteer', friendsHeader: showFriends.value ? 'Reports' : null }
  : { title: 'Members', nameHeader: 'Member', friendsHeader: showFriends.value ? 'Contacts' : null }))
</script>

<template>
  <div class="people-panel">
    <div class="panel-filters">
      <label for="peopleVillage">Village</label>
      <Select
        inputId="peopleVillage"
        v-model="village"
        :options="VILLAGE_OPTIONS"
        optionLabel="label"
        optionValue="value"
        placeholder="Choose a village"
        aria-label="Village"
      />
      <span class="filter-label">Completed</span>
      <SelectButton
        v-model="activity"
        :options="ACTIVITY_OPTIONS"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        aria-label="Completed requests"
      />
      <template v-if="showFriends">
        <span class="filter-label">Friendly Calls &amp; Visits</span>
        <SelectButton
          v-model="friendsFilter"
          :options="FRIENDS_OPTIONS"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          aria-label="Friendly Calls & Visits"
        />
      </template>
    </div>
    <p class="people-note">
      Completed requests in this range; round-trip rides count as two.
      <template v-if="showFriends">
        Friendly Calls &amp; Visits: a volunteer's reports or a member's
        contacts, with the time spent.
      </template>
      Everyone active is listed. People no longer active appear only if they
      had activity in this range.
    </p>

    <p v-if="!village" class="notice">Choose a village, or All villages, to list its people.</p>
    <p v-else-if="isLoading" class="notice">Loading people…</p>

    <template v-else-if="payload">
      <SelectButton
        v-model="list"
        class="list-switch"
        :options="LIST_OPTIONS"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        aria-label="List"
      />
      <!-- One table for both lists, so the chosen sort carries across a switch. -->
      <section :class="`people-${list}`">
        <MetaPeopleTable v-bind="tableProps" :rows="rows" :showVillage="showVillage" :villageNames="villageNames" :csvFilename="csvFilename" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.panel-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-bottom: 0.5rem;
}
.filter-label { margin-left: 0.5rem; }
.people-note {
  margin: 0 0 1rem;
  font-size: 0.8rem;
  color: var(--color-text-muted, #6b7280);
}
.notice { color: var(--color-text-muted, #6b7280); margin-top: 1.5rem; }
.list-switch { margin-bottom: 1rem; }

@media (max-width: 640px) {
  .panel-filters { flex-direction: column; align-items: stretch; }
  .filter-label { margin-left: 0; }
}
</style>

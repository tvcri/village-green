<script setup>
import { computed, onActivated, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useScrollRestore } from '../../../shared/composables/useScrollRestore.js'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'
import AutoComplete from 'primevue/autocomplete'
import Badge from 'primevue/badge'
import Button from 'primevue/button'
import Select from 'primevue/select'
import MultiSelect from 'primevue/multiselect'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Tag from 'primevue/tag'
import Popover from 'primevue/popover'
import { useToast } from 'primevue/usetoast'
import DateRangeRow from '../../../components/DateRangeRow.vue'
import ExportButton from '../../../components/ExportButton.vue'
import TableFooter from '../../../components/TableFooter.vue'
import { getFriends } from '../api/friendApi.js'
import { memberVillageTag, volunteerVillageTag } from '../lib/villageTag.js'
import { personLink } from '../lib/personLink.js'
import { useCurrentUser } from '../../../shared/composables/useCurrentUser.js'
import { useFriendWindow } from '../composables/useFriendWindow.js'
import { useFriendFilters, personName } from '../composables/useFriendFilters.js'
import { getVillages } from '../../VillageList/api/villageApi.js'
import { toCsv, downloadCsv } from '../../../shared/lib/csvUtils.js'
import { createSheet } from '../../../shared/services/googleSheetsService.js'

defineOptions({ name: 'FriendList' })

// One component serves both lists, and each follows its service request
// counterpart: the village list (VillageServiceRequestList) has an inline
// filter row; the Hub list (MetaServiceRequestList) has a collapsible,
// labeled filter panel with a count badge. Both fetch a date window and
// filter the loaded rows in the browser.

const route = useRoute()

let toast = null
onMounted(() => { toast = useToast() })

const isMetaMode = computed(() => !route.params.villageId)
// The village whose list this is, for the village tags (lib/villageTag.js).
// null in the Hub list, where the Village column shows the member's village.
const contextVillageId = computed(() => (isMetaMode.value ? null : String(route.params.villageId)))

// Returning from a person page restores the scroll position (keep-alive in
// App.vue keeps the table's page and filters).
useScrollRestore(
  isMetaMode.value ? 'meta-friends' : 'friends',
  isMetaMode.value ? 'meta-person-detail' : ['member-detail', 'volunteer-detail', 'meta-person-detail']
)

// Names link to person pages the user may open (lib/personLink.js).
const { hasPermission, hasFederationAccess } = useCurrentUser()
const linkFor = (person, role) => personLink(person, role, contextVillageId.value, {
  hasPermission, hasFederationAccess: hasFederationAccess.value
})

const contactTypeOptions = ['In-Person', 'Phone', 'Virtual']
const activityTypeOptions = [
  'companionship', 'activity', 'assistance', 'outdoors',
  'outing', 'dining', 'wellness', 'pet', 'other'
]

// Hub list only: the village filter narrows the fetch, as on the Hub service
// request list. Holds the village name ('' / null = all villages).
const selectedVillage = ref(null)
const filtersCollapsed = ref(true)

const { state: allVillages } = useAsyncState(
  () => isMetaMode.value ? getVillages() : null,
  { immediate: true }
)

const {
  windowStart, windowEnd,
  rows: friends, isLoading, error, hasLoadedOnce, fetchRows
} = useFriendWindow({
  fetcher: (params) => getFriends({
    villageId: isMetaMode.value
      ? (allVillages.value ?? []).find(v => v.name === selectedVillage.value)?.villageId
      : route.params.villageId,
    ...params
  })
})

const {
  selectedMember, selectedVolunteer, selectedContactTypes, selectedActivities,
  memberNames, volunteerNames, filteredRows,
  activeFilterCount: rowFilterCount, clearAll
} = useFriendFilters(friends)

// The Selects use null for "no filter" (so show-clear appears only for a real
// choice); the composable uses ''. Bridge the two.
const nullable = (r) => computed({
  get: () => r.value || null,
  set: (val) => { r.value = val ?? '' }
})
const memberChoice = nullable(selectedMember)
const volunteerChoice = nullable(selectedVolunteer)

// Village list: AutoComplete inputs, applied on select only; clearing the
// input clears the applied filter.
const memberInput = ref('')
const volunteerInput = ref('')
const memberSuggestions = ref([])
const volunteerSuggestions = ref([])
const suggest = (names, query) => names.filter(n => n.toLowerCase().includes(query.toLowerCase()))
const filterMemberSuggestions = (event) => { memberSuggestions.value = suggest(memberNames.value, event.query) }
const filterVolunteerSuggestions = (event) => { volunteerSuggestions.value = suggest(volunteerNames.value, event.query) }
const onMemberSelect = (event) => { selectedMember.value = event.value }
const onVolunteerSelect = (event) => { selectedVolunteer.value = event.value }
watch(memberInput, (val) => { if (!val) selectedMember.value = '' })
watch(volunteerInput, (val) => { if (!val) selectedVolunteer.value = '' })

// Counts what the clear button can reset. The date range is scope, not a
// filter, so it never counts and clearing never touches it.
const activeFilterCount = computed(() => rowFilterCount.value + (selectedVillage.value ? 1 : 0))

const totalFetched = computed(() => Array.isArray(friends.value) ? friends.value.length : 0)
const showingCount = computed(() => `Showing ${filteredRows.value.length} of ${totalFetched.value}`)

function clearFilters () {
  clearAll()
  memberInput.value = ''
  volunteerInput.value = ''
  selectedVillage.value = null
}

// The window (and the Hub village) is the only server-side narrowing, so
// moving it refetches.
watch([windowStart, windowEnd], () => { fetchRows() })
watch(selectedVillage, () => {
  friends.value = null
  fetchRows()
})

onMounted(() => { fetchRows() })

const hasActivatedOnce = ref(false)
const villageIdAtDeactivation = ref(null)

const { pause: pauseVillageWatch, resume: resumeVillageWatch } = watch(
  () => route.params.villageId,
  (newVillageId) => {
    // Leaving for a route without a village (or the Hub list) has nothing new
    // to load here.
    if (!newVillageId) return
    // Names from the previous village mean nothing in this one.
    clearFilters()
    friends.value = null
    fetchRows()
  }
)

onDeactivated(() => {
  pauseVillageWatch()
  villageIdAtDeactivation.value = route.params.villageId
})

onActivated(() => {
  resumeVillageWatch()
  if (!hasActivatedOnce.value) {
    hasActivatedOnce.value = true
    return
  }
  if (route.params.villageId !== villageIdAtDeactivation.value) return // the watch handles it
  fetchRows()
})

function getContactTypeSeverity(type) {
  if (type === 'In-Person') return 'success'
  if (type === 'Phone') return 'info'
  return 'secondary'
}

function isUnresolved(person) {
  return person && !person.personId
}

const sortField = ref('visitDate')
const sortOrder = ref(-1)

const sortedFriends = computed(() => {
  return [...filteredRows.value].sort((a, b) => {
    let aVal, bVal
    if (sortField.value === 'memberName') {
      aVal = personName(a.member)
      bVal = personName(b.member)
    } else if (sortField.value === 'volunteerName') {
      aVal = personName(a.volunteer)
      bVal = personName(b.volunteer)
    } else if (sortField.value === 'memberVillage') {
      aVal = a.member?.villageName ?? ''
      bVal = b.member?.villageName ?? ''
    } else {
      aVal = a[sortField.value] ?? ''
      bVal = b[sortField.value] ?? ''
    }
    const cmp = String(aVal).localeCompare(String(bVal))
    return sortOrder.value === 1 ? cmp : -cmp
  })
})

function onSort(event) {
  sortField.value = event.sortField
  sortOrder.value = event.sortOrder
}

const pageRows = ref(10)
const isCreatingSheet = ref(false)

const friendsForCsv = computed(() => sortedFriends.value.map(f => ({
  visitDate: f.visitDate,
  memberName: personName(f.member),
  memberVillage: f.member?.villageName ?? '',
  volunteerName: personName(f.volunteer),
  volunteerVillage: f.volunteer?.villageName ?? '',
  contactType: f.contactType ?? '',
  activityTypes: (f.activityTypes ?? []).join('; '),
  timeSpentMinutes: f.timeSpentMinutes,
  // Every member's row from one report carries the report's full minutes;
  // the shared id lets staff count a report's minutes once.
  submissionId: f.submissionId ?? '',
  notes: f.notes ?? ''
})))

const columnsForCsv = computed(() => [
  { header: 'Visit Date', key: 'visitDate' },
  { header: 'Member', key: 'memberName' },
  { header: 'Member Village', key: 'memberVillage' },
  { header: 'Volunteer', key: 'volunteerName' },
  { header: 'Volunteer Village', key: 'volunteerVillage' },
  { header: 'Contact Type', key: 'contactType' },
  { header: 'Activities', key: 'activityTypes' },
  { header: 'Time (minutes)', key: 'timeSpentMinutes' },
  { header: 'Report', key: 'submissionId' },
  { header: 'Notes', key: 'notes' }
])

const handleDownloadCsv = () => {
  const csv = toCsv(friendsForCsv.value, columnsForCsv.value)
  downloadCsv(csv, 'friends.csv')
}

async function handleCreateSheet() {
  try {
    isCreatingSheet.value = true
    const result = await createSheet(friendsForCsv.value, columnsForCsv.value, 'Village Green Friends')
    const sheetUrl = result.url || result
    if (result.popupBlocked) {
      if (toast) {
        toast.add({
          severity: 'success',
          summary: 'Sheet Created',
          detail: `Your Google Sheet has been created. <a href="${sheetUrl}" target="_blank" style="color: inherit; text-decoration: underline;">Open it here</a>.`,
          life: 0,
        })
      }
    } else {
      if (toast) {
        toast.add({ severity: 'success', summary: 'Sheet Created', detail: 'Your Google Sheet has been created and opened in a new tab.', life: 3000 })
      }
    }
  } catch (err) {
    let message = 'Failed to create Google Sheet'
    if (err.message.includes('Popup was blocked')) {
      message = 'Please allow popups for this site to use Google Sheets export'
    } else if (err.message.includes('timeout')) {
      message = 'Sheet creation timed out. Please try again.'
    } else {
      message = `Error: ${err.message}`
    }
    if (toast) {
      toast.add({ severity: 'error', summary: 'Sheet Creation Failed', detail: message, life: 5000 })
    }
  } finally {
    isCreatingSheet.value = false
  }
}

const popoverRefs = ref({})
function registerPopover(el, friendId) {
  if (el) popoverRefs.value[friendId] = el
}
function toggleNotes(event, friendId) {
  popoverRefs.value[friendId]?.toggle(event)
}
</script>

<template>
  <div class="friend-list" :class="{ meta: isMetaMode }">
    <div class="header-row">
      <div class="title-group">
        <h1>Friends</h1>
      </div>
      <div v-if="isMetaMode" class="header-actions">
        <ExportButton
          :disabled="isLoading || isCreatingSheet"
          @download="handleDownloadCsv"
          @export="handleCreateSheet"
        />
      </div>
    </div>

    <!-- Village list: one inline row, as on the village service request list. -->
    <div v-if="!isMetaMode" class="filter-row">
      <AutoComplete v-model="memberInput" :suggestions="memberSuggestions" placeholder="Member" show-clear force-selection fluid @complete="filterMemberSuggestions" @item-select="onMemberSelect" />
      <AutoComplete v-model="volunteerInput" :suggestions="volunteerSuggestions" placeholder="Volunteer" show-clear force-selection fluid @complete="filterVolunteerSuggestions" @item-select="onVolunteerSelect" />
      <MultiSelect v-model="selectedContactTypes" :options="contactTypeOptions" placeholder="Contact type" :max-selected-labels="3" selected-items-label="{0} contact types" :show-toggle-all="false" show-clear />
      <MultiSelect v-model="selectedActivities" :options="activityTypeOptions" placeholder="Activity" :max-selected-labels="2" selected-items-label="{0} activities" :show-toggle-all="false" show-clear />
      <Button v-if="activeFilterCount > 0" icon="pi pi-times" text rounded v-tooltip="'Clear filters'" aria-label="Clear filters" @click="clearFilters" />
      <span v-if="hasLoadedOnce" class="showing-count">{{ showingCount }}</span>
    </div>

    <!-- Hub list: collapsible labeled panel, as on the Hub service request list. -->
    <div v-else class="filter-section">
      <div class="filters-container">
        <div class="filters-header">
          <Button
            type="button"
            class="filters-btn"
            outlined
            :aria-expanded="!filtersCollapsed"
            @click="filtersCollapsed = !filtersCollapsed"
          >
            <i class="pi pi-filter" aria-hidden="true" />
            <span class="filters-btn-label">Filters</span>
            <Badge v-if="activeFilterCount > 0" :value="activeFilterCount" />
            <i class="pi pi-chevron-down filters-chevron" :class="{ collapsed: filtersCollapsed }" aria-hidden="true" />
          </Button>
          <span v-if="friends" class="filter-count-tag">
            {{ filteredRows.length }} of {{ totalFetched }} {{ totalFetched === 1 ? 'record' : 'records' }}
            <span
              v-if="activeFilterCount > 0"
              role="button"
              class="clear-filters-icon"
              @click.prevent="clearFilters()"
              @keydown.enter.prevent="clearFilters()"
              @keydown.space.prevent="clearFilters()"
              tabindex="0"
              title="Clear all filters"
            >
              ✕
            </span>
          </span>
        </div>

        <div v-if="!filtersCollapsed" class="filters-content">
          <div class="search-box">
            <label>Village:</label>
            <Select
              v-model="selectedVillage"
              :options="(allVillages ?? []).map(v => v.name)"
              placeholder="All villages"
              show-clear
            />
          </div>
          <div class="search-box">
            <label>Member:</label>
            <Select
              v-model="memberChoice"
              :options="memberNames"
              placeholder="All members"
              show-clear
              filter
              filter-match-mode="contains"
              filter-placeholder="Type to find a member"
              reset-filter-on-hide
              auto-filter-focus
            />
          </div>
          <div class="search-box">
            <label>Volunteer:</label>
            <Select
              v-model="volunteerChoice"
              :options="volunteerNames"
              placeholder="All volunteers"
              show-clear
              filter
              filter-match-mode="contains"
              filter-placeholder="Type to find a volunteer"
              reset-filter-on-hide
              auto-filter-focus
            />
          </div>
          <div class="search-box">
            <label>Contact type:</label>
            <MultiSelect v-model="selectedContactTypes" :options="contactTypeOptions" placeholder="All contact types" :max-selected-labels="3" selected-items-label="{0} contact types" :show-toggle-all="false" show-clear />
          </div>
          <div class="search-box">
            <label>Activity:</label>
            <MultiSelect v-model="selectedActivities" :options="activityTypeOptions" placeholder="All activities" :max-selected-labels="2" selected-items-label="{0} activities" :show-toggle-all="false" show-clear />
          </div>
        </div>
      </div>
    </div>

    <DateRangeRow v-model:start="windowStart" v-model:end="windowEnd" />

    <div v-if="isLoading && !hasLoadedOnce" class="list-state">
      <p>Loading Friends records…</p>
    </div>
    <div v-else-if="error && !hasLoadedOnce" class="list-state">
      <p>Unable to load Friends records. Please try again.</p>
    </div>
    <div v-else-if="hasLoadedOnce && !sortedFriends.length" class="list-state">
      <p>No Friends records found</p>
    </div>

    <!-- Mobile card view -->
    <div v-if="hasLoadedOnce && sortedFriends.length" class="friend-cards mobile-only">
      <div v-for="f in sortedFriends" :key="f.friendId" class="friend-card">
        <div class="card-row">
          <span class="label">Date:</span>
          <span>{{ f.visitDate }}</span>
        </div>
        <div v-if="isMetaMode" class="card-row">
          <span class="label">Village:</span>
          <span>{{ f.member?.villageName ?? '—' }}</span>
        </div>
        <div class="card-row">
          <span class="label">Member:</span>
          <span class="person-cell">
            <RouterLink v-if="linkFor(f.member, 'member')" :to="linkFor(f.member, 'member')" class="person-link">{{ personName(f.member) }}</RouterLink>
            <template v-else>{{ personName(f.member) }}</template>
            <Tag
              v-if="memberVillageTag(f.member, contextVillageId)"
              :value="memberVillageTag(f.member, contextVillageId)"
              severity="secondary"
              class="village-tag"
            />
            <i
              v-if="isUnresolved(f.member)"
              class="pi pi-exclamation-triangle unresolved-icon"
              v-tooltip="'Name not matched to a person record'"
            />
          </span>
        </div>
        <div class="card-row">
          <span class="label">Volunteer:</span>
          <span class="person-cell">
            <RouterLink v-if="linkFor(f.volunteer, 'volunteer')" :to="linkFor(f.volunteer, 'volunteer')" class="person-link">{{ personName(f.volunteer) }}</RouterLink>
            <template v-else>{{ personName(f.volunteer) }}</template>
            <Tag
              v-if="volunteerVillageTag(f.volunteer, f.member, contextVillageId)"
              :value="volunteerVillageTag(f.volunteer, f.member, contextVillageId)"
              severity="secondary"
              class="village-tag"
            />
            <i
              v-if="isUnresolved(f.volunteer)"
              class="pi pi-exclamation-triangle unresolved-icon"
              v-tooltip="'Name not matched to a person record'"
            />
          </span>
        </div>
        <div class="card-row">
          <span class="label">Contact:</span>
          <Tag
            v-if="f.contactType"
            :value="f.contactType"
            :severity="getContactTypeSeverity(f.contactType)"
          />
        </div>
        <div class="card-row card-row--wrap">
          <span class="label">Activities:</span>
          <div class="activity-tags">
            <Tag
              v-for="activity in (f.activityTypes ?? [])"
              :key="activity"
              :value="activity"
              severity="secondary"
            />
          </div>
        </div>
        <div class="card-row">
          <span class="label">Time:</span>
          <span>{{ f.timeSpentMinutes }} min</span>
        </div>
        <div v-if="f.notes" class="card-row">
          <span class="label">Notes:</span>
          <i
            class="pi pi-file-edit notes-icon"
            style="cursor: pointer"
            @click="toggleNotes($event, f.friendId + '-card')"
          />
          <Popover :ref="el => registerPopover(el, f.friendId + '-card')">
            <div class="notes-popover">{{ f.notes }}</div>
          </Popover>
        </div>
      </div>
    </div>

    <!-- Desktop table view -->
    <DataTable
      v-if="hasLoadedOnce && sortedFriends.length"
      :value="sortedFriends"
      class="friend-table desktop-only"
      row-hover
      paginator
      :rows="pageRows"
      :sortField="sortField"
      :sortOrder="sortOrder"
      @sort="onSort"
      :pt="{ tableContainer: { style: 'overflow: visible;' }, thead: { style: 'top: var(--breadcrumb-height); z-index: 1;' }, headerRow: { style: 'background: var(--color-background-light);' } }"
    >
      <template #paginatorcontainer="footer">
        <TableFooter v-bind="footer" v-model="pageRows">
          <ExportButton
            v-if="!isMetaMode"
            :disabled="isLoading || isCreatingSheet"
            @download="handleDownloadCsv"
            @export="handleCreateSheet"
          />
        </TableFooter>
      </template>

      <Column field="visitDate" header="Visit Date" sortable style="width: 10%" />

      <Column v-if="isMetaMode" header="Village" sortable sortField="memberVillage" style="width: 12%">
        <template #body="{ data }">
          {{ data.member?.villageName ?? '—' }}
        </template>
      </Column>

      <Column header="Member" sortable sortField="memberName" style="width: 14%">
        <template #body="{ data }">
          <span class="person-cell">
            <RouterLink v-if="linkFor(data.member, 'member')" :to="linkFor(data.member, 'member')" class="person-link">{{ personName(data.member) }}</RouterLink>
            <template v-else>{{ personName(data.member) }}</template>
            <Tag
              v-if="memberVillageTag(data.member, contextVillageId)"
              :value="memberVillageTag(data.member, contextVillageId)"
              severity="secondary"
              class="village-tag"
            />
            <i
              v-if="isUnresolved(data.member)"
              class="pi pi-exclamation-triangle unresolved-icon"
              v-tooltip="'Name not matched to a person record'"
            />
          </span>
        </template>
      </Column>

      <Column header="Volunteer" sortable sortField="volunteerName" style="width: 14%">
        <template #body="{ data }">
          <span class="person-cell">
            <RouterLink v-if="linkFor(data.volunteer, 'volunteer')" :to="linkFor(data.volunteer, 'volunteer')" class="person-link">{{ personName(data.volunteer) }}</RouterLink>
            <template v-else>{{ personName(data.volunteer) }}</template>
            <Tag
              v-if="volunteerVillageTag(data.volunteer, data.member, contextVillageId)"
              :value="volunteerVillageTag(data.volunteer, data.member, contextVillageId)"
              severity="secondary"
              class="village-tag"
            />
            <i
              v-if="isUnresolved(data.volunteer)"
              class="pi pi-exclamation-triangle unresolved-icon"
              v-tooltip="'Name not matched to a person record'"
            />
          </span>
        </template>
      </Column>

      <Column header="Contact Type" sortable field="contactType" style="width: 11%">
        <template #body="{ data }">
          <Tag
            v-if="data.contactType"
            :value="data.contactType"
            :severity="getContactTypeSeverity(data.contactType)"
          />
        </template>
      </Column>

      <Column header="Activities" style="width: 18%">
        <template #body="{ data }">
          <div class="activity-tags">
            <Tag
              v-for="activity in (data.activityTypes ?? [])"
              :key="activity"
              :value="activity"
              severity="secondary"
            />
          </div>
        </template>
      </Column>

      <Column field="timeSpentMinutes" header="Time" sortable style="width: 7%">
        <template #body="{ data }">
          {{ data.timeSpentMinutes }} min
        </template>
      </Column>

      <Column header="Notes" style="width: 6%">
        <template #body="{ data }">
          <template v-if="data.notes">
            <i
              class="pi pi-file-edit notes-icon"
              style="cursor: pointer"
              @click="toggleNotes($event, data.friendId)"
            />
            <Popover :ref="el => registerPopover(el, data.friendId)">
              <div class="notes-popover">{{ data.notes }}</div>
            </Popover>
          </template>
        </template>
      </Column>
    </DataTable>
  </div>
</template>

<style scoped>
.friend-list { padding: 2rem; }
.header-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
.title-group { display: flex; flex-direction: column; gap: 0.25rem; }
h1 { margin: 0; color: var(--color-text-primary); }
.header-actions { display: flex; align-items: center; gap: 1rem; }

/* Village list: matches VillageServiceRequestList. */
.filter-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 2rem; }
.showing-count { color: var(--color-text-dim); font-size: 0.875rem; margin-left: auto; }

/* Hub list: matches MetaServiceRequestList. */
.friend-list.meta .header-row { margin-bottom: 0.5rem; }
.friend-list.meta h1 { margin: 1rem 0 0 0; }
.filter-section { margin-bottom: 1.5rem; padding: 1rem 0; border-bottom: 1px solid var(--color-border-default); width: 100%; display: flex; flex-direction: column; gap: 1rem; }
.filters-container { display: flex; flex-direction: column; gap: 0.75rem; }
.filters-header { display: flex; align-items: center; gap: 0.75rem; }
.filters-btn-label { font-weight: 700; }
.filters-chevron { font-size: 0.75rem; transition: transform 0.2s ease; }
.filters-chevron.collapsed { transform: rotate(-90deg); }
.filter-count-tag { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0.75rem; background-color: var(--color-background-subtle); border: 1px solid var(--color-border-default); border-radius: 12px; font-size: 0.875rem; color: var(--color-text-primary); font-weight: 500; white-space: nowrap; }
.clear-filters-icon { display: inline-flex; align-items: center; justify-content: center; margin-left: 0.5rem; cursor: pointer; color: var(--color-text-dim); font-size: 0.75rem; font-weight: bold; line-height: 1; transition: color 0.2s ease; }
.clear-filters-icon:hover { color: var(--color-text-primary); }
.filters-content { display: flex; gap: 0.75rem 1.25rem; flex-wrap: wrap; align-items: flex-start; padding: 1rem; background-color: var(--color-background-light); border: 1px solid var(--color-border-default); border-radius: 4px; }
.filters-content .search-box { display: flex; flex-direction: column; gap: 0.5rem; min-width: 160px; }
.filters-content .search-box label { font-weight: 500; color: var(--color-text-primary); font-size: 0.9rem; }

/* States and table: match ServiceRequestTable. */
.list-state { padding: 2rem; text-align: center; color: var(--color-text-dim); }
.friend-table { box-shadow: var(--box-shadow-card); border: 1px solid var(--color-border-default); }
.friend-table :deep(.p-datatable-tbody > tr > td) { padding: 0.4rem 0.75rem; }
.friend-table :deep(.p-datatable-thead > tr > th) { padding: 0.4rem 0.75rem; }

.activity-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.person-cell {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

/* Matches the breadcrumb links. */
.person-link { color: var(--p-primary-400); text-decoration: none; }
.person-link:hover { color: var(--p-primary-600); text-decoration: underline; }

.village-tag {
  font-size: 0.8rem;
  flex-shrink: 0;
}

.unresolved-icon {
  color: var(--p-orange-500, #f59e0b);
  font-size: 0.85rem;
}

.notes-icon {
  font-size: 1rem;
  color: var(--p-primary-color, #6366f1);
}

.notes-popover {
  max-width: 320px;
  white-space: pre-wrap;
  font-size: 0.9rem;
  line-height: 1.5;
}

/* Mobile card view */
.friend-cards {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.friend-card {
  padding: 1rem;
  background-color: var(--color-background-light);
  border: 1px solid var(--color-border-default);
  border-radius: 6px;
}

.card-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;
  font-size: 0.9rem;
  gap: 0.5rem;
}

.card-row--wrap {
  align-items: flex-start;
}

.card-row .label {
  color: var(--color-text-dim);
  flex-shrink: 0;
}

/* Responsive */
.desktop-only {
  width: 100%;
}

.mobile-only {
  display: none;
}

@media (max-width: 768px) {
  .friend-list {
    padding: 1rem;
  }

  .desktop-only {
    display: none;
  }

  .mobile-only {
    display: flex;
  }
}
</style>

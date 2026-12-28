<script setup>
import { ref, computed } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Tag from 'primevue/tag'
import Button from 'primevue/button'
import TableFooter from '../../../components/TableFooter.vue'
import { useAnalytics } from '../../../shared/composables/useAnalytics.js'
import { useStatusSeverity } from '../../../shared/composables/useStatusSeverity.js'
import { formatServiceDate, serviceDateTimeSortKey } from '../lib/timeFields.js'
import { summarize } from '../lib/destinations.js'
import { requestMemberVillageTag, requestVolunteerVillageTag } from '../../FriendList/lib/villageTag.js'

defineOptions({ name: 'ServiceRequestTable' })

const props = defineProps({
  rows: { type: Array, required: true },
  isLoading: { type: Boolean, required: true },
  hasLoadedOnce: { type: Boolean, required: true },
  error: { type: Error, required: true },
  showVillageColumn: { type: Boolean, default: false },
  // Comma-joined status names for the empty state, e.g. 'Open, Confirmed'.
  // '' when no status filter is active, which reads as "all statuses" and so
  // has nothing to name. Defaulted so existing callers need not pass it.
  statusFilterLabel: { type: String, default: '' },
  flashRowId: { type: [String, Number], default: null },
  // Initial serviceDate sort: 1 = ascending (soonest first), -1 = descending.
  // The lists default to ascending so upcoming work reads in the order it will
  // happen. Users can still re-sort by clicking a column header.
  sortOrder: { type: Number, default: 1 },
  // The person page's History hides the column naming that person.
  showMemberColumn: { type: Boolean, default: true },
  showVolunteerColumn: { type: Boolean, default: true },
  // Phone cards shown at first, with "Show more" adding as many again. null
  // shows every card (the lists, which narrow by filters instead).
  cardStep: { type: Number, default: null },
  // Tags the name of anyone from outside this village with their own village.
  // null (the lists) tags no one.
  tagVillageId: { type: String, default: null },
  // false where the viewer may not open every row (a village page's History).
  clickable: { type: Boolean, default: true }
})

const emit = defineEmits(['row-click'])

const { trackEvent } = useAnalytics()
const { getStatusSeverity } = useStatusSeverity()

const pageRows = ref(10)

// This component sorts; the DataTable does not. Binding it to pre-sorted rows
// is what lets date+time act as an implicit secondary key under whatever
// column the user picked -- PrimeVue's single-sort would just re-sort the
// whole set by the clicked field and scramble dates within each group. The one
// sorted array feeds both the table and the mobile cards -- though the table
// still nudges empty values on its own, which is why compareField() below
// carries a matching null rule.
const DATE_SORT_FIELD = 'serviceDate'

// Which column the user clicked. Starts on the date column so the initial view
// is unchanged: soonest first, per the sortOrder prop.
const sortField = ref(DATE_SORT_FIELD)
const sortOrderRef = ref(props.sortOrder)

// PrimeVue still renders the sort icons and toggles direction on header
// clicks, so let it hold its own sort state and just mirror it here.
const onSort = (event) => {
  sortField.value = event.sortField ?? DATE_SORT_FIELD
  sortOrderRef.value = event.sortOrder ?? 1
}

// Bound to the DataTable's sortField, which is documented as accepting either a
// field name or a getter function. A getter returning a constant makes every row
// compare equal, so PrimeVue's sort collapses to a stable no-op (ES2019) that
// preserves the order computed below -- the supported way to keep its sort UI
// while owning the ordering, since PrimeVue has no client-side equivalent of
// "manual sorting". Passing null instead would disable sorting entirely -- and
// take the header sort icons with it, since they key off the same sortField.
const noopSortField = () => 0

const compareDateTime = (a, b) =>
  serviceDateTimeSortKey(a).localeCompare(serviceDateTimeSortKey(b))

// Nullish values sort last regardless of direction -- an unassigned volunteer
// belongs at the bottom whichever way the column is pointed, so this runs
// before the direction multiplier is applied. This is NOT redundant with the
// DataTable: PrimeVue's sort() substitutes nullSortOrder whenever either side
// is empty, so the table relocates empty values on its own. Without this guard
// the cards keep them mid-list and the two views disagree.
const compareValues = (av, bv, dir) => {
  if (av == null && bv == null) return 0
  if (av == null) return 1
  if (bv == null) return -1
  const result = typeof av === 'number' && typeof bv === 'number'
    ? av - bv
    : String(av).localeCompare(String(bv))
  return dir * result
}

// The Destination column sorts on the first destination's city, which the API
// no longer sends as a flat field; read it through an accessor.
const sortAccessors = {
  firstCity: (row) => row.destinations?.[0]?.city
}
const compareField = (field, dir) => {
  const read = sortAccessors[field] ?? ((row) => row?.[field])
  return (a, b) => compareValues(read(a), read(b), dir)
}

const sortedRows = computed(() => {
  const field = sortField.value
  const dir = sortOrderRef.value || 1

  // Sorting by date means date+time IS the primary key; there is no separate
  // tiebreak to append.
  if (field === DATE_SORT_FIELD) {
    return [...props.rows].sort((a, b) => dir * compareDateTime(a, b))
  }

  // Otherwise: date+time pass first, then a stable sort by the chosen column.
  // Array.prototype.sort is required to be stable (ES2019+), so rows tying on
  // the chosen column keep the date order established by the first pass. The
  // appended key stays ascending even when the primary is descending -- within
  // one member or village, dates should still read earliest-first.
  return [...props.rows]
    .sort(compareDateTime)
    .sort(compareField(field, dir))
})

const cardCount = ref(props.cardStep)
const cardRows = computed(() =>
  cardCount.value == null ? sortedRows.value : sortedRows.value.slice(0, cardCount.value))

function onRowClick (event) {
  if (props.clickable) emit('row-click', event)
}

const rowClass = computed(() => {
  const id = props.flashRowId
  return (row) => String(row.serviceRequestId) === String(id) ? 'row-flash' : null
})

</script>

<template>
  <div>
    <div v-if="isLoading && !hasLoadedOnce" class="loading-state">
      <p>Loading service requests...</p>
    </div>
    <div v-else-if="error && !hasLoadedOnce" class="error-state">
      <p>Unable to load service requests. Please try again.</p>
    </div>
    <div v-else-if="!rows.length" class="empty-state">
      <p v-if="statusFilterLabel">No service requests found with status {{ statusFilterLabel }}</p>
      <p v-else>No service requests found</p>
    </div>

    <DataTable
      v-else
      :value="sortedRows"
      :row-hover="clickable"
      paginator
      :rows="pageRows"
      :sort-field="noopSortField"
      :sort-order="sortOrderRef"
      @sort="onSort"
      class="request-table-responsive desktop-only"
      :class="{ 'not-clickable': !clickable }"
      :row-class="rowClass"
      :pt="{
        tableContainer: { style: 'overflow: visible;' },
        thead: { style: 'top: var(--breadcrumb-height); z-index: 1;' },
        headerRow: { style: 'background: var(--color-background-light);' },
        bodyRow: { style: { cursor: clickable ? 'pointer' : 'default' } }
      }"
      @row-click="onRowClick"
      @filter="trackEvent('filter_applied')"
    >
      <template #paginatorcontainer="footer">
        <TableFooter v-bind="footer" v-model="pageRows">
          <slot name="paginator-extra" />
        </TableFooter>
      </template>

      <Column field="serviceDate" header="Date" sortable style="width: 17%">
        <template #body="slotProps">
          {{ formatServiceDate(slotProps.data.serviceDate, { weekday: true }) || '—' }}
        </template>
      </Column>
      <Column v-if="showVillageColumn" field="villageName" header="Village" sortable style="width: 12%"></Column>
      <Column field="serviceName" header="Service" sortable style="width: 18%"></Column>
      <Column field="status" header="Status" sortable headerClass="text-center" style="width: 12%;">
        <template #body="slotProps">
          <Tag :value="slotProps.data.status" :severity="getStatusSeverity(slotProps.data.status)" />
        </template>
      </Column>
      <Column v-if="showMemberColumn" field="memberFullName" header="Member" sortable style="width: 15%">
        <template #body="slotProps">
          <span class="person-cell">
            {{ slotProps.data.memberFullName }}
            <Tag v-if="requestMemberVillageTag(slotProps.data, tagVillageId)" :value="requestMemberVillageTag(slotProps.data, tagVillageId)" severity="secondary" class="village-tag" />
          </span>
        </template>
      </Column>
      <Column v-if="showVolunteerColumn" field="volunteerFullName" header="Volunteer" sortable style="width: 15%">
        <template #body="slotProps">
          <span class="person-cell">
            {{ slotProps.data.volunteerFullName }}
            <Tag v-if="requestVolunteerVillageTag(slotProps.data, tagVillageId)" :value="requestVolunteerVillageTag(slotProps.data, tagVillageId)" severity="secondary" class="village-tag" />
          </span>
        </template>
      </Column>
      <Column field="firstCity" header="Destination" sortable style="width: 13%">
        <template #body="slotProps">{{ summarize(slotProps.data.destinations, 'city') }}</template>
      </Column>
      <Column field="displayNumber" header="#" sortable style="width: 6%;">
          
        <template #body="slotProps">{{ slotProps.data.displayNumber ?? '—' }}</template>
      </Column>
      <Column v-if="$slots.actions" header="Actions" style="width: 10%">
        <template #body="slotProps">
          <div class="row-actions">
            <slot name="actions" :data="slotProps.data" />
          </div>
        </template>
      </Column>
    </DataTable>

    <div class="request-cards mobile-only">
      <div
        v-for="request in cardRows"
        :key="request.serviceRequestId"
        class="request-card"
        :class="{ 'row-flash': String(request.serviceRequestId) === String(flashRowId), 'not-clickable': !clickable }"
        @click="onRowClick({ data: request })"
      >
        <div class="card-header">
          <h3>{{ request.serviceName ?? 'Service Request' }}</h3>
          <span class="status-badge" :data-status="request.status">{{ request.status ?? '—' }}</span>
        </div>
        <div class="card-row"><span class="label">#:</span><span>{{ request.displayNumber ?? '—' }}</span></div>
        <div v-if="showMemberColumn" class="card-row"><span class="label">Member:</span><span class="person-cell">{{ request.memberFullName ?? '—' }}<Tag v-if="requestMemberVillageTag(request, tagVillageId)" :value="requestMemberVillageTag(request, tagVillageId)" severity="secondary" class="village-tag" /></span></div>
        <div v-if="showVolunteerColumn" class="card-row"><span class="label">Volunteer:</span><span class="person-cell">{{ request.volunteerFullName ?? '—' }}<Tag v-if="requestVolunteerVillageTag(request, tagVillageId)" :value="requestVolunteerVillageTag(request, tagVillageId)" severity="secondary" class="village-tag" /></span></div>
        <div class="card-row"><span class="label">Start:</span><span>{{ formatServiceDate(request.serviceDate, { weekday: true }) || '—' }}</span></div>
        <div class="card-row"><span class="label">City:</span><span>{{ summarize(request.destinations, 'city') || '—' }}</span></div>
      </div>
      <Button
        v-if="cardCount != null && cardRows.length < sortedRows.length"
        :label="`Show more (${(sortedRows.length - cardRows.length).toLocaleString('en-US')} left)`"
        text
        data-testid="cards-show-more"
        @click="cardCount += cardStep"
      />
    </div>
  </div>
</template>

<style scoped>
.loading-state, .error-state, .empty-state { padding: 2rem; text-align: center; color: var(--color-text-dim); }
.request-table-responsive { width: 100%; cursor: pointer; box-shadow: var(--box-shadow-card); border: 1px solid var(--color-border-default); }
.request-table-responsive.not-clickable { cursor: default; }
.person-cell { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; }
.village-tag { font-size: 0.8rem; flex-shrink: 0; }
.row-actions { display: flex; gap: 0.25rem; }
.request-cards { display: flex; flex-direction: column; gap: 1rem; }
.request-card { background: var(--color-background-light); border: 1px solid var(--color-border-default); border-radius: 8px; padding: 1rem; cursor: pointer; transition: box-shadow 0.2s ease; }
.request-card:hover { box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
.request-card.not-clickable { cursor: default; }
.request-card.not-clickable:hover { box-shadow: none; }
.card-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.75rem; }
.card-header h3 { margin: 0; font-size: 1rem; color: var(--color-text-primary); }
.status-badge { font-size: 0.75rem; padding: 0.2rem 0.5rem; border-radius: 4px; background: var(--color-background-subtle); }
.card-row { display: flex; gap: 0.5rem; font-size: 0.9rem; padding: 0.2rem 0; }
.card-row .label { font-weight: 500; color: var(--color-text-dim); min-width: 80px; }
.text-center { text-align: center; }
.desktop-only { display: table; }
.mobile-only { display: none; }
  :deep(.p-datatable-tbody > tr > td) { padding: 0.4rem 0.75rem; }
  :deep(.p-datatable-thead > tr > th) { padding: 0.4rem 0.75rem; }
  :deep(tr.row-flash td) { animation: row-flash-anim 2s ease-out; }
@media (max-width: 768px) {
  .desktop-only { display: none; }
  .mobile-only { display: flex; }
}
</style>

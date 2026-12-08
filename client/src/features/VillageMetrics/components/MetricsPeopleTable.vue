<script setup>
import { computed } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import ColumnGroup from 'primevue/columngroup'
import Row from 'primevue/row'
import Button from 'primevue/button'
import { toCsv, downloadCsv } from '../../../shared/lib/csvUtils.js'
import { peopleColumns } from '../lib/metricsCsv.js'
import { formatMinutes, sortPeople } from '../lib/friendsView.js'

// One People table (By member or By volunteer) carrying both programs'
// columns, each group headed with its program name. Rows come from
// friendsView.mergePeople: a null cell is no activity in that program.
const props = defineProps({
  kind: { type: String, required: true, validator: v => v === 'member' || v === 'volunteer' },
  rows: { type: Array, required: true },
  showServiceRequests: { type: Boolean, required: true },
  showFriends: { type: Boolean, required: true },
  // Empty string = no export control.
  csvFilename: { type: String, default: '' },
})

defineOptions({ name: 'MetricsPeopleTable' })

// The sort is the parent's, so the PDF can print the rows in the order the
// page shows them. null field = unsorted (name order).
const sortField = defineModel('sortField', { type: String, default: null })
const sortOrder = defineModel('sortOrder', { type: Number, default: null })

// One comparator for the screen and the PDF: sortPeople orders the rows, and
// the DataTable is lazy so it only shows that order and draws the header icons.
const sortedRows = computed(() => sortPeople(props.rows, sortField.value, sortOrder.value))

const LABELS = {
  member: { name: 'Member', friendsCount: 'Contacts' },
  volunteer: { name: 'Volunteer', friendsCount: 'Reports' },
}
const labels = computed(() => LABELS[props.kind])

const dash = value => (value == null ? '·' : String(value))
const time = value => (value == null ? '·' : formatMinutes(value))

// Exports every row, in the order the table shows them (as the PDF does).
function onDownloadCsv () {
  const columns = peopleColumns(props.kind, { serviceRequests: props.showServiceRequests, friends: props.showFriends })
  downloadCsv(toCsv(sortedRows.value, columns), props.csvFilename)
}
</script>

<template>
  <div class="people-table-wrap">
    <div v-if="csvFilename" class="table-actions">
      <Button
        icon="pi pi-download"
        label="Download CSV"
        text
        size="small"
        @click="onDownloadCsv"
      />
    </div>
    <!-- lazy: PrimeVue does not sort; it reports header clicks through
         v-model:sortField/sortOrder and sortPeople does the ordering, with ·
         rows last in both directions. -->
    <DataTable
      v-model:sortField="sortField"
      v-model:sortOrder="sortOrder"
      :value="sortedRows"
      lazy
      dataKey="personId"
      class="metrics-people-table"
    >
      <template #empty>
        <span>No activity in this range.</span>
      </template>

      <ColumnGroup type="header">
        <Row>
          <Column :header="labels.name" field="fullName" sortable :rowspan="2" />
          <Column v-if="showServiceRequests" header="Service Requests" :colspan="1" headerClass="group-cell sr-cell" />
          <Column v-if="showFriends" header="Friendly Calls & Visits" :colspan="2" headerClass="group-cell friends-cell" />
        </Row>
        <Row>
          <Column v-if="showServiceRequests" header="Completed" field="completed" sortable headerClass="count-cell sr-cell" />
          <template v-if="showFriends">
            <Column :header="labels.friendsCount" field="friendsCount" sortable headerClass="count-cell friends-cell" />
            <Column header="Time spent" field="timeSpentMinutes" sortable headerClass="count-cell friends-cell" />
          </template>
        </Row>
      </ColumnGroup>

      <Column field="fullName" />
      <Column v-if="showServiceRequests" field="completed" bodyClass="count-cell col-completed sr-cell">
        <template #body="{ data }">{{ dash(data.completed) }}</template>
      </Column>
      <template v-if="showFriends">
        <Column field="friendsCount" bodyClass="count-cell col-friends friends-cell">
          <template #body="{ data }">{{ dash(data.friendsCount) }}</template>
        </Column>
        <Column field="timeSpentMinutes" bodyClass="count-cell col-time friends-cell">
          <template #body="{ data }">{{ time(data.timeSpentMinutes) }}</template>
        </Column>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
/* Numbers read better right-aligned against the column edge. */
.metrics-people-table :deep(.count-cell) {
  text-align: right;
}
.metrics-people-table :deep(th.count-cell .p-datatable-column-header-content) {
  justify-content: flex-end;
}
.metrics-people-table :deep(th.group-cell .p-datatable-column-header-content) {
  justify-content: center;
}

/* Each program's columns carry a pale wash of its accent from the summary
   strip (MetricsSummaryStrip.vue), so the table reads as two groups. A
   gradient layered as background-image keeps PrimeVue's own header and
   row-hover background colors underneath the wash. */
.metrics-people-table {
  --wash-sr: color-mix(in srgb, var(--p-primary-color, #3b82f6) 7%, transparent);
  --wash-friends: color-mix(in srgb, var(--p-amber-500, #f59e0b) 10%, transparent);
}
:global(html.app-dark .metrics-people-table) {
  --wash-sr: color-mix(in srgb, var(--p-primary-color, #3b82f6) 12%, transparent);
  --wash-friends: color-mix(in srgb, var(--p-amber-400, #fbbf24) 10%, transparent);
}
.metrics-people-table :deep(.sr-cell) {
  background-image: linear-gradient(var(--wash-sr), var(--wash-sr));
}
.metrics-people-table :deep(.friends-cell) {
  background-image: linear-gradient(var(--wash-friends), var(--wash-friends));
}

.table-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 0.25rem;
}
</style>

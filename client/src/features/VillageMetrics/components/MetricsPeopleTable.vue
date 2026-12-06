<script setup>
import { computed } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import ColumnGroup from 'primevue/columngroup'
import Row from 'primevue/row'
import Button from 'primevue/button'
import { toCsv, downloadCsv } from '../../../shared/lib/csvUtils.js'
import { peopleColumns } from '../lib/metricsCsv.js'
import { formatMinutes } from '../lib/friendsView.js'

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

const LABELS = {
  member: { name: 'Member', friendsCount: 'Contacts', others: 'Volunteers' },
  volunteer: { name: 'Volunteer', friendsCount: 'Reports', others: 'Members' },
}
const labels = computed(() => LABELS[props.kind])

const dash = value => (value == null ? '—' : String(value))
const time = value => (value == null ? '—' : formatMinutes(value))

// Exports the complete row set: the PDF is the summary, the CSV is the record.
function onDownloadCsv () {
  const columns = peopleColumns(props.kind, { serviceRequests: props.showServiceRequests, friends: props.showFriends })
  downloadCsv(toCsv(props.rows, columns), props.csvFilename)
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
    <!-- Sorting relies on PrimeVue's default nullSortOrder (1): an empty value
         sorts after every number in both directions, so — rows stay last. -->
    <DataTable
      :value="rows"
      dataKey="personId"
      class="metrics-people-table"
    >
      <template #empty>
        <span>No activity in this range.</span>
      </template>

      <ColumnGroup type="header">
        <Row>
          <Column :header="labels.name" field="fullName" sortable :rowspan="2" />
          <Column v-if="showServiceRequests" header="Service Requests" :colspan="1" headerClass="group-cell" />
          <Column v-if="showFriends" header="Friendly Calls & Visits" :colspan="3" headerClass="group-cell" />
        </Row>
        <Row>
          <Column v-if="showServiceRequests" header="Completed" field="completed" sortable headerClass="count-cell" />
          <template v-if="showFriends">
            <Column :header="labels.friendsCount" field="friendsCount" sortable headerClass="count-cell" />
            <Column header="Time spent" field="timeSpentMinutes" sortable headerClass="count-cell" />
            <Column :header="labels.others" field="othersCount" sortable headerClass="count-cell" />
          </template>
        </Row>
      </ColumnGroup>

      <Column field="fullName" />
      <Column v-if="showServiceRequests" field="completed" bodyClass="count-cell col-completed">
        <template #body="{ data }">{{ dash(data.completed) }}</template>
      </Column>
      <template v-if="showFriends">
        <Column field="friendsCount" bodyClass="count-cell col-friends">
          <template #body="{ data }">{{ dash(data.friendsCount) }}</template>
        </Column>
        <Column field="timeSpentMinutes" bodyClass="count-cell col-time">
          <template #body="{ data }">{{ time(data.timeSpentMinutes) }}</template>
        </Column>
        <Column field="othersCount" bodyClass="count-cell col-others">
          <template #body="{ data }">{{ dash(data.othersCount) }}</template>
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

.table-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 0.25rem;
}
</style>

<script setup>
import { computed, ref } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import ColumnGroup from 'primevue/columngroup'
import Row from 'primevue/row'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import { toCsv, downloadCsv } from '../../../shared/lib/csvUtils.js'
import { peopleColumns } from '../lib/metricsCsv.js'
import { formatMinutes } from '../lib/friendsView.js'
import { memberVillageTag } from '../../FriendList/lib/villageTag.js'

// One People table (By member or By volunteer) carrying both programs'
// columns, each group headed with its program name. Rows come from
// friendsView.mergePeople: a null cell is no activity in that program.
const props = defineProps({
  kind: { type: String, required: true, validator: v => v === 'member' || v === 'volunteer' },
  rows: { type: Array, required: true },
  showServiceRequests: { type: Boolean, required: true },
  showFriends: { type: Boolean, required: true },
  // The page's village: people on the other side from elsewhere get its tag.
  contextVillageId: { type: String, required: true },
  // Empty string = no export control.
  csvFilename: { type: String, default: '' },
})

defineOptions({ name: 'MetricsPeopleTable' })

const LABELS = {
  member: { name: 'Member', friendsCount: 'Contacts', others: 'Volunteers' },
  volunteer: { name: 'Volunteer', friendsCount: 'Reports', others: 'Members' },
}
const labels = computed(() => LABELS[props.kind])

const expandedRows = ref({})

const dash = value => (value == null ? '—' : String(value))
const time = value => (value == null ? '—' : formatMinutes(value))

// "Last, First" list of the other side; the tag names an outside village.
// memberVillageTag is relative to a village and suits members and volunteers
// alike here, since this page always has one.
const villageTag = person => memberVillageTag(person, props.contextVillageId)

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
      v-model:expandedRows="expandedRows"
      :value="rows"
      dataKey="personId"
      class="metrics-people-table"
    >
      <template #empty>
        <span>No activity in this range.</span>
      </template>

      <ColumnGroup type="header">
        <Row>
          <Column v-if="showFriends" :rowspan="2" headerClass="toggle-cell" />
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

      <Column v-if="showFriends" bodyClass="toggle-cell">
        <template #body="{ data, rowTogglerCallback }">
          <Button
            v-if="data.others.length"
            :icon="expandedRows[data.personId] ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
            text
            rounded
            size="small"
            severity="secondary"
            class="others-toggle"
            :aria-label="`${expandedRows[data.personId] ? 'Hide' : 'Show'} ${labels.others.toLowerCase()} for ${data.fullName}`"
            :aria-expanded="!!expandedRows[data.personId]"
            @click="rowTogglerCallback"
          />
        </template>
      </Column>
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

      <template #expansion="{ data }">
        <ul class="others-list" :aria-label="`${labels.others} for ${data.fullName}`">
          <li v-for="person in data.others" :key="person.personId" class="person-cell">
            {{ person.fullName }}
            <Tag
              v-if="villageTag(person)"
              :value="villageTag(person)"
              severity="secondary"
              class="village-tag"
            />
          </li>
        </ul>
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
.metrics-people-table :deep(.toggle-cell) {
  width: 2.5rem;
  padding-right: 0;
}

.table-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 0.25rem;
}

.others-list {
  list-style: none;
  margin: 0;
  padding: 0 0 0 2.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.person-cell {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.village-tag {
  font-size: 0.8rem;
  flex-shrink: 0;
}
</style>

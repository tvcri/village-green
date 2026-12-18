<script setup>
// One person's Friends reports on their page's History (VG-202612-562).
// Columns follow the Friends list, minus the column naming this person.
import { computed, ref } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Tag from 'primevue/tag'
import Popover from 'primevue/popover'
import TableFooter from '../../../components/TableFooter.vue'
import { personName } from '../../FriendList/composables/useFriendFilters.js'

const props = defineProps({
  rows: { type: Array, required: true },
  // Which side of the report the person is on; the table names the other side.
  personRole: { type: String, required: true, validator: v => v === 'member' || v === 'volunteer' }
})

const otherSide = computed(() => (props.personRole === 'member' ? 'volunteer' : 'member'))
const otherHeader = computed(() => (otherSide.value === 'member' ? 'Member' : 'Volunteer'))

// The API leaves `notes` out of a report whose notes the viewer may not read
// (friend:read_note). As on the Friends list, the column shows only when a
// loaded report carries the key.
const showNotes = computed(() => props.rows.some(f => 'notes' in f))

const pageRows = ref(10)

function contactTypeSeverity (type) {
  if (type === 'In-Person') return 'success'
  if (type === 'Phone') return 'info'
  return 'secondary'
}

const popoverRefs = ref({})
function registerPopover (el, friendId) {
  if (el) popoverRefs.value[friendId] = el
}
function toggleNotes (event, friendId) {
  popoverRefs.value[friendId]?.toggle(event)
}
</script>

<template>
  <DataTable
    :value="rows"
    data-key="friendId"
    paginator
    :rows="pageRows"
    sort-field="visitDate"
    :sort-order="-1"
    class="person-friend-table"
  >
    <template #paginatorcontainer="footer">
      <TableFooter v-bind="footer" v-model="pageRows" />
    </template>
    <Column field="visitDate" header="Visit Date" sortable style="width: 14%" />
    <Column :header="otherHeader" style="width: 22%">
      <template #body="{ data }">{{ personName(data[otherSide]) }}</template>
    </Column>
    <Column field="contactType" header="Contact Type" sortable style="width: 14%">
      <template #body="{ data }">
        <Tag v-if="data.contactType" :value="data.contactType" :severity="contactTypeSeverity(data.contactType)" />
      </template>
    </Column>
    <Column header="Activities" style="width: 30%">
      <template #body="{ data }">
        <div class="activity-tags">
          <Tag v-for="activity in (data.activityTypes ?? [])" :key="activity" :value="activity" severity="secondary" />
        </div>
      </template>
    </Column>
    <Column field="timeSpentMinutes" header="Time" sortable style="width: 10%">
      <template #body="{ data }">{{ data.timeSpentMinutes }} min</template>
    </Column>
    <Column v-if="showNotes" header="Notes" style="width: 10%">
      <template #body="{ data }">
        <template v-if="data.notes">
          <i class="pi pi-file-edit notes-icon" data-testid="history-note" @click="toggleNotes($event, data.friendId)" />
          <Popover :ref="el => registerPopover(el, data.friendId)">
            <div class="notes-popover">{{ data.notes }}</div>
          </Popover>
        </template>
      </template>
    </Column>
  </DataTable>
</template>

<style scoped>
.person-friend-table { box-shadow: var(--box-shadow-card); border: 1px solid var(--color-border-default); }
.activity-tags { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.notes-icon { cursor: pointer; color: var(--color-text-dim); }
.notes-popover { max-width: 24rem; white-space: pre-wrap; }
:deep(.p-datatable-tbody > tr > td) { padding: 0.4rem 0.75rem; }
:deep(.p-datatable-thead > tr > th) { padding: 0.4rem 0.75rem; }
</style>

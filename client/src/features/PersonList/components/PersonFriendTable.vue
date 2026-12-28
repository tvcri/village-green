<script setup>
// One person's Friends reports on their page's History (VG-202612-562).
// Columns follow the Friends list, minus the column naming this person.
import { computed, ref } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Tag from 'primevue/tag'
import Popover from 'primevue/popover'
import Button from 'primevue/button'
import TableFooter from '../../../components/TableFooter.vue'
import { personName } from '../../FriendList/composables/useFriendFilters.js'
import { memberVillageTag, volunteerVillageTag } from '../../FriendList/lib/villageTag.js'

const props = defineProps({
  rows: { type: Array, required: true },
  // Which side of the report the person is on; the table names the other side.
  personRole: { type: String, required: true, validator: v => v === 'member' || v === 'volunteer' },
  // This person's village: the other person is tagged when theirs differs.
  tagVillageId: { type: String, default: null }
})

const otherSide = computed(() => (props.personRole === 'member' ? 'volunteer' : 'member'))
const otherHeader = computed(() => (otherSide.value === 'member' ? 'Member' : 'Volunteer'))

function otherVillageTag (report) {
  if (props.tagVillageId == null) return null
  return otherSide.value === 'member'
    ? memberVillageTag(report.member, props.tagVillageId)
    : volunteerVillageTag(report.volunteer, report.member, props.tagVillageId)
}

// The API leaves `notes` out of a report whose notes the viewer may not read
// (friend:read_note). As on the Friends list, the column shows only when a
// loaded report carries the key.
const showNotes = computed(() => props.rows.some(f => 'notes' in f))

const pageRows = ref(10)

// Phones get cards instead of the table, 10 at a time. The API sends rows
// newest first, the table's own initial order.
const CARD_STEP = 10
const cardCount = ref(CARD_STEP)
const cardRows = computed(() => props.rows.slice(0, cardCount.value))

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
  <div>
  <DataTable
    :value="rows"
    data-key="friendId"
    paginator
    :rows="pageRows"
    sort-field="visitDate"
    :sort-order="-1"
    class="person-friend-table desktop-only"
  >
    <template #paginatorcontainer="footer">
      <TableFooter v-bind="footer" v-model="pageRows" />
    </template>
    <Column field="visitDate" header="Visit Date" sortable style="width: 14%" />
    <Column :header="otherHeader" style="width: 22%">
      <template #body="{ data }">
        <span class="person-cell">
          {{ personName(data[otherSide]) }}
          <Tag v-if="otherVillageTag(data)" :value="otherVillageTag(data)" severity="secondary" class="village-tag" />
        </span>
      </template>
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

  <div class="friend-cards mobile-only">
    <div v-for="f in cardRows" :key="f.friendId" class="friend-card">
      <div class="card-header">
        <span class="card-date">{{ f.visitDate }}</span>
        <Tag v-if="f.contactType" :value="f.contactType" :severity="contactTypeSeverity(f.contactType)" />
      </div>
      <div class="card-row"><span class="label">{{ otherHeader }}:</span><span class="person-cell">{{ personName(f[otherSide]) }}<Tag v-if="otherVillageTag(f)" :value="otherVillageTag(f)" severity="secondary" class="village-tag" /></span></div>
      <div class="card-row"><span class="label">Time:</span><span>{{ f.timeSpentMinutes }} min</span></div>
      <div v-if="f.activityTypes?.length" class="card-row">
        <span class="label">Activities:</span>
        <span class="activity-tags"><Tag v-for="a in f.activityTypes" :key="a" :value="a" severity="secondary" /></span>
      </div>
      <div v-if="f.notes" class="card-row"><span class="label">Notes:</span><span class="card-notes">{{ f.notes }}</span></div>
    </div>
    <Button
      v-if="cardRows.length < rows.length"
      :label="`Show more (${(rows.length - cardRows.length).toLocaleString('en-US')} left)`"
      text
      data-testid="cards-show-more"
      @click="cardCount += CARD_STEP"
    />
  </div>
  </div>
</template>

<style scoped>
.person-friend-table { width: 100%; box-shadow: var(--box-shadow-card); border: 1px solid var(--color-border-default); }
.activity-tags { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.person-cell { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; }
.village-tag { font-size: 0.8rem; flex-shrink: 0; }
.notes-icon { cursor: pointer; color: var(--color-text-dim); }
.notes-popover { max-width: 24rem; white-space: pre-wrap; }
:deep(.p-datatable-tbody > tr > td) { padding: 0.4rem 0.75rem; }
:deep(.p-datatable-thead > tr > th) { padding: 0.4rem 0.75rem; }
.friend-cards { flex-direction: column; gap: 1rem; }
.friend-card { background: var(--color-background-light); border: 1px solid var(--color-border-default); border-radius: 8px; padding: 1rem; }
.card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; }
.card-date { font-weight: 600; color: var(--color-text-primary); }
.card-row { display: flex; gap: 0.5rem; font-size: 0.9rem; padding: 0.2rem 0; }
.card-row .label { font-weight: 500; color: var(--color-text-dim); min-width: 80px; }
.card-notes { white-space: pre-wrap; }
.desktop-only { display: table; }
.mobile-only { display: none; }
@media (max-width: 768px) {
  .desktop-only { display: none; }
  .mobile-only { display: flex; }
}
</style>

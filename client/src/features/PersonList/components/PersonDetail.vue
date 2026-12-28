<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'primevue/usetoast'
import { useConfirm } from 'primevue/useconfirm'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { DECEASED_ROLE_NOTE } from '../../../shared/lib/deceased.js'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'
import { apiCall } from '../../../shared/api/apiClient.js'
import PersonDetailCard from '../../../shared/components/PersonDetailCard.vue'
import { flattenRoles } from '../../../shared/lib/roleStatus.js'
import { deletePerson } from '../api/personApi.js'
import { deleteVolunteerPause } from '../api/roleApi.js'
import VolunteerPauseDialog from './VolunteerPauseDialog.vue'
import PersonHistory from './PersonHistory.vue'
import { PAUSE_TIME_ZONE, pauseState } from '../../../shared/lib/volunteerPause.js'
import { todayCivilDateIn } from '../../../shared/lib/civilDate.js'
import { useCurrentUser } from '../../../shared/composables/useCurrentUser.js'
import { setCrumbPerson } from '../../../shared/lib/crumbPerson.js'
import { getSyncHolds } from '../../SyncHolds/api/syncHoldApi.js'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const confirm = useConfirm()
const { hasPermission } = useCurrentUser()
const canWritePerson = computed(() => hasPermission('person:write'))
const canWriteMember = computed(() => hasPermission('member:write'))
const canWriteVolunteer = computed(() => hasPermission('volunteer:write'))
const canReadDonor = computed(() => hasPermission('donor:read'))
const canReadSync = computed(() => hasPermission('sync:read'))
const personId = computed(() => route.params.personId)

const { state: person, execute: refresh } = useAsyncState(
  // The API rejects projection=donor without donor:read, so only ask when held.
  () => apiCall('getPerson', {
    personId: personId.value,
    projection: canReadDonor.value ? ['member', 'volunteer', 'donor'] : ['member', 'volunteer']
  })
    .then(p => { setCrumbPerson(p); return p }),
  { immediate: true }
)

// Open LGL sync holds on a donor, for the hint in the card's Donor section.
// A failure only hides the hint.
// A count needs no names, so no projection.
const syncHoldCount = ref(0)
watch(person, async (p) => {
  syncHoldCount.value = 0
  if (!p?.donor || !canReadSync.value) return
  try {
    syncHoldCount.value = ((await getSyncHolds({ state: ['open'], personId: String(p.personId ?? personId.value), projection: [] })) ?? []).length
  }
  catch { /* hint stays hidden */ }
})

const isMember = computed(() => (person.value?.activeAs ?? []).includes('member'))
const isVolunteer = computed(() => (person.value?.activeAs ?? []).includes('volunteer'))

const personType = computed(() => {
  if (isMember.value && isVolunteer.value) return 'member, volunteer'
  if (isVolunteer.value) return 'volunteer'
  return 'member'
})

// Section visibility should reflect whether the detail data exists, not
// whether the role is currently active (a volunteer can be inactive but
// still have vettings/capabilities on record).
const hasMemberDetail = computed(() => !!person.value?.member)
const hasVolunteerDetail = computed(() => !!person.value?.volunteer)

// Any role row blocks the delete, whatever its status. activeAs can't tell:
// it reads the active_* views, which omit Dropped, Pending and deceased.
// A donor record blocks it too: whether a person is a donor is decided in LGL.
const canDelete = computed(() => !hasMemberDetail.value && !hasVolunteerDetail.value && !person.value?.donor)
const deleteBlockedTip = computed(() => person.value?.donor && !hasMemberDetail.value && !hasVolunteerDetail.value
  ? 'Donor links come from LGL and cannot be removed in VG.'
  : person.value?.deceased
  ? 'Untick Deceased on the person form to change their roles, then remove them before deleting.'
  : 'Remove member and volunteer roles before deleting this person')

const flatPerson = computed(() => {
  if (!person.value) return null
  const { member, volunteer, ...rest } = person.value
  return flattenRoles(rest, member, volunteer)
})

// Pause actions beside the volunteer status tag. A scheduled or active
// pause offers Change + Unpause; none or expired offers Pause….
const pauseDialogOpen = ref(false)
const hasLivePause = computed(() => {
  const s = pauseState(person.value?.volunteer?.pause ?? null, todayCivilDateIn(PAUSE_TIME_ZONE))
  return s === 'scheduled' || s === 'active'
})

function unpauseVolunteer () {
  confirm.require({
    header: 'Unpause Service Email',
    message: 'Unpause service email? This volunteer will be emailed about new requests again and can be assigned to requests in the paused dates.',
    acceptLabel: 'Unpause',
    rejectLabel: 'Cancel',
    rejectProps: { severity: 'secondary' },
    accept: async () => {
      try {
        await deleteVolunteerPause(personId.value)
        toast.add({ severity: 'success', summary: 'Service email unpaused', life: 2000 })
        await refresh()
      }
      catch {
        toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to unpause service email', life: 3000 })
      }
    }
  })
}

function goEdit () { router.push({ name: 'meta-person-edit', params: { personId: personId.value } }) }
function goMember () { router.push({ name: 'meta-person-member', params: { personId: personId.value } }) }
function goVolunteer () { router.push({ name: 'meta-person-volunteer', params: { personId: personId.value } }) }

function removePerson () {
  confirm.require({
    header: 'Delete Person',
    message: 'Delete this person? This cannot be undone.',
    acceptLabel: 'Delete',
    rejectLabel: 'Cancel',
    acceptProps: { severity: 'danger' },
    rejectProps: { severity: 'secondary' },
    accept: async () => {
      try {
        await deletePerson(personId.value)
        toast.add({ severity: 'success', summary: 'Deleted', detail: 'Person deleted', life: 2000 })
        router.push({ name: 'meta-persons' })
      }
      catch (err) {
        // The API says why (a role or donor record, or still named on service requests).
        toast.add({ severity: 'error', summary: 'Error', detail: err?.body?.detail || 'Failed to delete person', life: 5000 })
      }
    }
  })
}
</script>

<template>
  <div class="person-detail">
    <div class="actions" style="display:flex;gap:0.5rem;margin-bottom:1rem;">
      <Button v-if="canWritePerson" label="Edit Person" icon="pi pi-pencil" @click="goEdit" />
      <!-- Each role button names its action. With a role record it opens that
           role's editor (pencil, like Edit Person); without one it opens the
           same form, whose submit grants the role. hasMember/VolunteerDetail
           is the test MemberEdit/VolunteerEdit use to pick Save vs Grant. -->
      <Button v-if="canWriteMember && !person?.deceased" :label="hasMemberDetail ? 'Edit Member' : 'Add Member Role'"
              :icon="hasMemberDetail ? 'pi pi-pencil' : 'pi pi-plus'"
              :severity="hasMemberDetail ? undefined : 'secondary'" @click="goMember" />
      <Button v-if="canWriteVolunteer && !person?.deceased" :label="hasVolunteerDetail ? 'Edit Volunteer' : 'Add Volunteer Role'"
              :icon="hasVolunteerDetail ? 'pi pi-pencil' : 'pi pi-plus'"
              :severity="hasVolunteerDetail ? undefined : 'secondary'" @click="goVolunteer" />
      <span v-if="canWritePerson" style="margin-left:auto;" v-tooltip.top="canDelete ? null : deleteBlockedTip">
        <Button label="Delete" icon="pi pi-trash" severity="danger" :disabled="!canDelete" @click="removePerson" />
      </span>
    </div>
    <Message v-if="person?.deceased" severity="info" :closable="false" class="deceased-note">{{ DECEASED_ROLE_NOTE }}</Message>
    <PersonDetailCard
      v-if="flatPerson"
      :person="flatPerson"
      :person-type="personType"
      :has-member-detail="hasMemberDetail"
      :has-volunteer-detail="hasVolunteerDetail"
      :donor="canReadDonor ? (person?.donor ?? null) : null"
      :sync-hold-count="syncHoldCount"
    >
      <!-- Pencil shortcuts to the same editors as the top buttons. Each
           section renders only when its role record exists, so these are
           always edits, never Add … Role. -->
      <template v-if="canWritePerson" #personal-actions>
        <Button icon="pi pi-pencil" text rounded size="small" aria-label="Edit person" v-tooltip.top="'Edit person'" data-testid="edit-person-shortcut" @click="goEdit" />
      </template>
      <template v-if="canWriteMember && !person?.deceased" #member-actions>
        <Button icon="pi pi-pencil" text rounded size="small" aria-label="Edit member" v-tooltip.top="'Edit member'" data-testid="edit-member-shortcut" @click="goMember" />
      </template>
      <template v-if="canWriteVolunteer && !person?.deceased" #volunteer-actions>
        <Button icon="pi pi-pencil" text rounded size="small" aria-label="Edit volunteer" v-tooltip.top="'Edit volunteer'" data-testid="edit-volunteer-shortcut" @click="goVolunteer" />
      </template>
      <template v-if="canWriteVolunteer" #volunteer-pause-actions>
        <Button v-if="!hasLivePause" label="Pause service email…" icon="pi pi-pause" outlined size="small" data-testid="pause-open" @click="pauseDialogOpen = true" />
        <template v-else>
          <Button label="Change" icon="pi pi-pencil" outlined size="small" data-testid="pause-change" @click="pauseDialogOpen = true" />
          <Button label="Unpause" icon="pi pi-play" outlined size="small" data-testid="pause-unpause" @click="unpauseVolunteer" />
        </template>
      </template>
      <template #history>
        <PersonHistory
          :person-id="String(person.personId ?? personId)"
          :village-id="person.village?.villageId ?? null"
          :has-member="hasMemberDetail"
          :has-volunteer="hasVolunteerDetail"
        />
      </template>
    </PersonDetailCard>
    <VolunteerPauseDialog
      v-if="canWriteVolunteer && person"
      v-model:visible="pauseDialogOpen"
      :person-id="String(personId)"
      :pause="hasLivePause ? person.volunteer.pause : null"
      @saved="refresh"
    />
  </div>
</template>

<style scoped>
.person-detail {
  padding: 2rem;
  /* One centered column the card's width (PersonDetailCard caps it at
     1100px), so the action row and card share both edges. */
  box-sizing: content-box;
  max-width: 1100px;
  margin: 0 auto;
}
</style>

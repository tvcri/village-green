<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useToast } from 'primevue/usetoast'
import Card from 'primevue/card'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { DECEASED_ROLE_NOTE } from '../../../shared/lib/deceased.js'
import MemberFormFields from './MemberFormFields.vue'
import { getPerson, getCircles } from '../api/personApi.js'
import { getMemberDropReasons } from '../../Admin/api/dropReasonApi.js'
import { putMember, patchMember, deleteMember } from '../api/roleApi.js'
import { useRequirePermission } from '../../../shared/composables/useRequirePermission.js'
import { validateMemberForm, dropReasonSent } from '../lib/memberFormValidation.js'
import { todayCivilDate } from '../../../shared/lib/civilDate.js'
import { setCrumbPerson } from '../../../shared/lib/crumbPerson.js'

const router = useRouter()
const route = useRoute()
const toast = useToast()
useRequirePermission('member:write')
const personId = computed(() => route.params.personId)

const person = ref(null)
const hasMember = ref(false)
const hasHomeVillage = computed(() => !!person.value?.village?.villageId)
const form = reactive({
  memberNumber: '', memberLevel: '', memberType: '', primaryPersonId: '',
  // A new grant joins today; an existing member's stored date overwrites this
  // in onMounted.
  serviceNotes: '', joinDate: todayCivilDate(),
  // A new grant starts Pending, matching the application import: the welcome
  // email (sent on activation) waits until the status is set Active. An
  // existing member's stored status overwrites this in onMounted.
  status: 'Pending', dropReasonId: null, householdSize: null, duesLevel: null, householdDues: null,
  quickbooksKey: '', printedNewsletter: false,
  scNotes: '', statusChangeNotes: '', miscNotes: '',
})
const createdDate = ref('')
const primaryPersonName = ref('')
const original = ref({ ...form })
const errors = reactive({})
const allCircles = ref([])
const dropReasons = ref([])
// The stored status and reason: validation and the PATCH body compare against
// them. Empty for a new grant, where Dropped always needs a reason.
const loaded = computed(() => hasMember.value
  ? { status: original.value.status, dropReasonId: original.value.dropReasonId }
  : {})
const circlePreferences = ref([])
let originalPreferences = []
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x))

onMounted(async () => {
  try {
    const p = await getPerson(personId.value, ['member'])
    person.value = p
    setCrumbPerson(p)
    if (p.member) {
      hasMember.value = true
      const d = p.member
      Object.keys(form).forEach(k => {
        if (k === 'primaryPersonId') {
          form.primaryPersonId = d.primaryPerson?.personId ?? ''
        }
        // The new-grant default must not survive onto an existing member whose
        // stored joinDate is NULL — it would show as saved data and then diff
        // away in patchPayload(). Leave it blank so validation demands a date.
        else if (k === 'joinDate') form.joinDate = d.joinDate ?? ''
        else if (d[k] != null) form[k] = d[k]
      })
      primaryPersonName.value = d.primaryPerson?.fullName ?? ''
      createdDate.value = d.createdDate ?? ''
      circlePreferences.value = (d.circlePreferences ?? []).map(c => c.circleId)
      originalPreferences = [...circlePreferences.value]
      original.value = { ...form }
    }
  }
  catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load person', life: 3000 })
  }
  // The circle catalog loads last and on its own: a failure only hides the
  // preferences section. It must never leave an existing member looking like
  // a new grant, whose PUT would replace the stored role.
  try {
    allCircles.value = await getCircles()
  }
  catch {
    toast.add({ severity: 'warn', summary: 'Circles unavailable', detail: 'Service preferences cannot be edited right now', life: 3000 })
  }
  // Like circles, on its own: a failure only blocks choosing a reason.
  try {
    dropReasons.value = await getMemberDropReasons()
  }
  catch {
    toast.add({ severity: 'warn', summary: 'Drop reasons unavailable', detail: 'A drop reason cannot be chosen right now', life: 3000 })
  }
})

function putPayload () {
  const out = {}
  Object.entries(form).forEach(([k, v]) => {
    if (v === '' || v === null) return
    out[k] = v
  })
  if (!dropReasonSent(form, {})) delete out.dropReasonId
  return out
}

function patchPayload () {
  const isBlank = v => v === '' || v === null
  const out = {}
  Object.entries(form).forEach(([k, v]) => {
    const prev = original.value[k]
    if (v === prev || (isBlank(v) && isBlank(prev))) return
    if (isBlank(v)) {
      // MemberPatch disallows null joinDate; a cleared joinDate stays unchanged
      if (k !== 'joinDate') out[k] = null
    }
    else out[k] = v
  })
  // A reason key triggers the API's reason rules: send it only when Dropped
  // and the reason or status actually changed.
  if (!dropReasonSent(form, loaded.value)) delete out.dropReasonId
  return out
}

async function save () {
  if (!validateMemberForm(form, errors, loaded.value)) {
    toast.add({ severity: 'warn', summary: 'Check the form', detail: 'Fix the highlighted fields', life: 3000 })
    return
  }
  try {
    if (hasMember.value) {
      const body = patchPayload()
      if (!sameSet(circlePreferences.value, originalPreferences)) body.circlePreferences = [...circlePreferences.value]
      if (Object.keys(body).length) await patchMember(personId.value, body)
    }
    else await putMember(personId.value, { ...putPayload(), circlePreferences: [...circlePreferences.value] })
    toast.add({ severity: 'success', summary: 'Saved', detail: 'Member role saved', life: 2000 })
    back()
  }
  catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to save member role', life: 3000 })
  }
}

async function revoke () {
  try {
    await deleteMember(personId.value)
    toast.add({ severity: 'success', summary: 'Revoked', detail: 'Member role revoked', life: 2000 })
    back()
  }
  catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to revoke', life: 3000 })
  }
}

function back () { router.push({ name: 'meta-person-detail', params: { personId: personId.value } }) }
</script>

<template>
  <Card class="detail-card">
    <template #title>Member Role — {{ person?.fullName }}</template>
    <template #content>
      <Message v-if="person?.deceased" severity="info" :closable="false">
        {{ DECEASED_ROLE_NOTE }}
        <Button label="Back" severity="secondary" @click="back" />
      </Message>

      <div v-else-if="!hasHomeVillage" class="notice">
        Set a home village on the person before granting a member role.
        <Button label="Back" severity="secondary" @click="back" />
      </div>

      <!-- No submit button, so Enter in a text box never saves (browsers only
           submit implicitly when a form has one); @submit.prevent stays as a
           backstop. Save is an ordinary button. -->
      <form v-else @submit.prevent>
        <MemberFormFields
          v-model:status="form.status"
          v-model:member-number="form.memberNumber"
          v-model:member-level="form.memberLevel"
          v-model:primary-person-id="form.primaryPersonId"
          v-model:join-date="form.joinDate"
          v-model:drop-reason-id="form.dropReasonId"
          v-model:household-size="form.householdSize"
          v-model:dues-level="form.duesLevel"
          v-model:household-dues="form.householdDues"
          v-model:quickbooks-key="form.quickbooksKey"
          v-model:printed-newsletter="form.printedNewsletter"
          v-model:service-notes="form.serviceNotes"
          v-model:sc-notes="form.scNotes"
          v-model:status-change-notes="form.statusChangeNotes"
          v-model:misc-notes="form.miscNotes"
          :errors="errors"
          :drop-reasons="dropReasons"
          :loaded-drop-reason-id="loaded.dropReasonId"
          :primary-person-name="primaryPersonName"
          primary-person-editable
          :village-id="person?.village?.villageId"
          :created-date="createdDate"
          :show-created-date="hasMember"
          v-model:circle-preferences="circlePreferences"
          :circles="allCircles"
        />

        <div class="form-footer">
          <Button v-if="hasMember" type="button" label="Revoke Role" severity="danger" @click="revoke" />
          <Button type="button" label="Cancel" severity="secondary" @click="back" />
          <Button type="button" :label="hasMember ? 'Save' : 'Grant Member Role'" @click="save" />
        </div>
      </form>
    </template>
  </Card>
</template>

<style scoped>
.detail-card {
  max-width: 1100px;
  margin: 2rem auto;
  border: 1px solid var(--color-border-default);
  box-shadow: var(--box-shadow-card);
}

:deep(.p-card-title) {
  font-weight: 700;
  font-size: 2rem;
}

.notice {
  padding: 1rem;
  border: 1px solid var(--color-border-default);
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  align-items: flex-start;
}

/* Pinned to the bottom of the viewport while the form scrolls, so Save is
   reachable from anywhere on a long form. */
.form-footer {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 1.5rem;
  padding: 0.75rem 0;
  background: var(--p-card-background);
  border-top: 1px solid var(--color-border-default);
}
</style>

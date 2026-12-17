<script setup>
import { reactive, ref, onMounted } from 'vue'
import { useToast } from 'primevue/usetoast'
import Button from 'primevue/button'
import Message from 'primevue/message'
import Select from 'primevue/select'
import { DECEASED_ROLE_NOTE } from '../../../shared/lib/deceased.js'
import MemberFormFields from '../../PersonList/components/MemberFormFields.vue'
import {
  mapMemberForm, uncertainMapForMember, composeNotes, buildApplicationEnvelope, mergeCirclePreferences,
} from '../lib/importMapping.js'
import { getPerson, patchPerson, getCircles } from '../../PersonList/api/personApi.js'
import { getMemberDropReasons } from '../../Admin/api/dropReasonApi.js'
import { putMember, patchMember } from '../../PersonList/api/roleApi.js'
import { getVillages } from '../../VillageList/api/villageApi.js'
import { validateMemberForm, dropReasonSent } from '../../PersonList/lib/memberFormValidation.js'

const props = defineProps({
  extraction: { type: Object, required: true },
  memberIndex: { type: Number, required: true },
  personId: { type: [Number, String], required: true },
  primaryPersonId: { type: [Number, String], default: null },
  primaryPersonName: { type: String, default: '' },
})
const emit = defineEmits(['member-done', 'member-skipped'])
const toast = useToast()

// Full member-form shape (matches MemberEdit) with import prefills merged in.
// A new member starts Pending: recorded from receipt of the application, with
// the welcome email (sent on activation) held until the status is set Active.
// An existing member's stored status replaces this in onMounted.
const form = reactive({
  memberNumber: '', memberLevel: '', memberType: '', primaryPersonId: '',
  serviceNotes: '', joinDate: '',
  status: 'Pending', dropReasonId: null, householdSize: null, duesLevel: null, householdDues: null,
  quickbooksKey: '', printedNewsletter: false,
  scNotes: '', statusChangeNotes: '', miscNotes: '',
  ...mapMemberForm(props.extraction, props.memberIndex, props.primaryPersonId),
})
const uncertain = reactive(uncertainMapForMember(props.extraction, props.memberIndex))
const errors = reactive({})
const hasMember = ref(false)
// The person (an existing one chosen in the person step, or one just created
// with Deceased ticked) is deceased: no role is granted.
const deceased = ref(false)
const saving = ref(false)
const needsVillage = ref(false)
const villages = ref([])
const selectedVillageId = ref(null)
const savingVillage = ref(false)
const allCircles = ref([])
const dropReasons = ref([])
// Stored status and reason of an existing member ({} for a new one, where
// Dropped always needs a reason).
const loaded = ref({})
const circlePreferences = ref([])
// The stored set, known before the catalog loads: an existing member's PATCH
// sends preferences only when they differ from it, so a catalog failure (the
// section hidden, the set never pre-ticked) can never wipe stored rows.
let storedPreferences = []
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x))

onMounted(async () => {
  try {
    // A chosen existing person may already hold a member role: load it and
    // switch to patch semantics, keeping only the notes dump from the import.
    const p = await getPerson(props.personId, ['member'])
    deceased.value = !!p.deceased
    if (deceased.value) return
    if (p.member) {
      hasMember.value = true
      const d = p.member
      loaded.value = { status: d.status, dropReasonId: d.dropReasonId ?? null }
      Object.keys(form).forEach(k => {
        if (k === 'primaryPersonId') form.primaryPersonId = d.primaryPerson?.personId ?? ''
        else if (d[k] != null) form[k] = d[k]
      })
      const dump = composeNotes(props.extraction, props.memberIndex)
      form.miscNotes = form.miscNotes ? `${form.miscNotes}\n\n${dump}` : dump
    }
    try { dropReasons.value = await getMemberDropReasons() }
    catch { toast.add({ severity: 'warn', summary: 'Drop reasons unavailable', detail: 'A drop reason cannot be chosen right now', life: 3000 }) }
    const existing = (p.member?.circlePreferences ?? []).map(c => c.circleId)
    storedPreferences = existing
    circlePreferences.value = [...existing]
    allCircles.value = await getCircles()
    const prideId = allCircles.value.find(c => c.name === 'Circle of Pride')?.circleId
    // A Yes to "prefer a Circle of Pride volunteer" pre-ticks the preference;
    // the coordinator sees and can change what is saved.
    circlePreferences.value = mergeCirclePreferences(existing, prideId,
      props.extraction.preferences?.circleOfPridePreferred) ?? existing
  }
  catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load member data — go back and retry', life: 3000 })
  }
})

function onEdited (field) {
  delete uncertain[field]
}

function payload () {
  const out = {}
  Object.entries(form).forEach(([k, v]) => {
    if (v === '' || v === null) return
    out[k] = v
  })
  if (!dropReasonSent(form, loaded.value)) delete out.dropReasonId
  out.application = buildApplicationEnvelope(props.extraction, props.memberIndex)
  if (!hasMember.value || !sameSet(circlePreferences.value, storedPreferences)) {
    out.circlePreferences = [...circlePreferences.value]
  }
  return out
}

async function submit () {
  if (!validateMemberForm(form, errors, loaded.value)) return
  saving.value = true
  needsVillage.value = false
  try {
    if (hasMember.value) await patchMember(props.personId, payload())
    else await putMember(props.personId, payload())
    emit('member-done')
  }
  catch (err) {
    if (err?.status === 422) {
      needsVillage.value = true
      if (!villages.value.length) villages.value = await getVillages()
    }
    else {
      toast.add({
        severity: 'error', summary: 'Error',
        detail: err?.body?.error ?? 'Failed to save member role', life: 4000,
      })
    }
  }
  finally {
    saving.value = false
  }
}

async function saveVillageAndRetry () {
  if (!selectedVillageId.value) return
  savingVillage.value = true
  try {
    await patchPerson(props.personId, { villageId: selectedVillageId.value })
    needsVillage.value = false
    await submit()
  }
  catch (err) {
    toast.add({
      severity: 'error', summary: 'Error',
      detail: err?.body?.error ?? 'Failed to save village', life: 4000,
    })
  }
  finally {
    savingVillage.value = false
  }
}
</script>

<template>
  <div v-if="deceased">
    <Message severity="info" :closable="false">{{ DECEASED_ROLE_NOTE }}</Message>
    <div class="step-footer">
      <Button label="Continue" @click="emit('member-skipped')" />
    </div>
  </div>
  <div v-else>
    <Message v-if="hasMember" severity="info" :closable="false">
      This person already has a member role — saving will update it.
    </Message>
    <Message v-if="needsVillage" severity="warn" :closable="false">
      <div class="village-fix">
        <p>This person needs a home village before a member role can be granted.</p>
        <Select
          v-model="selectedVillageId"
          :options="villages" optionLabel="name" optionValue="villageId"
          placeholder="Select a village" class="w-full"
        />
        <Button label="Save Village & Retry" size="small" :loading="savingVillage"
          :disabled="!selectedVillageId" @click="saveVillageAndRetry" />
      </div>
    </Message>
    <form @submit.prevent="submit">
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
        :uncertain="uncertain"
        :primary-person-name="primaryPersonName"
        v-model:circle-preferences="circlePreferences"
        :circles="allCircles"
        @edited="onEdited"
      />
      <div class="step-footer">
        <Button type="submit" :label="hasMember ? 'Update Member & Continue' : 'Grant Member Role & Continue'" :loading="saving" />
      </div>
    </form>
  </div>
</template>

<style scoped>
.step-footer { display: flex; justify-content: flex-end; margin-top: 1.5rem; }
.village-fix { display: flex; flex-direction: column; gap: 0.5rem; align-items: flex-start; margin-top: 0.5rem; }
.village-fix .w-full { width: 100%; max-width: 320px; }
</style>

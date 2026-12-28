<script setup>
import { computed, ref } from 'vue'
import Card from 'primevue/card'
import Tag from 'primevue/tag'
import { roleStatusTag } from '../lib/roleStatus.js'
import PersonMap from '../../components/PersonMap.vue'
import { formatCivilDate, todayCivilDateIn, monthName } from '../lib/civilDate.js'
import { PAUSE_TIME_ZONE, pauseTag } from '../lib/volunteerPause.js'
import { positionPlace } from '../lib/positionRules.js'
import { lglConstituentUrl } from '../lib/lgl.js'

const props = defineProps({
  person: {
    type: Object,
    required: true
  },
  personType: {
    type: String,
    enum: ['member', 'volunteer', 'member, volunteer'],
    required: true
  },
  columnCount: {
    type: Number,
    default: 4
  },
  // Explicit override for section visibility, independent of personType
  // (which reflects only *active* roles). Pass when the caller knows
  // member/volunteer payload data exists even if the role is inactive.
  // Defaults (null) fall back to personType so single-role pages are unaffected.
  hasMemberDetail: {
    type: Boolean,
    default: null
  },
  hasVolunteerDetail: {
    type: Boolean,
    default: null
  },
  // Donor record ({ lglConstituentId, lastGiftDate }) for the Hub person page
  // only; other callers leave it null and render exactly as before.
  donor: {
    type: Object,
    default: null
  },
  // Open LGL sync holds on this person (Hub person page, sync:read only).
  // Shown as a hint in the Donor section linking to the LGL sync screen.
  syncHoldCount: {
    type: Number,
    default: 0
  }
})

const copiedEmail = ref(false)

const SHOW_MAP_KEY = 'vg.showMap'
const showMap = ref(localStorage.getItem(SHOW_MAP_KEY) !== 'false')

function toggleMap() {
  showMap.value = !showMap.value
  localStorage.setItem(SHOW_MAP_KEY, showMap.value)
}

const mapAddress = computed(() => {
  const p = props.person
  if (!p?.address && !p?.city) return ''
  return [p.address, p.city, p.state, p.zip].filter(Boolean).join(', ')
})

const isMember = computed(() => props.hasMemberDetail ?? (props.personType === 'member' || props.personType === 'member, volunteer'))
const isVolunteer = computed(() => props.hasVolunteerDetail ?? (props.personType === 'volunteer' || props.personType === 'member, volunteer'))

// One line per training, dates in the projection's order (newest first,
// undated last).
const trainingLines = computed(() => {
  const byId = new Map()
  for (const t of props.person.trainings ?? []) {
    if (!byId.has(t.trainingId)) byId.set(t.trainingId, { trainingId: t.trainingId, name: t.name, dates: [] })
    byId.get(t.trainingId).dates.push(t.completedDate ? formatCivilDate(t.completedDate) : 'date not recorded')
  }
  return [...byId.values()].map(l => ({ ...l, text: l.dates.join('; ') }))
})

const languagesText = computed(() => (props.person.languages ?? [])
  .map(l => l.isPreferred ? `${l.name} (preferred)` : l.name)
  .join(', '))
const racesText = computed(() => (props.person.races ?? []).map(r => r.name).join(', '))
// The API omits these for a viewer without person:read_demographics, so
// "present" already encodes the permission. Veteran unknown (null) is hidden;
// an explicit No is shown.
const hasDemographics = computed(() => !!(props.person.gender || props.person.ethnicity
  || racesText.value || props.person.isVeteran != null))

// The title carries the whole name, so the card needs no Name subgroup. Built
// from the parts, not fullName: the stored fullName (lastName, firstName,
// suffix) has no middle initial. Stored initials are bare letters, hence the
// added period. A missing part is skipped, never left as a stray comma.
const titleName = computed(() => {
  const p = props.person
  const first = [p.firstName, p.middleInitial ? `${p.middleInitial}.` : null].filter(Boolean).join(' ')
  const name = [p.lastName, first, p.suffix].filter(Boolean).join(', ')
  return name || p.fullName
})
const titleAside = computed(() => [
  props.person.nickname ? `“${props.person.nickname}”` : null,
  props.person.pronouns,
].filter(Boolean).join(' · '))
// The member status tag in the Member Information header.
const memberStatusTag = computed(() => roleStatusTag(props.person.status, props.person.deceased))
// The volunteer's own (see flattenRoles: a person can be both, so the
// volunteer's status fields arrive prefixed).
const volunteerStatusTag = computed(() => roleStatusTag(props.person.volunteerStatus, props.person.deceased))

// Pause tag and actions sit beside the volunteer status tag: only an Active
// volunteer can be paused. The wording is computed against the Eastern civil
// date the server uses for pause rules; null means unpaused (no tag).
const showPause = computed(() => props.person.volunteerStatus === 'Active' && !props.person.deceased)
const pauseText = computed(() => pauseTag(props.person.pause, todayCivilDateIn(PAUSE_TIME_ZONE)))

// birthMonth comes from the API for viewers with person:read_birth_month (or
// the full person:read_birth_date); absent otherwise. A viewer with the full
// date sees it in place of the month.
const birthMonthName = computed(() => monthName(props.person.birthMonth))

const hasContact = computed(() => !!(props.person.email || props.person.phone || props.person.cell
  || props.person.preferredContactMethod))

const serviceNotesSpan = computed(() => Math.min(props.columnCount, 2))

const copyEmail = async (email) => {
  try {
    await navigator.clipboard.writeText(email)
    copiedEmail.value = true
    setTimeout(() => {
      copiedEmail.value = false
    }, 2000)
  } catch (err) {
    console.error('Failed to copy email:', err)
  }
}
</script>

<template>
  <Card v-if="person" class="detail-card">
    <template #title>
      <div class="title-row">
        <div class="title-name">
          <span>{{ titleName }}</span>
          <span v-if="titleAside" class="title-aside">{{ titleAside }}</span>
        </div>
        <!-- The two ways persons are grouped, as on the edit form: village,
             then circles. -->
        <div class="title-tags">
          <Tag v-if="person.village?.name" :value="person.village.name" class="village-tag" />
          <Tag v-for="circle in person.circles ?? []" :key="circle.circleId" :value="circle.name" severity="secondary" class="village-tag" />
          <Tag v-if="donor" value="Donor" class="village-tag donor-tag" />
          <Tag v-if="person.deceased" value="Deceased" severity="contrast" class="village-tag" />
        </div>
      </div>
    </template>
    <template #content>
      <!-- Personal Information: the edit form's subgroups. A subgroup with
           nothing to show is omitted, heading and all. -->
      <div class="section">
        <div class="section-header-row">
          <h3 class="section-header">Personal Information</h3>
          <span v-if="$slots['personal-actions']" class="section-header-actions"><slot name="personal-actions" /></span>
        </div>

        <div v-if="hasContact" class="subgroup">
          <h4 class="subsection-header">Contact</h4>
          <div v-if="person.email" class="detail-field email-field span-2">
            <span class="label">Email</span>
            <div class="email-value-wrapper">
              <span class="value">{{ person.email }}</span>
              <button
                class="copy-button"
                :class="{ copied: copiedEmail }"
                @click="copyEmail(person.email)"
                :title="copiedEmail ? 'Copied!' : 'Copy email'"
                :aria-label="copiedEmail ? 'Copied' : 'Copy email'"
              >
                <i :class="copiedEmail ? 'pi pi-check' : 'pi pi-copy'"></i>
              </button>
            </div>
          </div>
          <div v-if="person.phone || person.cell" class="detail-field">
            <span class="label">Phone</span>
            <div class="phone-numbers">
              <a v-if="person.phone" :href="`tel:${person.phone}`" class="phone-item">
                <i class="pi pi-phone"></i>
                <span class="phone-number">{{ person.phone }}</span>
              </a>
              <a v-if="person.cell" :href="`tel:${person.cell}`" class="phone-item">
                <i class="pi pi-mobile"></i>
                <span class="phone-number">{{ person.cell }}</span>
              </a>
            </div>
          </div>
          <div v-if="person.preferredContactMethod" class="detail-field">
            <span class="label">Preferred Contact</span>
            <span class="value">{{ person.preferredContactMethod.name }}</span>
          </div>
        </div>

        <div v-if="person.address || person.city || person.state || person.zip" class="subgroup">
          <h4 class="subsection-header">Address</h4>
          <div v-if="person.address" class="detail-field span-2">
            <span class="label">Street</span>
            <span class="value">{{ person.address }}</span>
          </div>
          <div v-if="person.city || person.state || person.zip" class="detail-field span-2">
            <span class="label">City, State, Zip</span>
            <span class="value">{{ person.city }}{{ person.state ? ', ' + person.state : '' }}{{ person.zip ? ' ' + person.zip : '' }}</span>
          </div>
        </div>

        <div v-if="person.town" class="subgroup span-2">
          <h4 class="subsection-header">Civic information</h4>
          <div class="detail-field span-2">
            <span class="label">Municipality</span>
            <span class="value">{{ person.town }}</span>
          </div>
        </div>

        <div v-if="person.birthDate || birthMonthName || person.deceased" class="subgroup span-2">
          <h4 class="subsection-header">Dates</h4>
          <div v-if="person.birthDate" class="detail-field">
            <span class="label">Birth Date</span>
            <span class="value">{{ person.birthDate }}</span>
          </div>
          <div v-else-if="birthMonthName" class="detail-field" data-testid="birth-month">
            <span class="label">Birth Month</span>
            <span class="value">{{ birthMonthName }}</span>
          </div>
          <div v-if="person.deceased" class="detail-field">
            <span class="label">Deceased Date</span>
            <span class="value">{{ person.deceasedDate ?? 'Date unknown' }}</span>
          </div>
        </div>

        <div v-if="languagesText" class="subgroup span-2 row-start">
          <h4 class="subsection-header">Languages</h4>
          <span class="value span-2">{{ languagesText }}</span>
        </div>

        <!-- The card never showed disabilities before; the API always returned them. -->
        <div v-if="person.disabilities?.length" class="subgroup span-2">
          <h4 class="subsection-header">Disabilities</h4>
          <ul class="disability-list span-2">
            <li v-for="d in person.disabilities" :key="d.disabilityId">
              <span class="value">{{ d.name }}</span>
              <span v-if="d.note" class="disability-note"> — {{ d.note }}</span>
            </li>
          </ul>
        </div>
      </div>

      <!-- Demographics (fields absent without person:read_demographics) -->
      <div v-if="hasDemographics" class="section">
        <h3 class="section-header">Demographics</h3>
        <div v-if="person.gender" class="detail-field">
          <span class="label">Gender</span>
          <span class="value">{{ person.gender.name }}</span>
        </div>
        <div v-if="person.ethnicity" class="detail-field">
          <span class="label">Ethnicity</span>
          <span class="value">{{ person.ethnicity.name }}</span>
        </div>
        <div v-if="racesText" class="detail-field">
          <span class="label">Race</span>
          <span class="value">{{ racesText }}</span>
        </div>
        <div v-if="person.isVeteran != null" class="detail-field">
          <span class="label">Veteran</span>
          <span class="value">{{ person.isVeteran ? 'Yes' : 'No' }}</span>
        </div>
      </div>

      <!-- Member-specific Section -->
      <div v-if="isMember" class="section">
        <div class="section-header-row">
          <h3 class="section-header">Member Information</h3>
          <Tag v-if="memberStatusTag" :value="memberStatusTag.value" :severity="memberStatusTag.severity" class="member-status-tag" />
          <span v-if="$slots['member-actions']" class="section-header-actions"><slot name="member-actions" /></span>
        </div>
        <div v-if="person.memberNumber" class="detail-field">
          <span class="label">Member #</span>
          <span class="value">{{ person.memberNumber }}</span>
        </div>

        <div v-if="person.memberLevel" class="detail-field">
          <span class="label">Member Level</span>
          <span class="value">{{ person.memberLevel }}</span>
        </div>

        <div v-if="person.primaryPerson?.fullName" class="detail-field">
          <span class="label">Primary Member</span>
          <span class="value">{{ person.primaryPerson.fullName }}</span>
        </div>

        <div v-if="person.secondaryPersons?.length" class="detail-field">
          <span class="label">{{ person.secondaryPersons.length > 1 ? 'Secondary Members' : 'Secondary Member' }}</span>
          <span class="value">{{ person.secondaryPersons.map(s => s.secondaryType ? `${s.fullName} (${s.secondaryType})` : s.fullName).join('; ') }}</span>
        </div>

        <div v-if="person.joinDate" class="detail-field">
          <span class="label">Join Date</span>
          <span class="value">{{ person.joinDate }}</span>
        </div>

        <div v-if="person.memberType" class="detail-field">
          <span class="label">Member Type</span>
          <span class="value">{{ person.memberType }}</span>
        </div>

        <div v-if="person.secondaryType" class="detail-field">
          <span class="label">Secondary Type</span>
          <span class="value">{{ person.secondaryType }}</span>
        </div>

        <div v-if="person.status === 'Dropped' && person.dropReasonName" class="detail-field">
          <span class="label">Drop Reason</span>
          <span class="value">{{ person.dropReasonName }}</span>
        </div>

        <div v-if="person.householdSize != null" class="detail-field">
          <span class="label">Household Size</span>
          <span class="value">{{ person.householdSize }}</span>
        </div>

        <div v-if="person.duesLevel" class="detail-field">
          <span class="label">Dues Level</span>
          <span class="value">{{ person.duesLevel }}</span>
        </div>

        <div v-if="person.householdDues != null" class="detail-field">
          <span class="label">Household Dues</span>
          <span class="value">{{ Number(person.householdDues).toLocaleString('en-US', { style: 'currency', currency: 'USD' }) }}</span>
        </div>

        <div v-if="person.quickbooksKey" class="detail-field">
          <span class="label">Quickbooks Key</span>
          <span class="value">{{ person.quickbooksKey }}</span>
        </div>

        <div v-if="person.printedNewsletter != null" class="detail-field">
          <span class="label">Printed Newsletter</span>
          <span class="value">{{ person.printedNewsletter ? 'Yes' : 'No' }}</span>
        </div>

        <div v-if="person.circlePreferences?.length" class="detail-field">
          <span class="label">Prefers a volunteer from</span>
          <span class="value">{{ person.circlePreferences.map(c => c.name).join(', ') }}</span>
        </div>
      </div>

      <!-- Member Notes Section -->
      <div v-if="person.scNotes || person.statusChangeNotes || person.miscNotes" class="section">
        <h3 class="section-header">Member Notes</h3>
        <div v-if="person.scNotes" class="detail-field notes-field">
          <span class="label">Service Coordinator Notes</span>
          <span class="value">{{ person.scNotes }}</span>
        </div>

        <div v-if="person.statusChangeNotes" class="detail-field notes-field">
          <span class="label">Status Change Notes</span>
          <span class="value">{{ person.statusChangeNotes }}</span>
        </div>

        <div v-if="person.miscNotes" class="detail-field notes-field">
          <span class="label">Misc Notes</span>
          <span class="value">{{ person.miscNotes }}</span>
        </div>
      </div>

      <!-- Service Notes Section -->
      <div v-if="person.serviceNotes" class="section">
        <h3 class="section-header">Service Notes</h3>
        <div class="detail-field service-notes-field">
          <span class="value">{{ person.serviceNotes }}</span>
        </div>
      </div>

      <!-- Volunteer-specific Section -->
      <div v-if="isVolunteer && (person.capabilities?.length || person.associateVillages?.length || person.vettings?.length || person.positions?.length || person.trainings?.length || person.volunteerStatus != null)" class="section">
        <div class="section-header-row">
          <h3 class="section-header">Volunteer Information</h3>
          <Tag v-if="volunteerStatusTag" :value="volunteerStatusTag.value" :severity="volunteerStatusTag.severity" class="member-status-tag" />
          <template v-if="showPause">
            <Tag v-if="pauseText" :value="pauseText" severity="info" icon="pi pi-pause" class="member-status-tag" data-testid="pause-tag" />
            <slot name="volunteer-pause-actions" />
          </template>
          <span v-if="$slots['volunteer-actions']" class="section-header-actions"><slot name="volunteer-actions" /></span>
        </div>
        <div v-if="person.volunteerStatus === 'Dropped' && person.volunteerDropReasonName" class="detail-field">
          <span class="label">Drop Reason</span>
          <span class="value">{{ person.volunteerDropReasonName }}</span>
        </div>
        <div v-if="person.volunteerStatusChangeNotes" class="detail-field notes-field">
          <span class="label">Status Change Notes</span>
          <span class="value">{{ person.volunteerStatusChangeNotes }}</span>
        </div>
        <div v-if="person.capabilities?.length" class="detail-field capabilities-field">
          <span class="label">Capabilities</span>
          <div class="capabilities-list">
            <Tag
              v-for="cap in person.capabilities"
              :key="cap"
              :value="cap"
              class="capability-badge"
            />
          </div>
        </div>

        <div v-if="person.associateVillages?.length" class="detail-field capabilities-field">
          <span class="label">Associate Villages</span>
          <div class="capabilities-list">
            <Tag
              v-for="village in person.associateVillages"
              :key="village.villageId"
              :value="village.name"
              class="capability-badge"
            />
          </div>
        </div>

        <div v-if="person.positions?.length" class="detail-field capabilities-field">
          <span class="label">Positions</span>
          <div class="capabilities-list">
            <Tag v-for="pos in person.positions" :key="pos.volunteerPositionId"
                 :value="`${pos.name} · ${positionPlace(pos)}`" class="capability-badge" />
          </div>
        </div>
        <div v-for="line in trainingLines" :key="line.trainingId" class="detail-field">
          <span class="label">{{ line.name }}</span>
          <span class="value">{{ line.text }}</span>
        </div>

        <template v-if="person.vettings?.length">
          <div v-for="vetting in person.vettings" :key="`${vetting.vettingTypeId}-${vetting.dateEntered}`" class="detail-field">
            <span class="label">{{ vetting.name }}</span>
            <span class="value">
              {{ vetting.dateEntered || 'Unknown' }}<template v-if="vetting.dateExpired"> – {{ vetting.dateExpired }}</template>
            </span>
          </div>
        </template>
      </div>

      <!-- Donor Section: read-only, the record is edited in LGL. Like Member and
           Volunteer, its key fact rides in the header badge (@csmig, 2026-11-09):
           there it is the last gift date, in the donor gold. No badge when LGL
           gave no date. The body is the one action, Open in LGL. -->
      <div v-if="donor" class="section">
        <div class="section-header-row">
          <h3 class="section-header">Donor Information</h3>
          <Tag
            v-if="donor.lastGiftDate"
            :value="`Last gift ${formatCivilDate(donor.lastGiftDate)}`"
            class="member-status-tag donor-tag"
            data-testid="last-gift-tag"
          />
        </div>
        <div class="detail-field">
          <a :href="lglConstituentUrl(donor.lglConstituentId)" target="_blank" rel="noopener">Open in LGL</a>
        </div>
        <div v-if="syncHoldCount > 0" class="sync-hint">
          <span>{{ syncHoldCount }} {{ syncHoldCount === 1 ? 'item' : 'items' }} from the LGL sync to review.</span>
          <router-link :to="{ name: 'meta-sync-holds', query: { personId: String(person.personId) } }">Review in LGL sync</router-link>
        </div>
      </div>

      <!-- Emergency Contact Section -->
      <div v-if="person.emergencyContactName || person.emergencyContactRelationship || person.emergencyContactPhone || person.emergencyContactEmail" class="section">
        <h3 class="section-header">Emergency Contact</h3>
        <div v-if="person.emergencyContactName" class="detail-field">
          <span class="label">Name</span>
          <span class="value">{{ person.emergencyContactName }}</span>
        </div>

        <div v-if="person.emergencyContactRelationship" class="detail-field">
          <span class="label">Relationship</span>
          <span class="value">{{ person.emergencyContactRelationship }}</span>
        </div>

        <div v-if="person.emergencyContactPhone" class="detail-field">
          <span class="label">Phone</span>
          <div class="phone-numbers">
            <a :href="`tel:${person.emergencyContactPhone}`" class="phone-item">
              <i class="pi pi-phone"></i>
              <span class="phone-number">{{ person.emergencyContactPhone }}</span>
            </a>
          </div>
        </div>

        <div v-if="person.emergencyContactEmail" class="detail-field">
          <span class="label">Email</span>
          <span class="value">{{ person.emergencyContactEmail }}</span>
        </div>
      </div>
      <!-- The hosting page's PersonHistory: panels like the sections above. -->
      <slot name="history" />
      <div v-if="mapAddress" class="map-section">
        <button class="map-toggle" @click="toggleMap">
            {{ showMap ? 'Always Hide Maps' : 'Always Show Maps' }}
        </button>
        <PersonMap v-if="showMap" :address="mapAddress" />
      </div>
    </template>
  </Card>

  <div v-else class="not-found">
    <p>{{ personType === 'member' ? 'Member' : 'Volunteer' }} not found.</p>
  </div>
</template>

<style scoped>
@import '../styles/phone-link.css';

.detail-card {
  /* The one place to set how heavy every value on the card reads. */
  --detail-value-weight: 600;
  max-width: 1100px;
  border: 1px solid var(--color-border-default);
  box-shadow: var(--box-shadow-card);
}

:deep(.p-card-title) {
  font-weight: 700;
  font-size: 2rem;
}

.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.title-name {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.title-aside {
  font-size: 1rem;
  font-weight: 500;
  color: var(--color-text-dim);
}

.title-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}

.village-tag {
  font-size: 0.9rem;
  flex-shrink: 0;
}

.sync-hint {
  margin-top: 0.5rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  align-items: center;
  background: var(--sync-hint-bg);
  color: var(--sync-hint-fg);
  border-radius: 6px;
  padding: 0.5rem 0.75rem;
}
.sync-hint a { font-weight: 600; }

.donor-tag {
  background: var(--tag-donor-bg);
  color: var(--tag-donor-fg);
}

:deep(.p-card-content) {
  display: block;
}

/* The edit form's visual language, tightened for reading: shaded section
   panels, a blue eyebrow per subgroup, and a small sentence-case label above
   each value (the same size as the form's in-field labels). */
.detail-field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.detail-field .label {
  font-size: 0.75rem;
  color: var(--color-text-dim);
}

.value {
  color: var(--color-text-primary);
  font-size: 1rem;
  font-weight: var(--detail-value-weight);
  word-break: break-word;
}

.section {
  display: grid;
  grid-template-columns: repeat(v-bind(columnCount), minmax(0, 1fr));
  gap: 0.75rem 1.5rem;
  margin: 1rem 0;
  padding: 1rem 1.25rem 1.25rem 1.25rem;
  background: var(--color-panel-bg);
  border: 1px solid var(--color-panel-border);
  border-radius: 12px;
}

.section:first-of-type {
  margin-top: 0.5rem;
}

.section-header {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 1.15rem;
  font-weight: 600;
  color: var(--color-text-primary);
}

.section-header-row {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
}

/* Host-supplied header actions sit at the far right, apart from any status
   tags or pause controls that precede them. */
.section-header-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
}

.subgroup {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
  row-gap: 0.5rem;
  align-content: start;
}

.subgroup.span-2 {
  grid-column: span 2;
}

/* Languages opens its own row, pairing with Disabilities. */
.subgroup.row-start {
  grid-column: 1 / span 2;
}

.subsection-header {
  grid-column: 1 / -1;
  margin: 0.25rem 0 0 0;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: var(--p-primary-color);
}

.span-2 {
  grid-column: span 2;
}

.disability-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.disability-note {
  color: var(--color-text-dim);
}

.email-field {
  position: relative;
}

.email-value-wrapper {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.copy-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid var(--color-border-default);
  border-radius: 4px;
  background-color: transparent;
  color: var(--color-text-dim);
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.copy-button:hover {
  background-color: var(--color-background-light);
  color: var(--p-primary-600);
  border-color: var(--p-primary-600);
}

.copy-button.copied {
  color: var(--color-success);
  border-color: var(--color-success);
}

.phone-numbers {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  align-items: center;
  font-weight: var(--detail-value-weight);
}
.phone_number {
  white-space: nowrap;
}


.phone-item i {
  color: var(--color-text-dim);
  font-size: 0.9rem;
  flex-shrink: 0;
}

.capabilities-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.capability-badge {
  display: inline-block;
  padding: 0.3rem 0.6rem;
  background-color: var(--color-background-dark);
  border: 1px solid var(--color-border-default);
  border-radius: 6px;
  font-size: 0.9rem;
  color: var(--color-text-dim);
}

.capabilities-field {
  grid-column: 1 / -1;
}

.service-notes-field {
  grid-column: span v-bind(serviceNotesSpan);
}

.notes-field {
  grid-column: 1 / -1;
}

.map-section {
  margin-top: 2rem;
}

.map-toggle {
  margin-bottom: 0.75rem;
  padding: 0.4rem 1rem;
  font-size: 0.9rem;
  cursor: pointer;
  border: 1px solid var(--color-border-default);
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-primary);
}

.map-toggle:hover {
  background: var(--color-border-default);
}

.not-found {
  text-align: center;
  padding: 2rem;
  color: var(--color-text-dim);
}

@media (max-width: 900px) {
  .section {
    grid-template-columns: 1fr 1fr;
  }

  .subgroup.span-2,
  .subgroup.row-start {
    grid-column: 1 / -1;
  }
}

@media (max-width: 600px) {
  .section {
    grid-template-columns: 1fr;
    gap: 0.75rem;
  }

  /* A span wider than a one-column grid would add an implicit column. */
  .span-2 {
    grid-column: auto;
  }

  /* Side-by-side, the village tag holds its width (flex-shrink: 0) and the
     name absorbs all the shrink, wrapping to two lines at 2rem with the tag
     centered against it. Stack instead: name owns a full-width row on top,
     tag sits below. Same treatment as the service request detail headers. */
  .title-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
  }

  :deep(.p-card-title) {
    font-size: 1.5rem;
  }
}
</style>

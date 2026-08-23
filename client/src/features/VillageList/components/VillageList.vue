<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'
import { useCurrentUser } from '../../../shared/composables/useCurrentUser.js'
import { getHttpStatus } from '../../../shared/api/apiClient.js'
import { getVillages } from '../api/villageApi.js'

const router = useRouter()
const { user, hasFederationAccess } = useCurrentUser()

const { state: villages, isLoading, error } = useAsyncState(
  () => getVillages(['personCounts', 'srStatusCounts']),
  // A 403 here means the user has no village access at all (no grants, not
  // admin, not a volunteer) — an expected outcome, not a bug. Show it inline
  // instead of the global crash-style error modal.
  { immediate: true, onError: null }
)

const isAccessDenied = computed(() => getHttpStatus(error.value) === 403)

const isEmpty = computed(() => !isLoading.value && Array.isArray(villages.value) && villages.value.length === 0)

// Members and volunteers each absorb the `both` count, so the two figures
// intentionally sum to more than the total: a person holding both roles is
// counted in each role but only once in the total.
const toDisplayCounts = (counts) => {
  const member = counts?.member ?? 0
  const volunteer = counts?.volunteer ?? 0
  const both = counts?.both ?? 0
  return {
    members: member + both,
    volunteers: volunteer + both,
    total: member + volunteer + both,
  }
}

const metaVillageCounts = computed(() => {
  if (!Array.isArray(villages.value) || villages.value.length <= 1) return null
  return villages.value.reduce(
    (acc, v) => {
      acc.member += v.personCounts?.member ?? 0
      acc.volunteer += v.personCounts?.volunteer ?? 0
      acc.both += v.personCounts?.both ?? 0
      acc.open += v.srStatusCounts?.open ?? 0
      acc.confirmed += v.srStatusCounts?.confirmed ?? 0
      return acc
    },
    { member: 0, volunteer: 0, both: 0, open: 0, confirmed: 0 }
  )
})

const metaDisplayCounts = computed(() =>
  metaVillageCounts.value ? toDisplayCounts(metaVillageCounts.value) : null
)

// Meta Village is visible to users holding any federation-scoped role grant.
const showMetaVillage = computed(() => hasFederationAccess.value)

// The VSS card uses the same volunteer-identity gate as the header menu item —
// any volunteer, regardless of role grants, can reach Volunteer Self Signup.
const isVolunteer = computed(() => !!user.value?.volunteers?.length)

const navigateToVillage = (villageId) => {
  router.push({ name: 'village-detail', params: { villageId } })
}
</script>

<template>
  <div class="village-list">
    <h1>Villages</h1>

    <div v-if="isLoading" class="loading-state">
      <p>Loading villages...</p>
    </div>

    <div v-else-if="isAccessDenied" class="error-state">
      <p>You don't have access to any villages yet. Contact your administrator if you believe this is a mistake.</p>
    </div>

    <div v-else-if="error" class="error-state">
      <p>Unable to load villages. Please try again.</p>
    </div>

    <div v-else-if="isEmpty" class="empty-state">
      <p>No villages found</p>
    </div>

    <div v-else class="village-grid">
      <div
        v-if="isVolunteer"
        class="village-card vss-card"
        @click="router.push({ name: 'volunteer' })"
      >
        <div class="name-band">
          <i class="pi pi-heart vss-icon" />
          <span class="village-name">Volunteer Self Signup</span>
        </div>
        <div class="vss-body">
          <p class="vss-cta">Volunteer for a service request, or view your commitments and history</p>
          <span class="vss-link">Open signup &rarr;</span>
        </div>
      </div>

      <div
        v-if="showMetaVillage && metaDisplayCounts"
        class="village-card"
        @click="router.push({ name: 'meta' })"
      >
        <div class="name-band">
          <span class="village-name">Meta Village</span>
          <span class="name-band-total">
            <i class="pi pi-users" />{{ metaDisplayCounts.total }}
          </span>
        </div>
        <div class="people-band">
          <div class="people-stat">
            <div class="people-value">{{ metaDisplayCounts.members }}</div>
            <div class="people-label">Members</div>
          </div>
          <div class="people-stat">
            <div class="people-value">{{ metaDisplayCounts.volunteers }}</div>
            <div class="people-label">Volunteers</div>
          </div>
        </div>
        <div class="request-band">
          <div class="request-block request-open">
            <div class="request-value">{{ metaVillageCounts.open }}</div>
            <div class="request-label">Open</div>
          </div>
          <div class="request-block request-confirmed">
            <div class="request-value">{{ metaVillageCounts.confirmed }}</div>
            <div class="request-label">Confirmed</div>
          </div>
        </div>
      </div>

      <div
        v-for="village in villages"
        :key="village.villageId"
        class="village-card"
        @click="navigateToVillage(village.villageId)"
      >
        <div class="name-band">
          <span class="village-name">{{ village.name }}</span>
          <span v-if="village.personCounts" class="name-band-total">
            <i class="pi pi-users" />{{ toDisplayCounts(village.personCounts).total }}
          </span>
        </div>
        <div v-if="village.personCounts" class="people-band">
          <div class="people-stat">
            <div class="people-value">{{ toDisplayCounts(village.personCounts).members }}</div>
            <div class="people-label">Members</div>
          </div>
          <div class="people-stat">
            <div class="people-value">{{ toDisplayCounts(village.personCounts).volunteers }}</div>
            <div class="people-label">Volunteers</div>
          </div>
        </div>
        <div v-if="village.srStatusCounts" class="request-band">
          <div class="request-block request-open">
            <div class="request-value">{{ village.srStatusCounts.open ?? 0 }}</div>
            <div class="request-label">Open</div>
          </div>
          <div class="request-block request-confirmed">
            <div class="request-value">{{ village.srStatusCounts.confirmed ?? 0 }}</div>
            <div class="request-label">Confirmed</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Request-block tints are the one part of this card with no existing token:
   both the alpha and the text colors differ between themes, so they are
   declared here and re-declared under :root.app-dark below. Everything else
   (surfaces, borders, dim text) rides the global variables in style.css and
   themes itself. */
.village-list {
  --request-open-bg: rgba(249, 115, 22, 0.18);
  --request-open-value: #9a3412;
  --request-open-label: #c2410c;
  --request-confirmed-bg: rgba(14, 165, 233, 0.18);
  --request-confirmed-value: #075985;
  --request-confirmed-label: #0369a1;

  padding: 2rem;
}

:root.app-dark .village-list {
  --request-open-bg: rgba(249, 115, 22, 0.24);
  --request-open-value: #fdba74;
  --request-open-label: #fb923c;
  --request-confirmed-bg: rgba(14, 165, 233, 0.24);
  --request-confirmed-value: #7dd3fc;
  --request-confirmed-label: #38bdf8;
}

h1 {
  margin-top: 0;
  font-size: 2.5rem;
  font-weight: bold;
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
}

.loading-state,
.error-state,
.empty-state {
  text-align: center;
  padding: 2rem;
  color: var(--color-text-dim);
  font-style: italic;
}

.error-state {
  color: var(--color-text-error);
}

.village-grid {
  display: grid;
  /* 280px is the floor at which "Aquidneck Island" — the longest village name —
     still fits on one line beside the total. Names are nowrap; re-check that
     name against this value before lowering it. */
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 20px;
  margin-top: 2rem;
}

.village-card {
  cursor: pointer;
  border: 1px solid var(--color-border-default);
  border-radius: 10px;
  overflow: hidden;
  background: var(--color-background-darkest);
  box-shadow: var(--box-shadow-card);
  transition: transform 0.2s ease;
}

:root.app-dark .village-card {
  background: var(--color-background-light);
}

.village-card:hover {
  transform: translateY(-2px);
}

.name-band {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 14px 18px;
  background: var(--color-background-dark);
  border-bottom: 1px solid var(--color-border-default);
}

.village-name {
  font-size: 1.35rem;
  font-weight: bold;
  letter-spacing: -0.01em;
  white-space: nowrap;
  color: var(--color-text-bright);
}

.name-band-total {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.95rem;
  font-weight: 700;
  white-space: nowrap;
  color: var(--color-text-dim);
}

.name-band-total .pi-users {
  font-size: 0.85rem;
}

.people-band {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  padding: 18px;
}

.people-value {
  font-size: 3rem;
  font-weight: bold;
  line-height: 1;
  letter-spacing: -0.035em;
  color: var(--color-text-bright);
}

.people-label {
  margin-top: 4px;
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--color-text-dim);
}

/* Full-bleed by design: no padding on this grid, so the two tinted blocks
   run to the card's clipped edges with only a 2px seam between them. */
.request-band {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 2px;
}

.request-block {
  padding: 12px 18px;
}

.request-value {
  font-size: 2rem;
  font-weight: bold;
  line-height: 1.1;
}

.request-label {
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.request-open {
  background: var(--request-open-bg);
}

.request-open .request-value {
  color: var(--request-open-value);
}

.request-open .request-label {
  color: var(--request-open-label);
}

.request-confirmed {
  background: var(--request-confirmed-bg);
}

.request-confirmed .request-value {
  color: var(--request-confirmed-value);
}

.request-confirmed .request-label {
  color: var(--request-confirmed-label);
}

.vss-card {
  border: 2px solid rgba(239, 68, 68, 0.45);
}

.vss-card .name-band {
  background: rgba(239, 68, 68, 0.08);
  border-bottom-color: rgba(239, 68, 68, 0.2);
  justify-content: flex-start;
}

.vss-card .village-name {
  color: #b91c1c;
  white-space: normal;
}

:root.app-dark .vss-card .village-name {
  color: #fca5a5;
}

.vss-icon {
  color: var(--color-action-red);
  font-size: 1.1rem;
}

.vss-body {
  padding: 18px;
}

.vss-cta {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.4;
  color: var(--color-text-dim);
}

.vss-link {
  display: inline-block;
  margin-top: 12px;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--color-action-red);
}

@media (max-width: 430px) {
  .village-list {
    padding: 1rem;
  }

  h1 {
    font-size: 1.95rem;
  }

  .village-grid {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .name-band {
    padding: 12px 16px;
  }

  .people-band {
    padding: 14px 16px;
    gap: 14px 12px;
    align-items: end;
  }

  .people-value {
    font-size: 2.3rem;
  }

  .people-label {
    font-size: 0.7rem;
    letter-spacing: 0.03em;
    white-space: nowrap;
  }

  /* Mobile trades the full-bleed blocks for inset rounded chips, so this
     grid gets the padding the desktop one deliberately omits. */
  .request-band {
    gap: 8px;
    padding: 0 16px 14px;
  }

  .request-block {
    padding: 6px 8px;
    border-radius: 6px;
  }

  .request-value {
    font-size: 1.7rem;
  }
}
</style>

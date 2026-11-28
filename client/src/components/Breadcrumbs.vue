<script setup>
import { computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAsyncState } from '../shared/composables/useAsyncState.js'
import { getVillages } from '../features/VillageList/api/villageApi.js'
import { getTrainings } from '../features/Trainings/api/trainingApi.js'
import { getPositions } from '../features/Positions/api/positionApi.js'
import { getUsers as getAdminUsers } from '../features/Admin/api/userGrantApi.js'
import { siblingGroups, detailToListMap } from '../shared/config/siblingGroups.js'
import { setPendingHighlight } from '../shared/lib/pendingHighlight.js'
import { crumbPerson } from '../shared/lib/crumbPerson.js'
import { useCurrentUser } from '../shared/composables/useCurrentUser.js'
import Menu from 'primevue/menu'

const router = useRouter()
const route = useRoute()

// A grantless user (no village or federation grants) is a self-signup-only
// volunteer: their breadcrumb root is the VSS home ("Home"), not the villages
// list they can't use.
const { isGrantless } = useCurrentUser()

const menuRefs = new Map()

// Build reverse map at load time for O(1) lookups
const routeToGroupMap = Object.fromEntries(
  Object.entries(siblingGroups).flatMap(([groupName, routes]) =>
    routes.map(r => [r.name, groupName])
  )
)

function getSiblings(routeName, currentParams, excludeName) {
  const groupName = routeToGroupMap[routeName]
  if (!groupName) return null

  return siblingGroups[groupName]
    .filter(sibling => sibling.name !== excludeName)
    .map(sibling => ({
      label: sibling.label,
      route: { name: sibling.name, params: currentParams }
    }))
}

// Only needed for village-scoped and meta routes (village name/dropdown).
// Fetched lazily so the root villages route doesn't duplicate VillageList's
// own (differently-projected) fetch of the same data.
const { state: villages, execute: fetchVillages } = useAsyncState(
  () => getVillages(),
  { immediate: false, onError: null }
)

const { state: adminUsers, execute: fetchAdminUsers } = useAsyncState(
  () => getAdminUsers(),
  { immediate: false, onError: null }
)

const { state: trainingCatalog, execute: fetchTrainingCatalog } = useAsyncState(
  () => getTrainings(),
  { immediate: false, onError: null }
)

const { state: positionCatalog, execute: fetchPositionCatalog } = useAsyncState(
  () => getPositions(),
  { immediate: false, onError: null }
)

watch(() => route.name, (routeName) => {
  if (!routeName) return

  // Refetched on every visit, not cached: an Admin rename or a newly added
  // entry must reach the crumb, and both catalogs are small.
  if (routeName === 'meta-training-detail') fetchTrainingCatalog()
  if (routeName === 'meta-position-detail') fetchPositionCatalog()

  if (routeName === 'admin-user-grants' && adminUsers.value === null) {
    fetchAdminUsers()
  } else if (!routeName.startsWith('admin') && (route.params.villageId || routeName.startsWith('meta')) && villages.value === null) {
    fetchVillages()
  }
}, { immediate: true })

const breadcrumbs = computed(() => {
  const crumbs = isGrantless.value
    ? [{ label: 'Home', route: { name: 'volunteer' } }]
    : [{ label: 'Villages', route: { name: 'villages' } }]

  // Handle admin routes first (to avoid adding village breadcrumb twice)
  if (route.name && route.name.startsWith('admin')) {
    crumbs[0] = { label: 'Admin', route: { name: 'admin' } }

    switch (route.name) {
      case 'admin-user-access':
        crumbs.push({ label: 'Users' })
        break
      case 'admin-user-create':
        crumbs.push({
          label: 'Users',
          route: { name: 'admin-user-access' }
        })
        crumbs.push({ label: 'New User' })
        break
      case 'admin-user-grants': {
        const userId = route.params.userId
        const user = adminUsers.value?.find(u => u.userId === userId)
        const userName = route.params.displayName || user?.displayName || user?.username || `User ${userId}`
        crumbs.push({
          label: 'Users',
          route: { name: 'admin-user-access' }
        })
        crumbs.push({ label: userName })
        break
      }
      case 'admin-trainings':
        crumbs.push({ label: 'Trainings' })
        break
      case 'admin-positions':
        crumbs.push({ label: 'Positions' })
        break
      case 'admin-drop-reasons':
        crumbs.push({ label: 'Drop Reasons' })
        break
    }
    return crumbs
  }

  const vId = route.params.villageId

  if (vId && villages.value && !(route.name === 'service-request-detail' && route.query.from === 'meta')) {
    const village = villages.value.find(v => v.villageId === vId)
    const villageName = village?.name || `Village ${vId}`

    // Determine the current descendant route (if any)
    // Detail routes map to their parent list routes
    const listRouteNames = siblingGroups['village-sections'].map(r => r.name)
    let descendantRouteName = 'village-detail'

    if (detailToListMap[route.name]) {
      descendantRouteName = detailToListMap[route.name]
    } else if (listRouteNames.includes(route.name)) {
      descendantRouteName = route.name
    }

    const siblingsList = villages.value.length > 1 ? villages.value.map(v => {
      const siblingRoute = { name: descendantRouteName, params: { ...route.params, villageId: v.villageId } }
      return {
        label: v.name,
        route: siblingRoute
      }
    }) : null

    crumbs.push({
      label: villageName,
      route: { name: 'village-detail', params: { villageId: vId } },
      siblings: siblingsList
    })
  } else if (vId && !(route.name === 'service-request-detail' && route.query.from === 'meta')) {
    crumbs.push({
      label: `Village ${vId}`,
      route: { name: 'village-detail', params: { villageId: vId } }
    })
  }

  // The meta sections, in one place. Each page's droplist is "the others",
  // derived — these were four hand-maintained arrays, and adding Metrics to
  // them meant editing every one or having the new page silently missing from
  // its neighbours' menus.
  const META_SECTIONS = [
    { label: 'Metrics', name: 'meta-metrics' },
    { label: 'Persons', name: 'meta-persons' },
    { label: 'Trainings', name: 'meta-trainings' },
    { label: 'Positions', name: 'meta-positions' },
    { label: 'Service Requests', name: 'meta-service-requests' },
    { label: 'Friends', name: 'meta-friends' },
    { label: 'Mailing Labels', name: 'meta-mailing-labels' },
    { label: 'LGL sync', name: 'meta-sync-holds' },
    { label: 'JotForm sync', name: 'meta-fcv-holds' },
  ]
  const otherMetaSections = (current) => META_SECTIONS
    .filter(s => s.name !== current)
    .map(s => ({ label: s.label, route: { name: s.name } }))

  // Add page-specific breadcrumb
  const personName = route.params.personName

  // Hub person pages: the loaded person's fullName wins (it is current after a
  // rename); the list's :personName param covers the moment before it loads.
  const loadedPerson = crumbPerson.value?.personId === route.params.personId ? crumbPerson.value : null
  const hubPersonCrumb = (current) => ({
    label: loadedPerson?.fullName || personName || 'Person',
    ...(current ? {} : { route: { name: 'meta-person-detail', params: { personId: route.params.personId } } })
  })
  const metaSiblings = villages.value?.length
    ? [
        { label: 'Hub', route: { name: 'meta' } },
        ...villages.value.map(v => ({
          label: v.name,
          route: { name: 'village-detail', params: { villageId: v.villageId } }
        }))
      ]
    : null

  switch (route.name) {
    case 'meta':
      crumbs.push({ label: 'Hub', siblings: metaSiblings })
      break
    case 'meta-metrics':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Metrics', siblings: otherMetaSections('meta-metrics') })
      break
    case 'meta-service-requests':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Service Requests', siblings: otherMetaSections('meta-service-requests') })
      break
    case 'meta-service-request-create':
    case 'meta-service-request-edit':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Service Requests', route: { name: 'meta-service-requests' } })
      crumbs.push({ label: 'Request' })
      break
    case 'meta-persons':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Persons', siblings: otherMetaSections('meta-persons') })
      break
    case 'meta-trainings':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Trainings', siblings: otherMetaSections('meta-trainings') })
      break
    case 'meta-training-detail':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Trainings', route: { name: 'meta-trainings' } })
      crumbs.push({ label: trainingCatalog.value?.find(t => t.trainingId === route.params.trainingId)?.name ?? 'Training' })
      break
    case 'meta-positions':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Positions', siblings: otherMetaSections('meta-positions') })
      break
    case 'meta-position-detail':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Positions', route: { name: 'meta-positions' } })
      crumbs.push({ label: positionCatalog.value?.find(p => p.positionId === route.params.positionId)?.name ?? 'Position' })
      break
    case 'meta-friends':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Friends', siblings: otherMetaSections('meta-friends') })
      break
    case 'meta-mailing-labels':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Mailing Labels', siblings: otherMetaSections('meta-mailing-labels') })
      break
    case 'meta-sync-holds':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'LGL sync', siblings: otherMetaSections('meta-sync-holds') })
      break
    case 'meta-fcv-holds':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'JotForm sync', siblings: otherMetaSections('meta-fcv-holds') })
      break
    case 'friends':
      crumbs.push({ label: 'Friends', siblings: getSiblings('friends', { villageId: vId }) })
      break
    case 'meta-person-detail':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Persons', route: { name: 'meta-persons' }, siblings: otherMetaSections('meta-persons') })
      crumbs.push(hubPersonCrumb(true))
      break
    case 'meta-person-create':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Persons', route: { name: 'meta-persons' }, siblings: otherMetaSections('meta-persons') })
      crumbs.push({ label: 'New Person' })
      break
    case 'meta-person-edit':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Persons', route: { name: 'meta-persons' }, siblings: otherMetaSections('meta-persons') })
      crumbs.push(hubPersonCrumb(false))
      crumbs.push({ label: 'Edit' })
      break
    case 'meta-person-member':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Persons', route: { name: 'meta-persons' }, siblings: otherMetaSections('meta-persons') })
      crumbs.push(hubPersonCrumb(false))
      crumbs.push({ label: 'Member' })
      break
    case 'meta-person-volunteer':
      crumbs.push({ label: 'Hub', route: { name: 'meta' }, siblings: metaSiblings })
      crumbs.push({ label: 'Persons', route: { name: 'meta-persons' }, siblings: otherMetaSections('meta-persons') })
      crumbs.push(hubPersonCrumb(false))
      crumbs.push({ label: 'Volunteer' })
      break
    case 'members':
      crumbs.push({ label: 'Members', siblings: getSiblings('members', { villageId: vId }) })
      break
    case 'member-detail':
      crumbs.push({ label: 'Members', route: { name: 'members', params: { villageId: vId } }, siblings: getSiblings('members', { villageId: vId }) })
      crumbs.push({ label: personName || 'Member' })
      break
    case 'volunteers':
      crumbs.push({ label: 'Volunteers', siblings: getSiblings('volunteers', { villageId: vId }) })
      break
    case 'volunteer-detail':
      crumbs.push({ label: 'Volunteers', route: { name: 'volunteers', params: { villageId: vId } }, siblings: getSiblings('volunteers', { villageId: vId }) })
      crumbs.push({ label: personName || 'Volunteer' })
      break
    case 'service-requests':
      crumbs.push({ label: 'Service Requests', siblings: getSiblings('service-requests', { villageId: vId }) })
      break
    case 'service-request-detail':
      if (route.query.from === 'meta') {
        crumbs.push({ label: 'Hub', route: { name: 'meta' } })
        crumbs.push({ label: 'Service Requests', route: { name: 'meta-service-requests' } })
      } else {
        crumbs.push({ label: 'Service Requests', route: { name: 'service-requests', params: { villageId: vId } }, siblings: getSiblings('service-requests', { villageId: vId }) })
      }
      crumbs.push({ label: 'Request' })
      break
    case 'metrics':
      crumbs.push({ label: 'Metrics', siblings: getSiblings('metrics', { villageId: vId }) })
      break
    case 'volunteer-request-detail':
      // Grantless VSS volunteer viewing a request: root is "Home" (set above),
      // this is its "Request" child.
      crumbs.push({ label: 'Request' })
      break
  }

  return crumbs
})

const navigate = (crumb) => {
  if (crumb.route) {
    if (crumb.route.name === 'meta-service-requests' && route.name === 'service-request-detail') {
      setPendingHighlight(route.params.id)
    }
    router.push(crumb.route)
  }
}
</script>

<template>
  <nav class="breadcrumbs">
    <div class="breadcrumb-list">
      <template v-for="(crumb, index) in breadcrumbs" :key="index">
        <!-- Crumb with sibling dropdown -->
        <template v-if="crumb.siblings">
          <Menu
            :ref="el => { if (el) menuRefs.set(index, el) }"
            :model="crumb.siblings.filter(s => {
              // For routes with same name but different params (e.g., villages), compare params
              if (s.route.name === route.name) {
                return JSON.stringify(s.route.params) !== JSON.stringify(route.params)
              }
              // For different route names (e.g., admin sections), exclude if route name matches
              return s.route.name !== route.name
            }).map(s => ({
              label: s.label,
              command: () => router.push(s.route)
            }))"
            :popup="true"
          />
          <button
            :class="index === breadcrumbs.length - 1 ? 'breadcrumb-current' : ['breadcrumb-link', 'breadcrumb-link-label']"
            @click="index === breadcrumbs.length - 1 ? menuRefs.get(index)?.toggle($event) : navigate(crumb)"
          >
            {{ crumb.label }}
          </button>
          <button
            :class="['breadcrumb-link', index === breadcrumbs.length - 1 ? 'breadcrumb-current' : 'breadcrumb-link-dropdown']"
            @click="menuRefs.get(index)?.toggle($event)"
          >
            <i class="pi pi-chevron-down" />
          </button>
        </template>

        <!-- Crumb with route, no siblings -->
        <button
          v-else-if="crumb.route"
          class="breadcrumb-link"
          @click="navigate(crumb)"
        >
          {{ crumb.label }}
        </button>

        <!-- Current crumb (no route, no siblings) -->
        <span v-else class="breadcrumb-current">
          {{ crumb.label }}
        </span>

        <span v-if="index < breadcrumbs.length - 1" class="breadcrumb-separator">
          /
        </span>
      </template>
    </div>
  </nav>
</template>

<style scoped>
.breadcrumbs {
  position: sticky;
  top: 0;
  z-index: 10;
  padding: 1rem 2rem 0.5rem 2rem;
  background-color: var(--color-background-light);
  border-bottom: 1px solid var(--color-border-default);
}

.breadcrumb-list {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.9rem;
  min-height: 1.2rem;
}

.breadcrumb-link {
  background: none;
  border: none;
  color: var(--p-primary-400);
  cursor: pointer;
  padding: 0;
  text-decoration: none;
  font-weight: 600;
  transition: color 0.2s ease;
}

.breadcrumb-link:hover {
  color: var(--p-primary-600);
  text-decoration: underline;
}

.breadcrumb-link-label:hover {
  color: var(--p-primary-600);
}

.breadcrumb-link-dropdown, .breadcrumb-current.breadcrumb-link {
  opacity: 0.75;
  padding: 0 2px;
}

.breadcrumb-link-dropdown:hover, .breadcrumb-current.breadcrumb-link:hover {
  background-color: color-mix(in srgb, var(--p-primary-400) 20%, transparent);
  border-radius: 4px;
  opacity: 1;
}

.breadcrumb-current {
  color: var(--color-text-primary);
  font-weight: 600;
  background: none;
  border: none;
  padding: 0;
  text-decoration: none;
  cursor: pointer;
}

.breadcrumb-separator {
  color: var(--color-text-dim);
  margin: 0 0.25rem;
}

@media (max-width: 768px) {
  .breadcrumbs {
    padding: 0.75rem 1rem 0.5rem 1rem;
  }

  .breadcrumb-list {
    font-size: 0.85rem;
    gap: 0.3rem;
  }
}
</style>

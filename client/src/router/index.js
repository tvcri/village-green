import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { navigationGuard } from './navigationGuards.js'
import { useAnalytics } from '../shared/composables/useAnalytics.js'

const routes = [
  {
    path: '/',
    name: 'villages',
    component: () => import('../features/VillageList/components/VillageList.vue'),
  },
  {
    path: '/villages/:villageId',
    name: 'village-detail',
    component: () => import('../features/VillageDetail/components/VillageDetail.vue'),
    meta: { requiresPermission: 'village:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/members',
    name: 'members',
    component: () => import('../features/MemberList/components/MemberList.vue'),
    meta: { requiresPermission: 'member:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/members/:personId/:personName?',
    name: 'member-detail',
    component: () => import('../features/MemberList/components/MemberDetail.vue'),
    meta: { requiresPermission: 'member:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/volunteers',
    name: 'volunteers',
    component: () => import('../features/VolunteerList/components/VolunteerList.vue'),
    meta: { requiresPermission: 'volunteer:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/volunteers/:personId/:personName?',
    name: 'volunteer-detail',
    component: () => import('../features/VolunteerList/components/VolunteerDetail.vue'),
    meta: { requiresPermission: 'volunteer:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/service-requests',
    name: 'service-requests',
    component: () => import('../features/ServiceRequestList/components/VillageServiceRequestList.vue'),
    meta: { requiresPermission: 'sr:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/service-requests/:id',
    name: 'service-request-detail',
    component: () => import('../features/ServiceRequestList/components/ServiceRequestDetail.vue'),
    meta: { requiresPermission: 'sr:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/friends',
    name: 'friends',
    component: () => import('../features/FriendList/components/FriendList.vue'),
    meta: { requiresPermission: 'friend:read', villageScoped: true },
  },
  {
    path: '/villages/:villageId/metrics',
    name: 'metrics',
    component: () => import('../features/VillageMetrics/components/VillageMetrics.vue'),
    meta: { requiresAnyPermission: ['sr:read', 'friend:read'], villageScoped: true },
  },
  {
    path: '/volunteer',
    name: 'volunteer',
    component: () => import('../features/VolunteerHome/components/VolunteerHome.vue'),
    meta: { requiresVolunteer: true },
  },
  {
    path: '/volunteer/requests/:id',
    name: 'volunteer-request-detail',
    component: () => import('../features/VolunteerHome/components/VolunteerRequestDetail.vue'),
    meta: { requiresVolunteer: true },
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../features/Admin/components/AdminHub.vue'),
    meta: { requiresPermission: 'user:admin' },
  },
  {
    path: '/admin/users',
    name: 'admin-user-access',
    component: () => import('../features/Admin/components/UserList.vue'),
    meta: { requiresPermission: 'user:admin' },
  },
  {
    path: '/admin/users/new',
    name: 'admin-user-create',
    component: () => import('../features/Admin/components/UserCreate.vue'),
    meta: { requiresPermission: 'user:admin' },
  },
  {
    path: '/admin/users/:userId/grants',
    name: 'admin-user-grants',
    component: () => import('../features/Admin/components/UserAccessDetail.vue'),
    meta: { requiresPermission: 'user:admin' },
  },
  {
    path: '/admin/analytics',
    name: 'admin-analytics',
    component: () => import('../features/Admin/components/AnalyticsSummary.vue'),
    meta: { requiresPermission: 'user:admin' },
  },
  {
    path: '/admin/privacy',
    name: 'admin-privacy',
    component: () => import('../features/Admin/components/PrivacyRulesAdmin.vue'),
    meta: { requiresPermission: 'app:admin' },
  },
  {
    path: '/admin/trainings',
    name: 'admin-trainings',
    component: () => import('../features/Admin/components/TrainingsAdmin.vue'),
    meta: { requiresPermission: 'training:admin' },
  },
  {
    path: '/admin/drop-reasons',
    name: 'admin-drop-reasons',
    component: () => import('../features/Admin/components/DropReasonsAdmin.vue'),
    meta: { requiresPermission: 'drop_reason:admin' },
  },
  {
    path: '/admin/positions',
    name: 'admin-positions',
    component: () => import('../features/Admin/components/PositionsAdmin.vue'),
    meta: { requiresPermission: 'position:admin' },
  },
  {
    path: '/meta',
    name: 'meta',
    component: () => import('../features/MetaVillage/components/MetaVillage.vue'),
  },
  {
    path: '/meta/metrics',
    name: 'meta-metrics',
    component: () => import('../features/MetaMetrics/components/MetaMetrics.vue'),
  },
  {
    path: '/meta/service-requests',
    name: 'meta-service-requests',
    component: () => import('../features/ServiceRequestList/components/MetaServiceRequestList.vue'),
  },
  {
    path: '/meta/service-requests/create',
    name: 'meta-service-request-create',
    component: () => import('../features/ServiceRequestList/components/ServiceRequestCreateEdit.vue'),
    meta: { requiresPermission: 'sr:write' },
  },
  {
    path: '/meta/service-requests/:id/edit',
    name: 'meta-service-request-edit',
    component: () => import('../features/ServiceRequestList/components/ServiceRequestCreateEdit.vue'),
    meta: { requiresPermission: 'sr:write' },
  },
  {
    path: '/meta/trainings',
    name: 'meta-trainings',
    component: () => import('../features/Trainings/components/TrainingList.vue'),
    meta: { requiresPermission: 'volunteer:read' },
  },
  {
    path: '/meta/trainings/:trainingId',
    name: 'meta-training-detail',
    component: () => import('../features/Trainings/components/TrainingDetail.vue'),
    meta: { requiresPermission: 'volunteer:read' },
  },
  {
    path: '/meta/positions',
    name: 'meta-positions',
    component: () => import('../features/Positions/components/PositionList.vue'),
    meta: { requiresPermission: 'volunteer:read' },
  },
  {
    path: '/meta/positions/:positionId',
    name: 'meta-position-detail',
    component: () => import('../features/Positions/components/PositionDetail.vue'),
    meta: { requiresPermission: 'volunteer:read' },
  },
  {
    path: '/meta/persons',
    name: 'meta-persons',
    component: () => import('../features/PersonList/components/PersonList.vue'),
  },
  {
    path: '/meta/persons/create',
    name: 'meta-person-create',
    component: () => import('../features/PersonList/components/PersonEditForm.vue'),
    meta: { requiresPermission: 'person:write' },
  },
  {
    path: '/meta/persons/import',
    name: 'meta-person-import',
    component: () => import('../features/ApplicationImport/components/ApplicationImportWizard.vue'),
    meta: { requiresPermission: 'person:write' },
  },
  {
    path: '/meta/persons/:personId/edit',
    name: 'meta-person-edit',
    component: () => import('../features/PersonList/components/PersonEditForm.vue'),
    meta: { requiresPermission: 'person:write' },
  },
  {
    path: '/meta/persons/:personId/member',
    name: 'meta-person-member',
    component: () => import('../features/PersonList/components/MemberEdit.vue'),
    meta: { requiresPermission: 'member:write' },
  },
  {
    path: '/meta/persons/:personId/volunteer',
    name: 'meta-person-volunteer',
    component: () => import('../features/PersonList/components/VolunteerEdit.vue'),
    meta: { requiresPermission: 'volunteer:write' },
  },
  {
    path: '/meta/persons/:personId/:personName?',
    name: 'meta-person-detail',
    component: () => import('../features/PersonList/components/PersonDetail.vue'),
  },
  {
    path: '/meta/friends',
    name: 'meta-friends',
    component: () => import('../features/FriendList/components/MetaFriendList.vue'),
  },
  {
    path: '/meta/mailing-labels',
    name: 'meta-mailing-labels',
    component: () => import('../features/MailingLabels/components/MailingLabels.vue'),
    meta: { requiresPermission: 'person:read' },
  },
  {
    path: '/meta/sync-holds',
    name: 'meta-sync-holds',
    component: () => import('../features/SyncHolds/components/SyncHolds.vue'),
    meta: { requiresPermission: 'sync:read' },
  },
  {
    path: '/meta/jotform-sync',
    name: 'meta-fcv-holds',
    component: () => import('../features/FcvHolds/components/FcvHolds.vue'),
    meta: { requiresPermission: 'fcv_hold:read' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: { template: '<div style="padding: 2rem;"><h1>Page not found</h1></div>' },
  },
]

let historyBase
if (import.meta.env.DEV) {
  historyBase = import.meta.env.VITE_HASH_ROUTES === '1' ? null : '/'
}
else {
  historyBase = VG.Env.pathPrefix ? `${VG.Env.pathPrefix}client-v2/` : null
}

if (typeof window !== 'undefined') {
  history.scrollRestoration = 'manual'
}

const router = createRouter({
  history: historyBase ? createWebHistory(historyBase) : createWebHashHistory(),
  routes,
  // Scrolling to top is right for a real page change, but wrong for a
  // navigation that only rewrites the query string. Several views keep UI state
  // in the URL — the metrics tab/date range, VolunteerHome's tab — via
  // router.replace({ query: ... }). Each of those is a full navigation, so an
  // unconditional { top: 0 } yanked the user back to the top of the page every
  // time they switched a tab while reading content further down.
  //
  // Same path = same page, so leave the scroll position alone (returning false
  // tells vue-router not to scroll at all). A changed path is a genuine page
  // change and still goes to top.
  //
  // savedPosition is deliberately NOT honored here: useScrollRestore.js already
  // owns back-navigation restore for the list views, via its own afterEach and
  // window.scrollTo. Returning it would put two mechanisms in a race to set the
  // same scroll position on one navigation.
  scrollBehavior(to, from) {
    if (to.path === from.path) return false // query-only change: keep position
    return { top: 0 }
  },
})

router.beforeEach(navigationGuard)

const { trackPageView } = useAnalytics()
router.afterEach((to) => {
  trackPageView(to)
})

export default router

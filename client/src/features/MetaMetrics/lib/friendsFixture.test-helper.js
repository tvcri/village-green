// Test data for the Friendly Calls & Visits block of GET /metrics: the API
// harness's February scenario (test/api/tests/meta/friend-metrics.test.js).
const zeros = (list, key) => list.map(v => ({ [key]: v, reports: 0, timeSpentMinutes: 0 }))
const CT = ['In-Person', 'Phone', 'Virtual']
const ACT = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']
const pivots = ({ totals, ct = {}, act = {}, cells = [] }) => ({
  totals,
  byContactType: zeros(CT, 'contactType').map(e => ({ ...e, ...(ct[e.contactType] ?? {}) })),
  byActivity: zeros(ACT, 'activityType').map(e => ({ ...e, ...(act[e.activityType] ?? {}) })),
  cells,
})

// The API's February scenario: r1 (Q volunteer, Q + I members, In-Person 90,
// companionship + outing), r2 (I volunteer, Q member, Phone 30, companionship),
// r3 (I only, Phone 20, wellness).
export const friendsFixture = (names = ['Quahog', 'Innsmouth']) => ({
  villages: [{ villageId: '1', villageName: names[0] }, { villageId: '2', villageName: names[1] }],
  ...pivots({
    totals: { reports: 3, timeSpentMinutes: 140, volunteersActive: 2, membersContacted: 2 },
    ct: { 'In-Person': { reports: 1, timeSpentMinutes: 90 }, Phone: { reports: 2, timeSpentMinutes: 50 } },
    act: { companionship: { reports: 2, timeSpentMinutes: 120 }, outing: { reports: 1, timeSpentMinutes: 90 }, wellness: { reports: 1, timeSpentMinutes: 20 } },
    cells: [
      { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
      { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
      { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
      { contactType: 'Phone', activityType: 'wellness', reports: 1, timeSpentMinutes: 20 },
    ],
  }),
  byVillage: [
    { villageId: '1', ...pivots({
      totals: { reports: 2, timeSpentMinutes: 120, volunteersActive: 1, membersContacted: 1 },
      ct: { 'In-Person': { reports: 1, timeSpentMinutes: 90 }, Phone: { reports: 1, timeSpentMinutes: 30 } },
      act: { companionship: { reports: 2, timeSpentMinutes: 120 }, outing: { reports: 1, timeSpentMinutes: 90 } },
      cells: [
        { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
        { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
        { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
      ],
    }) },
    { villageId: '2', ...pivots({
      totals: { reports: 3, timeSpentMinutes: 140, volunteersActive: 1, membersContacted: 1 },
      ct: { 'In-Person': { reports: 1, timeSpentMinutes: 90 }, Phone: { reports: 2, timeSpentMinutes: 50 } },
      act: { companionship: { reports: 2, timeSpentMinutes: 120 }, outing: { reports: 1, timeSpentMinutes: 90 }, wellness: { reports: 1, timeSpentMinutes: 20 } },
      cells: [
        { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
        { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
        { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
        { contactType: 'Phone', activityType: 'wellness', reports: 1, timeSpentMinutes: 20 },
      ],
    }) },
  ],
})

